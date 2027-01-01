import { test } from "node:test";
import assert from "node:assert/strict";
import { makeGame } from "../server/games/index.ts";
import { defaultSettings, type GameId } from "../shared/catalog.ts";
import { Qarrabet, compareScopeAchievement, type RoundResult } from "../server/games/qarrabet.ts";
import {
  QarrabetLexicon,
  getQarrabetLexicon,
} from "../server/games/qarrabetLexicon.ts";
import {
  COOLDOWN_MS,
  RATE_LIMIT_CAPACITY,
  ROUND_DURATION_MS,
  calibratedProximity,
  teamDef,
} from "../shared/qarrabet.ts";
import { Room } from "../server/room.ts";
import { Store } from "../server/store.ts";

const LEX = getQarrabetLexicon();
const BOOK = LEX.secrets.find((secret) => secret.word === "كتاب")!;
assert.ok(BOOK, "test lexicon must contain كتاب");

type FixtureOptions = {
  host?: string;
  connected?: Record<string, boolean>;
  secret?: string;
};

function fixture(n: number, settings: any = {}, opts: FixtureOptions = {}) {
  let now = 100_000;
  let result: { winners: string[]; scores: Record<string, number> } | null = null;
  let finishCalls = 0;
  let hostId = opts.host ?? "p0";
  const participants = Array.from({ length: n }, (_, i) => "p" + i);
  const connected: Record<string, boolean> = { ...(opts.connected ?? {}) };
  const c = {
    participants,
    judge: null,
    host: () => hostId,
    settings: {
      ...defaultSettings,
      qarrabetMode: "individual",
      qarrabetTeams: 2,
      ...settings,
    },
    now: () => now,
    pick: <T>(key: string, items: T[]): T => {
      if (key === "qarrabet:secret") {
        const wanted = opts.secret ?? "كتاب";
        return (
          (items as any[]).find((item) => item.word === wanted) ??
          (items as any[])[0]
        );
      }
      return items[0];
    },
    pickWeighted: <T>(_key: string, groups: { weight: number; items: T[] }[]) =>
      groups.find((group) => group.items.length)?.items[0] as T,
    finish: (winners: string[], scores: Record<string, number>) => {
      finishCalls++;
      result = { winners, scores };
    },
    connected: (id: string) => connected[id] !== false,
  };
  const g = makeGame("qarrabet" as GameId, c as any) as Qarrabet;
  g.start();
  return {
    g,
    c,
    participants,
    connected,
    hostId: () => hostId,
    setHost: (id: string) => {
      hostId = id;
    },
    now: () => now,
    move: (ms: number) => {
      now += ms;
    },
    advance: (ms: number) => {
      now += ms;
      return g.tick();
    },
    guess: (id: string, guess: string, extra: Record<string, unknown> = {}) =>
      g.action(id, { type: "guess", roundId: g.s.roundId, guess, ...extra }),
    finish: (actor = hostId) => g.action(actor, { type: "finish" }),
    result: () => result,
    finishCalls: () => finishCalls,
  };
}

function viewGuesses(view: any): any[] {
  return Object.keys(view)
    .filter((key) => key.startsWith("g_"))
    .map((key) => view[key]);
}

// ---------------------------------------------------------------------------
// Lexicon and approved hybrid_min calibration
// ---------------------------------------------------------------------------

test("Qarrabet lexicon keeps 20,030 words, 300 secrets, 15 categories and calibrated probes", () => {
  assert.equal(LEX.count, 20030);
  assert.equal(LEX.secrets.length, 300);
  assert.equal(new Set(LEX.secrets.map((secret) => secret.category)).size, 15);
  assert.equal(LEX.dim, 300);
  assert.equal(LEX.meta.model.license, "CC BY-SA 3.0");
  assert.equal(LEX.meta.proximity.curveExponent, 6);

  const ranking = LEX.rankingFor(BOOK.index);
  const expected: Array<[string, number, number, number]> = [
    ["مؤلف", 3, 1, 99],
    ["كتيب", 2, 1, 99],
    ["قراءة", 35, 1, 84],
    ["قصة", 56, 1, 80],
    ["مكتبة", 113, 1, 71],
    ["ورقة", 167, 1, 66],
    ["قلم", 557, 3, 44],
    ["مدرسة", 851, 5, 36],
    ["حذاء", 1342, 7, 27],
    ["بحر", 1531, 8, 26],
    ["طالب", 2269, 12, 20],
    ["جبل", 3701, 19, 15],
    ["قهوة", 3790, 19, 14],
    ["قمر", 4359, 22, 13],
    ["سيارة", 4953, 25, 12],
    ["ملعقة", 15418, 77, 0],
  ];
  for (const [word, rank, topPercent, proximity] of expected) {
    const resolved = LEX.resolveGuess(word)!;
    assert.ok(resolved, word);
    assert.equal(ranking.rankOf(resolved.index), rank, word);
    assert.equal(
      Math.max(1, Math.min(100, Math.ceil(((rank - 1) / (LEX.count - 1)) * 100))),
      topPercent,
      word,
    );
    assert.equal(ranking.proximityFor(resolved.index, rank), proximity, word);
  }
  const exact = LEX.resolveGuess("كتاب")!;
  assert.equal(ranking.rankOf(exact.index), 1);
  assert.equal(ranking.proximityFor(exact.index, 1), 100);
  assert.equal(calibratedProximity(1, 100, 0, 0, 1), 100);
  assert.equal(calibratedProximity(2, 100, 100, 0, 1), 99);
  const smooth = calibratedProximity(500, LEX.count, 0.275, 0, 0.1);
  assert.ok(smooth >= 0 && smooth <= 99);
});

test("Qarrabet lexicon resolves normalization variants, preserves distinct letters, and bounds its cache", () => {
  assert.equal(LEX.resolveGuess("الكتاب")?.word, "كتاب");
  assert.equal(LEX.resolveGuess("مكتبه")?.word, "مكتبة");
  const kura = LEX.resolveGuess("كرة");
  const kurh = LEX.resolveGuess("كره");
  assert.ok(kura && kurh);
  assert.notEqual(kura.index, kurh.index);

  const small = new QarrabetLexicon("./data/qarrabet", { rankCacheSize: 2 });
  const indices = small.secrets.slice(0, 3).map((secret) => secret.index);
  const first = small.rankingFor(indices[0]);
  const firstRanks = Uint32Array.from(
    Array.from({ length: 50 }, (_, i) => first.rankOf(i)),
  );
  small.rankingFor(indices[1]);
  small.rankingFor(indices[2]);
  assert.equal(small.rankCacheStats().entries, 2);
  assert.equal(small.rankCacheStats().misses, 3);
  const again = small.rankingFor(indices[0]);
  assert.equal(small.rankCacheStats().entries, 2);
  assert.equal(small.rankCacheStats().misses, 4);
  for (let i = 0; i < 50; i++) assert.equal(again.rankOf(i), firstRanks[i]);
  const secretSet = new Set(LEX.secrets.map((secret) => secret.index));
  const nonSecret = Array.from({ length: 100 }, (_, i) => i).find(
    (index) => !secretSet.has(index),
  )!;
  assert.throws(() => small.rankingFor(nonSecret));
  const all = small.rankingFor(indices[1]);
  const seen = new Set<number>();
  for (let i = 0; i < small.count; i++) seen.add(all.rankOf(i));
  assert.equal(seen.size, small.count);
  assert.equal(Math.min(...seen), 1);
  assert.equal(Math.max(...seen), small.count);
});

// ---------------------------------------------------------------------------
// Mode constraints, teams, privacy, views
// ---------------------------------------------------------------------------

test("Qarrabet mode constraints and balanced team assignments cover odd and 20-player counts", () => {
  assert.throws(() => fixture(1, { qarrabetMode: "individual" }));
  assert.equal(fixture(2).g.s.phase, "qPlaying");
  assert.equal(fixture(20).g.s.phase, "qPlaying");
  assert.throws(() => fixture(21, { qarrabetMode: "individual" }));
  assert.throws(() => fixture(3, { qarrabetMode: "teams" }));
  assert.throws(() => fixture(4, { qarrabetMode: "teams", qarrabetTeams: 3 }));
  assert.throws(() => fixture(4, { qarrabetMode: "teams", qarrabetTeams: 4 }));
  assert.throws(() => fixture(4, { qarrabetMode: "teams", qarrabetTeams: 1 }));
  assert.equal(fixture(1, { qarrabetMode: "coop" }).g.s.phase, "qPlaying");
  assert.equal(fixture(20, { qarrabetMode: "coop" }).g.s.phase, "qPlaying");

  const odd = fixture(7, { qarrabetMode: "teams", qarrabetTeams: 3 });
  const counts = [0, 1, 2].map(
    (i) =>
      Object.values(odd.g.s.assignment).filter((team) => team === `team-${i}`)
        .length,
  );
  assert.deepEqual(counts, [3, 2, 2]);
  assert.deepEqual(odd.g.view("p0").teams[0].memberIds, ["p0", "p3", "p6"]);
  assert.deepEqual(odd.g.view("p0").teams[1].memberIds, ["p1", "p4"]);
  assert.deepEqual(odd.g.view("p0").teams[2].memberIds, ["p2", "p5"]);

  const five = fixture(5, { qarrabetMode: "teams", qarrabetTeams: 2 });
  assert.equal(five.g.view("p0").teams[0].memberIds.length, 3);
  assert.equal(five.g.view("p0").teams[1].memberIds.length, 2);

  const twenty = fixture(20, { qarrabetMode: "teams", qarrabetTeams: 4 });
  for (const team of twenty.g.view("p0").teams) assert.equal(team.memberIds.length, 5);
});

test("individual mode: exact win, true-rank timeout win, tie-break, no-guess and privacy", () => {
  const exact = fixture(3);
  assert.equal(exact.g.s.deadline, 100_000 + ROUND_DURATION_MS);
  assert.equal(exact.g.view("p0").yourCooldownRemainingMs, 0);
  exact.guess("p1", "كتاب");
  assert.equal(exact.g.s.phase, "qResults");
  const result = exact.g.s.result as RoundResult;
  assert.equal(result.endReason, "exact");
  assert.equal(result.secretWord, "كتاب");
  assert.equal(result.winner.kind, "player");
  assert.equal(result.winner.key, "p1");
  assert.equal(result.winner.rank, 1);
  assert.equal(result.winner.proximity, 100);
  assert.equal(result.winner.topPercent, 1);
  assert.deepEqual(result.winner.playerIds, ["p1"]);
  assert.equal(result.topClosest.length, 5);
  assert.deepEqual(
    result.topClosest.map((word) => word.rank),
    [2, 3, 4, 5, 6],
  );
  assert.equal(exact.finishCalls(), 0);
  assert.equal(exact.g.view("p0").result.secretWord, "كتاب");
  assert.equal(exact.g.view(null).result.secretWord, "كتاب");
  assert.equal(exact.g.view("p0").canFinish, true);
  assert.equal(exact.g.view("p1").canFinish, false);
  assert.equal(exact.g.view(null).canFinish, false);
  assert.throws(() => exact.finish("p1"));
  assert.equal(exact.finishCalls(), 0);
  exact.finish("p0");
  assert.equal(exact.finishCalls(), 1);
  assert.deepEqual(exact.result(), {
    winners: ["p1"],
    scores: { p0: 0, p1: 1, p2: 0 },
  });
  assert.throws(() => exact.finish("p0"));
  assert.equal(exact.finishCalls(), 1);
  assert.throws(() => exact.guess("p0", "مكتبة"));

  // Equal rounded proximity (both 99%) must still choose true rank #2 over #3.
  const ranked = fixture(2);
  ranked.guess("p0", "مؤلف");
  ranked.guess("p1", "كتيب");
  assert.equal(viewGuesses(ranked.g.view("p0"))[0].proximity, 99);
  assert.equal(viewGuesses(ranked.g.view("p1"))[0].proximity, 99);
  assert.equal(ranked.advance(ROUND_DURATION_MS), true);
  const rankedResult = ranked.g.s.result as RoundResult;
  assert.equal(rankedResult.endReason, "timeout");
  assert.equal(rankedResult.winner.key, "p1");
  assert.equal(rankedResult.winner.rank, 2);
  assert.equal(rankedResult.durationMs, ROUND_DURATION_MS);
  assert.equal(rankedResult.contestants[0].key, "p1");
  assert.equal(rankedResult.contestants[1].key, "p0");

  const tie = fixture(3);
  tie.guess("p0", "حذاء");
  tie.move(500);
  tie.guess("p1", "حذاء");
  tie.guess("p2", "حذاء");
  tie.move(ROUND_DURATION_MS);
  tie.g.tick();
  assert.equal((tie.g.s.result as RoundResult).winner.key, "p0");
  assert.equal((tie.g.s.result as RoundResult).winner.rank, 1342);
  assert.equal((tie.g.s.result as RoundResult).winner.proximity, 27);

  const a = { bestRank: 10, bestAt: 200, bestSeq: 1 };
  const b = { bestRank: 10, bestAt: 150, bestSeq: 2 };
  assert.ok(compareScopeAchievement(a, b) > 0);
  assert.ok(
    compareScopeAchievement(
      { bestRank: 10, bestAt: 150, bestSeq: 2 },
      { bestRank: 10, bestAt: 150, bestSeq: 1 },
    ) > 0,
  );

  const none = fixture(2);
  assert.throws(() => none.guess("p0", "زززز"));
  assert.throws(() => none.guess("p1", "hello"));
  assert.equal(none.g.s.phase, "qPlaying");
  none.move(ROUND_DURATION_MS);
  assert.equal(none.g.tick(), true);
  const noneResult = none.g.s.result as RoundResult;
  assert.equal(noneResult.winner.kind, "none");
  assert.deepEqual(noneResult.winner.playerIds, []);
  assert.equal(noneResult.totalGuesses, 0);
  none.finish("p0");
  assert.deepEqual(none.result(), { winners: [], scores: { p0: 0, p1: 0 } });
});

test("teams mode keeps opponent words private, shares team history, allows independent duplicates, and resolves exact/timeout", () => {
  const teams = fixture(5, { qarrabetMode: "teams", qarrabetTeams: 2 });
  teams.guess("p0", "مكتبة");
  teams.move(1000);
  teams.guess("p1", "قلم");
  const p0Before = teams.g.view("p0");
  const p1Before = teams.g.view("p1");
  const p2Before = teams.g.view("p2");
  const displayBefore = teams.g.view(null);
  assert.equal(viewGuesses(p0Before).length, 1);
  assert.equal(viewGuesses(p1Before).length, 1);
  assert.equal(viewGuesses(p2Before)[0].authorId, "p0");
  assert.equal(viewGuesses(displayBefore).length, 0);
  assert.ok(JSON.stringify(p0Before).includes("مكتبة"));
  assert.ok(!JSON.stringify(p0Before).includes("قلم"));
  assert.ok(JSON.stringify(p1Before).includes("قلم"));
  assert.ok(!JSON.stringify(p1Before).includes("مكتبة"));
  for (const view of [p0Before, p1Before, p2Before, displayBefore]) {
    const serialized = JSON.stringify(view);
    assert.ok(!serialized.includes("كتاب"), "secret stays hidden while playing");
    assert.equal(view.result, undefined);
    assert.equal(view.secretWord, undefined);
    assert.equal(view.topClosest, undefined);
  }
  assert.deepEqual(
    p0Before.standings.map((row: any) => [row.key, row.bestRank]),
    [
      ["team-0", 113],
      ["team-1", 557],
    ],
  );

  assert.throws(() => teams.guess("p2", "مكتبة"), /انخمّنت/);
  teams.move(1000);
  teams.guess("p3", "مكتبة");
  teams.move(ROUND_DURATION_MS - 2000);
  assert.equal(teams.g.tick(), true);
  const timeout = teams.g.s.result as RoundResult;
  assert.equal(timeout.winner.kind, "team");
  assert.equal(timeout.winner.key, "team-0");
  assert.deepEqual(timeout.winner.playerIds, ["p0", "p2", "p4"]);
  assert.equal(timeout.contestants.length, 2);
  assert.equal(timeout.contestants[0].key, "team-0");
  assert.equal(timeout.contestants[0].closestGuess?.word, "مكتبة");
  assert.equal(timeout.contestants[0].closestGuess?.authorId, "p0");
  assert.equal(timeout.contestants[1].bestRank, 113);
  assert.equal(timeout.contestants[1].closestGuess?.authorId, "p3");
  assert.equal(timeout.contestants[1].guessCount, 2);
  assert.ok(JSON.stringify(teams.g.view("p1").result).includes("كتاب"));

  teams.finish("p0");
  assert.deepEqual(teams.result(), {
    winners: ["p0", "p2", "p4"],
    scores: { p0: 1, p1: 0, p2: 1, p3: 0, p4: 1 },
  });

  const exactTeams = fixture(4, { qarrabetMode: "teams", qarrabetTeams: 2 });
  exactTeams.guess("p3", "كتاب");
  const exactResult = exactTeams.g.s.result as RoundResult;
  assert.equal(exactResult.winner.kind, "team");
  assert.equal(exactResult.winner.key, "team-1");
  assert.deepEqual(exactResult.winner.playerIds, ["p1", "p3"]);
  assert.equal(teamDef(exactResult.winner.key!)?.name, "فريق الفيروز");
  exactTeams.finish("p0");
  assert.deepEqual(exactTeams.result(), {
    winners: ["p1", "p3"],
    scores: { p0: 0, p1: 1, p2: 0, p3: 1 },
  });
});

test("co-op mode supports one player, authored shared history, collective exact victory and no timeout victory", () => {
  const solo = fixture(1, { qarrabetMode: "coop" });
  assert.equal(solo.g.s.phase, "qPlaying");
  solo.guess("p0", "مكتبة");
  assert.equal(viewGuesses(solo.g.view("p0"))[0].word, "مكتبة");
  assert.equal(viewGuesses(solo.g.view(null))[0].word, "مكتبة");

  const coop = fixture(3, { qarrabetMode: "coop" });
  coop.guess("p0", "مكتبة");
  coop.move(1000);
  coop.guess("p1", "قلم");
  assert.deepEqual(
    viewGuesses(coop.g.view("p2")).map((guess) => [guess.word, guess.authorId]),
    [
      ["مكتبة", "p0"],
      ["قلم", "p1"],
    ],
  );
  assert.throws(() => coop.guess("p2", "مكتبة"), /انخمّنت/);
  assert.equal(viewGuesses(coop.g.view("p2")).length, 2);
  coop.move(1000);
  coop.guess("p2", "كتاب");
  const exact = coop.g.s.result as RoundResult;
  assert.equal(exact.winner.kind, "group");
  assert.equal(exact.winner.rank, 1);
  assert.equal(exact.winner.proximity, 100);
  assert.deepEqual(exact.winner.playerIds, ["p0", "p1", "p2"]);
  assert.equal(coop.g.view("p1").result.secretWord, "كتاب");
  coop.finish("p0");
  assert.deepEqual(coop.result(), {
    winners: ["p0", "p1", "p2"],
    scores: { p0: 1, p1: 1, p2: 1 },
  });

  const timedOut = fixture(3, { qarrabetMode: "coop" });
  timedOut.guess("p0", "مكتبة");
  timedOut.move(ROUND_DURATION_MS);
  timedOut.g.tick();
  const timeout = timedOut.g.s.result as RoundResult;
  assert.equal(timeout.endReason, "timeout");
  assert.equal(timeout.winner.kind, "none");
  assert.equal(timeout.winner.key, null);
  assert.deepEqual(timeout.winner.playerIds, []);
  assert.equal(timeout.contestants.length, 1);
  assert.equal(timeout.contestants[0].kind, "group");
  assert.equal(timeout.contestants[0].closestGuess?.word, "مكتبة");
  assert.equal(timeout.contestants[0].isWinner, false);
  assert.equal(timedOut.g.view("p0").result.secretWord, "كتاب");
  timedOut.finish("p0");
  assert.deepEqual(timedOut.result(), {
    winners: [],
    scores: { p0: 0, p1: 0, p2: 0 },
  });
});

// ---------------------------------------------------------------------------
// Cooldown, rate limits, deadline boundaries, stale commands
// ---------------------------------------------------------------------------

test("Qarrabet cooldown applies only to accepted new guesses while invalid attempts spend request tokens", () => {
  const f = fixture(2);
  const start = f.now();
  f.guess("p0", "مكتبة");
  assert.equal(f.g.s.runtime.p0.cooldownUntil, start + COOLDOWN_MS);
  assert.equal(f.g.view("p0").yourCooldownRemainingMs, COOLDOWN_MS);

  f.move(300);
  assert.throws(() => f.guess("p0", "مكتبة"), /انخمّنت/);
  assert.equal(f.g.s.runtime.p0.cooldownUntil, start + COOLDOWN_MS);
  assert.throws(() => f.guess("p0", "زززز"), /مش موجودة/);
  assert.equal(f.g.s.runtime.p0.cooldownUntil, start + COOLDOWN_MS);
  assert.throws(() => f.guess("p0", "قلم"), /خذ نفس/);
  assert.equal(f.g.s.runtime.p0.cooldownUntil, start + COOLDOWN_MS);
  assert.equal(f.g.s.runtime.p1.cooldownUntil, 0);
  assert.equal(viewGuesses(f.g.view("p0")).length, 1);

  f.move(COOLDOWN_MS - 300 - 1);
  assert.throws(() => f.guess("p0", "قلم"), /خذ نفس/);
  f.move(1);
  f.guess("p0", "قلم");
  assert.equal(f.g.s.runtime.p0.cooldownUntil, f.now() + COOLDOWN_MS);
  assert.equal(viewGuesses(f.g.view("p0")).length, 2);
  assert.equal(viewGuesses(f.g.view("p1")).length, 0);
});

test("Qarrabet has a separate per-player request bucket with capacity 6 and one token per second", () => {
  const f = fixture(1, { qarrabetMode: "coop" });
  for (let i = 0; i < RATE_LIMIT_CAPACITY; i++)
    assert.throws(() => f.guess("p0", "زززز"), /مش موجودة/);
  assert.throws(() => f.guess("p0", "زززز"), /هدّي شوي/);
  assert.equal(f.g.s.runtime.p0.cooldownUntil, 0);
  f.move(999);
  assert.throws(() => f.guess("p0", "زززز"), /هدّي شوي/);
  f.move(1);
  assert.throws(() => f.guess("p0", "زززز"), /مش موجودة/);
  assert.throws(() => f.guess("p0", "زززز"), /هدّي شوي/);
  f.move(2000);
  f.guess("p0", "مكتبة");
  assert.equal(f.g.s.runtime.p0.cooldownUntil, f.now() + COOLDOWN_MS);
  assert.throws(() => f.guess("p0", "قلم"), /خذ نفس/);
  const before = { ...f.g.s.runtime.p0 };
  assert.throws(
    () => f.guess("p0", "قلم", { roundId: "old-round" }),
    /هالجولة تغيّرت/,
  );
  assert.deepEqual(f.g.s.runtime.p0, before);
});

test("Qarrabet input validation rejects empty, multi-word, non-Arabic, short and unknown guesses without cooldown", () => {
  const f = fixture(1, { qarrabetMode: "coop" });
  for (const [value, pattern] of [
    ["", /اكتب كلمة/],
    ["   ", /اكتب كلمة/],
    ["كتاب جديد", /كلمة عربية وحدة/],
    ["hello", /كلمة عربية وحدة/],
    ["ا", /قصيرة/],
    ["زززز", /مش موجودة/],
  ] as const) {
    assert.throws(() => f.guess("p0", value), pattern, value);
    assert.equal(f.g.s.runtime.p0.cooldownUntil, 0, value);
  }
  assert.equal(f.g.s.runtime.p0.rateTokens, RATE_LIMIT_CAPACITY - 6);
  f.move(1000);
  f.guess("p0", "المكتبة");
  assert.equal(viewGuesses(f.g.view("p0"))[0].word, "مكتبة");
});

test("deadline boundary accepts at 299,999 ms, expires at 300,000 ms, and finalizes exactly once", () => {
  const f = fixture(2);
  const start = f.now();
  f.move(ROUND_DURATION_MS - 1);
  f.guess("p0", "مكتبة");
  assert.equal(f.g.s.phase, "qPlaying");
  f.move(1);
  assert.throws(() => f.guess("p1", "قلم"), /خلص وقت الجولة/);
  assert.equal(f.g.s.phase, "qResults");
  const result = f.g.s.result as RoundResult;
  assert.equal(result.endReason, "timeout");
  assert.equal(result.endedAt, start + ROUND_DURATION_MS);
  assert.equal(result.durationMs, ROUND_DURATION_MS);
  assert.equal(result.winner.key, "p0");
  assert.equal(result.totalGuesses, 1);
  assert.equal(f.g.tick(), false);
  assert.equal(f.g.s.result, result, "finalization object is not replaced");
  assert.throws(() => f.guess("p1", "قلم"));
});

test("host pause/resume freezes the round deadline, elapsed timestamps, cooldown and rate limits", () => {
  const f = fixture(2);
  assert.equal(f.g.s.deadline, 100_000 + ROUND_DURATION_MS);
  f.move(1000);
  f.guess("p0", "مكتبة");
  const pauseAt = f.now();
  const remaining = f.g.s.deadline - pauseAt;
  f.g.s.deadline = null;
  f.g.pauseTimers();
  assert.equal(f.g.s.pausedAt, pauseAt);
  f.move(10_000);
  f.g.pauseTimers();
  assert.equal(f.g.s.pausedAt, pauseAt);
  f.move(50_000);
  f.g.s.deadline = f.now() + remaining;
  f.g.resumeTimers();
  assert.equal(f.g.s.pausedAt, null);
  assert.equal(f.g.s.startedAt, 100_000 + 60_000);
  assert.equal(viewGuesses(f.g.view("p0"))[0].acceptedAt, 101_000 + 60_000);
  assert.equal(f.g.s.runtime.p0.cooldownUntil, 103_000 + 60_000);
  assert.equal(f.g.view("p0").yourCooldownRemainingMs, 2000);
  assert.throws(() => f.guess("p0", "قلم"), /خذ نفس/);
  f.move(2000);
  f.guess("p0", "قلم");
  assert.equal(f.g.s.phase, "qPlaying");
  f.move(f.g.s.deadline - f.now());
  assert.equal(f.g.tick(), true);
  const result = f.g.s.result as RoundResult;
  assert.equal(result.durationMs, ROUND_DURATION_MS);
  assert.equal(result.endedAt - result.startedAt, ROUND_DURATION_MS);
});

test("Qarrabet recovery keeps the remaining time frozen until the host resumes", () => {
  const f = fixture(2);
  f.guess("p0", "مكتبة");
  const saved = structuredClone(f.g.s);
  const savedAt = f.now();
  const remaining = saved.deadline - savedAt;
  const restored = makeGame("qarrabet" as GameId, f.c as any) as Qarrabet;
  restored.s = structuredClone(saved);
  restored.s.deadline = null;
  restored.recoverTimers(savedAt);
  assert.equal(restored.s.pausedAt, savedAt);
  f.move(90_000);
  restored.s.deadline = f.now() + remaining;
  restored.resumeTimers();
  assert.equal(restored.s.pausedAt, null);
  assert.equal(restored.s.deadline, f.now() + remaining);
  assert.ok(restored.s.startedAt > saved.startedAt);
  assert.equal(
    restored.s.runtime.p0.cooldownUntil - restored.s.startedAt,
    saved.runtime.p0.cooldownUntil - saved.startedAt,
  );
  restored.action("p1", {
    type: "guess",
    roundId: restored.s.roundId,
    guess: "قلم",
  });
  assert.equal(viewGuesses(restored.view("p1")).length, 1);
});

// ---------------------------------------------------------------------------
// Sahara Room integration: keys, rounds, secret non-repetition, recovery, failover
// ---------------------------------------------------------------------------

function connectRoom(n: number, cloud = false) {
  const store = new Store(":memory:");
  const room = new Room(store, "test-host", cloud);
  let now = 1_000_000;
  room.now = () => now;
  const ids: string[] = [];
  const credentials: Record<string, string> = {};
  if (cloud) {
    const owner = room.createCloudHost("Owner");
    room.join("s0", { credential: owner.credential });
    ids.push(owner.id);
    credentials[owner.id] = owner.credential;
    for (let i = 1; i < n; i++) {
      const joined = room.join("s" + i, { name: "Player " + i });
      ids.push(joined.id);
      credentials[joined.id] = joined.credential;
    }
  } else {
    for (let i = 0; i < n; i++) {
      const joined = room.join("s" + i, {
        name: "Player " + i,
        hostCode: i === 0 ? "test-host" : undefined,
      });
      ids.push(joined.id);
      credentials[joined.id] = joined.credential;
    }
  }
  return {
    store,
    room,
    ids,
    credentials,
    now: () => now,
    move: (ms: number) => {
      now += ms;
    },
    start: (settings: any = {}) =>
      room.command(ids[0], {
        type: "start",
        game: "qarrabet",
        participants: ids,
        judge: null,
        settings: {
          qarrabetMode: "individual",
          qarrabetTeams: 2,
          ...settings,
        },
      }),
    act: (id: string, data: any) =>
      room.command(id, {
        ...data,
        matchId: room.match?.id,
        key: room.key(),
      }),
    guess: (id: string, guess: string) =>
      room.command(id, {
        type: "guess",
        roundId: room.game!.s.roundId,
        guess,
        matchId: room.match!.id,
        key: room.key(),
      }),
  };
}

test("Room keeps one action key across simultaneous accepted guesses and pauses/resumes through host controls", () => {
  const { room, store, ids, start, guess, move, now } = connectRoom(2);
  start();
  const keyBefore = room.key();
  guess(ids[0], "مكتبة");
  assert.equal(room.key(), keyBefore, "accepted guess must not invalidate concurrent keys");
  guess(ids[1], "قلم");
  assert.equal(room.key(), keyBefore);
  const viewP0 = room.view(ids[0]).game;
  const viewP1 = room.view(ids[1]).game;
  assert.equal(viewGuesses(viewP0).length, 1);
  assert.equal(viewGuesses(viewP1).length, 1);
  assert.ok(!JSON.stringify(viewP0).includes("قلم"));
  assert.ok(!JSON.stringify(viewP1).includes("مكتبة"));
  assert.ok(!JSON.stringify(viewP0).includes("كتاب"));
  const remaining = room.game!.s.deadline - now();
  room.command(ids[0], { type: "pause" });
  assert.equal(room.paused, true);
  assert.equal(room.game!.s.deadline, null);
  const startedBefore = room.game!.s.startedAt;
  move(30_000);
  assert.throws(() => guess(ids[0], "سيارة"));
  room.command(ids[0], { type: "resume" });
  assert.equal(room.paused, false);
  assert.equal(room.game!.s.deadline, now() + remaining);
  assert.equal(room.game!.s.startedAt, startedBefore + 30_000);
  assert.ok(room.view(ids[0]).game.yourCooldownRemainingMs > 0);
  assert.throws(() => guess(ids[0], "سيارة"));
  room.command(ids[0], { type: "cancel", confirm: true });
  assert.deepEqual(
    ids.map((id) => store.points(id)),
    [0, 0],
  );
  store.close();
});

test("Room prevents immediate secret repetition across rounds, awards exactly once and cancellation awards zero", () => {
  const { room, store, ids, start, guess, act } = connectRoom(3);
  start();
  const firstSecret = room.game!.s.secretWord;
  const roundId = room.game!.s.roundId;
  guess(ids[0], firstSecret);
  assert.equal(room.game!.s.phase, "qResults");
  assert.equal(store.points(ids[0]), 0, "reward is not committed before host confirmation");
  assert.throws(() =>
    room.command(ids[1], {
      type: "finish",
      matchId: room.match!.id,
      key: room.key(),
    }),
  );
  act(ids[0], { type: "finish" });
  assert.equal(room.match, null);
  assert.equal(store.points(ids[0]), 1);
  assert.equal(store.points(ids[1]), 0);
  assert.equal(room.lastResult.winners[0], ids[0]);
  assert.throws(() => room.command(ids[0], { type: "finish", key: room.key() }));
  assert.equal(store.points(ids[0]), 1);

  room.now = () => 1_000_500;
  start();
  const secondSecret = room.game!.s.secretWord;
  assert.notEqual(secondSecret, firstSecret);
  assert.notEqual(room.game!.s.roundId, roundId);
  assert.equal(room.used["qarrabet:secret"].length, 2);
  guess(ids[1], secondSecret);
  assert.equal(room.game!.s.phase, "qResults");
  room.command(ids[0], { type: "cancel", confirm: true });
  assert.equal(room.match, null);
  assert.equal(room.lastResult.cancelled, true);
  assert.equal(store.points(ids[1]), 0);
  assert.equal(store.points(ids[0]), 1, "previous committed round is preserved");
  assert.equal(store.history()[0].status, "cancelled");
  assert.equal(store.history()[1].status, "completed");
  store.close();
});

test("Room no-guess timeout, recovery restore and host failover preserve Qarrabet privacy and rewards", () => {
  const { room, store, ids, credentials, start, guess, now, move } = connectRoom(3);
  assert.throws(() => start({ qarrabetMode: "teams", qarrabetTeams: 2 }));
  assert.equal(room.match, null);
  start();
  move(ROUND_DURATION_MS);
  room.tick();
  assert.equal(room.game!.s.phase, "qResults");
  assert.equal(room.game!.view(ids[0]).result.winner.kind, "none");
  room.command(ids[0], {
    type: "finish",
    matchId: room.match!.id,
    key: room.key(),
  });
  assert.equal(room.match, null);
  assert.ok(ids.every((id) => store.points(id) === 0));

  // Recovery: a restored snapshot is paused, preserves secret privacy, and
  // resumes with remaining time and cooldown after credentials reconnect.
  start();
  const secret = room.game!.s.secretWord;
  guess(ids[0], "مكتبة");
  room.persist();
  const deadline = room.game!.s.deadline;
  const restored = new Room(store, "test-host", false);
  restored.now = () => now();
  assert.equal(restored.paused, true);
  assert.equal(restored.remaining, deadline - now());
  assert.equal(restored.game!.s.secretWord, secret);
  assert.ok(!JSON.stringify(restored.view(ids[1])).includes(secret));
  for (let i = 0; i < ids.length; i++)
    restored.join("restored-" + i, { credential: credentials[ids[i]] });
  assert.equal(restored.hostId, ids[0]);
  restored.command(ids[0], { type: "resume" });
  move(ROUND_DURATION_MS);
  restored.tick();
  assert.equal(restored.game!.s.phase, "qResults");
  assert.equal(restored.game!.view(ids[2]).result.secretWord, secret);
  restored.command(ids[0], {
    type: "finish",
    matchId: restored.match!.id,
    key: restored.key(),
  });
  assert.equal(restored.match, null);
  assert.equal(store.points(ids[0]), 1);
  room.dispose();
  store.close();
});

test("cloud host failover lets the temporary host finish Qarrabet and restores owner host on reconnect", () => {
  const { room, store, ids, credentials, start, guess, act } = connectRoom(3, true);
  start();
  const secret = room.game!.s.secretWord;
  const ownerId = ids[0];
  const p1 = ids[1];
  const p2 = ids[2];
  guess(p1, secret);
  assert.equal(room.game!.s.phase, "qResults");
  assert.equal(room.view(p1).game.canFinish, false);
  room.disconnect(ownerId, "s0", true);
  assert.equal(room.hostId, p1);
  assert.equal(room.view(p1).game.canFinish, true);
  act(p1, { type: "finish" });
  assert.equal(room.match, null);
  assert.equal(store.points(p1), 1);
  assert.equal(store.points(ownerId), 0);
  assert.equal(store.points(p2), 0);
  room.join("owner-back", { credential: credentials[ownerId] });
  assert.equal(room.hostId, ownerId);
  assert.equal(room.view(ownerId).hostId, ownerId);
  room.dispose();
  store.close();
});
