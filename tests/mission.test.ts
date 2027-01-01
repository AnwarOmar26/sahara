import { test } from "node:test";
import assert from "node:assert/strict";
import { makeGame } from "../server/games/index.ts";
import { defaultSettings, type GameId } from "../shared/catalog.ts";
import type { Game } from "../server/games/base.ts";
import { missionBank } from "../server/banks.ts";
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
    settings: { ...defaultSettings, rounds: 2, seconds: 20, ...settings },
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
  const g = makeGame("mission" as GameId, c as any) as Game;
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

test("mission assigns unique private missions, hides other missions and validates settings", () => {
  assert.ok(missionBank.length >= 200);
  assert.equal(new Set(missionBank.map((m) => m.id)).size, missionBank.length);
  const f = fixture(4);
  const { g, participants } = f;
  assert.equal(g.s.phase, "missionPlay");
  assert.equal(g.s.round, 1);
  assert.equal(g.s.rounds, 2);
  assert.equal(g.s.deadline, f.now() + 20_000);
  assert.deepEqual(
    participants.map((p) => g.s.missions[p].text),
    missionBank.slice(0, 4).map((m) => m.text),
  );
  assert.equal(
    new Set(participants.map((p) => g.s.missions[p].text)).size,
    4,
  );
  for (let i = 0; i < 4; i++) {
    const p = participants[i];
    const v = g.view(p);
    assert.equal(v.mission.text, missionBank[i].text);
    assert.equal(v.completed, false);
    assert.equal(v.completedCount, 0);
    assert.equal(v.total, 4);
    assert.equal("missions" in v, false);
    for (let j = 0; j < 4; j++) {
      if (j !== i)
        assert.equal(
          JSON.stringify(v).includes(missionBank[j].text),
          false,
        );
    }
  }
  const display = g.view(null);
  assert.equal("mission" in display, false);
  assert.equal("missions" in display, false);
  for (const m of missionBank.slice(0, 4))
    assert.equal(JSON.stringify(display).includes(m.text), false);
  assert.equal(display.completedCount, 0);
  assert.equal(display.total, 4);

  assert.throws(() => fixture(3));
  assert.throws(() => fixture(4, { rounds: 0 }));
  assert.throws(() => fixture(4, { rounds: 21 }));
  assert.throws(() => fixture(4, { seconds: 9 }));
  assert.throws(() => fixture(4, { seconds: 601 }));
});

test("mission completion is self-only, duplicate-safe, early-all finish reveals missions and awards once", () => {
  const f = fixture(4);
  const { g, participants } = f;
  assert.throws(() => g.action("p0", { type: "next" }));
  assert.throws(() => g.action("p0", { type: "complete2" }));
  assert.throws(() => g.action("nobody", { type: "complete" }));
  g.action("p0", { type: "complete" });
  assert.equal(g.s.phase, "missionPlay");
  assert.equal(g.view("p0").completedCount, 1);
  assert.equal(g.s.completed.length, 1);
  assert.equal(g.view("p0").completed, true);
  assert.equal(g.view("p1").completed, false);
  assert.equal(g.view("p1").completedCount, 1);
  assert.equal(JSON.stringify(g.view("p1")).includes(missionBank[0].text), false);
  assert.throws(() => g.action("p0", { type: "complete" }));
  assert.throws(() => g.action("p1", { type: "next" }));
  g.action("p1", { type: "complete" });
  g.action("p2", { type: "complete" });
  assert.equal(g.s.phase, "missionPlay");
  assert.equal(g.view("p0").completedCount, 3);
  g.action("p3", { type: "complete" });
  assert.equal(g.s.phase, "missionReveal");
  assert.equal(g.s.deadline, null);
  assert.equal("deadline" in g.view("p0"), false);
  assert.deepEqual(g.s.roundPoints, { p0: 1, p1: 1, p2: 1, p3: 1 });
  assert.deepEqual(g.s.scores, { p0: 1, p1: 1, p2: 1, p3: 1 });
  const reveal = g.view("p0");
  assert.equal(reveal.missions.length, 4);
  assert.deepEqual(
    reveal.missions.map((m: any) => m.player),
    participants,
  );
  assert.equal(reveal.missions.every((m: any) => m.completed), true);
  assert.deepEqual(
    reveal.missions.map((m: any) => m.text),
    missionBank.slice(0, 4).map((m) => m.text),
  );
  assert.equal(g.view(null).missions.length, 4);
  assert.throws(() => g.action("p0", { type: "complete" }));
  assert.throws(() => g.action("p1", { type: "next" }));
  g.action("p0", { type: "next" });
  assert.equal(g.s.phase, "missionPlay");
  assert.equal(g.s.round, 2);
  assert.deepEqual(
    participants.map((p) => g.s.missions[p].text),
    missionBank.slice(4, 8).map((m) => m.text),
  );
  assert.deepEqual(g.s.completed, []);
  assert.equal(g.s.scores.p0, 1);
  assert.equal(g.view("p0").completed, false);
  assert.equal(g.view("p0").completedCount, 0);
  assert.equal(g.s.deadline, f.now() + 20_000);
});

test("mission timeout reveals completed vs missed missions, carries scores and resolves score ties", () => {
  const f = fixture(4);
  f.g.action("p0", { type: "complete" });
  f.g.action("p2", { type: "complete" });
  f.advance(19_999);
  assert.equal(f.g.s.phase, "missionPlay");
  f.advance(1);
  assert.equal(f.g.s.phase, "missionReveal");
  assert.deepEqual(f.g.s.roundPoints, { p0: 1, p1: 0, p2: 1, p3: 0 });
  assert.deepEqual(f.g.s.scores, { p0: 1, p1: 0, p2: 1, p3: 0 });
  const reveal = f.g.view("p1");
  assert.deepEqual(
    reveal.missions.map((m: any) => m.completed),
    [true, false, true, false],
  );
  assert.throws(() => f.g.action("p1", { type: "complete" }));
  f.g.action("p0", { type: "next" });
  assert.equal(f.g.s.round, 2);
  assert.equal(f.g.view("p1").completedCount, 0);

  const tie = fixture(4, { rounds: 1, seconds: 20 });
  tie.g.action("p0", { type: "complete" });
  tie.g.action("p2", { type: "complete" });
  tie.advance(20_000);
  assert.equal(tie.g.s.phase, "missionReveal");
  tie.g.action("p0", { type: "next" });
  assert.equal(tie.g.s.phase, "tie");
  assert.deepEqual((tie.g.s.tied as string[]).sort(), ["p0", "p2"]);
  assert.equal("deadline" in tie.g.view("p0"), false);
  assert.throws(() => tie.g.action("p1", { type: "decide", target: "p2" }));
  assert.throws(() => tie.g.action("p0", { type: "decide", target: "p1" }));
  tie.g.action("p0", { type: "decide", target: "p2" });
  assert.deepEqual(tie.result().winners, ["p2"]);
  assert.deepEqual(tie.result().scores, { p0: 1, p1: 0, p2: 1, p3: 0 });
  assert.equal(tie.finishCalls(), 1);

  const unique = fixture(4);
  unique.g.action("p0", { type: "complete" });
  unique.g.action("p1", { type: "complete" });
  unique.advance(20_000);
  unique.g.action("p0", { type: "next" });
  unique.g.action("p0", { type: "complete" });
  unique.advance(20_000);
  assert.deepEqual(unique.g.s.scores, { p0: 2, p1: 1, p2: 0, p3: 0 });
  unique.g.action("p0", { type: "next" });
  assert.equal(unique.g.s.phase, "finished");
  assert.equal("deadline" in unique.g.view("p0"), false);
  assert.deepEqual(unique.result().winners, ["p0"]);
  assert.deepEqual(unique.result().scores, { p0: 2, p1: 1, p2: 0, p3: 0 });
  assert.equal(unique.finishCalls(), 1);
  assert.throws(() => unique.g.action("p0", { type: "next" }));
  assert.throws(() => unique.g.action("p1", { type: "complete" }));
});

test("mission Settings, Room secrecy, pause/recovery, stale and duplicate actions, and final reward", () => {
  const store = new Store(":memory:");
  try {
    const room = new Room(store, "mission-host");
    const host = room.join("s1", { name: "Host", hostCode: "mission-host" });
    const ps = [host];
    for (let i = 0; i < 3; i++)
      ps.push(room.join("s" + (i + 2), { name: "P" + i }));
    assert.throws(() =>
      room.command(host.id, {
        type: "start",
        game: "mission",
        participants: ps.map((p) => p.id),
        judge: null,
        settings: { ...defaultSettings, rounds: 0, seconds: 30 },
      }),
    );
    room.command(host.id, {
      type: "start",
      game: "mission",
      participants: ps.map((p) => p.id),
      judge: null,
      settings: { ...defaultSettings, rounds: 2, seconds: 30 },
    });
    const missions = room.game!.s.missions as Record<
      string,
      { id: string; text: string }
    >;
    for (const p of ps) {
      const v = room.view(p.id);
      assert.equal(v.game.mission.text, missions[p.id].text);
      for (const other of ps) {
        if (other.id === p.id) continue;
        assert.equal(
          JSON.stringify(v).includes(missions[other.id].text),
          false,
        );
      }
    }
    const displayView = room.view(null);
    assert.equal("mission" in displayView.game, false);
    for (const p of ps)
      assert.equal(
        JSON.stringify(displayView).includes(missions[p.id].text),
        false,
      );
    room.pause("test");
    assert.equal(room.paused, true);
    room.persist();
    const restored = new Room(store, "mission-host");
    assert.equal(restored.paused, true);
    const restoredMissions = restored.game!.s.missions as Record<
      string,
      { id: string; text: string }
    >;
    for (const p of ps)
      assert.equal(
        restored.view(p.id).game.mission.text,
        restoredMissions[p.id].text,
      );
    restored.resume();
    assert.throws(() =>
      restored.command(host.id, {
        matchId: restored.match!.id,
        key: "stale",
        type: "complete",
      }),
    );
    const completeAll = (round: number) => {
      for (const p of ps) {
        restored.command(p.id, {
          matchId: restored.match!.id,
          key: restored.key(),
          type: "complete",
        });
      }
      assert.equal(restored.game!.s.phase, "missionReveal");
      assert.equal(
        Object.values(restored.game!.s.roundPoints as Record<string, number>).every(
          (n) => n === 1,
        ),
        true,
      );
      restored.command(host.id, {
        matchId: restored.match!.id,
        key: restored.key(),
        type: "next",
      });
      return round;
    };
    completeAll(1);
    assert.equal(restored.game!.s.round, 2);
    assert.equal(restored.game!.s.phase, "missionPlay");
    const newMissions = restored.game!.s.missions as Record<
      string,
      { id: string; text: string }
    >;
    for (const p of ps)
      assert.notEqual(newMissions[p.id].text, restoredMissions[p.id].text);
    restored.command(ps[0].id, {
      matchId: restored.match!.id,
      key: restored.key(),
      type: "complete",
    });
    assert.throws(() =>
      restored.command(ps[0].id, {
        matchId: restored.match!.id,
        key: restored.key(),
        type: "complete",
      }),
    );
    for (const p of ps.slice(1)) {
      restored.command(p.id, {
        matchId: restored.match!.id,
        key: restored.key(),
        type: "complete",
      });
    }
    assert.equal(restored.game!.s.phase, "missionReveal");
    assert.deepEqual(restored.game!.s.scores, {
      [ps[0].id]: 2,
      [ps[1].id]: 2,
      [ps[2].id]: 2,
      [ps[3].id]: 2,
    });
    restored.command(host.id, {
      matchId: restored.match!.id,
      key: restored.key(),
      type: "next",
    });
    assert.equal(restored.game!.s.phase, "tie");
    const tied = restored.game!.s.tied as string[];
    assert.deepEqual([...tied].sort(), ps.map((p) => p.id).sort());
    restored.command(host.id, {
      matchId: restored.match!.id,
      key: restored.key(),
      type: "decide",
      target: ps[2].id,
    });
    assert.equal(restored.match, null);
    assert.deepEqual(restored.lastResult.winners, [ps[2].id]);
    assert.equal(restored.lastResult.scores[ps[2].id], 2);
  } finally {
    store.close();
  }
});
