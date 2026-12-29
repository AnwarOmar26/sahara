import { test } from "node:test";
import assert from "node:assert/strict";
import { ViewStream, ViewReceiver } from "../shared/sync.ts";
import { catalog } from "../shared/catalog.ts";
import { Room } from "../server/room.ts";
import { Store } from "../server/store.ts";

const wire = (v: any) => JSON.parse(JSON.stringify(v));
function pair() {
  const stream = new ViewStream();
  let state: any;
  let requests = 0;
  const receiver = new ViewReceiver(
    (v) => (state = v),
    () => requests++,
  );
  function send(view: any, force = false) {
    const frame = wire(stream.next(view, force));
    if (frame?.full) receiver.full(frame.full, frame.revision);
    if (frame?.patch) receiver.patch(frame.patch);
    assert.deepEqual(state, wire(view));
    return frame;
  }
  return {
    stream,
    receiver,
    send,
    get state() {
      return state;
    },
    get requests() {
      return requests;
    },
  };
}

test("detached baselines distinguish deletion, null, array replacement and time-only no-ops", () => {
  const p = pair();
  const live: any = {
    serverTime: 1,
    history: [],
    game: {
      secret: "hidden",
      scores: { a: 0 },
      answer: "a",
      list: [1, 2],
      nested: { x: 1, y: true },
    },
  };
  p.send(live);
  live.serverTime++;
  assert.equal(p.stream.next(live), null);
  live.game.scores.a++;
  live.game.list.reverse();
  live.game.secret = undefined;
  live.game.answer = null;
  delete live.game.nested.y;
  delete live.history;
  const { patch } = p.send(live);
  assert.equal(patch.base, 1);
  assert.deepEqual(patch.game.remove, ["secret"]);
  assert.deepEqual(patch.game.set.list, [2, 1]);
  assert.equal(patch.game.set.answer, null);
  live.game.list.push(3);
  p.send(live);
  live.game.list.length = 0;
  p.send(live);
});

test("a gap or invalid removal clears stale data and requests one fresh snapshot", () => {
  const p = pair();
  const first = p.send({ serverTime: 1, game: { secret: true } });
  p.stream.next({ serverTime: 2, game: {} });
  const view = { serverTime: 3, game: { score: 2 } };
  const missed = wire(p.stream.next(view)).patch;
  p.receiver.patch(missed);
  p.receiver.patch(missed);
  assert.equal(p.requests, 1);
  assert.equal(p.state, null);
  assert.equal(p.receiver.ready, false);
  p.send(view, true);
  p.receiver.full(first.full, first.revision);
  p.receiver.patch(missed);
  assert.deepEqual(p.state, view);
  p.receiver.patch({
    base: 4,
    revision: 5,
    serverTime: 4,
    room: { set: { x: 1 } },
    game: { remove: ["absent"] },
  });
  assert.equal(p.state, null);
  assert.equal(p.requests, 2);
  p.receiver.reset();
  p.receiver.patch(missed);
  assert.equal(p.requests, 3);
  p.receiver.full(view, 1);
  assert.deepEqual(p.state, view);
});

test("authorization and lifecycle boundaries replace the entire view", () => {
  const p = pair();
  const v: any = {
    serverTime: 1,
    game: {},
    match: { id: "m", judge: "a" },
    history: [1],
  };
  p.send(v);
  delete v.history;
  for (const change of [
    { selfId: "a" },
    { hostId: "b" },
    { match: { id: "m", judge: "b" } },
    { displayEnabled: false },
    { recovering: true },
    { recovering: undefined },
    { match: { id: "n" } },
  ]) {
    Object.assign(v, change);
    assert.ok(p.send(v).full);
  }
});

for (const game of catalog)
  test("wire round trip for every viewer: " + game.id, () => {
    const store = new Store(":memory:");
    try {
      const room = new Room(store, "test-host");
      let now = 10000;
      room.now = () => now;
      const ids = Array.from(
        { length: 8 },
        (_, i) =>
          room.join("s" + i, {
            name: "Player " + i,
            hostCode: i === 0 ? "test-host" : undefined,
          }).id,
      );
      const views = [...ids, null].map((id) => ({ id, p: pair() }));
      const check = () => {
        for (const { id, p } of views) p.send(room.view(id));
      };
      check();
      const participants = ids.slice(0, Math.min(game.max, 6));
      room.command(ids[0], {
        type: "start",
        game: game.id,
        participants,
        judge: ids[6],
        settings: {},
      });
      check();
      room.command(ids[0], { type: "pause" });
      check();
      now += 1000;
      room.command(ids[0], { type: "resume" });
      check();
      if (room.game!.s.deadline) {
        now = room.game!.s.deadline;
        room.tick();
        check();
      }
      room.command(ids[0], { type: "cancel", confirm: true });
      check();
    } finally {
      store.close();
    }
  });
