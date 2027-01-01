import { test } from "node:test";
import assert from "node:assert/strict";
import { makeGame } from "../server/games/index.ts";
import { defaultSettings, type GameId } from "../shared/catalog.ts";
import type { Game } from "../server/games/base.ts";
import { courtBank } from "../server/banks.ts";
import { Store } from "../server/store.ts";
import { Room } from "../server/room.ts";

const VOTE_MS = 25_000;

function fixture(n = 5, settings: any = {}) {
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
  const g = makeGame("court" as GameId, c as any) as Game;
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

test("court starts with rotating roles, public case evidence and private vote state", () => {
  assert.ok(courtBank.length >= 150);
  for (const item of courtBank) {
    assert.ok(item.evidence.length >= 2);
    assert.ok(item.title.length > 0 && item.charge.length > 0);
  }
  const f = fixture(5);
  const { g } = f;
  assert.equal(g.s.phase, "courtOpen");
  assert.equal(g.s.round, 1);
  assert.equal(g.s.rounds, 2);
  assert.equal(g.s.case.id, courtBank[0].id);
  assert.deepEqual(g.s.roles, {
    judge: "p0",
    prosecutor: "p1",
    defense: "p2",
    defendant: "p3",
  });
  assert.deepEqual(g.s.jury, ["p4"]);
  assert.equal(g.s.deadline, f.now() + 30_000);
  const roles = {
    p0: "judge",
    p1: "prosecutor",
    p2: "defense",
    p3: "defendant",
    p4: "juror",
  } as const;
  for (const [id, role] of Object.entries(roles)) {
    const v = g.view(id);
    assert.equal(v.role, role);
    assert.equal(v.case.title, courtBank[0].title);
    assert.equal(v.case.charge, courtBank[0].charge);
    assert.deepEqual(v.case.evidence, courtBank[0].evidence);
    assert.equal("votes" in v, false);
    assert.equal("verdict" in v, false);
    assert.equal("counts" in v, false);
    assert.equal(v.canOpenVote, role === "judge");
  }
  const display = g.view(null);
  assert.equal(display.role, "spectator");
  assert.equal(display.canOpenVote, false);
  assert.equal("votes" in display, false);
  assert.equal(display.case.title, courtBank[0].title);

  assert.throws(() => g.action("p1", { type: "openVote" }));
  assert.throws(() => g.action("p4", { type: "openVote" }));
  assert.throws(() => g.action("p0", { type: "vote", verdict: "guilty" }));
  g.action("p0", { type: "openVote" });
  assert.equal(g.s.phase, "courtVote");
  assert.equal(g.s.deadline, f.now() + VOTE_MS);
  const jurorView = g.view("p4");
  assert.equal(jurorView.isJuror, true);
  assert.equal(jurorView.canVote, true);
  assert.equal(jurorView.voted, false);
  assert.equal(jurorView.votesReceived, 0);
  assert.equal(jurorView.juryTotal, 1);
  assert.equal("myVote" in jurorView, false);
  for (const viewer of ["p0", "p1", "p2", "p3", null]) {
    const v = g.view(viewer);
    assert.equal(v.isJuror, false);
    assert.equal(v.canVote, false);
    assert.equal("votes" in v, false);
    assert.equal("verdict" in v, false);
  }
});

test("court jurors vote secretly, guilty verdict scores prosecution and majority juror, and roles rotate", () => {
  const f = fixture(5);
  const { g } = f;
  g.action("p0", { type: "openVote" });
  assert.throws(() => g.action("p0", { type: "vote", verdict: "guilty" }));
  assert.throws(() => g.action("p1", { type: "vote", verdict: "guilty" }));
  assert.throws(() => g.action("p2", { type: "vote", verdict: "guilty" }));
  assert.throws(() => g.action("p3", { type: "vote", verdict: "guilty" }));
  assert.throws(() => g.action("p4", { type: "vote", verdict: "maybe" }));
  g.action("p4", { type: "vote", verdict: "guilty" });
  assert.equal(g.s.phase, "courtVerdict");
  assert.equal(g.s.verdict, "guilty");
  assert.deepEqual(g.s.counts, { guilty: 1, innocent: 0 });
  assert.equal(g.s.tie, false);
  assert.deepEqual(g.s.votesRevealed, { p4: "guilty" });
  assert.deepEqual(g.s.roundPoints, {
    p0: 0,
    p1: 2,
    p2: 0,
    p3: 0,
    p4: 1,
  });
  assert.deepEqual(g.s.scores, { p0: 0, p1: 2, p2: 0, p3: 0, p4: 1 });
  const verdictView = g.view("p0");
  assert.equal(verdictView.verdict, "guilty");
  assert.equal(verdictView.counts.guilty, 1);
  assert.deepEqual(verdictView.votes, { p4: "guilty" });
  assert.equal("deadline" in verdictView, false);
  assert.equal("voted" in verdictView, false);
  assert.throws(() => g.action("p1", { type: "next" }));
  assert.throws(() => g.action("p4", { type: "vote", verdict: "innocent" }));
  g.action("p0", { type: "next" });
  assert.equal(g.s.phase, "courtOpen");
  assert.equal(g.s.round, 2);
  assert.notEqual(g.s.case.id, courtBank[0].id);
  assert.deepEqual(g.s.roles, {
    judge: "p1",
    prosecutor: "p2",
    defense: "p3",
    defendant: "p4",
  });
  assert.deepEqual(g.s.jury, ["p0"]);
  // The host p0 is now a juror, not the judge: cannot open voting.
  assert.throws(() => g.action("p0", { type: "openVote" }));
  g.action("p1", { type: "openVote" });
  assert.equal(g.s.phase, "courtVote");
  assert.equal(g.s.jury[0], "p0");
  g.action("p0", { type: "vote", verdict: "guilty" });
  assert.equal(g.s.verdict, "guilty");
  assert.deepEqual(g.s.roundPoints, {
    p0: 1,
    p1: 0,
    p2: 2,
    p3: 0,
    p4: 0,
  });
  assert.deepEqual(g.s.scores, { p0: 1, p1: 2, p2: 2, p3: 0, p4: 1 });
});

test("court innocent verdict and ties award defense, defendant and innocent voters", () => {
  const f = fixture(5);
  f.g.action("p0", { type: "openVote" });
  f.g.action("p4", { type: "vote", verdict: "innocent" });
  assert.equal(f.g.s.phase, "courtVerdict");
  assert.equal(f.g.s.verdict, "innocent");
  assert.equal(f.g.s.tie, false);
  assert.deepEqual(f.g.s.roundPoints, {
    p0: 0,
    p1: 0,
    p2: 2,
    p3: 1,
    p4: 1,
  });
  assert.deepEqual(f.g.s.scores, { p0: 0, p1: 0, p2: 2, p3: 1, p4: 1 });

  const tie = fixture(6);
  assert.deepEqual(tie.g.s.jury, ["p4", "p5"]);
  tie.g.action("p0", { type: "openVote" });
  tie.g.action("p4", { type: "vote", verdict: "guilty" });
  assert.equal(tie.g.s.phase, "courtVote");
  assert.equal(tie.g.view("p5").votesReceived, 1);
  assert.equal(tie.g.view("p5").canVote, true);
  assert.equal(tie.g.view("p4").voted, true);
  assert.equal(tie.g.view("p4").myVote, "guilty");
  assert.equal("votes" in tie.g.view("p4"), false);
  assert.equal("verdict" in tie.g.view("p5"), false);
  assert.throws(() => tie.g.action("p4", { type: "vote", verdict: "innocent" }));
  tie.g.action("p5", { type: "vote", verdict: "innocent" });
  assert.equal(tie.g.s.phase, "courtVerdict");
  assert.equal(tie.g.s.tie, true);
  assert.equal(tie.g.s.verdict, "innocent");
  assert.deepEqual(tie.g.s.counts, { guilty: 1, innocent: 1 });
  assert.deepEqual(tie.g.s.roundPoints, {
    p0: 0,
    p1: 0,
    p2: 2,
    p3: 1,
    p4: 0,
    p5: 1,
  });
  assert.deepEqual(tie.g.s.votesRevealed, {
    p4: "guilty",
    p5: "innocent",
  });
  assert.equal(tie.g.view("p0").votes.p4, "guilty");
});

test("court timeouts open and resolve voting, zero votes tie-break to innocent, and final score ties are host-decided", () => {
  const timeout = fixture(5, { rounds: 1, seconds: 20 });
  timeout.advance(19_999);
  assert.equal(timeout.g.s.phase, "courtOpen");
  timeout.advance(1);
  assert.equal(timeout.g.s.phase, "courtVote");
  assert.equal(timeout.g.s.deadline, timeout.now() + VOTE_MS);
  timeout.advance(VOTE_MS - 1);
  assert.equal(timeout.g.s.phase, "courtVote");
  timeout.advance(1);
  assert.equal(timeout.g.s.phase, "courtVerdict");
  assert.equal(timeout.g.s.tie, true);
  assert.equal(timeout.g.s.verdict, "innocent");
  assert.deepEqual(timeout.g.s.counts, { guilty: 0, innocent: 0 });
  assert.deepEqual(timeout.g.s.votesRevealed, {});
  assert.deepEqual(timeout.g.s.roundPoints, {
    p0: 0,
    p1: 0,
    p2: 2,
    p3: 1,
    p4: 0,
  });
  timeout.g.action("p0", { type: "next" });
  assert.deepEqual(timeout.result().winners, ["p2"]);
  assert.deepEqual(timeout.result().scores, {
    p0: 0,
    p1: 0,
    p2: 2,
    p3: 1,
    p4: 0,
  });
  assert.equal(timeout.finishCalls(), 1);

  // Two rounds produce a three-way score tie: p1=2, p3=2, p4=2.
  const tie = fixture(5, { rounds: 2, seconds: 30 });
  tie.g.action("p0", { type: "openVote" });
  tie.g.action("p4", { type: "vote", verdict: "guilty" });
  tie.g.action("p0", { type: "next" });
  assert.equal(tie.g.s.round, 2);
  assert.equal(tie.g.s.roles.judge, "p1");
  tie.g.action("p1", { type: "openVote" });
  tie.g.action("p0", { type: "vote", verdict: "innocent" });
  assert.equal(tie.g.s.phase, "courtVerdict");
  assert.deepEqual(tie.g.s.scores, { p0: 1, p1: 2, p2: 0, p3: 2, p4: 2 });
  tie.g.action("p0", { type: "next" });
  assert.equal(tie.g.s.phase, "tie");
  assert.deepEqual((tie.g.s.tied as string[]).sort(), ["p1", "p3", "p4"]);
  assert.equal("deadline" in tie.g.view("p0"), false);
  assert.throws(() => tie.g.action("p1", { type: "decide", target: "p3" }));
  assert.throws(() => tie.g.action("p0", { type: "decide", target: "p2" }));
  tie.g.action("p0", { type: "decide", target: "p3" });
  assert.deepEqual(tie.result().winners, ["p3"]);
  assert.equal(tie.finishCalls(), 1);
});

test("court settings, host-no-privilege, Room vote secrecy, pause/recovery, stale actions and final reward", () => {
  assert.throws(() => fixture(4));
  assert.throws(() => fixture(5, { rounds: 0 }));
  assert.throws(() => fixture(5, { rounds: 21 }));
  assert.throws(() => fixture(5, { seconds: 9 }));
  assert.throws(() => fixture(5, { seconds: 121 }));

  const store = new Store(":memory:");
  try {
    const room = new Room(store, "court-host");
    const host = room.join("s1", { name: "Host", hostCode: "court-host" });
    const ps = [host];
    for (let i = 0; i < 4; i++)
      ps.push(room.join("s" + (i + 2), { name: "P" + i }));
    assert.throws(() =>
      room.command(host.id, {
        type: "start",
        game: "court",
        participants: ps.map((p) => p.id),
        judge: null,
        settings: { ...defaultSettings, rounds: 0, seconds: 30 },
      }),
    );
    room.command(host.id, {
      type: "start",
      game: "court",
      participants: ps.map((p) => p.id),
      judge: null,
      settings: { ...defaultSettings, rounds: 1, seconds: 30 },
    });
    assert.equal(room.game!.s.phase, "courtOpen");
    assert.equal(room.game!.s.roles.judge, host.id);
    assert.equal(room.view(host.id).game.canOpenVote, true);
    assert.equal(room.view(ps[4].id).game.canOpenVote, false);
    assert.equal("votes" in room.view(ps[4].id).game, false);
    room.pause("test");
    room.persist();
    const restored = new Room(store, "court-host");
    assert.equal(restored.paused, true);
    assert.equal(restored.view(ps[4].id).game.role, "juror");
    assert.equal("votes" in restored.view(ps[4].id).game, false);
    restored.resume();
    assert.throws(() =>
      restored.command(ps[1].id, {
        matchId: restored.match!.id,
        key: restored.key(),
        type: "openVote",
      }),
    );
    restored.command(host.id, {
      matchId: restored.match!.id,
      key: restored.key(),
      type: "openVote",
    });
    assert.equal(restored.game!.s.phase, "courtVote");
    const hostVoteView = restored.view(host.id).game;
    assert.equal("votes" in hostVoteView, false);
    assert.equal("verdict" in hostVoteView, false);
    assert.equal("counts" in hostVoteView, false);
    assert.equal(
      JSON.stringify(restored.view(host.id)).includes("guilty"),
      false,
    );
    assert.throws(() =>
      restored.command(ps[4].id, {
        matchId: restored.match!.id,
        key: "stale",
        type: "vote",
        verdict: "guilty",
      }),
    );
    restored.command(ps[4].id, {
      matchId: restored.match!.id,
      key: restored.key(),
      type: "vote",
      verdict: "guilty",
    });
    assert.equal(restored.game!.s.phase, "courtVerdict");
    assert.equal(restored.game!.s.verdict, "guilty");
    restored.command(host.id, {
      matchId: restored.match!.id,
      key: restored.key(),
      type: "next",
    });
    assert.equal(restored.match, null);
    assert.deepEqual(restored.lastResult.winners, [ps[1].id]);
    assert.equal(restored.lastResult.scores[ps[1].id], 2);
    assert.equal(restored.lastResult.scores[ps[4].id], 1);
  } finally {
    store.close();
  }
});
