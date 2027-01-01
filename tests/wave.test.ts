import { test } from "node:test";
import assert from "node:assert/strict";
import { makeGame } from "../server/games/index.ts";
import { defaultSettings, type GameId } from "../shared/catalog.ts";
import type { Game } from "../server/games/base.ts";
import { spectrumBank } from "../server/banks.ts";
import { Store } from "../server/store.ts";
import { Room } from "../server/room.ts";

function fixture(n = 4, settings: any = {}) {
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
    connected: () => true,
  };
  const g = makeGame("wave" as GameId, c as any) as Game;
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

function guesserOf(f: ReturnType<typeof fixture>) {
  return f.g.s.teams[f.g.s.activeTeam].find(
    (p: string) => p !== f.g.s.guide,
  ) as string;
}

function ready(f: ReturnType<typeof fixture>) {
  f.g.action(f.g.s.guide, { type: "clueReady" });
  assert.equal(f.g.s.phase, "waveGuess");
}

function playRound(f: ReturnType<typeof fixture>, diff = 0) {
  ready(f);
  const center = f.g.s.targetCenter;
  f.g.action(guesserOf(f), { type: "guess", target: center + diff });
  assert.equal(f.g.s.phase, "waveReveal");
}

test("wave starts with alternating teams, rotating guide and hides the target except from the guide", () => {
  assert.ok(spectrumBank.length >= 150);
  const f = fixture();
  const { g } = f;
  assert.equal(g.s.phase, "waveClue");
  assert.equal(g.s.activeTeam, 0);
  assert.deepEqual(g.s.teams, [["p0", "p2"], ["p1", "p3"]]);
  assert.equal(g.s.guide, "p0");
  assert.equal(g.s.round, 1);
  assert.equal(g.s.rounds, 4);
  assert.equal(g.s.seconds, 20);
  assert.deepEqual(g.s.teamScores, [0, 0]);
  assert.ok(g.s.targetCenter >= 20 && g.s.targetCenter <= 80);
  assert.equal(g.s.card.left, spectrumBank[0].left);
  assert.equal(g.s.card.right, spectrumBank[0].right);
  assert.equal(g.s.deadline, f.now() + 45_000);
  assert.equal(g.view("p0").role, "guide");
  assert.equal(g.view("p0").targetCenter, g.s.targetCenter);
  assert.equal(g.view("p0").canGuess, false);
  assert.equal(g.view("p2").role, "guesser");
  assert.equal(g.view("p1").role, "waiting");
  assert.equal(g.view("p3").role, "waiting");
  assert.equal(g.view(null).role, "spectator");
  for (const viewer of ["p1", "p2", "p3", null]) {
    const v = g.view(viewer);
    assert.equal(v.targetCenter, undefined);
    assert.equal(v.guess, undefined);
    assert.equal(v.points, undefined);
    assert.equal("deadline" in v, true);
    assert.equal(v.spectrum.left, g.s.card.left);
  }
  for (const [who, target] of [
    ["p1", 40],
    ["p2", 40],
    ["p3", 40],
    [null, 40],
  ] as const) {
    assert.throws(() => g.action(who as any, { type: "guess", target }));
  }
  assert.throws(() => g.action("p1", { type: "clueReady" }));
  // The host may facilitate opening the guess phase, even when not the guide.
  g.action("p0", { type: "clueReady" });
  assert.equal(g.s.phase, "waveGuess");

  // Round progression and guide rotation, including private targets.
  const f2 = fixture();
  for (let round = 1; round <= 4; round++) {
    assert.equal(f2.g.s.round, round);
    assert.equal(f2.g.s.activeTeam, (round - 1) % 2);
    assert.equal(f2.g.s.guide, ["p0", "p1", "p2", "p3"][round - 1]);
    playRound(f2);
    f2.g.action("p0", { type: "next" });
  }
  assert.equal(f2.g.s.phase, "waveTie");
});

test("wave reveals on the first guess, validates guessers, and scores target zones exactly", () => {
  const f = fixture(4, { rounds: 2, seconds: 20 });
  ready(f);
  assert.equal(f.g.s.phase, "waveGuess");
  const center = f.g.s.targetCenter;
  const guesser = guesserOf(f);
  assert.throws(() => f.g.action("p0", { type: "guess", target: center }));
  assert.throws(() => f.g.action("p1", { type: "guess", target: center }));
  assert.throws(() => f.g.action(guesser, { type: "guess", target: center + 0.5 }));
  assert.throws(() => f.g.action(guesser, { type: "guess", target: -1 }));
  assert.throws(() => f.g.action(guesser, { type: "guess", target: 101 }));
  assert.throws(() => f.g.action(guesser, { type: "guess", target: "50" as any }));
  const other = f.participants.find(
    (p) => p !== guesser && p !== "p0" && p !== "p1",
  )!;
  assert.throws(() => f.g.action(other, { type: "guess", target: center }));
  f.g.action(guesser, { type: "guess", target: center + 3 });
  assert.equal(f.g.s.phase, "waveReveal");
  assert.equal(f.g.s.roundPoints, 3);
  assert.equal(f.g.s.diff, 3);
  assert.equal(f.g.s.teamScores[0], 3);
  assert.equal("deadline" in f.g.view("p1"), false);
  for (const viewer of ["p0", "p1", "p2", "p3", null]) {
    const v = f.g.view(viewer);
    assert.equal(v.targetCenter, f.g.s.targetCenter);
    assert.equal(v.guess, center + 3);
    assert.equal(v.points, 3);
    assert.equal(v.diff, 3);
  }
  assert.throws(() => f.g.action(guesser, { type: "guess", target: center }));
  assert.throws(() => f.g.action("p1", { type: "next" }));
  f.g.action("p0", { type: "next" });
  assert.equal(f.g.s.phase, "waveClue");
  assert.equal(f.g.s.round, 2);
  assert.equal(f.g.s.activeTeam, 1);
  assert.equal(f.g.s.guide, "p1");
  assert.equal(f.g.s.teamScores[0], 3);
  assert.equal(f.g.s.teamScores[1], 0);
  assert.notEqual(f.g.s.card.id, spectrumBank[0].id);

  for (const [diff, points] of [
    [4, 3],
    [5, 2],
    [10, 2],
    [11, 1],
    [18, 1],
    [19, 0],
  ] as const) {
    const game = fixture(4, { rounds: 2, seconds: 20 });
    ready(game);
    const c = game.g.s.targetCenter;
    game.g.action(guesserOf(game), { type: "guess", target: c + diff });
    assert.equal(game.g.s.diff, diff);
    assert.equal(game.g.s.roundPoints, points);
    assert.equal(game.g.s.teamScores[game.g.s.activeTeam], points);
  }
});

test("wave timeout opens guessing and resolves a missed guess with zero points", () => {
  const f = fixture(4, { rounds: 2, seconds: 20 });
  f.advance(45_000);
  assert.equal(f.g.s.phase, "waveGuess");
  assert.equal(f.g.s.deadline, f.now() + 20_000);
  assert.equal(f.g.s.guess, null);
  assert.equal(f.g.view("p1").targetCenter, undefined);
  f.advance(19_999);
  assert.equal(f.g.s.phase, "waveGuess");
  f.advance(1);
  assert.equal(f.g.s.phase, "waveReveal");
  assert.equal(f.g.s.guess, null);
  assert.equal(f.g.s.diff, null);
  assert.equal(f.g.s.roundPoints, 0);
  assert.equal(f.g.s.teamScores[0], 0);
  assert.equal(f.g.view("p1").guess, null);
  assert.equal(f.g.view("p1").points, 0);
  assert.throws(() => f.g.action(guesserOf(f), { type: "guess", target: 50 }));
  f.g.action("p0", { type: "next" });
  assert.equal(f.g.s.round, 2);
  assert.equal(f.g.s.phase, "waveClue");
});

test("wave finishes for the higher team, rewards only its members, and handles tie overtime", () => {
  const f = fixture(4, { rounds: 2, seconds: 20 });
  playRound(f);
  f.g.action("p0", { type: "next" });
  playRound(f);
  assert.deepEqual(f.g.s.teamScores, [3, 3]);
  f.g.action("p0", { type: "next" });
  assert.equal(f.g.s.phase, "waveTie");
  assert.equal(f.finishCalls(), 0);
  assert.equal(f.result(), null);
  assert.throws(() => f.g.action("p1", { type: "overtime" }));
  f.g.action("p0", { type: "overtime" });
  assert.equal(f.g.s.phase, "waveClue");
  assert.equal(f.g.s.round, 3);
  assert.equal(f.g.s.rounds, 4);
  assert.equal(f.g.s.guide, "p2");
  playRound(f);
  f.g.action("p0", { type: "next" });
  playRound(f, 10);
  f.g.action("p0", { type: "next" });
  assert.equal(f.g.s.phase, "finished");
  assert.equal(f.result().winners.sort().join(","), "p0,p2");
  assert.equal(f.finishCalls(), 1);
  assert.deepEqual(f.result().scores, { p0: 6, p1: 5, p2: 6, p3: 5 });
  assert.throws(() => f.g.action("p0", { type: "next" }));

  const f2 = fixture(4, { rounds: 2, seconds: 20 });
  playRound(f2);
  f2.g.action("p0", { type: "next" });
  playRound(f2, 19);
  f2.g.action("p0", { type: "next" });
  assert.equal(f2.g.s.phase, "finished");
  assert.equal(f2.finishCalls(), 1);
  assert.deepEqual(f2.result().winners, ["p0", "p2"]);
  assert.deepEqual(f2.result().scores, { p0: 3, p1: 0, p2: 3, p3: 0 });
  assert.equal(f2.g.view("p0").winnerTeam, 0);
  assert.equal("deadline" in f2.g.view("p0"), false);
});

test("wave settings, Room privacy, pause/recovery and stale/foreign actions are enforced", () => {
  assert.throws(() => fixture(2));
  assert.throws(() => fixture(5));
  assert.throws(() => fixture(4, { rounds: 3 }));
  assert.throws(() => fixture(4, { rounds: 22 }));
  assert.throws(() => fixture(4, { seconds: 9 }));
  assert.throws(() => fixture(4, { seconds: 121 }));

  const store = new Store(":memory:");
  try {
    const room = new Room(store, "wave-host");
    const host = room.join("s1", { name: "Host", hostCode: "wave-host" });
    const ps = [host];
    for (let i = 0; i < 3; i++)
      ps.push(room.join("s" + (i + 2), { name: "P" + i }));
    assert.throws(() =>
      room.command(host.id, {
        type: "start",
        game: "wave",
        participants: ps.map((p) => p.id),
        judge: null,
        settings: { ...defaultSettings, rounds: 3, seconds: 30 },
      }),
    );
    room.command(host.id, {
      type: "start",
      game: "wave",
      participants: ps.map((p) => p.id),
      judge: null,
      settings: { ...defaultSettings, rounds: 2, seconds: 30 },
    });
    const v = room.view(host.id);
    assert.equal(v.game.phase, "waveClue");
    assert.equal(v.game.role, "guide");
    assert.equal(v.game.targetCenter !== undefined, true);
    for (const p of ps.slice(1)) {
      const other = room.view(p.id);
      assert.equal(other.game.targetCenter, undefined);
      assert.equal("targetCenter" in other.game, false);
    }
    assert.equal("targetCenter" in room.view(null).game, false);
    room.pause("test");
    assert.equal(room.paused, true);
    room.persist();
    const restored = new Room(store, "wave-host");
    assert.equal(restored.paused, true);
    assert.equal(restored.view(host.id).game.targetCenter !== undefined, true);
    assert.equal(restored.view(ps[1].id).game.targetCenter, undefined);
    restored.resume();
    assert.equal(restored.paused, false);
    assert.equal(restored.view(host.id).game.targetCenter !== undefined, true);
    assert.throws(() =>
      restored.command(host.id, {
        matchId: restored.match!.id,
        key: "stale",
        type: "clueReady",
      }),
    );
    restored.command(host.id, {
      matchId: restored.match!.id,
      key: restored.key(),
      type: "clueReady",
    });
    assert.equal(restored.view(host.id).game.phase, "waveGuess");
    assert.throws(() =>
      restored.command(ps[1].id, {
        matchId: restored.match!.id,
        key: restored.key(),
        type: "guess",
        target: 50,
      }),
    );
    assert.throws(() =>
      restored.command(ps[3].id, {
        matchId: restored.match!.id,
        key: restored.key(),
        type: "guess",
        target: 50,
      }),
    );
    restored.command(ps[2].id, {
      matchId: restored.match!.id,
      key: restored.key(),
      type: "guess",
      target: 50,
    });
    assert.equal(restored.view(host.id).game.phase, "waveReveal");
  } finally {
    store.close();
  }
});
