import { test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { io } from "socket.io-client";
import type { AddressInfo } from "node:net";
import { createApp } from "../server/index.ts";

test("start is atomic and a failed action save cannot leak or replay uncommitted state", async () => {
  const app = createApp({ hostCode: "test-host", port: 0 });
  const { room, store } = app;
  try {
    const owner = room.join("host", { name: "Host", hostCode: "test-host" }).id;
    const guest = room.join("guest", { name: "Guest" }).id;
    const start = {
      type: "start",
      game: "quick",
      participants: [owner, guest],
      judge: null,
    };
    const fail = () =>
      store.db.exec(
        "CREATE TRIGGER fail_save BEFORE UPDATE ON room BEGIN SELECT RAISE(ABORT,'private failure'); END",
      );
    fail();
    assert.throws(() => room.command(owner, start));
    assert.equal(room.snapshot().match, null);
    assert.deepEqual(room.used, {});
    assert.deepEqual(store.history(), []);
    assert.equal(store.db.isTransaction, false);
    store.db.exec("DROP TRIGGER fail_save");
    room.command(owner, start);
    fail();
    assert.throws(() =>
      room.command(guest, {
        type: "answer",
        option: 1,
        matchId: room.match.id,
        key: room.key(),
      }),
    );
    assert.equal(room.view(guest).game, null);
    assert.ok(room.recovering);
    assert.throws(() => room.command(guest, { type: "recover" }));
    store.db.exec("DROP TRIGGER fail_save");
    room.command(owner, { type: "recover" });
    assert.ok(room.paused);
    assert.equal(room.view(guest).game.submitted, false);
    room.command(owner, { type: "resume" });
    room.command(guest, {
      type: "answer",
      option: 1,
      matchId: room.match.id,
      key: room.key(),
    });
    assert.ok(room.view(guest).game.submitted);
  } finally {
    await app.close();
  }
});

function finalTurn() {
  const app = createApp({ hostCode: "test-host", port: 0 });
  const { room, store } = app;
  let now = 10000;
  room.now = () => now;
  const players = Array.from({ length: 4 }, (_, i) =>
    room.join("s" + i, {
      name: "Player " + i,
      hostCode: i === 0 ? "test-host" : undefined,
    }),
  );
  const ids = players.map((p) => p.id);
  room.command(ids[0], {
    type: "start",
    game: "taboo",
    participants: ids,
    judge: null,
    settings: { turns: 2 },
  });
  const act = (type: string) =>
    room.command(ids[0], { type, key: room.key(), matchId: room.match.id });
  act("next");
  act("correct");
  now = room.game!.s.deadline;
  room.tick();
  act("next");
  store.db.exec(
    "CREATE TRIGGER fail_reward BEFORE INSERT ON rewards BEGIN SELECT RAISE(ABORT,'private failure'); END",
  );
  return { ...app, players, ids, expire: () => (now = room.game!.s.deadline) };
}

test("failed reward and snapshot read quarantine gameplay until host recovery", async () => {
  const { room, store, ids, players, expire, close } = finalTurn();
  try {
    room.game!.s.card = { ...room.game!.s.card, word: "private-test-card" };
    room.persist();
    const load = store.load.bind(store);
    const saved = load();
    store.load = () => {
      throw new Error("private read failure");
    };
    expire();
    assert.throws(() => room.tick(), /private failure/);
    assert.equal(room.paused, true);
    for (const id of [null, ...ids]) {
      const view = room.view(id);
      assert.equal(view.game, null);
      assert.equal(view.match, null);
      assert.equal(view.history, undefined);
      assert.equal(view.key, "");
      assert.ok(!JSON.stringify(view).includes(saved.game.card.word));
    }
    for (const type of ["resume", "cancel", "next", "display", "recover"])
      assert.throws(() =>
        room.command(ids[0], { type, confirm: true, enabled: false }),
      );
    assert.throws(() => room.join("new", { name: "New player" }));
    room.disconnect(ids[0], "s0");
    room.join("back", { credential: players[0].credential });
    assert.deepEqual(load(), saved);
    store.load = load;
    assert.throws(() => room.command(ids[1], { type: "recover" }));
    room.command(ids[0], { type: "recover" });
    assert.equal(room.paused, true);
    assert.equal(room.remaining, 0);
    assert.equal(room.game!.s.phase, "turn");
    assert.deepEqual(room.view(ids[1]).game.card, saved.game.card);
    assert.ok(
      !JSON.stringify(room.view(ids[3])).includes(saved.game.card.word),
    );
    assert.equal(store.points(ids[0]), 0);
  } finally {
    await close();
  }
});

test("real server interval survives failed finalization and waits for host retry", async () => {
  const { room, store, ids, expire, close } = finalTurn();
  try {
    let attempts = 0;
    const finish = store.finish.bind(store);
    store.finish = (...args) => {
      attempts++;
      return finish(...args);
    };
    expire();
    for (let i = 0; i < 50 && !attempts; i++) await delay(20);
    assert.equal(attempts, 1);
    assert.equal(room.paused, true);
    assert.doesNotMatch(JSON.stringify(room.view(ids[0])), /private failure/);
    store.db.exec("DROP TRIGGER fail_reward");
    await delay(250);
    assert.equal(attempts, 1);
    assert.equal(store.history()[0].status, "running");
    room.command(ids[0], { type: "recover" });
    room.command(ids[0], { type: "resume" });
    for (let i = 0; i < 50 && room.match; i++) await delay(20);
    assert.equal(room.match, null);
    assert.equal(attempts, 2);
    assert.deepEqual(
      ids.map((id) => store.points(id)),
      [1, 0, 1, 0],
    );
    assert.deepEqual(
      room.view(ids[0]).players.map((p) => p.points),
      [1, 0, 1, 0],
    );
  } finally {
    await close();
  }
});

test("failed cancellation broadcasts a safe recovery view and freezes remaining time", async () => {
  const { http, room, store, ids, players, close } = finalTurn();
  await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
  const port = (http.address() as AddressInfo).port;
  const socket = io(`http://127.0.0.1:${port}`, { reconnection: false });
  try {
    room.disconnect(ids[0], "s0");
    const join = await socket.timeout(3000).emitWithAck("join", {
      credential: players[0].credential,
    });
    assert.ok(join.ok);
    const matchId = room.match.id;
    const remaining = room.game!.s.deadline - room.now();
    const load = store.load.bind(store);
    store.load = () => {
      throw new Error("private read failure");
    };
    store.db.exec(
      "CREATE TRIGGER fail_cancel BEFORE UPDATE ON matches BEGIN SELECT RAISE(ABORT,'private failure'); END",
    );
    const states: any[] = [];
    socket.on("state", (state) => states.push(state));
    const result = await socket.timeout(3000).emitWithAck("command", {
      type: "cancel",
      matchId,
      requestId: "cancel",
      confirm: true,
    });
    assert.equal(result.ok, false);
    assert.doesNotMatch(result.error, /private|SQLITE/);
    const view = states.at(-1);
    assert.equal(view.recovering, true);
    assert.equal(view.game, null);
    assert.equal(view.match, null);
    assert.doesNotMatch(JSON.stringify(view), /private|SQLITE/);
    store.load = load;
    const later = room.now() + 120000;
    room.now = () => later;
    store.db.exec("BEGIN");
    assert.throws(() => room.command(ids[0], { type: "recover" }));
    store.db.exec("ROLLBACK");
    room.command(ids[0], { type: "recover" });
    assert.equal(room.remaining, remaining);
    room.command(ids[0], { type: "resume" });
    assert.equal(room.game!.s.deadline, later + remaining);
    store.db.exec("DROP TRIGGER fail_cancel");
    room.command(ids[0], { type: "cancel", confirm: true });
    assert.equal(store.history()[0].status, "cancelled");
    assert.ok(ids.every((id) => store.points(id) === 0));
  } finally {
    socket.disconnect();
    await close();
  }
});
