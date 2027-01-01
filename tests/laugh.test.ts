import { test } from "node:test";
import assert from "node:assert/strict";
import { makeGame } from "../server/games/index.ts";
import { defaultSettings, type GameId } from "../shared/catalog.ts";
import type { Game } from "../server/games/base.ts";
import { laughBank } from "../server/banks.ts";
import { Store } from "../server/store.ts";
import { Room } from "../server/room.ts";

const RESULT_MS = 4_500;
const VOTE_REWARD = 1;
const WIN_REWARD = 2;

function fixture(
  n = 4,
  settings: any = {},
  connected: Record<string, boolean> = {},
) {
  let now = 100_000;
  let result: any = null;
  let finishCalls = 0;
  const participants = Array.from({ length: n }, (_, i) => "p" + i);
  const c = {
    participants,
    judge: null,
    host: () => participants[0],
    settings: { ...defaultSettings, rounds: 1, seconds: 30, ...settings },
    now: () => now,
    pick: <T>(_key: string, items: T[]) => items[0],
    pickWeighted: <T>(_key: string, groups: { weight: number; items: T[] }[]) =>
      groups.find((g) => g.items.length)?.items[0] as T,
    finish: (winners: string[], scores: any) => {
      finishCalls++;
      result = { winners, scores };
    },
    connected: (id: string) => connected[id] !== false,
  };
  const g = makeGame("laugh" as GameId, c as any) as Game;
  g.start();
  return {
    g,
    c,
    participants,
    connected,
    advance: (ms: number) => {
      now += ms;
      return g.tick();
    },
    move: (ms: number) => {
      now += ms;
    },
    now: () => now,
    result: () => result,
    finishCalls: () => finishCalls,
    setConnected: (id: string, value: boolean) => {
      connected[id] = value;
    },
  };
}

function submit(f: ReturnType<typeof fixture>, texts: string[]) {
  f.participants.forEach((p, i) => {
    if (texts[i] !== undefined)
      f.g.action(p, { type: "answer", text: texts[i] });
  });
}

function answerOf(f: ReturnType<typeof fixture>, id: string) {
  return f.g.s.answers.find((a: any) => a.id === id);
}

function eligibleOf(f: ReturnType<typeof fixture>) {
  return (f.g as any).eligibleVoters(f.g.s.matchup) as string[];
}

function connectedEligibleOf(f: ReturnType<typeof fixture>) {
  return eligibleOf(f).filter((p) => f.g.c.connected(p));
}

function vote(f: ReturnType<typeof fixture>, voter: string, target: string) {
  f.g.action(voter, {
    type: "vote",
    target,
    matchupId: f.g.s.matchupId,
  });
}

function voteAllForA(f: ReturnType<typeof fixture>) {
  const m = f.g.s.matchup;
  for (const voter of connectedEligibleOf(f)) {
    if (f.g.s.phase === "laughVote" || f.g.s.phase === "laughVoteRunoff")
      vote(f, voter, m.a);
  }
}

function finishTournament(f: ReturnType<typeof fixture>) {
  let guard = 0;
  while (f.g.s.phase !== "laughRoundReveal" && guard++ < 40) {
    if (
      f.g.s.phase === "laughVote" ||
      f.g.s.phase === "laughVoteRunoff"
    ) {
      voteAllForA(f);
      if (
        f.g.s.phase === "laughVote" ||
        f.g.s.phase === "laughVoteRunoff"
      ) {
        // Zero connected eligible voters can exist only with disconnects.
        f.advance(f.g.s.voteSeconds * 1000);
      }
    } else if (f.g.s.phase === "laughVoteResult") {
      f.g.action("p0", { type: "next" });
    } else {
      throw new Error("unexpected phase " + f.g.s.phase);
    }
  }
  assert.equal(f.g.s.phase, "laughRoundReveal");
}

test("laugh writes anonymous answers, validates settings/privacy, and uses configurable vote duration", () => {
  assert.ok(laughBank.length >= 250);
  assert.equal(defaultSettings.laughVoteSeconds, 20);
  const f = fixture(3, { rounds: 1, seconds: 30, laughVoteSeconds: 7 });
  const { g } = f;
  assert.equal(g.s.phase, "laughWrite");
  assert.equal(g.s.q.prompt, laughBank[0].prompt);
  assert.equal(g.s.deadline, f.now() + 30_000);
  const initial = g.view("p0");
  assert.equal(initial.submitted, false);
  assert.equal(initial.received, 0);
  assert.equal("submissions" in initial, false);
  assert.equal("answers" in initial, false);
  assert.throws(() => g.action("p0", { type: "answer", text: "   " }));
  assert.throws(() => g.action("nobody", { type: "answer", text: "مرحبا" }));
  g.action("p0", { type: "answer", text: "جواب مضحك" });
  assert.equal(g.view("p0").submitted, true);
  assert.equal(g.view("p1").received, 1);
  assert.equal(JSON.stringify(g.view("p1")).includes("جواب مضحك"), false);
  assert.equal(JSON.stringify(g.view(null)).includes("جواب مضحك"), false);
  assert.throws(() => g.action("p0", { type: "answer", text: "جواب تاني" }));
  assert.throws(() => g.action("p1", { type: "answer", text: "جواب مضحك!" }));
  g.action("p1", { type: "answer", text: "جواب تاني مختلف" });
  assert.equal(g.s.phase, "laughWrite");
  g.action("p2", { type: "answer", text: "جواب تالت مختلف" });
  assert.equal(g.s.phase, "laughVote");
  assert.equal(g.s.matchupId, 1);
  assert.equal(g.s.deadline, f.now() + 7_000);
  assert.equal(g.s.voteSeconds, 7);
  const voteView = g.view("p0");
  assert.deepEqual(voteView.rewards, { vote: 1, win: 2 });
  assert.equal("author" in voteView.matchup.a, false);
  assert.equal("author" in voteView.matchup.b, false);
  assert.equal("votes" in voteView, false);
  const allTexts = g.s.answers.map((a: any) => a.text);
  const matchupTexts = [voteView.matchup.a.text, voteView.matchup.b.text];
  const outside = allTexts.find((t: string) => !matchupTexts.includes(t));
  assert.equal(JSON.stringify(voteView).includes(outside), false);

  for (const bad of [
    { rounds: 0 },
    { rounds: 21 },
    { seconds: 9 },
    { seconds: 121 },
    { laughVoteSeconds: 4 },
    { laughVoteSeconds: 121 },
  ]) {
    assert.throws(() => fixture(3, bad));
  }
  assert.throws(() => fixture(2));
});

test("laugh rewards correct votes and matchup victories, and delays score updates to protect anonymity", () => {
  const f = fixture(4, { rounds: 1, seconds: 30, laughVoteSeconds: 20 });
  submit(f, ["جواب ١", "جواب ٢", "جواب ٣", "جواب ٤"]);
  const { g } = f;
  const pending: Record<string, number> = {};
  const add = (pid: string, n: number) => {
    pending[pid] = (pending[pid] || 0) + n;
  };
  // Round 1 matchup 1.
  let m = g.s.matchup;
  let eligible = eligibleOf(f);
  const authorWin1 = answerOf(f, m.a).author;
  assert.equal(eligible.length, 2);
  vote(f, eligible[0], m.a);
  assert.equal(g.s.phase, "laughVote");
  vote(f, eligible[1], m.a);
  assert.equal(g.s.phase, "laughVoteResult");
  assert.equal(g.s.matchupResult.winner, m.a);
  assert.deepEqual(g.s.matchupResult.counts, { [m.a]: 2, [m.b]: 0 });
  assert.deepEqual(
    g.s.matchupResult.voteRewards.slice().sort(),
    eligible.slice().sort(),
  );
  assert.equal(g.s.matchupResult.voteRewardPoints, VOTE_REWARD);
  assert.equal(g.s.matchupResult.winRewardPoints, WIN_REWARD);
  assert.equal(g.s.matchupResult.votesCast, 2);
  assert.equal(g.s.matchupResult.eligible, 2);
  assert.equal(g.s.matchupResult.connectedEligible, 2);
  assert.equal(
    JSON.stringify(g.s.matchupResult).includes(authorWin1),
    false,
  );
  // Scores stay hidden until round reveal so the author is not leaked.
  assert.equal(g.s.scores[authorWin1], 0);
  add(authorWin1, WIN_REWARD);
  for (const v of eligible) add(v, VOTE_REWARD);
  const nextDeadline = f.now() + RESULT_MS;
  assert.equal(g.s.deadline, nextDeadline);
  g.action("p0", { type: "next" });
  // Matchup 2.
  m = g.s.matchup;
  eligible = eligibleOf(f);
  const authorWin2 = answerOf(f, m.a).author;
  assert.equal(eligible.length, 2);
  vote(f, eligible[0], m.a);
  vote(f, eligible[1], m.a);
  assert.equal(g.s.phase, "laughVoteResult");
  assert.equal(g.s.matchupResult.winner, m.a);
  assert.equal(g.s.scores[authorWin2], 0);
  add(authorWin2, WIN_REWARD);
  for (const v of eligible) add(v, VOTE_REWARD);
  g.action("p0", { type: "next" });
  // Final matchup.
  m = g.s.matchup;
  eligible = eligibleOf(f);
  const authorWin3 = answerOf(f, m.a).author;
  assert.equal(eligible.length, 2);
  vote(f, eligible[0], m.a);
  vote(f, eligible[1], m.a);
  assert.equal(g.s.phase, "laughVoteResult");
  add(authorWin3, WIN_REWARD);
  for (const v of eligible) add(v, VOTE_REWARD);
  g.action("p0", { type: "next" });
  assert.equal(g.s.phase, "laughRoundReveal");
  assert.equal(g.s.champion.id, m.a);
  assert.deepEqual(
    g.s.roundPoints,
    Object.fromEntries(
      f.participants.map((p) => [p, pending[p] || 0]),
    ),
  );
  for (const p of f.participants)
    assert.equal(g.s.scores[p], pending[p] || 0);
  assert.equal(
    Object.values<number>(g.s.scores).reduce((a, b) => a + b, 0),
    3 * (WIN_REWARD + 2 * VOTE_REWARD),
  );
  const reveal = g.view("p0");
  assert.equal(reveal.answers.length, 4);
  assert.equal(reveal.answers.every((a: any) => typeof a.author === "string"), true);
  assert.equal("deadline" in reveal, false);
  assert.throws(() => g.action("p1", { type: "next" }));
  g.action("p0", { type: "next" });
  if (g.s.phase === "tie") {
    const top = (g.s.tied as string[])[0];
    g.action("p0", { type: "decide", target: top });
  }
  assert.equal(f.finishCalls(), 1);
  assert.ok(f.result().scores[authorWin1] >= WIN_REWARD);
  assert.ok(f.result().scores[authorWin2] >= WIN_REWARD);
  assert.ok(f.result().scores[authorWin3] >= WIN_REWARD);
});

test("laugh distributes byes fairly without repeated byes and rewards byes like victories", () => {
  for (const n of [3, 4, 5, 6, 7]) {
    const f = fixture(n, { rounds: 1 });
    submit(
      f,
      Array.from({ length: n }, (_, i) => "جواب فريد رقم " + (i + 1)),
    );
    finishTournament(f);
    const byeAwards = f.g.s.byeAwards as {
      answerId: string;
      author: string;
      points: number;
    }[];
    const byeCounts = f.g.s.byeCounts as Record<string, number>;
    const expectedByes =
      n === 3 ? 1 : n === 4 ? 0 : n === 5 ? 2 : 1;
    assert.equal(byeAwards.length, expectedByes);
    const ids = byeAwards.map((b) => b.answerId);
    assert.equal(new Set(ids).size, ids.length, "no repeated bye answer");
    for (const id of ids) assert.equal(byeCounts[id], 1);
    assert.equal(
      Object.values(byeCounts).every((c) => c <= 1),
      true,
      `max one bye per answer for n=${n}`,
    );
    for (const award of byeAwards) {
      assert.equal(award.points, 2);
      assert.equal(f.g.s.roundPoints[award.author] >= 2, true);
    }
    assert.equal(f.g.s.phase, "laughRoundReveal");
    assert.equal(f.g.s.answers.length, n);
  }
});

test("laugh handles tied votes with a sudden-death runoff and zero votes with a fair no-points draw", () => {
  // Tie 1-1 -> runoff; first runoff vote decides; only runoff voter gets vote reward.
  const tied = fixture(4, { rounds: 1, laughVoteSeconds: 7 });
  submit(tied, ["جواب أ", "جواب ب", "جواب ج", "جواب د"]);
  const tg = tied.g;
  let m = tg.s.matchup;
  let eligible = eligibleOf(tied);
  assert.equal(eligible.length, 2);
  vote(tied, eligible[0], m.a);
  assert.equal(tg.s.phase, "laughVote");
  vote(tied, eligible[1], m.b);
  assert.equal(tg.s.phase, "laughVoteRunoff");
  assert.equal(tg.s.voteStage, "runoff");
  assert.deepEqual(tg.s.normalTie, { [m.a]: 1, [m.b]: 1 });
  assert.equal(tg.s.deadline, tied.now() + 7_000);
  const runoffView = tg.view(eligible[0]);
  assert.equal(runoffView.voted, false);
  assert.equal(runoffView.canVote, true);
  assert.equal(runoffView.votesReceived, 0);
  assert.equal(runoffView.normalTie[m.a], 1);
  assert.equal(Object.keys(tg.s.pendingPoints || {}).length, 0);
  vote(tied, eligible[0], m.b);
  assert.equal(tg.s.phase, "laughVoteResult");
  const result = tg.s.matchupResult;
  assert.equal(result.winner, m.b);
  assert.equal(result.runoff, true);
  assert.equal(result.tie, false);
  assert.equal(result.noVote, false);
  assert.deepEqual(result.counts, { [m.a]: 0, [m.b]: 1 });
  assert.deepEqual(result.normalTie, { [m.a]: 1, [m.b]: 1 });
  assert.deepEqual(result.voteRewards, [eligible[0]]);
  assert.equal(result.votesCast, 1);
  assert.equal(result.winRewardPoints, WIN_REWARD);
  const authorB = answerOf(tied, m.b).author;
  assert.equal(
    tg.s.pendingPoints[authorB],
    WIN_REWARD,
  );
  assert.equal(tg.s.pendingPoints[eligible[0]], VOTE_REWARD);
  assert.equal(tg.s.pendingPoints[eligible[1]] || 0, 0);

  // Zero votes through normal timeout -> runoff with zero votes -> random
  // advancement without any reward.
  const zero = fixture(4, { rounds: 1, laughVoteSeconds: 7 });
  submit(zero, ["جواب ١", "جواب ٢", "جواب ٣", "جواب ٤"]);
  const zg = zero.g;
  m = zg.s.matchup;
  zero.advance(7_000);
  assert.equal(zg.s.phase, "laughVoteRunoff");
  assert.deepEqual(zg.s.normalTie, { [m.a]: 0, [m.b]: 0 });
  assert.equal(zg.s.deadline, zero.now() + 7_000);
  zero.advance(7_000);
  assert.equal(zg.s.phase, "laughVoteResult");
  const noVote = zg.s.matchupResult;
  assert.equal(noVote.noVote, true);
  assert.equal(noVote.tie, true);
  assert.equal(noVote.tieBreak, true);
  assert.equal(noVote.runoff, true);
  assert.deepEqual(noVote.counts, { [m.a]: 0, [m.b]: 0 });
  assert.equal(noVote.votesCast, 0);
  assert.deepEqual(noVote.voteRewards, []);
  assert.equal(noVote.winRewardPoints, 0);
  assert.equal(noVote.winner === m.a || noVote.winner === m.b, true);
  assert.deepEqual(zg.s.pendingPoints, {});
  zg.action("p0", { type: "next" });
  assert.equal(zg.s.phase, "laughVote");
});

test("laugh resolves early when disconnected voters abstain and tick catches voter disconnects", () => {
  // One of two eligible voters is disconnected before voting: the connected
  // vote resolves without waiting for the timeout.
  const f = fixture(4, { rounds: 1, laughVoteSeconds: 20 }, {});
  submit(f, ["جواب أ", "جواب ب", "جواب ج", "جواب د"]);
  const { g } = f;
  const m = g.s.matchup;
  const eligible = eligibleOf(f);
  f.setConnected(eligible[0], false);
  assert.equal(g.view(eligible[0]).canVote, false);
  assert.equal(g.view(eligible[1]).canVote, true);
  assert.equal(g.view("p0").connectedEligible, 1);
  assert.equal(g.view("p0").eligibleTotal, 2);
  vote(f, eligible[1], m.a);
  assert.equal(g.s.phase, "laughVoteResult");
  assert.equal(g.s.matchupResult.winner, m.a);
  assert.deepEqual(g.s.matchupResult.voteRewards, [eligible[1]]);
  assert.equal(g.s.matchupResult.votesCast, 1);
  assert.equal(
    g.s.pendingPoints[answerOf(f, m.a).author],
    WIN_REWARD,
  );
  assert.equal(g.s.pendingPoints[eligible[1]], VOTE_REWARD);

  // One voter votes while both are connected; the other disconnects; tick
  // resolves early using the connected set.
  const g2 = fixture(4, { rounds: 1, laughVoteSeconds: 20 }, {});
  submit(g2, ["جواب أ", "جواب ب", "جواب ج", "جواب د"]);
  const m2 = g2.g.s.matchup;
  const el2 = eligibleOf(g2);
  vote(g2, el2[0], m2.a);
  assert.equal(g2.g.s.phase, "laughVote");
  g2.setConnected(el2[1], false);
  assert.equal(g2.advance(0), true);
  assert.equal(g2.g.s.phase, "laughVoteResult");
  assert.equal(g2.g.s.matchupResult.winner, m2.a);
  assert.equal(g2.g.s.matchupResult.voteRewards.length, 1);

  // If all eligible voters are disconnected, no one can vote: normal timeout
  // starts runoff and runoff timeout resolves with no points.
  const g3 = fixture(4, { rounds: 1, laughVoteSeconds: 7 }, {});
  submit(g3, ["جواب أ", "جواب ب", "جواب ج", "جواب د"]);
  const m3 = g3.g.s.matchup;
  for (const voter of eligibleOf(g3)) g3.setConnected(voter, false);
  assert.equal(g3.g.view("p0").connectedEligible, 0);
  assert.throws(() =>
    g3.g.action(eligibleOf(g3)[0], { type: "vote", target: m3.a }),
  );
  g3.advance(7_000);
  assert.equal(g3.g.s.phase, "laughVoteRunoff");
  g3.advance(7_000);
  assert.equal(g3.g.s.phase, "laughVoteResult");
  assert.equal(g3.g.s.matchupResult.noVote, true);
  assert.deepEqual(g3.g.s.pendingPoints, {});
});

test("laugh enforces deadlines inside actions, rejects stale commands across matchups and Room recovers/scores once", () => {
  // Write deadline arriving inside an action starts the tournament and rejects.
  const expiredWrite = fixture(4, { rounds: 1, seconds: 15 });
  expiredWrite.move(15_000);
  assert.throws(() =>
    expiredWrite.g.action("p0", { type: "answer", text: "متأخر" }),
  );
  assert.equal(expiredWrite.g.s.phase, "laughRoundReveal");

  // Vote deadline arriving inside an action resolves the vote and rejects.
  const expiredVote = fixture(4, { rounds: 1, laughVoteSeconds: 7 });
  submit(expiredVote, ["جواب أ", "جواب ب", "جواب ج", "جواب د"]);
  const evm = expiredVote.g.s.matchup;
  const evEligible = eligibleOf(expiredVote);
  vote(expiredVote, evEligible[0], evm.a);
  expiredVote.move(7_000);
  assert.throws(() =>
    vote(expiredVote, evEligible[1], evm.a),
  );
  assert.equal(expiredVote.g.s.phase, "laughVoteResult");
  assert.equal(expiredVote.g.s.matchupResult.winner, evm.a);

  // Stale commands via wrong matchupId and via stale Room key.
  const direct = fixture(4, { rounds: 1 });
  submit(direct, ["جواب أ", "جواب ب", "جواب ج", "جواب د"]);
  const dm1 = direct.g.s.matchup;
  const dEl = eligibleOf(direct);
  const oldMatchupId = direct.g.s.matchupId;
  vote(direct, dEl[0], dm1.a);
  vote(direct, dEl[1], dm1.a);
  direct.g.action("p0", { type: "next" });
  const dm2 = direct.g.s.matchup;
  const newEligible = eligibleOf(direct);
  assert.throws(() =>
    direct.g.action(newEligible[0], {
      type: "vote",
      target: dm2.a,
      matchupId: oldMatchupId,
    }),
  );
  assert.throws(() =>
    direct.g.action(newEligible[0], {
      type: "vote",
      target: "a999",
      matchupId: direct.g.s.matchupId,
    }),
  );
  // The current stage works.
  vote(direct, newEligible[0], dm2.a);

  const store = new Store(":memory:");
  try {
    const room = new Room(store, "laugh-host");
    const hostJoin = room.join("s1", {
      name: "Host",
      hostCode: "laugh-host",
    });
    const joins = [hostJoin];
    for (let i = 0; i < 2; i++)
      joins.push(room.join("s" + (i + 2), { name: "P" + i }));
    const ps = joins;
    const host = hostJoin;
    assert.throws(() =>
      room.command(host.id, {
        type: "start",
        game: "laugh",
        participants: ps.map((p) => p.id),
        judge: null,
        settings: {
          ...defaultSettings,
          rounds: 1,
          seconds: 30,
          laughVoteSeconds: 4,
        },
      }),
    );
    room.command(host.id, {
      type: "start",
      game: "laugh",
      participants: ps.map((p) => p.id),
      judge: null,
      settings: {
        ...defaultSettings,
        rounds: 1,
        seconds: 30,
        laughVoteSeconds: 7,
      },
    });
    assert.equal(room.game!.s.phase, "laughWrite");
    room.pause("test");
    room.persist();
    const restored = new Room(store, "laugh-host");
    assert.equal(restored.paused, true);
    for (let i = 0; i < joins.length; i++) {
      restored.join("r" + i, { credential: joins[i].credential });
    }
    assert.equal(restored.resume(), undefined);
    for (let i = 0; i < 3; i++) {
      restored.command(ps[i].id, {
        matchId: restored.match!.id,
        key: restored.key(),
        type: "answer",
        text: "جواب " + i,
      });
    }
    assert.equal(restored.game!.s.phase, "laughVote");
    const g = restored.game!;
    const m1 = g.s.matchup;
    const byeAuthor = g.s.byeAwards[0].author as string;
    const firstEligible = (g as any)
      .eligibleVoters(m1)
      .filter((p: string) => g.c.connected(p));
    assert.deepEqual(firstEligible, [byeAuthor]);
    const oldKey = restored.key();
    const oldMatchupId = g.s.matchupId;
    restored.command(firstEligible[0], {
      matchId: restored.match!.id,
      key: oldKey,
      type: "vote",
      target: m1.a,
      matchupId: oldMatchupId,
    });
    assert.equal(g.s.phase, "laughVoteResult");
    const matchWinnerAuthor = g.s.answers.find(
      (a: any) => a.id === m1.a,
    ).author as string;
    restored.command(host.id, {
      matchId: restored.match!.id,
      key: restored.key(),
      type: "next",
    });
    // Final matchup: stale key and stale matchupId are rejected.
    assert.equal(g.s.phase, "laughVote");
    const final = g.s.matchup;
    const finalEligible = (g as any)
      .eligibleVoters(final)
      .filter((p: string) => g.c.connected(p));
    const byeOption =
      g.s.answers.find((a: any) => a.id === final.a).author === byeAuthor
        ? final.a
        : final.b;
    assert.throws(() =>
      restored.command(finalEligible[0], {
        matchId: restored.match!.id,
        key: oldKey,
        type: "vote",
        target: byeOption,
        matchupId: g.s.matchupId,
      }),
    );
    assert.throws(() =>
      restored.command(finalEligible[0], {
        matchId: restored.match!.id,
        key: restored.key(),
        type: "vote",
        target: byeOption,
        matchupId: oldMatchupId,
      }),
    );
    restored.command(finalEligible[0], {
      matchId: restored.match!.id,
      key: restored.key(),
      type: "vote",
      target: byeOption,
      matchupId: g.s.matchupId,
    });
    assert.equal(g.s.phase, "laughVoteResult");
    restored.command(host.id, {
      matchId: restored.match!.id,
      key: restored.key(),
      type: "next",
    });
    assert.equal(g.s.phase, "laughRoundReveal");
    assert.equal(g.s.champion.author, byeAuthor);
    const expectedScores = g.s.scores;
    assert.equal(expectedScores[byeAuthor], 5);
    assert.equal(expectedScores[matchWinnerAuthor], 2);
    const thirdAuthor = ps
      .map((p) => p.id)
      .find(
        (pid) => pid !== byeAuthor && pid !== matchWinnerAuthor,
      )!;
    assert.equal(expectedScores[thirdAuthor], 1);
    restored.command(host.id, {
      matchId: restored.match!.id,
      key: restored.key(),
      type: "next",
    });
    assert.equal(restored.match, null);
    assert.deepEqual(restored.lastResult.winners, [byeAuthor]);
    assert.equal(restored.lastResult.scores[byeAuthor], 5);
  } finally {
    store.close();
  }
});
