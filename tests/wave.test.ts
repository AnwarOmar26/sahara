import { test } from "node:test";
import assert from "node:assert/strict";
import { makeGame } from "../server/games/index.ts";
import { defaultSettings, type GameId } from "../shared/catalog.ts";
import type { Game } from "../server/games/base.ts";
import { spectrumBank } from "../server/banks.ts";
import { Store } from "../server/store.ts";
import { Room } from "../server/room.ts";

const CLUE_MS = 45_000;

function fixture(
  n = 5,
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
    settings: { ...defaultSettings, rounds: 4, seconds: 20, ...settings },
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
  const g = makeGame("wave" as GameId, c as any) as Game;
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

function guesserOf(f: ReturnType<typeof fixture>) {
  const team = f.g.s.teams[f.g.s.activeTeam] as string[];
  return team.find((p) => p !== f.g.s.guide) as string;
}

function ready(f: ReturnType<typeof fixture>) {
  f.g.action(f.g.s.guide, { type: "clueReady" });
  assert.equal(f.g.s.phase, "waveGuess");
}

function guessNear(f: ReturnType<typeof fixture>, diff: number) {
  const center = f.g.s.targetCenter as number;
  const guess = center - diff >= 1 ? center - diff : center + diff;
  f.g.action(guesserOf(f), { type: "guess", target: guess });
  assert.equal(f.g.s.phase, "waveReveal");
  return { guess, center };
}

function playRound(f: ReturnType<typeof fixture>, diff = 0) {
  ready(f);
  return guessNear(f, diff);
}

test("wave restores discrete 1-10 scale, 4/3/2/1/0 scoring, odd balanced teams and privacy", () => {
  assert.ok(spectrumBank.length >= 150);
  const f = fixture(5);
  const { g } = f;
  assert.equal(g.s.phase, "waveClue");
  assert.equal(g.s.activeTeam, 0);
  assert.deepEqual(g.s.teams, [["p0", "p2", "p4"], ["p1", "p3"]]);
  assert.equal(g.s.guide, "p0");
  assert.equal(g.s.round, 1);
  assert.equal(g.s.rounds, 4);
  assert.equal(Number.isInteger(g.s.targetCenter), true);
  assert.ok(g.s.targetCenter >= 1 && g.s.targetCenter <= 10);
  assert.equal(g.s.card.left, spectrumBank[0].left);
  assert.equal(g.s.deadline, f.now() + CLUE_MS);
  assert.deepEqual(g.view("p0").scale, { min: 1, max: 10 });
  assert.deepEqual(g.view("p0").scoring, [
    { distance: 0, points: 4 },
    { distance: 1, points: 3 },
    { distance: 2, points: 2 },
    { distance: 3, points: 1 },
  ]);
  assert.equal(g.view("p0").role, "guide");
  assert.equal(g.view("p0").targetCenter, g.s.targetCenter);
  assert.equal(g.view("p0").canGuess, false);
  assert.equal(g.view("p0").canReady, true);
  assert.equal(g.view("p2").role, "guesser");
  assert.equal(g.view("p2").canReady, false);
  assert.equal(g.view("p1").role, "waiting");
  assert.equal(g.view("p3").role, "waiting");
  assert.equal(g.view(null).role, "spectator");
  for (const viewer of ["p1", "p2", "p3", "p4", null]) {
    const v = g.view(viewer);
    assert.equal("targetCenter" in v, false);
    assert.equal("guess" in v, false);
    assert.equal("points" in v, false);
    assert.equal(v.spectrum.left, g.s.card.left);
  }
  // Host cannot skip the clue giver while the guide is connected.
  assert.throws(() => g.action("p0", { type: "guess", target: 5 }));
  assert.throws(() => g.action("p2", { type: "clueReady" }));
  assert.throws(() => g.action("p1", { type: "guess", target: 5 }));

  // Even player count still works with balanced 2v2 teams.
  const even = fixture(4);
  assert.deepEqual(even.g.s.teams, [["p0", "p2"], ["p1", "p3"]]);

  assert.throws(() => fixture(3));
  assert.throws(() => fixture(21));
  assert.throws(() => fixture(4, { rounds: 3 }));
  assert.throws(() => fixture(4, { rounds: 0 }));
  assert.throws(() => fixture(4, { rounds: 22 }));
  assert.throws(() => fixture(4, { seconds: -1 }));
  assert.throws(() => fixture(4, { seconds: 121 }));
  const noTimer = fixture(4, { seconds: 0 });
  assert.equal(noTimer.g.s.seconds, 0);
});

test("wave scoring is exactly 4/3/2/1/0 by discrete distance and validates guesses", () => {
  for (const [diff, points] of [
    [0, 4],
    [1, 3],
    [2, 2],
    [3, 1],
    [4, 0],
    [5, 0],
  ] as const) {
    const f = fixture(4, { rounds: 2, seconds: 20 });
    ready(f);
    const center = f.g.s.targetCenter;
    const guesser = guesserOf(f);
    assert.throws(() => f.g.action(guesser, { type: "guess", target: 0 }));
    assert.throws(() => f.g.action(guesser, { type: "guess", target: 11 }));
    assert.throws(() =>
      f.g.action(guesser, { type: "guess", target: 5.5 }),
    );
    assert.throws(() =>
      f.g.action(guesser, { type: "guess", target: "5" as any }),
    );
    assert.throws(() =>
      f.g.action(f.g.s.guide, { type: "guess", target: center }),
    );
    const guess = guessNear(f, diff).guess;
    assert.equal(f.g.s.diff, diff);
    assert.equal(f.g.s.roundPoints, points);
    assert.equal(f.g.s.teamScores[0], points);
    for (const member of f.g.s.teams[0])
      assert.equal(f.g.s.scores[member], points);
    for (const member of f.g.s.teams[1])
      assert.equal(f.g.s.scores[member], 0);
    const reveal = f.g.view("p1");
    assert.equal(reveal.targetCenter, center);
    assert.equal(reveal.guess, guess);
    assert.equal(reveal.diff, diff);
    assert.equal(reveal.points, points);
    assert.equal("deadline" in reveal, false);
    assert.equal(f.g.view(null).points, points);
    assert.throws(() => f.g.action(guesser, { type: "guess", target: 5 }));
  }
});

test("wave deadlines are enforced inside actions, guessing timer is optional, and disconnected guides are handled fairly", () => {
  // Clue deadline arriving inside an action resolves timeout first.
  const expired = fixture(4, { seconds: 20 });
  expired.move(CLUE_MS);
  assert.throws(() => expired.g.action("p0", { type: "clueReady" }));
  assert.equal(expired.g.s.phase, "waveGuess");
  assert.equal(expired.g.s.deadline, expired.now() + 20_000);
  // Guess deadline arriving inside action rejects the guess.
  expired.move(20_000);
  assert.throws(() =>
    expired.g.action("p2", { type: "guess", target: 5 }),
  );
  assert.equal(expired.g.s.phase, "waveReveal");
  assert.equal(expired.g.s.guess, null);
  assert.equal(expired.g.s.roundPoints, 0);

  // Optional guess timer: no deadline and no timeout; guesses still resolve.
  const open = fixture(4, { rounds: 2, seconds: 0 });
  ready(open);
  assert.equal(open.g.s.deadline, null);
  assert.equal(open.g.view("p0").deadline, null);
  assert.equal(open.g.view("p0").timerEnabled, false);
  assert.equal(open.advance(1_000_000), false);
  assert.equal(open.g.s.phase, "waveGuess");
  guessNear(open, 0);
  assert.equal(open.g.s.roundPoints, 4);
  assert.equal(open.g.view("p0").timerEnabled, false);
  open.g.action("p0", { type: "next" });
  assert.equal(open.g.s.phase, "waveClue");

  // Disconnected guide is replaced by the next connected active teammate.
  const dc = fixture(5, { seconds: 0 }, { p0: false });
  assert.equal(dc.g.s.guide, "p0");
  assert.equal(dc.advance(0), true);
  assert.equal(dc.g.s.guide, "p2");
  assert.equal(dc.g.s.phase, "waveClue");
  assert.equal(dc.g.view("p2").targetCenter, dc.g.s.targetCenter);
  assert.equal(dc.g.view("p0").targetCenter, undefined);
  assert.equal(dc.g.view("p2").canReady, true);
  assert.equal(dc.g.view("p4").role, "guesser");
  // Disconnect replacement again to the next connected teammate.
  dc.setConnected("p2", false);
  assert.equal(dc.advance(0), true);
  assert.equal(dc.g.s.guide, "p4");
  assert.equal(dc.g.view("p4").targetCenter, dc.g.s.targetCenter);
  // New guide can proceed; optional timer stays no deadline.
  dc.g.action("p4", { type: "clueReady" });
  assert.equal(dc.g.s.phase, "waveGuess");
  assert.equal(dc.g.s.deadline, null);
  assert.equal(dc.g.view("p2").targetCenter, undefined);
  assert.equal(dc.g.view("p4").targetCenter, dc.g.s.targetCenter);

  // Entire active team disconnected: host may open guessing, and with no
  // connected guesser and no timer the round resolves with zero points.
  const none = fixture(5, { rounds: 2, seconds: 0 });
  playRound(none, 0);
  none.g.action("p0", { type: "next" });
  assert.equal(none.g.s.round, 2);
  assert.equal(none.g.s.activeTeam, 1);
  assert.equal(none.g.s.guide, "p1");
  none.setConnected("p1", false);
  none.setConnected("p3", false);
  assert.equal(none.advance(0), false);
  assert.equal(none.g.s.guide, "p1");
  assert.equal(none.g.view("p0").guideConnected, false);
  assert.equal(none.g.view("p0").canReady, true);
  // Host p0 is not on active team but may open guessing only because guide is offline.
  none.g.action("p0", { type: "clueReady" });
  assert.equal(none.g.s.phase, "waveGuess");
  none.advance(0);
  assert.equal(none.g.s.phase, "waveReveal");
  assert.equal(none.g.s.guess, null);
  assert.equal(none.g.s.roundPoints, 0);
});

test("wave expires before replacing a disconnected guide and bounds repeated reassignment extensions", () => {
  // At/after the clue deadline, tick must advance the phase instead of
  // replacing the guide and reviving the phase.
  const expired = fixture(5, { seconds: 0 }, { p0: false });
  expired.move(CLUE_MS);
  assert.equal(expired.g.tick(), true);
  assert.equal(expired.g.s.phase, "waveGuess");
  assert.equal(expired.g.s.guide, "p0");
  assert.equal(expired.g.s.deadline, null);

  // Repeated disconnected-guide replacements may extend once, then the
  // deadline is fixed and the phase ends on time.
  const repeated = fixture(7, { seconds: 0 });
  const start = repeated.now();
  const initialDeadline = repeated.g.s.deadline;
  assert.equal(initialDeadline, start + CLUE_MS);
  repeated.setConnected("p0", false);
  repeated.move(30_000);
  assert.equal(repeated.g.tick(), true);
  assert.equal(repeated.g.s.guide, "p2");
  const extendedDeadline = repeated.now() + 20_000;
  assert.equal(repeated.g.s.deadline, extendedDeadline);
  assert.notEqual(extendedDeadline, initialDeadline);
  repeated.move(10_000);
  repeated.setConnected("p2", false);
  assert.equal(repeated.g.tick(), true);
  assert.equal(repeated.g.s.guide, "p4");
  assert.equal(repeated.g.s.deadline, extendedDeadline);
  repeated.move(5_000);
  repeated.setConnected("p4", false);
  assert.equal(repeated.g.tick(), true);
  assert.equal(repeated.g.s.guide, "p6");
  assert.equal(repeated.g.s.deadline, extendedDeadline);
  repeated.move(5_000);
  assert.equal(repeated.g.tick(), true);
  assert.equal(repeated.g.s.phase, "waveGuess");
  assert.equal(repeated.g.s.deadline, null);
});

test("wave rotates guides for odd teams, supports ties/overtime and rewards the winning team once", () => {
  const f = fixture(5, { rounds: 2, seconds: 20 });
  playRound(f, 0);
  assert.equal(f.g.s.teamScores[0], 4);
  f.g.action("p0", { type: "next" });
  assert.equal(f.g.s.round, 2);
  assert.equal(f.g.s.activeTeam, 1);
  assert.equal(f.g.s.guide, "p1");
  ready(f);
  const { center } = { center: f.g.s.targetCenter };
  const near = center - 1 >= 1 ? center - 1 : center + 1;
  const receiver = f.g.s.teams[1].find((p: string) => p !== "p1") as string;
  f.g.action(receiver, { type: "guess", target: near });
  assert.equal(f.g.s.roundPoints, 3);
  assert.equal(f.g.s.diff, 1);
  assert.deepEqual(f.g.s.teamScores, [4, 3]);
  f.g.action("p0", { type: "next" });
  assert.equal(f.g.s.phase, "finished");
  assert.equal(f.g.s.winnerTeam, 0);
  assert.deepEqual(f.result().winners, ["p0", "p2", "p4"]);
  assert.equal(f.finishCalls(), 1);
  assert.deepEqual(f.result().scores, {
    p0: 4,
    p1: 3,
    p2: 4,
    p3: 3,
    p4: 4,
  });
  assert.throws(() => f.g.action("p0", { type: "next" }));

  // Four rounds with identical team scores produce a tie; overtime adds 2 rounds.
  const tie = fixture(5, { rounds: 4, seconds: 20 });
  const guides: string[] = [];
  for (let round = 1; round <= 4; round++) {
    guides.push(tie.g.s.guide);
    playRound(tie, 0);
    tie.g.action("p0", { type: "next" });
  }
  assert.deepEqual(guides, ["p0", "p1", "p2", "p3"]);
  assert.deepEqual(tie.g.s.teamScores, [8, 8]);
  assert.equal(tie.g.s.phase, "waveTie");
  assert.throws(() => tie.g.action("p1", { type: "overtime" }));
  tie.g.action("p0", { type: "overtime" });
  assert.equal(tie.g.s.rounds, 6);
  assert.equal(tie.g.s.round, 5);
  assert.equal(tie.g.s.activeTeam, 0);
  assert.equal(tie.g.s.guide, "p4");
  playRound(tie, 0);
  tie.g.action("p0", { type: "next" });
  assert.equal(tie.g.s.round, 6);
  assert.equal(tie.g.s.activeTeam, 1);
  assert.equal(tie.g.s.guide, "p1");
  ready(tie);
  const tieCenter = tie.g.s.targetCenter;
  const tieReceiver = tie.g.s.teams[1].find(
    (p: string) => p !== tie.g.s.guide,
  ) as string;
  tie.g.action(tieReceiver, {
    type: "guess",
    target: tieCenter <= 5 ? tieCenter + 4 : tieCenter - 4,
  });
  assert.equal(tie.g.s.roundPoints, 0);
  tie.g.action("p0", { type: "next" });
  assert.equal(tie.g.s.phase, "finished");
  assert.deepEqual(tie.result().winners, ["p0", "p2", "p4"]);
});

test("wave Room accepts odd players and no timer, preserves privacy/pause recovery and rejects stale keys", () => {
  const store = new Store(":memory:");
  try {
    const room = new Room(store, "wave-host");
    const host = room.join("s1", { name: "Host", hostCode: "wave-host" });
    const ps = [host];
    for (let i = 0; i < 4; i++)
      ps.push(room.join("s" + (i + 2), { name: "P" + i }));
    assert.throws(() =>
      room.command(host.id, {
        type: "start",
        game: "wave",
        participants: ps.map((p) => p.id),
        judge: null,
        settings: { ...defaultSettings, rounds: 3, seconds: 0 },
      }),
    );
    room.command(host.id, {
      type: "start",
      game: "wave",
      participants: ps.map((p) => p.id),
      judge: null,
      settings: { ...defaultSettings, rounds: 2, seconds: 0 },
    });
    const game = room.game!;
    assert.equal(game.s.teams[0].length, 3);
    assert.equal(game.s.teams[1].length, 2);
    assert.equal(game.s.phase, "waveClue");
    const v = room.view(host.id).game;
    assert.equal(v.role, "guide");
    assert.equal(typeof v.targetCenter, "number");
    assert.ok(v.targetCenter >= 1 && v.targetCenter <= 10);
    for (const p of ps.slice(1)) {
      const other = room.view(p.id);
      assert.equal("targetCenter" in other.game, false);
    }
    assert.equal("targetCenter" in room.view(null).game, false);
    room.pause("test");
    room.persist();
    const restored = new Room(store, "wave-host");
    assert.equal(restored.paused, true);
    assert.equal(typeof restored.view(host.id).game.targetCenter, "number");
    assert.equal("targetCenter" in restored.view(ps[1].id).game, false);
    restored.resume();
    assert.equal(restored.paused, false);
    assert.equal(restored.game!.s.phase, "waveClue");
    assert.equal(typeof restored.game!.s.deadline, "number");
    assert.throws(() =>
      restored.command(host.id, {
        matchId: restored.match!.id,
        key: "stale",
        type: "clueReady",
      }),
    );
    const clueKey = restored.key();
    restored.command(host.id, {
      matchId: restored.match!.id,
      key: clueKey,
      type: "clueReady",
    });
    assert.equal(restored.game!.s.phase, "waveGuess");
    assert.equal(restored.game!.s.deadline, null);
    assert.equal("targetCenter" in restored.view(ps[1].id).game, false);
    assert.throws(() =>
      restored.command(ps[1].id, {
        matchId: restored.match!.id,
        key: restored.key(),
        type: "guess",
        target: 5,
      }),
    );
    assert.throws(() =>
      restored.command(host.id, {
        matchId: restored.match!.id,
        key: clueKey,
        type: "guess",
        target: 5,
      }),
    );
    const guessKey = restored.key();
    restored.command(ps[2].id, {
      matchId: restored.match!.id,
      key: guessKey,
      type: "guess",
      target: 5,
    });
    assert.equal(restored.game!.s.phase, "waveReveal");
    assert.equal("targetCenter" in restored.view(ps[1].id).game, true);
    assert.equal("guess" in restored.view(ps[1].id).game, true);
    assert.equal(restored.game!.s.guess, 5);
  } finally {
    store.close();
  }
});
