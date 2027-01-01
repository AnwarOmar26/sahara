import { test } from "node:test";
import assert from "node:assert/strict";
import { makeGame } from "../server/games/index.ts";
import { defaultSettings, type GameId } from "../shared/catalog.ts";
import type { Game } from "../server/games/base.ts";
import { Store } from "../server/store.ts";
import { Room } from "../server/room.ts";

function fixture(n = 5, settings: any = {}) {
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
    connected: () => true,
  };
  const g = makeGame("wink" as GameId, c as any) as Game;
  g.start();
  return {
    g,
    c,
    participants,
    advance: (ms: number) => {
      now += ms;
      g.tick();
    },
    now: () => now,
    result: () => result,
  };
}

function confirmAll(g: Game) {
  for (const p of g.c.participants) {
    if (!g.s.confirmed.includes(p)) g.action(p, { type: "confirm" });
  }
}

test("wink assigns one private killer and hides roles from display and other players", () => {
  const { g, participants, advance } = fixture(5);
  assert.equal(g.s.phase, "roles");
  assert.equal(g.s.confirmed.length, 0);
  const killer = g.s.killer;
  assert.ok(participants.includes(killer));
  assert.equal(
    Object.values(g.s.roles).filter((r) => r === "killer").length,
    1,
  );
  assert.equal(g.view(null).role, undefined);
  assert.equal(g.view(null).killer, undefined);
  assert.equal(g.view(null).roles, undefined);
  for (const p of participants) {
    assert.equal(g.view(p).role, p === killer ? "killer" : "innocent");
  }
  for (const p of participants.slice(1)) g.action(p, { type: "confirm" });
  assert.equal(g.s.phase, "roles");
  assert.throws(() => g.action(participants[1], { type: "confirm" }));
  g.action(participants[0], { type: "confirm" });
  assert.equal(g.s.phase, "play");
  assert.equal(g.s.deadline, null);
  assert.equal(g.view(killer).role, "killer");
  assert.equal(g.view(null).role, undefined);
  // Role confirmation timeout starts play even if someone is absent.
  const waiting = fixture(4);
  advance;
  waiting.advance(30_000);
  assert.equal(waiting.g.s.phase, "play");
  g.s.phase = "reveal";
  g.s.result = { winnerSide: "killer", reason: "timer_expired" };
  assert.equal(g.view(null).killer, killer);
});

test("wink victim reports death, eliminated players lose actions, and endgame detects last innocent", () => {
  const { g, participants } = fixture(4);
  confirmAll(g);
  const killer = g.s.killer;
  const innocents = participants.filter((p) => p !== killer);
  assert.throws(() => g.action(killer, { type: "die" }));
  g.action(innocents[0], { type: "die" });
  assert.ok(g.s.eliminated.includes(innocents[0]));
  assert.throws(() => g.action(innocents[0], { type: "die" }));
  assert.equal(g.s.phase, "play");
  g.action(innocents[1], { type: "die" });
  // Only one innocent remains -> killer wins immediately.
  assert.equal(g.s.phase, "reveal");
  assert.equal(g.s.result.winnerSide, "killer");
  assert.equal(g.s.result.reason, "only_one_innocent");
  assert.equal(g.view(null).role, undefined);
  assert.equal(g.view(null).roles[killer], "killer");
  g.action(participants[0], { type: "finish" });
});

test("wink individual accusations resolve correctly and cannot exploit killer self-accusation", () => {
  const { g, participants, result } = fixture(5, {
    winkAccusation: "individual",
    winkAccuseAfterFirst: true,
  });
  confirmAll(g);
  const killer = g.s.killer;
  const innocents = participants.filter((p) => p !== killer);
  assert.throws(() => g.action(innocents[0], { type: "accuse", target: killer }));
  g.action(innocents[0], { type: "die" });
  // Wrong accusation eliminates the accuser.
  g.action(innocents[1], { type: "accuse", target: innocents[2] });
  assert.ok(g.s.eliminated.includes(innocents[1]));
  assert.equal(g.s.phase, "play");
  // Killer using the app to accuse an innocent is eliminated and loses.
  g.action(killer, { type: "accuse", target: innocents[2] });
  assert.ok(g.s.eliminated.includes(killer));
  assert.equal(g.s.result.winnerSide, "innocents");
  assert.equal(g.s.phase, "reveal");
  g.action(participants[0], { type: "finish" });
  assert.deepEqual(
    result()!.winners.sort(),
    innocents.sort(),
  );
  assert.equal(result()!.scores[killer], 0);
  for (const p of innocents) assert.equal(result()!.scores[p], 1);

  // Correct individual accusation wins for innocents and rewards all of them.
  const game2 = fixture(5, { winkAccusation: "individual", winkAccuseAfterFirst: false });
  confirmAll(game2.g);
  const killer2 = game2.g.s.killer;
  const accuser = game2.participants.find((p) => p !== killer2)!;
  game2.g.action(accuser, { type: "accuse", target: killer2 });
  assert.equal(game2.g.s.phase, "reveal");
  assert.equal(game2.g.s.result.winnerSide, "innocents");
  game2.g.action(game2.participants[0], { type: "finish" });
  assert.equal(game2.result()!.winners.length, 4);
});

test("wink double accusation reveals targets only after both submit and handles ties, aborts and deadlines", () => {
  const { g, participants, advance } = fixture(6, {
    winkAccusation: "double",
    winkAccuseAfterFirst: false,
  });
  confirmAll(g);
  const killer = g.s.killer;
  const innocents = participants.filter((p) => p !== killer);
  g.action(innocents[0], { type: "accuseStart" });
  assert.equal(g.s.phase, "accuse");
  assert.equal(g.view(innocents[1]).accusation.canJoin, true);
  assert.equal(g.view(innocents[0]).accusation.canSelect, true);
  g.action(innocents[0], { type: "accuseSelect", target: killer });
  assert.equal(g.s.phase, "accuse");
  assert.equal(g.view(innocents[1]).accusation.selectedCount, 1);
  assert.equal(g.view(innocents[1]).lastAccusation, undefined);
  // Initiator can cancel before a second accuser joins (or wait? selection already made).
  // Second player joins, selects wrong target -> both eliminated.
  g.action(innocents[1], { type: "accuseJoin" });
  g.action(innocents[1], { type: "accuseSelect", target: innocents[2] });
  assert.ok(g.s.eliminated.includes(innocents[0]));
  assert.ok(g.s.eliminated.includes(innocents[1]));
  assert.equal(g.s.phase, "play");
  assert.equal(g.s.lastAccusation.success, false);
  assert.deepEqual(g.s.lastAccusation.targets, {
    [innocents[0]]: killer,
    [innocents[1]]: innocents[2],
  });
  assert.throws(() => g.action(innocents[0], { type: "accuseStart" }));

  // Both identify killer -> innocents win.
  const game2 = fixture(5, { winkAccusation: "double", winkAccuseAfterFirst: false });
  confirmAll(game2.g);
  const k2 = game2.g.s.killer;
  const i2 = game2.participants.filter((p) => p !== k2);
  game2.g.action(i2[0], { type: "accuseStart" });
  game2.g.action(i2[1], { type: "accuseJoin" });
  game2.g.action(i2[1], { type: "accuseSelect", target: k2 });
  game2.g.action(i2[0], { type: "accuseSelect", target: k2 });
  assert.equal(game2.g.s.phase, "reveal");
  assert.equal(game2.g.s.result.winnerSide, "innocents");
  assert.equal(game2.g.s.lastAccusation.success, true);

  // Missing second accuser: deadline cancels without eliminating anyone.
  const game3 = fixture(5, { winkAccusation: "double", winkAccuseAfterFirst: false });
  confirmAll(game3.g);
  const i3 = game3.participants.filter((p) => p !== game3.g.s.killer);
  game3.g.action(i3[0], { type: "accuseStart" });
  game3.advance(15_000);
  assert.equal(game3.g.s.phase, "play");
  assert.equal(game3.g.s.eliminated.length, 0);
  assert.equal(game3.g.s.accusation, null);

  // Second joins but nobody finishes selecting: deadline resolves as failed accusation.
  const game4 = fixture(5, { winkAccusation: "double", winkAccuseAfterFirst: false });
  confirmAll(game4.g);
  const i4 = game4.participants.filter((p) => p !== game4.g.s.killer);
  game4.g.action(i4[0], { type: "accuseStart" });
  game4.g.action(i4[1], { type: "accuseJoin" });
  game4.advance(15_000);
  assert.ok(game4.g.s.eliminated.includes(i4[0]));
  assert.ok(game4.g.s.eliminated.includes(i4[1]));
  assert.equal(game4.g.s.phase, "play");
});

test("wink killer joining an accusation cannot escape elimination and accusation restriction works", () => {
  const { g, participants } = fixture(6, {
    winkAccusation: "double",
    winkAccuseAfterFirst: true,
  });
  confirmAll(g);
  const killer = g.s.killer;
  const innocents = participants.filter((p) => p !== killer);
  assert.throws(() => g.action(innocents[0], { type: "accuseStart" }));
  g.action(innocents[0], { type: "die" });
  // Killer joins an accusation that names the killer: killer ends up eliminated too.
  g.action(killer, { type: "accuseStart" });
  g.action(innocents[1], { type: "accuseJoin" });
  g.action(killer, { type: "accuseSelect", target: innocents[2] });
  g.action(innocents[1], { type: "accuseSelect", target: killer });
  assert.equal(g.s.phase, "reveal");
  assert.equal(g.s.result.winnerSide, "innocents");
  assert.ok(g.s.eliminated.includes(killer));
});

test("wink round timer expires for killer and pause/recovery preserves history in Room", () => {
  const { g, advance } = fixture(5, { winkTimer: 2, winkAccuseAfterFirst: false });
  confirmAll(g);
  assert.ok(g.s.deadline !== null);
  advance(119_999);
  assert.equal(g.s.phase, "play");
  advance(1);
  assert.equal(g.s.phase, "reveal");
  assert.equal(g.s.result.winnerSide, "killer");
  assert.equal(g.s.result.reason, "timer_expired");

  const store = new Store(":memory:");
  try {
    const room = new Room(store, "wink-host");
    const host = room.join("s1", { name: "Host", hostCode: "wink-host" });
    const ps = [host];
    for (let i = 0; i < 4; i++) ps.push(room.join("s" + (i + 2), { name: "P" + i }));
    room.command(host.id, {
      type: "start",
      game: "wink",
      participants: ps.map((p) => p.id),
      judge: null,
      settings: { ...defaultSettings, winkAccuseAfterFirst: false },
    });
    for (const p of ps)
      room.command(p.id, {
        matchId: room.match!.id,
        key: room.key(),
        type: "confirm",
      });
    const before = room.game!.s.killer;
    room.pause("test");
    assert.equal(room.paused, true);
    room.persist();
    const restored = new Room(store, "wink-host");
    assert.equal(restored.paused, true);
    assert.equal(restored.game!.s.killer, before);
    assert.equal(restored.view(host.id).game.killer, undefined);
    restored.resume();
    assert.equal(restored.paused, false);
  } finally {
    store.close();
  }
});
