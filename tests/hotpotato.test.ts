import { test } from "node:test";
import assert from "node:assert/strict";
import { makeGame } from "../server/games/index.ts";
import { defaultSettings, type GameId } from "../shared/catalog.ts";
import type { Game } from "../server/games/base.ts";
import { hotpotatoTypes } from "../server/games/hotpotatoChallenges.ts";
import { Store } from "../server/store.ts";
import { Room } from "../server/room.ts";

const HOLD_MS = 4_000;
const BOOM_MS = 4_500;

function fixture(
  n = 4,
  settings: any = {},
  connected: Record<string, boolean> = {},
) {
  let now = 100_000;
  let result: any = null;
  const participants = Array.from({ length: n }, (_, i) => "p" + i);
  const c = {
    participants,
    judge: null,
    host: () => participants[0],
    settings: { ...defaultSettings, ...settings },
    now: () => now,
    pick: <T>(_key: string, items: T[]) => items[0],
    pickWeighted: <T>(_key: string, groups: { weight: number; items: T[] }[]) =>
      groups.find((g) => g.items.length)?.items[0] as T,
    finish: (winners: string[], scores: any) => {
      result = { winners, scores };
    },
    connected: (id: string) => connected[id] !== false,
    setConnected: (id: string, value: boolean) => {
      connected[id] = value;
    },
  };
  const g = makeGame("hotpotato" as GameId, c as any) as Game;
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
    now: () => now,
    result: () => result,
  };
}

function boomNow(f: ReturnType<typeof fixture>) {
  const left = f.g.s.deadline - f.now();
  assert.ok(left > 0);
  f.advance(left);
  assert.equal(f.g.s.phase, "boom");
}

test("hotpotato exposes 15 procedural challenge types and hides the fuse during play", () => {
  assert.equal(hotpotatoTypes.length, 15);
  assert.equal(new Set(hotpotatoTypes.map((t) => t.id)).size, 15);
  for (const t of hotpotatoTypes) {
    const text = t.build((_k: string, items: any[]) => items[0]);
    assert.ok(t.title.trim().length > 0);
    assert.match(text, /[\u0621-\u064a]/);
    assert.ok(text.length <= 120);
  }
  const f = fixture(4);
  const { g, participants, now } = f;
  assert.equal(g.s.phase, "play");
  assert.equal(g.s.holder, participants[0]);
  assert.equal(g.s.lives[participants[0]], 3);
  assert.ok(g.s.deadline >= now() + 18_000 && g.s.deadline <= now() + 38_000);
  assert.equal(g.s.challenge.type, "color");
  assert.match(g.s.challenge.text, /أزرق/);
  for (const viewer of [participants[0], participants[1], null]) {
    const v = g.view(viewer);
    assert.equal("deadline" in v, false);
    assert.equal(v.challenge.title, "لون وثلاث أشياء");
    assert.equal(v.holder, participants[0]);
    assert.equal(v.passAt, now() + HOLD_MS);
  }
  assert.equal(g.view(participants[0]).isHolder, true);
  assert.equal(g.view(participants[1]).isHolder, false);
  assert.equal(g.view(null).isHolder, false);
  // Configured variants validate their ranges and lives.
  const fast = fixture(3, { hotpotatoSpeed: "fast", hotpotatoLives: 1 });
  assert.ok(
    fast.g.s.deadline >= fast.now() + 8_000 &&
      fast.g.s.deadline <= fast.now() + 18_000,
  );
  assert.equal(fast.g.s.lives[fast.participants[0]], 1);
  const calm = fixture(3, { hotpotatoSpeed: "calm" });
  assert.ok(
    calm.g.s.deadline >= calm.now() + 30_000 &&
      calm.g.s.deadline <= calm.now() + 55_000,
  );
});

test("hotpotato only the holder can pass after hold cooldown to a connected alive target", () => {
  const f = fixture(4, {}, { p3: false });
  const { g, participants, advance, now } = f;
  const deadline = g.s.deadline;
  assert.throws(() => g.action(participants[1], { type: "pass", target: "p2" }));
  assert.throws(() => g.action(participants[0], { type: "pass", target: "p0" }));
  assert.throws(() => g.action(participants[0], { type: "pass", target: "p3" }));
  assert.throws(() => g.action(participants[0], { type: "pass", target: "nobody" }));
  assert.throws(() => g.action(participants[0], { type: "next" }));
  assert.throws(() => g.action(participants[0], { type: "finish" }));
  // Not yet allowed before the 4-second hold cooldown.
  advance(HOLD_MS - 1);
  assert.throws(() => g.action(participants[0], { type: "pass", target: "p1" }));
  assert.deepEqual(g.view(participants[0]).targets, ["p1", "p2"]);
  const oldChallenge = g.s.challenge;
  advance(1);
  g.action(participants[0], { type: "pass", target: "p2" });
  assert.equal(g.s.holder, "p2");
  assert.equal(g.s.phase, "play");
  assert.equal(g.s.deadline, deadline);
  assert.equal(g.s.turn, 2);
  assert.notEqual(g.s.challenge, oldChallenge);
  assert.equal(g.s.passAt, now() + HOLD_MS);
  assert.deepEqual(g.view("p2").targets, ["p0", "p1"]);
  assert.equal(g.view("p0").targets, undefined);
  assert.throws(() => g.action(participants[0], { type: "pass", target: "p1" }));
  assert.throws(() => g.action(participants[1], { type: "pass", target: "p0" }));
  // Passing at/after the hidden fuse deadline is rejected; tick resolves the boom.
  advance(deadline - now());
  assert.equal(g.s.phase, "boom");
  assert.throws(() => g.action("p2", { type: "pass", target: "p0" }));
});

test("hotpotato hidden fuse explodes on the holder, shows boom state, and host starts next round", () => {
  const f = fixture(4);
  const { g, participants, advance, now } = f;
  const deadline = g.s.deadline;
  advance(deadline - now() - 1);
  assert.equal(g.s.phase, "play");
  assert.equal(g.s.lives.p0, 3);
  advance(1);
  assert.equal(g.s.phase, "boom");
  assert.equal(g.s.lives.p0, 2);
  assert.equal(g.s.lastBoom.player, "p0");
  assert.equal(g.s.lastBoom.eliminated, false);
  assert.equal(g.s.deadline, now() + BOOM_MS);
  const boomView = g.view("p0");
  assert.equal(boomView.phase, "boom");
  assert.equal(boomView.lastBoom.player, "p0");
  assert.equal(boomView.deadline, now() + BOOM_MS);
  assert.equal(boomView.targets, undefined);
  assert.equal(boomView.winner, undefined);
  assert.throws(() => g.action("p1", { type: "next" }));
  assert.throws(() => g.action("p0", { type: "pass", target: "p1" }));
  advance(BOOM_MS - 1);
  assert.equal(g.s.phase, "boom");
  advance(1);
  assert.equal(g.s.phase, "play");
  assert.equal(g.s.round, 2);
  assert.equal(g.s.holder, "p1");
  assert.equal(g.s.deadline >= now() + 18_000, true);
  assert.ok(g.s.deadline <= now() + 38_000);
  assert.equal("deadline" in g.view("p1"), false);
  assert.equal(g.s.lastBoom.player, "p0");
  assert.equal(g.view("p1").lastBoom, undefined);
  assert.equal(g.s.history.length, 1);

  // Host can also skip the boom wait.
  const f2 = fixture(4);
  boomNow(f2);
  f2.g.action("p0", { type: "next" });
  assert.equal(f2.g.s.phase, "play");
  assert.equal(f2.g.s.round, 2);
  assert.equal(f2.g.s.holder, "p1");
  // The next boom deadline still hits the holder, and pause/recovery uses the shared deadline.
  const nextDeadline = f2.g.s.deadline;
  f2.advance(nextDeadline - f2.now());
  assert.equal(f2.g.s.lives.p1, 2);
});

test("hotpotato elimination, last survivor reveal and exactly-once host finish scoring", () => {
  const f = fixture(3, { hotpotatoLives: 1 });
  const { g, advance, now, result, participants } = f;
  boomNow(f);
  assert.equal(g.s.lives.p0, 0);
  assert.equal(g.s.lastBoom.eliminated, true);
  assert.equal(g.s.phase, "boom");
  assert.deepEqual(g.view("p0").eliminated, ["p0"]);
  g.action("p0", { type: "next" });
  assert.equal(g.s.holder, "p1");
  assert.equal(g.s.round, 2);
  assert.equal(g.s.phase, "play");
  const deadline = g.s.deadline;
  advance(deadline - now());
  assert.equal(g.s.phase, "reveal");
  assert.equal(g.s.lives.p1, 0);
  assert.equal(g.s.lastBoom.eliminated, true);
  assert.equal(g.s.winner, "p2");
  assert.equal(g.s.scores.p2, 1);
  assert.equal(g.s.scores.p0, 0);
  assert.equal(g.view("p2").winner, "p2");
  assert.equal(g.view("p2").lastBoom.player, "p1");
  assert.equal("deadline" in g.view("p2"), false);
  assert.throws(() => g.action("p1", { type: "finish" }));
  assert.throws(() => g.action("p2", { type: "next" }));
  assert.equal(result(), null);
  g.action("p0", { type: "finish" });
  assert.deepEqual(result(), {
    winners: ["p2"],
    scores: { p0: 0, p1: 0, p2: 1 },
  });
  assert.throws(() => g.action("p0", { type: "pass", target: "p1" }));
  assert.equal(participants.length, 3);

  // With 2 lives, the last survivor wins with one life left after the other is eliminated.
  const f2 = fixture(3, { hotpotatoLives: 2 });
  boomNow(f2);
  f2.g.action("p0", { type: "next" });
  const d2 = f2.g.s.deadline;
  f2.advance(d2 - f2.now());
  f2.g.action("p0", { type: "next" });
  const d3 = f2.g.s.deadline;
  f2.advance(d3 - f2.now());
  assert.equal(f2.g.s.phase, "boom");
  assert.equal(f2.g.s.lives.p1, 1);
  // Still three players alive: p0 has 1, p1 has 1, p2 has 1. Next holder after p2 is p0.
  f2.g.action("p0", { type: "next" });
  assert.equal(f2.g.s.holder, "p0");
  let guard = 0;
  while (f2.g.s.phase !== "reveal" && guard++ < 20) {
    if (f2.g.s.phase === "play") {
      f2.advance(f2.g.s.deadline - f2.now());
      if (f2.g.s.phase === "boom") {
        assert.equal(f2.g.s.phase, "boom");
        f2.g.action("p0", { type: "next" });
      }
    } else if (f2.g.s.phase === "boom") {
      f2.g.action("p0", { type: "next" });
    }
  }
  assert.equal(f2.g.s.phase, "reveal");
  assert.ok(f2.g.s.winner);
  const aliveLeft = f2.participants.filter(
    (p) => (f2.g.s.lives[p] || 0) > 0,
  );
  assert.deepEqual(aliveLeft, [f2.g.s.winner]);
});

test("hotpotato settings, auth, duplicate stale rejection and Room pause/recovery keep the fuse hidden", () => {
  assert.throws(() => fixture(2));
  assert.throws(() => fixture(3, { hotpotatoLives: 0 }));
  assert.throws(() => fixture(3, { hotpotatoLives: 6 }));
  assert.throws(() => fixture(3, { hotpotatoLives: 2.5 }));
  assert.throws(() => fixture(3, { hotpotatoSpeed: "warp" }));

  const store = new Store(":memory:");
  try {
    const room = new Room(store, "hot-host");
    const host = room.join("s1", { name: "Host", hostCode: "hot-host" });
    const ps = [host];
    for (let i = 0; i < 3; i++)
      ps.push(room.join("s" + (i + 2), { name: "P" + i }));
    assert.throws(() =>
      room.command(host.id, {
        type: "start",
        game: "hotpotato",
        participants: ps.map((p) => p.id),
        judge: null,
        settings: {
          ...defaultSettings,
          hotpotatoLives: 9,
          hotpotatoSpeed: "normal",
        },
      }),
    );
    room.command(host.id, {
      type: "start",
      game: "hotpotato",
      participants: ps.map((p) => p.id),
      judge: null,
      settings: {
        ...defaultSettings,
        hotpotatoLives: 2,
        hotpotatoSpeed: "fast",
      },
    });
    const v = room.view(host.id);
    assert.equal(v.game.phase, "play");
    assert.equal("deadline" in v.game, false);
    assert.ok(ps.some((p) => p.id === v.game.holder));
    assert.equal("deadline" in room.view(null).game, false);
    room.pause("test");
    assert.equal(room.paused, true);
    assert.equal(room.remaining !== null, true);
    room.persist();
    const restored = new Room(store, "hot-host");
    assert.equal(restored.paused, true);
    assert.equal("deadline" in restored.view(host.id).game, false);
    restored.resume();
    assert.equal(restored.paused, false);
    assert.equal(restored.game!.s.deadline !== null, true);
    assert.equal("deadline" in restored.view(host.id).game, false);
    assert.throws(() =>
      restored.command(host.id, {
        matchId: restored.match!.id,
        key: "stale",
        type: "pass",
        target: ps[1].id,
      }),
    );
    assert.throws(() =>
      restored.command(ps[1].id, {
        matchId: restored.match!.id,
        key: restored.key(),
        type: "pass",
        target: ps[2].id,
      }),
    );
    restored.command(host.id, { type: "pause" });
    restored.command(host.id, { type: "resume" });
    assert.equal(restored.paused, false);
    assert.equal("deadline" in restored.view(host.id).game, false);
  } finally {
    store.close();
  }
});

test("hotpotato auto-passes from a disconnected holder after cooldown and skips disconnected targets", () => {
  const f = fixture(4, {}, { p0: false, p1: false });
  const { g, advance } = f;
  assert.deepEqual(g.view("p2").targets, undefined);
  advance(HOLD_MS - 1);
  assert.equal(g.tick(), false);
  assert.equal(g.s.holder, "p0");
  advance(1);
  assert.equal(g.tick(), false);
  assert.equal(g.s.holder, "p2");
  assert.equal(g.s.phase, "play");
  assert.equal(g.s.lives.p0, 3);
  assert.equal(g.s.passAt, f.now() + HOLD_MS);
  // New holder p2 is connected; p0 and p1 stay disconnected so they are not targetable.
  assert.deepEqual(g.view("p2").targets, ["p3"]);
  // If everyone is disconnected, the bomb stays put until the hidden fuse blows.
  f.c.setConnected("p2", false);
  f.c.setConnected("p3", false);
  const deadline = g.s.deadline;
  const beforePassAt = g.s.passAt;
  advance(Math.max(0, beforePassAt - f.now()));
  assert.equal(g.s.holder, "p2");
  advance(deadline - f.now());
  assert.equal(g.s.phase, "boom");
  assert.equal(g.s.lives.p2, 2);
  assert.equal(g.s.lastBoom.player, "p2");
});
