import { test } from "node:test";
import assert from "node:assert/strict";
import { makeGame } from "../server/games/index.ts";
import { defaultSettings, type GameId } from "../shared/catalog.ts";
import type { Game } from "../server/games/base.ts";
import { laughBank } from "../server/banks.ts";
import { Store } from "../server/store.ts";
import { Room } from "../server/room.ts";

const VOTE_MS = 20_000;
const RESULT_MS = 4_500;

function fixture(n = 3, settings: any = {}) {
  let now = 100_000;
  let result: any = null;
  let finishCalls = 0;
  const participants = Array.from({ length: n }, (_, i) => "p" + i);
  const c = {
    participants,
    judge: null,
    host: () => participants[0],
    settings: { ...defaultSettings, rounds: 2, seconds: 30, ...settings },
    now: () => now,
    pick: <T>(_key: string, items: T[]) => items[0],
    pickWeighted: <T>(_key: string, groups: { weight: number; items: T[] }[]) =>
      groups.find((g) => g.items.length)?.items[0] as T,
    finish: (winners: string[], scores: any) => {
      finishCalls++;
      result = { winners, scores };
    },
    connected: () => true,
  };
  const g = makeGame("laugh" as GameId, c as any) as Game;
  g.start();
  return {
    g,
    c,
    participants,
    advance: (ms: number) => {
      now += ms;
      return g.tick();
    },
    now: () => now,
    result: () => result,
    finishCalls: () => finishCalls,
  };
}

function submit(f: ReturnType<typeof fixture>, texts: string[]) {
  f.participants.forEach((p, i) => {
    if (texts[i] !== undefined)
      f.g.action(p, { type: "answer", text: texts[i] });
  });
}

function eligibleOf(f: ReturnType<typeof fixture>) {
  return (f.g as any).eligibleVoters(f.g.s.matchup) as string[];
}
function answerOf(f: ReturnType<typeof fixture>, id: string) {
  return f.g.s.answers.find((a: any) => a.id === id);
}

test("laugh writes anonymous answers with validation, privacy, and starts voting when all submit", () => {
  assert.ok(laughBank.length >= 250);
  const f = fixture(3);
  const { g } = f;
  assert.equal(g.s.phase, "laughWrite");
  assert.equal(g.s.round, 1);
  assert.equal(g.s.rounds, 2);
  assert.equal(g.s.q.prompt, laughBank[0].prompt);
  assert.equal(g.s.deadline, f.now() + 30_000);
  const initial = g.view("p0");
  assert.equal(initial.submitted, false);
  assert.equal(initial.received, 0);
  assert.equal(initial.total, 3);
  assert.equal("submissions" in initial, false);
  assert.equal("answers" in initial, false);
  assert.equal(initial.prompt, laughBank[0].prompt);
  assert.throws(() => g.action("p0", { type: "answer", text: "   " }));
  assert.throws(() => g.action("nobody", { type: "answer", text: "مرحبا" }));
  g.action("p0", { type: "answer", text: "جواب مضحك" });
  assert.equal(g.view("p0").submitted, true);
  assert.equal(g.view("p1").received, 1);
  assert.equal(
    JSON.stringify(g.view("p1")).includes("جواب مضحك"),
    false,
  );
  assert.doesNotThrow(() => g.view(null));
  assert.equal(JSON.stringify(g.view(null)).includes("جواب مضحك"), false);
  assert.throws(() => g.action("p0", { type: "answer", text: "جواب تاني" }));
  assert.throws(() => g.action("p1", { type: "answer", text: "جواب مضحك!" }));
  g.action("p1", { type: "answer", text: "جواب تاني مختلف" });
  assert.equal(g.s.phase, "laughWrite");
  g.action("p2", { type: "answer", text: "جواب تالت مختلف" });
  assert.equal(g.s.phase, "laughVote");
  assert.equal(g.s.answers.length, 3);
  assert.deepEqual(
    g.s.answers.map((a: any) => a.author).sort(),
    ["p0", "p1", "p2"],
  );
  const matchup = g.view("p0").matchup;
  assert.ok(matchup.a.text && matchup.b.text);
  const allTexts = g.s.answers.map((a: any) => a.text);
  assert.equal(allTexts.includes(matchup.a.text), true);
  assert.equal(allTexts.includes(matchup.b.text), true);
  const viewJson = JSON.stringify(g.view("p0"));
  assert.equal(viewJson.includes('"author"'), false);
  assert.equal(viewJson.includes('"submissions"'), false);
  const outside = allTexts.find(
    (t: string) => t !== matchup.a.text && t !== matchup.b.text,
  )!;
  assert.equal(viewJson.includes(outside), false);
});

test("laugh head-to-head voting excludes authors, hides authors until reveal, advances bracket and scores champion", () => {
  const f = fixture(3, { rounds: 1, seconds: 30 });
  const texts = ["الأسد بيقول مي", "القطار راح عالسوق", "البطريق لبس بدلة"];
  submit(f, texts);
  const { g } = f;
  assert.equal(g.s.phase, "laughVote");
  assert.equal(g.s.pairings.length, 2);
  assert.equal(g.s.pairings.filter((p: string[]) => p.length === 2).length, 1);
  assert.equal(g.s.pairings.filter((p: string[]) => p.length === 1).length, 1);
  const m = g.s.matchup;
  const authorA = answerOf(f, m.a).author;
  const authorB = answerOf(f, m.b).author;
  const voter = f.participants.find(
    (p) => p !== authorA && p !== authorB,
  )!;
  assert.deepEqual((g as any).eligibleVoters(m), [voter]);
  assert.equal(g.view(voter).canVote, true);
  assert.equal(g.view(authorA).canVote, false);
  assert.equal(g.view(authorB).canVote, false);
  assert.equal(g.view(null).canVote, false);
  assert.equal("deadline" in g.view(voter), true);
  assert.equal(g.s.deadline, f.now() + VOTE_MS);
  assert.throws(() => g.action(authorA, { type: "vote", target: m.a }));
  assert.throws(() => g.action(authorB, { type: "vote", target: m.b }));
  assert.throws(() => g.action(voter, { type: "vote", target: "zzz" }));
  assert.throws(() => g.action(voter, { type: "guess", target: m.a }));
  g.action(voter, { type: "vote", target: m.a });
  assert.equal(g.s.phase, "laughVoteResult");
  assert.equal(g.s.deadline, f.now() + RESULT_MS);
  const result = g.s.matchupResult;
  assert.equal(result.winner, m.a);
  assert.equal(result.counts[m.a], 1);
  assert.equal(result.counts[m.b], 0);
  assert.equal(result.tie, false);
  assert.equal(result.votesCast, 1);
  assert.equal(result.eligible, 1);
  assert.equal(g.view(voter).result.winnerText, answerOf(f, m.a).text);
  const resultJson = JSON.stringify(g.view(voter));
  assert.equal(resultJson.includes('"author"'), false);
  const bye = g.s.answers.find((a: any) => a.id !== m.a && a.id !== m.b);
  assert.equal(resultJson.includes(bye.text), false);
  const nonHost = f.participants.find((p) => p !== "p0")!;
  assert.throws(() => g.action(nonHost, { type: "next" }));
  g.action("p0", { type: "next" });
  // Bye winner advanced and now faces the previous winner in the final.
  assert.equal(g.s.phase, "laughVote");
  assert.equal(g.view("p0").matchTotal, 1);
  const final = g.s.matchup;
  assert.equal(final.a === m.a || final.b === m.a, true);
  const finalVoter = eligibleOf(f)[0];
  assert.equal(finalVoter, authorB);
  g.action(finalVoter, { type: "vote", target: final.a });
  assert.equal(g.s.phase, "laughVoteResult");
  g.action("p0", { type: "next" });
  assert.equal(g.s.phase, "laughRoundReveal");
  assert.equal(g.s.champion.id, final.a);
  assert.equal(g.s.roundPoints, 1);
  assert.equal(g.s.scores[answerOf(f, final.a).author], 1);
  const reveal = g.view("p0");
  assert.equal(reveal.champion.author, answerOf(f, final.a).author);
  assert.equal(reveal.answers.length, 3);
  assert.equal(reveal.answers.every((a: any) => typeof a.author === "string"), true);
  assert.equal("deadline" in reveal, false);
  assert.throws(() => g.action("p1", { type: "next" }));
  g.action("p0", { type: "next" });
  assert.equal(f.result().winners.length, 1);
  assert.equal(f.result().winners[0], answerOf(f, final.a).author);
  assert.equal(f.result().scores[answerOf(f, final.a).author], 1);
  assert.equal(f.finishCalls(), 1);
});

test("laugh handles write timeout zero/one answer, vote timeout tie-break, auto-advance and score tie", () => {
  // No answers -> round reveal with no champion -> final score tie -> host decides.
  const empty = fixture(3, { rounds: 1, seconds: 15 });
  empty.advance(15_000);
  assert.equal(empty.g.s.phase, "laughRoundReveal");
  assert.equal(empty.g.s.champion, null);
  assert.equal(empty.g.s.roundPoints, 0);
  assert.deepEqual(empty.g.view("p0").answers, []);
  empty.g.action("p0", { type: "next" });
  assert.equal(empty.g.s.phase, "tie");
  assert.deepEqual(empty.g.s.tied, ["p0", "p1", "p2"]);
  assert.throws(() => empty.g.action("p1", { type: "decide", target: "p2" }));
  empty.g.action("p0", { type: "decide", target: "p1" });
  assert.deepEqual(empty.result().winners, ["p1"]);
  assert.equal(empty.finishCalls(), 1);

  // One answer gets the point unopposed on timeout.
  const single = fixture(3, { rounds: 1, seconds: 15 });
  single.g.action("p1", { type: "answer", text: "جواب وحيد" });
  single.advance(15_000);
  assert.equal(single.g.s.phase, "laughRoundReveal");
  assert.equal(single.g.s.roundPoints, 1);
  assert.equal(single.g.s.champion.author, "p1");
  assert.equal(single.g.s.scores.p1, 1);
  assert.equal(single.g.view("p0").answers.length, 1);
  single.g.action("p0", { type: "next" });
  assert.deepEqual(single.result().winners, ["p1"]);
  assert.equal(single.result().scores.p1, 1);

  // All submit early -> vote times out with no votes -> tie-break random winner.
  const timeout = fixture(3, { rounds: 1, seconds: 20 });
  submit(timeout, ["جواب أ", "جواب ب", "جواب ج"]);
  assert.equal(timeout.g.s.phase, "laughVote");
  const firstMatch = timeout.g.s.matchup;
  timeout.advance(VOTE_MS - 1);
  assert.equal(timeout.g.s.phase, "laughVote");
  timeout.advance(1);
  assert.equal(timeout.g.s.phase, "laughVoteResult");
  const firstResult = timeout.g.s.matchupResult;
  assert.equal(firstResult.tie, true);
  assert.equal(firstResult.tieBreak, true);
  assert.equal(firstResult.votesCast, 0);
  assert.equal(firstResult.counts[firstMatch.a], 0);
  assert.equal(firstResult.counts[firstMatch.b], 0);
  assert.equal(
    firstResult.winner === firstMatch.a || firstResult.winner === firstMatch.b,
    true,
  );
  timeout.advance(RESULT_MS - 1);
  assert.equal(timeout.g.s.phase, "laughVoteResult");
  timeout.advance(1);
  // Final vote auto-starts after the bye processes.
  assert.equal(timeout.g.s.phase, "laughVote");
  timeout.advance(VOTE_MS);
  assert.equal(timeout.g.s.phase, "laughVoteResult");
  timeout.g.action("p0", { type: "next" });
  assert.equal(timeout.g.s.phase, "laughRoundReveal");
  assert.ok(timeout.g.s.champion);
  assert.equal(timeout.g.s.scores[timeout.g.s.champion.author], 1);
});

test("laugh 4-player bracket waits for all voters, records ties and progresses multiple matchups", () => {
  const f = fixture(4, { rounds: 2, seconds: 30 });
  submit(f, ["جواب ١", "جواب ٢", "جواب ٣", "جواب ٤"]);
  assert.equal(f.g.s.phase, "laughVote");
  const m = f.g.s.matchup;
  const eligible = eligibleOf(f);
  assert.equal(eligible.length, 2);
  const [v1, v2] = eligible;
  assert.equal(f.g.view(v1).canVote, true);
  f.g.action(v1, { type: "vote", target: m.a });
  assert.equal(f.g.s.phase, "laughVote");
  assert.equal(f.g.view(v1).voted, true);
  assert.equal(f.g.view(v1).canVote, false);
  assert.throws(() => f.g.action(v1, { type: "vote", target: m.b }));
  f.g.action(v2, { type: "vote", target: m.b });
  assert.equal(f.g.s.phase, "laughVoteResult");
  assert.equal(f.g.s.matchupResult.tie, true);
  assert.equal(f.g.s.matchupResult.counts[m.a], 1);
  assert.equal(f.g.s.matchupResult.counts[m.b], 1);
  f.g.action("p0", { type: "next" });
  assert.equal(f.g.s.phase, "laughVote");
  const second = f.g.s.matchup;
  assert.equal(second.a === m.a || second.a === m.b || second.a === f.g.s.answers[2].id || second.a === f.g.s.answers[3].id, true);
  const voters = eligibleOf(f);
  assert.equal(voters.length, 2);
  f.g.action(voters[0], { type: "vote", target: second.a });
  f.g.action(voters[1], { type: "vote", target: second.a });
  assert.equal(f.g.s.phase, "laughVoteResult");
  assert.equal(f.g.s.matchupResult.winner, second.a);
  f.g.action("p0", { type: "next" });
  assert.equal(f.g.s.phase, "laughVote");
  assert.equal(f.g.view("p0").matchTotal, 1);
  const final = f.g.s.matchup;
  const fVoters = eligibleOf(f);
  assert.equal(fVoters.length, 2);
  f.g.action(fVoters[0], { type: "vote", target: final.a });
  f.g.action(fVoters[1], { type: "vote", target: final.a });
  f.g.action("p0", { type: "next" });
  assert.equal(f.g.s.phase, "laughRoundReveal");
  assert.equal(f.g.s.scores[f.g.s.answers.find((a: any) => a.id === final.a).author], 1);
  f.g.action("p0", { type: "next" });
  assert.equal(f.g.s.phase, "laughWrite");
  assert.equal(f.g.s.round, 2);
  assert.notEqual(f.g.s.q.id, laughBank[0].id);
});

test("laugh settings, Room anonymity, pause/recovery, stale votes and final Room result", () => {
  assert.throws(() => fixture(2));
  assert.throws(() => fixture(3, { rounds: 0 }));
  assert.throws(() => fixture(3, { rounds: 21 }));
  assert.throws(() => fixture(3, { seconds: 9 }));
  assert.throws(() => fixture(3, { seconds: 121 }));

  const store = new Store(":memory:");
  try {
    const room = new Room(store, "laugh-host");
    const host = room.join("s1", { name: "Host", hostCode: "laugh-host" });
    const ps = [host];
    for (let i = 0; i < 3; i++)
      ps.push(room.join("s" + (i + 2), { name: "P" + i }));
    assert.throws(() =>
      room.command(host.id, {
        type: "start",
        game: "laugh",
        participants: ps.map((p) => p.id),
        judge: null,
        settings: { ...defaultSettings, rounds: 0, seconds: 30 },
      }),
    );
    room.command(host.id, {
      type: "start",
      game: "laugh",
      participants: ps.map((p) => p.id),
      judge: null,
      settings: { ...defaultSettings, rounds: 1, seconds: 30 },
    });
    assert.equal(room.game!.s.phase, "laughWrite");
    const first = ps[0];
    room.command(first.id, {
      matchId: room.match!.id,
      key: room.key(),
      type: "answer",
      text: "جواب الأول السري",
    });
    assert.equal(
      JSON.stringify(room.view(ps[1].id)).includes("جواب الأول السري"),
      false,
    );
    room.pause("test");
    room.persist();
    const restored = new Room(store, "laugh-host");
    assert.equal(restored.paused, true);
    assert.equal(
      JSON.stringify(restored.view(ps[1].id)).includes("جواب الأول السري"),
      false,
    );
    restored.resume();
    for (let i = 1; i < 4; i++) {
      restored.command(ps[i].id, {
        matchId: restored.match!.id,
        key: restored.key(),
        type: "answer",
        text: "جواب " + i + " السري",
      });
    }
    assert.equal(restored.game!.s.phase, "laughVote");
    assert.equal(
      JSON.stringify(restored.view(ps[0].id)).includes('"author"'),
      false,
    );
    const m = restored.game!.s.matchup;
    const eligible = (restored.game as any).eligibleVoters(m) as string[];
    assert.equal(eligible.length, 2);
    assert.throws(() =>
      restored.command(eligible[0], {
        matchId: restored.match!.id,
        key: "stale",
        type: "vote",
        target: m.a,
      }),
    );
    // Clear through first matchup, then vote out the rest until round reveal.
    let guard = 0;
    while (restored.game!.s.phase === "laughVote" && guard++ < 20) {
      const match = restored.game!.s.matchup;
      const voters = (restored.game as any).eligibleVoters(match) as string[];
      for (const voter of voters) {
        restored.command(voter, {
          matchId: restored.match!.id,
          key: restored.key(),
          type: "vote",
          target: match.a,
        });
      }
    }
    assert.equal(restored.game!.s.phase, "laughVoteResult");
    restored.command(host.id, {
      matchId: restored.match!.id,
      key: restored.key(),
      type: "next",
    });
    // Might be another vote round; finish all vote/voteResult cycles via host next.
    guard = 0;
    while (
      restored.game &&
      restored.game.s.phase !== "laughRoundReveal" &&
      guard++ < 20
    ) {
      if (restored.game.s.phase === "laughVote") {
        const match = restored.game.s.matchup;
        const voters = (restored.game as any).eligibleVoters(match) as string[];
        for (const voter of voters) {
          restored.command(voter, {
            matchId: restored.match!.id,
            key: restored.key(),
            type: "vote",
            target: match.a,
          });
        }
      } else if (restored.game.s.phase === "laughVoteResult") {
        restored.command(host.id, {
          matchId: restored.match!.id,
          key: restored.key(),
          type: "next",
        });
      } else {
        break;
      }
    }
    assert.equal(restored.game!.s.phase, "laughRoundReveal");
    const championAuthor = restored.game!.s.champion.author;
    restored.command(host.id, {
      matchId: restored.match!.id,
      key: restored.key(),
      type: "next",
    });
    assert.equal(restored.match, null);
    assert.deepEqual(restored.lastResult.winners, [championAuthor]);
    assert.equal(restored.lastResult.scores[championAuthor], 1);
  } finally {
    store.close();
  }
});
