import { test } from "node:test";
import assert from "node:assert/strict";
import { Room } from "../server/room.ts";
import { Store } from "../server/store.ts";
import { createApp, privateIP, lanAddresses } from "../server/index.ts";
import { io, type Socket } from "socket.io-client";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

test("default launches never share players, credentials or rewards", async () => {
  const launch = () => createApp({ hostCode: "test-host", port: 0 });
  const first = launch();
  const host = first.room.join("a", { name: "Host", hostCode: "test-host" });
  const other = first.room.join("b", { name: "Guest" });
  first.room.command(host.id, {
    type: "start",
    game: "quick",
    judge: null,
    participants: [host.id, other.id],
    settings: {},
  });
  first.room.complete([host.id], {});
  assert.equal(first.store.points(host.id), 1);
  await first.close();
  const next = launch();
  try {
    assert.equal(next.room.players.length, 0);
    assert.equal(next.room.hostId, "");
    assert.equal(next.store.points(host.id), 0);
    assert.deepEqual(next.store.history(), []);
    assert.throws(() => next.room.join("old", { credential: host.credential }));
    next.room.join("fresh", { name: "Host", hostCode: "test-host" });
  } finally {
    await next.close();
  }
});

test("score reset requires host confirmation and lobby, preserves rewards/history, and new wins start at one", () => {
  const { room, db, ids, start } = setup();
  start();
  assert.throws(() =>
    room.command(ids[0], { type: "resetScores", confirm: true }),
  );
  room.complete([ids[1]], {});
  assert.equal(db.points(ids[1]), 1);
  assert.throws(() =>
    room.command(ids[1], { type: "resetScores", confirm: true }),
  );
  assert.throws(() => room.command(ids[0], { type: "resetScores" }));
  room.command(ids[0], { type: "resetScores", confirm: true });
  assert.equal(db.points(ids[1]), 0);
  assert.equal(db.history().length, 1);
  assert.equal(
    (db.db.prepare("SELECT COUNT(*) AS n FROM rewards").get() as any).n,
    1,
  );
  assert.equal(room.players.length, 5);
  assert.equal(
    new Room(db, "test-host").view(ids[1]).players.find((p) => p.id === ids[1])
      ?.points,
    0,
  );
  start();
  room.complete([ids[1]], {});
  assert.equal(db.points(ids[1]), 1);
  room.command(ids[0], { type: "resetScores", confirm: true });
  assert.equal(db.points(ids[1]), 0);
  db.close();
});

test("failed scoreboard reset rolls back baseline, live result and saved room", () => {
  const { room, db, ids, start } = setup();
  start();
  room.complete([ids[1]], {});
  const last = room.lastResult;
  db.db.exec(
    "CREATE TRIGGER fail_reset BEFORE UPDATE ON room BEGIN SELECT RAISE(ABORT,'reset failure'); END;",
  );
  assert.throws(() =>
    room.command(ids[0], { type: "resetScores", confirm: true }),
  );
  assert.equal(db.points(ids[1]), 1);
  assert.equal(room.lastResult, last);
  assert.equal(db.load().lastResult.matchId, last.matchId);
  db.close();
});

test("remove all users revokes every identity including host, persists empty room, and allows fresh host claim", () => {
  const { room, db, ids, players, start } = setup();
  start();
  assert.throws(() =>
    room.command(ids[0], { type: "removeAllUsers", confirm: true }),
  );
  room.command(ids[0], { type: "cancel", confirm: true });
  assert.throws(() =>
    room.command(ids[1], { type: "removeAllUsers", confirm: true }),
  );
  assert.throws(() => room.command(ids[0], { type: "removeAllUsers" }));
  room.command(ids[0], { type: "removeAllUsers", confirm: true });
  assert.equal(room.players.length, 0);
  assert.equal(room.connections.size, 0);
  assert.equal(room.hostId, "");
  for (const p of players)
    assert.throws(() => room.join("old", { credential: p.credential }));
  const restored = new Room(db, "test-host");
  assert.equal(restored.players.length, 0);
  const fresh = room.join("new", { name: "لاعب جديد", hostCode: "test-host" });
  assert.equal(room.hostId, fresh.id);
  assert.equal(db.points(fresh.id), 0);
  db.close();
});

test("LAN discovery prefers Wi-Fi over a virtual or secondary Ethernet adapter", () => {
  assert.deepEqual(
    lanAddresses({
      "Ethernet 3": [
        { family: "IPv4", internal: false, address: "192.168.56.1" },
      ],
      "Wi-Fi": [{ family: "IPv4", internal: false, address: "192.168.10.79" }],
      Docker: [{ family: "IPv4", internal: false, address: "172.17.0.1" }],
    } as any),
    ["192.168.10.79", "192.168.56.1", "172.17.0.1"],
  );
});

test("entire room payload including action keys excludes private Taboo card words", () => {
  const { room, ids, db, start } = setup();
  start("taboo");
  room.command(ids[0], {
    type: "next",
    matchId: room.match.id,
    key: room.key(),
  });
  const secret = {
    word: "معلومة اختبار سرية لا تنشر",
    forbidden: ["محظور سري أول", "محظور سري ثان"],
  };
  room.game!.s.card = secret;
  for (const viewer of [ids[0], ids[1], ids[3]])
    assert.deepEqual(room.view(viewer).game.card, secret);
  for (const viewer of [null, ids[2], ids[4]]) {
    const serialized = JSON.stringify(room.view(viewer));
    assert.ok(
      !serialized.includes(secret.word),
      "secret target must not appear anywhere in unauthorized room view",
    );
    for (const forbidden of secret.forbidden)
      assert.ok(
        !serialized.includes(forbidden),
        "prohibited clues stay private",
      );
  }
  assert.ok(JSON.stringify(room.view(ids[0])).includes(secret.word));
  db.close();
});
test("failed reward transaction rolls back points, match status, snapshot and live room", () => {
  const { room, db, ids, start } = setup();
  start();
  const matchId = room.match.id;
  db.db.exec(
    "CREATE TRIGGER fail_reward BEFORE INSERT ON rewards BEGIN SELECT RAISE(ABORT,'simulated disk failure'); END;",
  );
  assert.throws(() => room.complete([ids[0], ids[1]], {}));
  assert.equal(db.points(ids[0]), 0);
  assert.equal(db.points(ids[1]), 0);
  assert.equal(room.match.id, matchId);
  assert.equal(db.load().match.id, matchId);
  assert.equal(db.history()[0].status, "running");
  db.db.exec("DROP TRIGGER fail_reward");
  room.complete([ids[0], ids[1]], {});
  assert.equal(db.points(ids[0]), 1);
  assert.equal(db.points(ids[1]), 1);
  db.close();
});
test("failed Taboo completion restores committed turn state, private card and rewards", () => {
  const { room, db, ids, start, advance } = setup();
  start("taboo", { turns: 2 });
  const matchId = room.match.id;
  const act = (type: string) =>
    room.command(ids[0], { type, matchId, key: room.key() });
  act("next");
  act("correct");
  advance(10000);
  assert.equal(room.game!.s.phase, "between");
  assert.deepEqual(room.game!.s.teamScores, [1, 0]);
  act("next");
  assert.equal(room.game!.s.phase, "turn");
  assert.equal(room.game!.s.turn, 1);
  const beforeState = structuredClone(room.game!.s);
  const beforeUsed = structuredClone(room.used);
  const card = beforeState.card;
  db.db.exec(
    "CREATE TRIGGER fail_taboo_reward BEFORE INSERT ON rewards BEGIN SELECT RAISE(ABORT,'simulated disk failure'); END;",
  );
  assert.throws(() => advance(10000), /simulated disk failure/);
  assert.equal(room.match.id, matchId);
  assert.equal(room.lastResult, null);
  assert.deepEqual(room.game!.s, beforeState);
  assert.deepEqual(room.used, beforeUsed);
  assert.deepEqual(db.load().game, beforeState);
  assert.deepEqual(db.load().used, beforeUsed);
  assert.equal(db.load().match.id, matchId);
  assert.equal(
    db.history().find((match) => match.id === matchId)?.status,
    "running",
  );
  assert.equal(room.game!.c.settings.turns, 2);
  assert.equal(room.game!.c.settings, room.match.settings);
  const speaker = (room.game as any).speaker();
  assert.equal(speaker, ids[1]);
  assert.deepEqual(room.view(speaker).game.card, card);
  const guesser = room.game!.s.teams[room.game!.s.turn % 2].find(
    (id: string) => id !== speaker,
  )!;
  assert.ok(!JSON.stringify(room.view(guesser).game).includes(card.word));
  db.db.exec("DROP TRIGGER fail_taboo_reward");
  room.tick();
  assert.equal(room.match, null);
  assert.equal(room.game, null);
  assert.equal(room.lastResult!.cancelled, false);
  assert.deepEqual(room.lastResult!.winners, [ids[0], ids[2]]);
  assert.deepEqual(
    ids.slice(0, 4).map((id) => db.points(id)),
    [1, 0, 1, 0],
  );
  assert.equal(
    db.history().find((match) => match.id === matchId)?.status,
    "completed",
  );
  assert.equal(db.load().match, null);
  assert.deepEqual(db.load().lastResult.winners, [ids[0], ids[2]]);
  db.close();
});
test("failed Telephone final scoring rolls back scores and keeps reveal state", () => {
  const { room, db, ids, start, advance } = setup();
  start("telephone", {});
  const matchId = room.match.id;
  for (let i = 0; i < 4; i++) advance(90000);
  assert.equal(room.game!.s.phase, "reveal");
  const lastChain = room.game!.s.chains.length - 1;
  const lastStep = room.game!.s.chains[0].steps.length - 1;
  while (
    room.game!.s.revealChain !== lastChain ||
    room.game!.s.revealStep !== lastStep
  )
    room.command(ids[0], { type: "revealNext", matchId, key: room.key() });
  db.db.exec(
    "CREATE TRIGGER fail_telephone_reward BEFORE INSERT ON rewards BEGIN SELECT RAISE(ABORT,'simulated disk failure'); END;",
  );
  assert.throws(
    () =>
      room.command(ids[0], {
        type: "finish",
        winners: [ids[0], ids[1]],
        matchId,
        key: room.key(),
      }),
    /simulated disk failure/,
  );
  assert.equal(room.match.id, matchId);
  assert.equal(room.lastResult, null);
  assert.equal(room.game!.s.phase, "reveal");
  assert.deepEqual(
    ids.slice(0, 4).map((id) => room.game!.s.scores[id]),
    [0, 0, 0, 0],
  );
  assert.deepEqual(
    ids.slice(0, 4).map((id) => db.load().game.scores[id]),
    [0, 0, 0, 0],
  );
  assert.equal(
    db.history().find((match) => match.id === matchId)?.status,
    "running",
  );
  db.db.exec("DROP TRIGGER fail_telephone_reward");
  room.command(ids[0], {
    type: "finish",
    winners: [ids[0], ids[1]],
    matchId,
    key: room.key(),
  });
  assert.equal(room.match, null);
  assert.deepEqual(room.lastResult!.winners, [ids[0], ids[1]]);
  assert.deepEqual(
    ids.slice(0, 4).map((id) => db.points(id)),
    [1, 1, 0, 0],
  );
  assert.deepEqual(db.load().lastResult.winners, [ids[0], ids[1]]);
  db.close();
});

test("wrong host code leaves no orphan player; offline host recovery requires laptop code", () => {
  const { room, ids, db } = setup();
  const n = room.players.length;
  assert.throws(() =>
    room.join("bad", { name: "اسم جديد", hostCode: "wrong" }),
  );
  assert.equal(room.players.length, n);
  assert.throws(() =>
    room.command(ids[1], { type: "claimHost", hostCode: "test-host" }),
  );
  room.disconnect(ids[0], "s0");
  assert.throws(() =>
    room.command(ids[1], { type: "claimHost", hostCode: "wrong" }),
  );
  room.command(ids[1], { type: "claimHost", hostCode: "test-host" });
  assert.equal(room.hostId, ids[1]);
  db.close();
});
test("SQLite disk restart preserves committed points and cancelled records", () => {
  const file = path.join(os.tmpdir(), "sahra-" + Date.now() + ".sqlite");
  let store = new Store(file);
  try {
    const room = new Room(store, "disk-code"),
      host = room.join("host", { name: "مضيف القرص", hostCode: "disk-code" }),
      player = room.join("player", { name: "لاعب القرص" });
    room.start(host.id, {
      game: "quick",
      participants: [host.id, player.id],
      judge: null,
    });
    room.complete([player.id], { [player.id]: 5000, [host.id]: 0 });
    room.start(host.id, {
      game: "quick",
      participants: [host.id, player.id],
      judge: null,
    });
    room.command(host.id, { type: "cancel", confirm: true });
    store.close();
    store = new Store(file);
    const restored = new Room(store, "disk-code");
    assert.equal(store.points(player.id), 1);
    assert.equal(store.history().length, 2);
    assert.ok(store.history().some((m) => m.status === "cancelled"));
    assert.equal(
      restored.join("back", { credential: player.credential }).id,
      player.id,
    );
  } finally {
    store.close();
    for (const suffix of ["", "-wal", "-shm"])
      if (fs.existsSync(file + suffix)) fs.unlinkSync(file + suffix);
  }
});
const setup = () => {
  const db = new Store(":memory:");
  const room = new Room(db, "test-host");
  let now = 10000;
  room.now = () => now;
  const players = Array.from({ length: 5 }, (_, i) =>
    room.join("s" + i, {
      name: "لاعب " + i,
      ...(i === 0 ? { hostCode: "test-host" } : {}),
    }),
  );
  const ids = players.map((p) => p.id);
  const start = (game = "quick", settings: any = {}) =>
    room.command(ids[0], {
      type: "start",
      game,
      participants: ids.slice(0, 4),
      judge: ids[4],
      settings,
    });
  return {
    db,
    room,
    players,
    ids,
    start,
    advance: (ms: number) => {
      now += ms;
      room.tick();
    },
  };
};
test("credentials reconnect correctly and duplicate active identities/names are blocked", () => {
  const { room, players, ids, db } = setup();
  assert.throws(() =>
    room.join("another", { credential: players[0].credential }),
  );
  assert.throws(() => room.join("another", { name: "لاعب 0" }));
  assert.throws(() => room.join("another", { credential: "invalid" }));
  room.disconnect(ids[0], "s0");
  const reconnected = room.join("new", { credential: players[0].credential });
  assert.equal(reconnected.id, ids[0]);
  assert.ok(!JSON.stringify(room.view(null)).includes("credentialHash"));
  db.close();
});
test("host authorization, participant validation, judge separation and transfer", () => {
  const { room, ids, start, db } = setup();
  assert.throws(() =>
    room.command(ids[1], {
      type: "start",
      game: "quick",
      participants: ids.slice(0, 2),
      judge: null,
    }),
  );
  assert.throws(() =>
    room.command(ids[0], {
      type: "start",
      game: "finger",
      participants: ids.slice(0, 3),
      judge: ids[1],
    }),
  );
  assert.throws(() =>
    room.command(ids[0], {
      type: "start",
      game: "quick",
      participants: [ids[1], ids[1]],
      judge: null,
    }),
  );
  start();
  assert.throws(() => room.command(ids[1], { type: "cancel", confirm: true }));
  room.command(ids[0], { type: "transferHost", target: ids[1] });
  assert.equal(room.hostId, ids[1]);
  assert.throws(() => room.command(ids[0], { type: "cancel", confirm: true }));
  room.command(ids[1], { type: "cancel", confirm: true });
  db.close();
});
test("completion transaction commits exactly +1, duplicate completion cannot award twice, cancel preserves prior points", () => {
  const { room, db, ids, start } = setup();
  start();
  const match = room.match.id;
  room.complete([ids[0], ids[1]], { [ids[0]]: 9999, [ids[1]]: 2000 });
  assert.equal(db.points(ids[0]), 1);
  assert.equal(db.points(ids[1]), 1);
  assert.equal(db.points(ids[2]), 0);
  assert.throws(() => room.complete([ids[0]], {}));
  db.finish(match, "completed", [ids[0]], {}, 10001, room.snapshot());
  assert.equal(db.points(ids[0]), 1);
  start();
  const cancelId = room.match.id;
  room.command(ids[0], { type: "cancel", confirm: true });
  assert.equal(room.match, null);
  assert.equal(db.points(ids[0]), 1);
  assert.equal(
    db.history().find((m) => m.id === cancelId)?.status,
    "cancelled",
  );
  assert.equal(room.lastResult.cancelled, true);
  assert.equal(room.game, null);
  db.close();
});
test("cancel requires explicit confirmation; all old actions and timers are stopped", () => {
  const { room, db, ids, start, advance } = setup();
  start();
  const old = {
    type: "answer",
    option: 0,
    matchId: room.match.id,
    key: room.key(),
  };
  assert.throws(() => room.command(ids[0], { type: "cancel" }));
  room.command(ids[0], { type: "cancel", confirm: true });
  assert.throws(() => room.command(ids[1], old));
  advance(999999);
  assert.equal(db.points(ids[0]), 0);
  assert.equal(db.history().length, 1);
  db.close();
});
test("stale match and phase keys rejected", () => {
  const { room, ids, db, start } = setup();
  start();
  assert.throws(() =>
    room.command(ids[1], {
      type: "answer",
      matchId: "bad",
      key: room.key(),
      option: 0,
    }),
  );
  assert.throws(() =>
    room.command(ids[1], {
      type: "answer",
      matchId: room.match.id,
      key: "old",
      option: 0,
    }),
  );
  db.close();
});
test("judge disconnect pauses timers and requires connected replacement before resume", () => {
  const { room, ids, db, start, advance, players } = setup();
  start("finger");
  const deadline = room.game!.s.deadline;
  room.disconnect(ids[4], "s4");
  assert.equal(room.paused, true);
  assert.equal(room.game!.s.deadline, null);
  advance(100000);
  assert.throws(() => room.command(ids[0], { type: "resume" }));
  room.join("s4-new", { credential: players[4].credential });
  room.command(ids[0], { type: "resume" });
  assert.equal(room.paused, false);
  assert.ok(room.game!.s.deadline > deadline);
  db.close();
});
test("restart recovers participants, credentials, scores and game as paused snapshot", () => {
  const { room, ids, players, db, start, advance } = setup();
  start();
  advance(1000);
  room.persist();
  const restored = new Room(db, "test-host");
  assert.equal(restored.paused, true);
  assert.equal(restored.game!.s.phase, "question");
  assert.deepEqual(restored.match.participants, room.match.participants);
  assert.equal(restored.connections.size, 0);
  assert.equal(
    restored.join("new", { credential: players[0].credential }).id,
    ids[0],
  );
  assert.equal(restored.game!.s.deadline, null);
  db.close();
});
test("display and spectators never get Mafia roles, spy word or unrevealed quiz truth", () => {
  const { room, ids, db } = setup();
  room.command(ids[0], {
    type: "start",
    game: "mafia",
    participants: ids.slice(0, 4),
    judge: ids[4],
    settings: { mafia: 1, doctor: false, mayor: false, vigilante: false },
  });
  assert.equal(room.view(null).game.roles, undefined);
  assert.equal(room.view(ids[0]).game.roles, undefined);
  assert.ok(room.view(ids[4]).game.roles);
  room.command(ids[0], { type: "cancel", confirm: true });
  room.command(ids[0], {
    type: "start",
    game: "bara",
    participants: ids.slice(0, 3),
    judge: null,
  });
  assert.equal(room.view(null).game.word, undefined);
  assert.equal(room.view(ids[4]).game.word, undefined);
  assert.equal(room.view(room.game!.s.spies[0]).game.word, undefined);
  db.close();
});
test("LAN guard only accepts loopback and private IPv4 ranges", () => {
  for (const ip of [
    "127.0.0.1",
    "::1",
    "::ffff:192.168.1.4",
    "10.0.0.1",
    "172.16.0.1",
    "172.31.255.1",
  ])
    assert.equal(privateIP(ip), true);
  for (const ip of ["8.8.8.8", "172.32.0.1", "100.64.0.1", "1.1.1.1"])
    assert.equal(privateIP(ip), false);
});
const connect = (url: string) =>
  new Promise<Socket>((resolve, reject) => {
    const s = io(url, {
      forceNew: true,
      transports: ["websocket"],
      reconnection: false,
    });
    s.once("connect", () => resolve(s));
    s.once("connect_error", reject);
  });
const emit = (s: Socket, event: string, data: any) =>
  new Promise<any>((resolve) => s.emit(event, data, resolve));
test("real Socket.IO clients: concurrent buzz race, duplicate request ID, reconnect and isolated projections", async () => {
  const app = createApp({ db: ":memory:", hostCode: "test-host", port: 0 });
  await new Promise<void>((r) => app.http.listen(0, "127.0.0.1", r));
  const port = (app.http.address() as any).port;
  const sockets: Socket[] = [];
  try {
    for (let i = 0; i < 4; i++)
      sockets.push(await connect(`http://127.0.0.1:${port}`));
    const players = [];
    for (let i = 0; i < 4; i++)
      players.push(
        await emit(sockets[i], "join", {
          name: "جهاز " + i,
          ...(i === 0 ? { hostCode: "test-host" } : {}),
        }),
      );
    const command = (i: number, a: any) =>
      emit(sockets[i], "command", {
        requestId: Math.random().toString(),
        matchId: app.room.match?.id,
        key: app.room.key(),
        ...a,
      });
    const start = await command(0, {
      type: "start",
      game: "finger",
      participants: players.slice(0, 3).map((p) => p.id),
      judge: players[3].id,
      settings: { rounds: 1 },
    });
    assert.equal(start.ok, true);
    const key = app.room.key();
    const races = await Promise.all([
      command(1, { type: "buzz", key }),
      command(2, { type: "buzz", key }),
    ]);
    assert.equal(races.filter((r) => r.ok).length, 1);
    const winner = app.room.game!.s.buzz;
    assert.ok([players[1].id, players[2].id].includes(winner));
    assert.equal(app.room.view(null).game.answer, undefined);
    const requestId = "once-judge";
    const judgement = { type: "judge", correct: true, requestId };
    assert.equal((await command(3, judgement)).ok, true);
    assert.equal((await command(3, judgement)).ok, true);
    assert.equal(app.room.game!.s.scores[winner], 100);
    await command(0, { type: "next" });
    assert.equal(app.store.points(winner), 1);
    sockets[1].disconnect();
    await new Promise((r) => setTimeout(r, 60));
    const back = await connect(`http://127.0.0.1:${port}`);
    sockets.push(back);
    const restored = await emit(back, "join", {
      credential: players[1].credential,
    });
    assert.equal(restored.ok, true);
    assert.equal(restored.id, players[1].id);
  } finally {
    sockets.forEach((s) => s.disconnect());
    await app.close();
  }
});

test("coins hides estimates, merges duplicates, pays nearest bets and awards exactly one session point", () => {
  const { room, db, ids, start } = setup();
  start("coins", { rounds: 1 });
  const game = room.game!;
  const n = game.s.card.answer;
  const send = (i: number, type: string, value: number, amount = 100) =>
    game.action(ids[i], { type, value, amount });
  send(0, "estimate", n);
  assert.throws(() => send(0, "estimate", n));
  assert.equal(game.view(null).answer, undefined);
  assert.deepEqual(game.view(ids[1]).options, []);
  [1, 2, 3].forEach((i) => send(i, "estimate", n + 1));
  assert.deepEqual(game.view(null).options, [n, n + 1]);
  assert.throws(() => send(0, "wager", n, 501));
  send(0, "wager", n);
  assert.throws(() => send(0, "wager", n));
  assert.equal(game.view(null).bets, undefined);
  [1, 2, 3].forEach((i) => send(i, "wager", n + 1));
  assert.equal(game.s.scores[ids[0]], 1200);
  assert.equal(game.s.scores[ids[1]], 900);
  game.action(ids[0], { type: "next" });
  assert.equal(db.points(ids[0]), 1);
  db.close();
});
test("Thirty allows 1v1 and 2v2 with an independent judge and shared team actions", () => {
  const { room, ids, start, db } = setup();
  const begin = (n: number) =>
    room.command(ids[0], {
      type: "start",
      game: "thirty",
      participants: ids.slice(0, n),
      judge: ids[4],
    });
  assert.throws(() => begin(3));
  begin(2);
  assert.deepEqual(room.view(null).game.teams, [[ids[0]], [ids[1]]]);
  room.finalize("cancelled", [], {});
  start("thirty");
  const game = room.game!;
  assert.deepEqual(room.view(null).game.teams, [
    [ids[0], ids[2]],
    [ids[1], ids[3]],
  ]);
  Object.assign(game.s, {
    phase: "auctionBid",
    bidTurn: 0,
    bid: 0,
    q: { openEnded: true },
  });
  game.action(ids[2], { type: "bid", amount: 2 });
  assert.throws(() => game.action(ids[0], { type: "bid", amount: 3 }));
  game.action(ids[3], { type: "pass" });
  assert.equal(game.s.bidTeam, 0);
  game.s.phase = "buzzerReady";
  assert.throws(() => game.action(ids[4], { type: "buzz" }));
  game.action(ids[3], { type: "buzz" });
  assert.equal(game.s.buzzTeam, 1);
  Object.assign(game.s, { phase: "result", winningTeam: 1 });
  game.action(ids[4], { type: "finish" });
  assert.deepEqual(
    ids.map((id) => db.points(id)),
    [0, 1, 0, 1, 0],
  );
  db.close();
});
test("career judge pauses on disconnect, resumes with private answer and commits both team rewards once", () => {
  const { room, ids, start, db, players, advance } = setup();
  const settings = { careerMode: "buzz", careerTeams: true, rounds: 1 };
  assert.throws(() =>
    room.command(ids[0], {
      type: "start",
      game: "career",
      participants: ids.slice(0, 4),
      judge: null,
      settings,
    }),
  );
  start("career", settings);
  const send = (i: number, type: string, extra = {}) =>
    room.command(ids[i], {
      matchId: room.match?.id,
      key: room.key(),
      type,
      ...extra,
    });
  send(2, "buzz");
  assert.throws(() => send(3, "buzz"));
  room.disconnect(ids[4], "s4");
  assert.equal(room.paused, true);
  advance(20000);
  room.join("newjudge", { credential: players[4].credential });
  assert.ok(room.view(ids[4]).game.answer);
  assert.equal(room.view(null).game.answer, undefined);
  send(0, "resume");
  send(4, "judge", { correct: true });
  send(0, "next");
  assert.throws(() => send(4, "next"));
  assert.deepEqual(
    ids.map((id) => db.points(id)),
    [1, 0, 1, 0, 0],
  );
  db.close();
});
test("retired tournaments cancel once on restart without losing scores", () => {
  const { room, db, ids, start } = setup();
  assert.throws(() => start("mini"));
  start();
  room.complete([ids[1]], {});
  start();
  const snapshot = room.snapshot();
  snapshot.match.game = "mini";
  db.save(snapshot);
  const restored = new Room(db, "test");
  assert.equal(restored.match, null);
  assert.equal(restored.lastResult.cancelled, true);
  assert.equal(new Room(db, "test").players.length, 5);
  assert.equal(db.points(ids[1]), 1);
  assert.equal(db.history().length, 2);
  db.db.close();
});
