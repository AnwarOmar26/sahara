import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Room } from "../server/room.ts";
import { Store } from "../server/store.ts";

function createRoom(store: Store, count: number) {
  const room = new Room(store, "test-host");
  let now = 10000;
  room.now = () => now;
  const players = Array.from({ length: count }, (_, index) =>
    room.join("s" + index, {
      name: (index === 0 ? "Host" : "Player ") + index,
      ...(index === 0 ? { hostCode: "test-host" } : {}),
    }),
  );
  const ids = players.map((player) => player.id);
  const start = (settings: any = { rounds: 1 }) =>
    room.command(ids[0], {
      type: "start",
      game: "quick",
      participants: ids,
      judge: null,
      settings,
    });
  const pointsOf = (id: string) =>
    room
      .view(id)
      .players.find((player: any) => player.id === id)?.points;
  return { room, players, ids, start, pointsOf };
}

test("10-player Quick match broadcasts use cached session points only", () => {
  const store = new Store(":memory:");
  const { room, ids, start } = createRoom(store, 10);
  let reads = 0;
  const originalPoints = store.points.bind(store);
  store.points = (id: string) => {
    reads++;
    return originalPoints(id);
  };
  start();
  const publish = () => {
    for (const id of ids) room.view(id);
    room.view(null);
  };
  publish();
  const answer = room.game!.s.q.options.indexOf(room.game!.s.q.answer);
  for (const id of ids) {
    room.command(id, {
      type: "answer",
      option: answer,
      matchId: room.match.id,
      key: room.key(),
    });
    publish();
  }
  assert.equal(room.game!.s.phase, "reveal");
  room.command(ids[0], {
    type: "next",
    matchId: room.match.id,
    key: room.key(),
  });
  publish();
  assert.equal(room.game!.s.phase, "tie");
  room.command(ids[0], {
    type: "decide",
    target: ids[0],
    matchId: room.match.id,
    key: room.key(),
  });
  publish();
  assert.equal(room.match, null);
  assert.equal(reads, 0);
  assert.equal(room.view(ids[0]).players.filter((p: any) => p.points === 1).length, 1);
  assert.equal(originalPoints(ids[0]), 1);
  store.close();
});

test("cached points stay consistent after finish, duplicate completion, cancel and rollback", () => {
  const store = new Store(":memory:");
  const { room, ids, start, pointsOf } = createRoom(store, 5);
  start();
  room.complete([ids[0], ids[1]], {});
  assert.deepEqual(ids.map(pointsOf), [1, 1, 0, 0, 0]);
  assert.deepEqual(
    ids.map((id) => store.points(id)),
    [1, 1, 0, 0, 0],
  );
  assert.throws(() => room.complete([ids[2]], {}));
  assert.deepEqual(ids.map(pointsOf), [1, 1, 0, 0, 0]);

  start();
  const cancelledMatch = room.match.id;
  room.command(ids[0], { type: "cancel", confirm: true });
  assert.deepEqual(ids.map(pointsOf), [1, 1, 0, 0, 0]);
  assert.equal(
    store.history().find((match) => match.id === cancelledMatch)?.status,
    "cancelled",
  );

  start();
  store.db.exec(
    "CREATE TRIGGER fail_cache_reward BEFORE INSERT ON rewards BEGIN SELECT RAISE(ABORT,'fail'); END;",
  );
  assert.throws(() => room.complete([ids[2]], {}));
  assert.deepEqual(ids.map(pointsOf), [1, 1, 0, 0, 0]);
  assert.ok(room.match);
  store.db.exec("DROP TRIGGER fail_cache_reward");
  room.complete([ids[2]], {});
  assert.deepEqual(ids.map(pointsOf), [1, 1, 1, 0, 0]);
  assert.deepEqual(
    ids.map((id) => store.points(id)),
    [1, 1, 1, 0, 0],
  );
  store.close();
});

test("cached points stay consistent after reset, removal, reconnect and failed reset", () => {
  const store = new Store(":memory:");
  const { room, players, ids, start, pointsOf } = createRoom(store, 5);
  start();
  room.complete([ids[0]], {});
  assert.deepEqual(ids.map(pointsOf), [1, 0, 0, 0, 0]);

  room.disconnect(ids[0], "s0");
  // Host reconnects from a new socket using the stored credential.
  const reconnected = room.join("new-socket", {
    credential: players[0].credential,
  });
  assert.equal(reconnected.id, ids[0]);
  assert.equal(pointsOf(ids[0]), 1);

  const previousResult = room.lastResult;
  store.db.exec(
    "CREATE TRIGGER fail_cache_reset BEFORE UPDATE ON room BEGIN SELECT RAISE(ABORT,'fail'); END;",
  );
  assert.throws(() =>
    room.command(ids[0], { type: "resetScores", confirm: true }),
  );
  assert.equal(pointsOf(ids[0]), 1);
  assert.equal(store.points(ids[0]), 1);
  assert.equal(room.lastResult, previousResult);
  store.db.exec("DROP TRIGGER fail_cache_reset");

  room.command(ids[0], { type: "resetScores", confirm: true });
  assert.deepEqual(ids.map(pointsOf), [0, 0, 0, 0, 0]);
  assert.deepEqual(
    ids.map((id) => store.points(id)),
    [0, 0, 0, 0, 0],
  );
  start();
  room.complete([ids[1]], {});
  assert.deepEqual(ids.map(pointsOf), [0, 1, 0, 0, 0]);

  room.command(ids[0], { type: "remove", target: ids[4] });
  assert.ok(!room.view(ids[0]).players.some((player: any) => player.id === ids[4]));
  room.command(ids[0], { type: "removeAllUsers", confirm: true });
  assert.deepEqual(room.view(null).players, []);
  const fresh = room.join("fresh", { name: "Fresh", hostCode: "test-host" });
  assert.equal(pointsOf(fresh.id), 0);
  store.close();
});

test("successful reset updates cache without post-commit SQLite reads", () => {
  const store = new Store(":memory:");
  const { room, ids, start, pointsOf } = createRoom(store, 3);
  start();
  room.complete([ids[0]], {});
  assert.equal(room.lastResult?.winners[0], ids[0]);

  const originalPoints = store.points.bind(store);
  let reads = 0;
  store.points = () => {
    reads++;
    throw new Error("reset must not read SQLite after committing");
  };
  room.command(ids[0], { type: "resetScores", confirm: true });
  assert.equal(reads, 0);
  assert.equal(room.lastResult, null);
  assert.deepEqual(ids.map(pointsOf), [0, 0, 0]);

  store.points = originalPoints;
  assert.deepEqual(
    ids.map((id) => store.points(id)),
    [0, 0, 0],
  );
  const restored = new Room(store, "test-host");
  assert.equal(restored.lastResult, null);
  assert.deepEqual(
    ids.map(
      (id) =>
        restored
          .view(id)
          .players.find((player: any) => player.id === id)?.points,
    ),
    [0, 0, 0],
  );
  store.close();
});

test("duplicate winner and already-finished transactions roll back without cache changes", () => {
  const store = new Store(":memory:");
  const { room, ids, start, pointsOf } = createRoom(store, 3);
  start();
  const matchId = room.match.id;
  assert.throws(() => room.complete([ids[0], ids[0]], {}));
  assert.ok(room.match);
  assert.equal(room.match.id, matchId);
  assert.equal(room.lastResult, null);
  assert.deepEqual(ids.map(pointsOf), [0, 0, 0]);
  assert.equal(store.points(ids[0]), 0);
  assert.equal(
    (
      store.db.prepare("SELECT COUNT(*) AS n FROM rewards").get() as any
    ).n,
    0,
  );
  assert.equal(
    store.history().find((match) => match.id === matchId)?.status,
    "running",
  );

  store.db
    .prepare("UPDATE matches SET status='cancelled' WHERE id=?")
    .run(matchId);
  assert.throws(() => room.complete([ids[0]], {}));
  assert.ok(room.match);
  assert.deepEqual(ids.map(pointsOf), [0, 0, 0]);
  assert.ok(room.recovering);
  assert.throws(() => room.command(ids[0], { type: "recover" }));
  store.db
    .prepare("UPDATE matches SET status='running' WHERE id=?")
    .run(matchId);

  room.command(ids[0], { type: "recover" });
  room.command(ids[0], { type: "resume" });
  room.complete([ids[0]], {});
  assert.deepEqual(ids.map(pointsOf), [1, 0, 0]);
  assert.deepEqual(
    ids.map((id) => store.points(id)),
    [1, 0, 0],
  );
  store.close();
});

test("repeated wins, reset, subsequent win and file-backed restore stay consistent", () => {
  const file = path.join(
    os.tmpdir(),
    `sahra-points-cycle-${process.pid}-${Date.now()}.sqlite`,
  );
  let store = new Store(file);
  try {
    const first = createRoom(store, 3);
    first.start();
    first.room.complete([first.ids[0]], {});
    first.start();
    first.room.complete([first.ids[0]], {});
    assert.deepEqual(first.ids.map(first.pointsOf), [2, 0, 0]);

    first.room.command(first.ids[0], { type: "resetScores", confirm: true });
    assert.equal(first.room.lastResult, null);
    assert.deepEqual(first.ids.map(first.pointsOf), [0, 0, 0]);
    first.start();
    first.room.complete([first.ids[1]], {});
    assert.deepEqual(first.ids.map(first.pointsOf), [0, 1, 0]);

    const credential = first.players[1].credential;
    store.close();
    store = new Store(file);
    const restored = new Room(store, "test-host");
    const restoredPoints = new Map<string, number>(
      restored
        .view(null)
        .players.map((player: any) => [player.id, player.points]),
    );
    assert.deepEqual(
      first.ids.map((id) => restoredPoints.get(id)),
      [0, 1, 0],
    );
    assert.deepEqual(
      first.ids.map((id) => store.points(id)),
      [0, 1, 0],
    );
    assert.equal(restored.lastResult?.winners[0], first.ids[1]);
    restored.join("restored-socket", { credential });
    assert.equal(
      restored
        .view(first.ids[1])
        .players.find((player: any) => player.id === first.ids[1])?.points,
      1,
    );
  } finally {
    store.close();
    for (const suffix of ["", "-wal", "-shm"])
      if (fs.existsSync(file + suffix)) fs.unlinkSync(file + suffix);
  }
});

test("removing a previous winner and rejoining with a fresh identity stays isolated", () => {
  const store = new Store(":memory:");
  const { room, players, ids, start, pointsOf } = createRoom(store, 3);
  start();
  room.complete([ids[1]], {});
  const removedId = ids[1];
  const oldCredential = players[1].credential;
  const oldName = "Player 1";
  assert.equal(pointsOf(removedId), 1);

  room.command(ids[0], { type: "remove", target: removedId });
  assert.ok(!room.view(ids[0]).players.some((p: any) => p.id === removedId));
  assert.equal((room as any).pointsCache.has(removedId), false);
  assert.throws(() => room.join("old-phone", { credential: oldCredential }));

  const fresh = room.join("fresh-phone", { name: oldName });
  assert.notEqual(fresh.id, removedId);
  assert.equal(pointsOf(fresh.id), 0);
  assert.equal(store.points(fresh.id), 0);
  assert.equal(store.points(removedId), 1);

  room.command(ids[0], { type: "resetScores", confirm: true });
  assert.equal((room as any).pointsCache.has(removedId), false);
  assert.equal(pointsOf(fresh.id), 0);
  assert.ok(!room.view(ids[0]).players.some((p: any) => p.id === removedId));
  assert.equal(store.points(removedId), 0);
  store.close();
});

test("file-backed restore and reconnect read committed points from SQLite", () => {
  const file = path.join(
    os.tmpdir(),
    `sahra-points-${process.pid}-${Date.now()}.sqlite`,
  );
  let store = new Store(file);
  try {
    const first = createRoom(store, 3);
    first.start();
    first.room.complete([first.ids[1]], {});
    first.start();
    const savedCredential = first.players[1].credential;
    store.close();
    store = new Store(file);
    let reads = 0;
    const originalPoints = store.points.bind(store);
    store.points = (id: string) => {
      reads++;
      return originalPoints(id);
    };
    const restored = new Room(store, "test-host");
    assert.equal(restored.paused, true);
    const initialReads = reads;
    assert.equal(
      restored
        .view(first.ids[1])
        .players.find((player: any) => player.id === first.ids[1])?.points,
      1,
    );
    restored.view(null);
    assert.equal(reads, initialReads);
    assert.equal(
      restored
        .view(first.ids[1])
        .players.find((player: any) => player.id === first.ids[1])?.points,
      1,
    );
    restored.join("restored-socket", { credential: savedCredential });
    assert.equal(
      restored
        .view(first.ids[1])
        .players.find((player: any) => player.id === first.ids[1])?.points,
      1,
    );
    assert.equal(reads, initialReads);
  } finally {
    store.close();
    for (const suffix of ["", "-wal", "-shm"])
      if (fs.existsSync(file + suffix)) fs.unlinkSync(file + suffix);
  }
});
