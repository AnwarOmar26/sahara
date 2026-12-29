import { test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import type { AddressInfo } from "node:net";
import { io } from "socket.io-client";
import { createApp } from "../server/index.ts";
import { ViewReceiver } from "../shared/sync.ts";

async function until(condition: () => boolean) {
  for (let i = 0; i < 300; i++) {
    if (condition()) return;
    await delay(10);
  }
  assert.fail("Timed out waiting for synchronized view");
}

async function fixture() {
  const app = createApp({ hostCode: "test-host", port: 0 });
  const { room, http } = app;
  room.now = () => 10000;
  await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
  const url = "http://127.0.0.1:" + (http.address() as AddressInfo).port;
  const sockets: ReturnType<typeof io>[] = [];
  let seq = 0;
  async function connect(name?: string, credential?: string) {
    const socket = io(url, {
      auth: { sync: 1 },
      transports: ["websocket"],
      reconnection: false,
      forceNew: true,
    });
    sockets.push(socket);
    const c = {
      socket,
      state: null as any,
      full: 0,
      patches: 0,
      requests: 0,
      drop: false,
      strokes: [] as any[],
      id: "",
      credential: "",
      async command(type: string, data: any = {}) {
        const result = await socket.timeout(2500).emitWithAck("command", {
          type,
          requestId: String(++seq),
          matchId: room.match?.id,
          key: room.key(),
          ...data,
        });
        assert.equal(result.ok, true, result.error);
      },
    };
    const views = new ViewReceiver(
      (view) => (c.state = view),
      () => {
        c.requests++;
        socket.emit("resync");
      },
    );
    socket.on("state", (view, rev) => {
      c.full++;
      views.full(view, rev);
    });
    socket.on("patch", (patch) => {
      c.patches++;
      if (c.drop) {
        c.drop = false;
        return;
      }
      views.patch(patch);
    });
    socket.on("stroke", (chunk) => c.strokes.push(chunk));
    socket.on("disconnect", () => views.reset());
    await until(() => c.full === 1);
    if (name || credential) {
      const result = await socket.timeout(2500).emitWithAck("join", {
        name,
        credential,
        hostCode: name === "Host" ? "test-host" : undefined,
      });
      assert.ok(result.ok);
      c.id = result.id;
      c.credential = result.credential;
      await until(() => c.state?.selfId === c.id);
    }
    return c;
  }
  return {
    connect,
    room,
    async close() {
      for (const s of sockets) s.disconnect();
      await app.close();
    },
  };
}

test("private submissions skip unchanged recipients even as server time advances", async () => {
  const { connect, room, close } = await fixture();
  try {
    const host = await connect("Host"),
      other = await connect("Other"),
      third = await connect("Third");
    await host.command("start", {
      game: "coins",
      participants: [host.id, other.id, third.id],
      judge: null,
      settings: {},
    });
    await until(() => other.state?.game?.phase === "estimate");
    const before = other.full + other.patches;
    room.now = () => 10500;
    await host.command("estimate", { value: 42 });
    await until(() => host.state?.game?.mine === 42);
    assert.equal(host.state.serverTime, 10500);
    // The pause is a delivery barrier on the other socket.
    await host.command("pause");
    await until(() => other.state?.paused);
    assert.equal(other.full + other.patches, before + 1);
    assert.equal(other.state.game.mine, undefined);
    assert.equal(other.state.game.guesses, undefined);
    assert.equal(other.requests, 0);
  } finally {
    await close();
  }
});

test("a missing real patch triggers a private full refresh without mutating the room", async () => {
  const { connect, room, close } = await fixture();
  try {
    const host = await connect("Host"),
      guest = await connect("Guest");
    await host.command("start", {
      game: "quick",
      participants: [host.id, guest.id],
      judge: null,
      settings: {},
    });
    await until(() => guest.state?.game?.phase === "question");
    const count = guest.full;
    guest.drop = true;
    await host.command("pause");
    await host.command("resume");
    await until(() => guest.full > count);
    assert.equal(guest.requests, 1);
    assert.equal(guest.full, count + 1);
    assert.deepEqual(
      guest.state,
      JSON.parse(JSON.stringify(room.view(guest.id))),
    );
    assert.equal(room.paused, false);
    assert.equal(guest.state.history, undefined);
    await guest.command("answer", { option: 0 });
    await until(() => guest.state?.game?.submitted);
    guest.socket.disconnect();
    await until(() => !room.connected(guest.id));
    assert.equal(guest.state, null);
    const back = await connect(undefined, guest.credential);
    assert.equal(back.full, 2);
    assert.equal(back.requests, 0);
    assert.equal(back.state.game.submitted, true);
    assert.equal(back.state.game.answer, undefined);
    room.enterRecovery();
    await until(() => back.state?.recovering);
    assert.equal(back.state.game, null);
    const before = back.full;
    await host.command("recover");
    await until(() => back.full > before);
    assert.equal(back.state.game.submitted, true);
    assert.equal(back.state.paused, true);
  } finally {
    await close();
  }
});

test("judge and host changes, identity removal and display revocation erase old access", async () => {
  const { connect, close } = await fixture();
  try {
    const host = await connect("Host"),
      other = await connect("Other"),
      judge = await connect("Judge"),
      next = await connect("Next"),
      display = await connect();
    await host.command("start", {
      game: "finger",
      participants: [host.id, other.id],
      judge: judge.id,
      settings: {},
    });
    await until(() => !!judge.state?.game?.answer);
    const count = judge.full;
    await host.command("judgeTransfer", { target: next.id });
    await until(() => judge.full > count && !!next.state?.game?.answer);
    assert.equal(judge.state.game.answer, undefined);
    assert.equal(judge.state.game.question, undefined);
    await host.command("display", { enabled: false });
    await until(() => display.state?.displayEnabled === false);
    assert.equal(display.state.game, null);
    assert.equal(display.state.key, "");
    await host.command("transferHost", { target: other.id });
    await until(
      () => !!other.state?.history && host.state?.hostId === other.id,
    );
    assert.equal(host.state.history, undefined);
    await other.command("cancel", { confirm: true });
    await other.command("remove", { target: next.id });
    await until(() => next.state?.selfId === null);
    assert.equal(next.state.lastResult, null);
    assert.equal(next.state.game, null);
    assert.equal(next.requests, 0);
  } finally {
    await close();
  }
});

test("drawing snapshots suppress unchanged viewers while preserving strokes, undo, reconnect and refresh", async () => {
  const { connect, room, close } = await fixture();
  const wire = (value: any) => JSON.parse(JSON.stringify(value));
  try {
    const host = await connect("Host");
    const players = [
      host,
      await connect("Two"),
      await connect("Three"),
      await connect("Four"),
    ];
    const spectator = await connect("Spectator");
    const display = await connect();
    await host.command("start", {
      game: "artist",
      participants: players.map((c) => c.id),
      judge: null,
      settings: { artistMode: "free", turnSeconds: 30, passes: 1 },
    });
    const viewers = [...players, spectator, display];
    await until(
      () =>
        viewers.every((c) => c.state?.game?.phase === "draw") &&
        new Set(viewers.map((c) => c.state.game.current)).size === 1,
    );

    const patchBase = new Map(viewers.map((c) => [c, c.patches]));
    let strokeEvents = 0;
    for (let turn = 0; turn < players.length; turn++) {
      const current = players.find((c) => c.id === host.state.game.current)!;
      await current.command("stroke", {
        strokeId: `t${turn}`,
        points: [[0.12345, 0.98765]],
      });
      strokeEvents++;
      await until(() =>
        viewers.every((c) => c.strokes.length === strokeEvents),
      );
      if (turn === 0) {
        // A stroke chunk updates clients without a published frame. The
        // following undo must still send authoritative empty strokes.
        const beforeUndo = new Map(viewers.map((c) => [c, c.full]));
        await current.command("undo");
        await until(() =>
          viewers.every((c) => c.full > beforeUndo.get(c)!),
        );
        for (const c of viewers) {
          assert.deepEqual(c.state.game.strokes, []);
          assert.equal(c.patches, patchBase.get(c));
        }
        await current.command("stroke", {
          strokeId: "t0-redraw",
          points: [[0.1, 0.2]],
        });
        strokeEvents++;
        await until(() =>
          viewers.every((c) => c.strokes.length === strokeEvents),
        );
      }
      const beforeEnd = new Map(viewers.map((c) => [c, c.full]));
      await current.command("endTurn");
      const expectedStrokes = turn + 1;
      if (turn < players.length - 1) {
        await until(() =>
          viewers.every(
            (c) =>
              c.state?.game?.turn === turn + 1 &&
              c.state.game.strokes.length === expectedStrokes &&
              c.full > beforeEnd.get(c)!,
          ),
        );
      } else {
        await until(() =>
          viewers.every(
            (c) =>
              c.state?.game?.phase === "vote" &&
              c.state.game.strokes.length === expectedStrokes &&
              c.full > beforeEnd.get(c)!,
          ),
        );
      }
    }
    for (const c of viewers) {
      assert.deepEqual(c.state, wire(room.view(c.id || null)));
      assert.equal(c.patches, patchBase.get(c));
      assert.equal(c.requests, 0);
    }

    const voteBase = new Map(viewers.map((c) => [c, c.full]));
    const voter = players[1];
    const target = players[0];
    await voter.command("vote", { target: target.id });
    await until(() => voter.state?.game?.voted === true);
    await delay(60);
    for (const c of viewers) {
      const expected = c === voter ? 1 : 0;
      assert.equal(c.full - voteBase.get(c)!, expected);
      assert.equal(c.patches, patchBase.get(c));
      assert.equal(c.requests, 0);
      assert.deepEqual(c.state, wire(room.view(c.id || null)));
    }

    spectator.socket.disconnect();
    await until(() => !room.connected(spectator.id));
    const rejoined = await connect(undefined, spectator.credential);
    assert.equal(rejoined.id, spectator.id);
    assert.equal(rejoined.state.game.phase, "vote");
    assert.deepEqual(rejoined.state, wire(room.view(spectator.id)));
    assert.equal(rejoined.patches, 0);
    assert.equal(rejoined.requests, 0);

    const active = [...players, rejoined, display];
    await until(() =>
      active.every(
        (c) =>
          c.state?.players?.find((p: any) => p.id === spectator.id)
            ?.connected === true,
      ),
    );
    const secondBase = new Map(active.map((c) => [c, c.full]));
    const secondVoter = players[2];
    await secondVoter.command("vote", { target: target.id });
    await until(() => secondVoter.state?.game?.voted === true);
    await delay(60);
    for (const c of active) {
      const expected = c === secondVoter ? 1 : 0;
      assert.equal(c.full - secondBase.get(c)!, expected);
      assert.equal(c.patches, c === rejoined ? 0 : patchBase.get(c));
      assert.deepEqual(c.state, wire(room.view(c.id || null)));
    }

    const pauseBase = new Map(active.map((c) => [c, c.full]));
    await host.command("pause");
    await until(() => active.every((c) => c.state?.paused === true));
    for (const c of active) {
      assert.equal(c.full - pauseBase.get(c)!, 1);
      assert.equal(c.requests, 0);
    }
    await host.command("resume");
    await until(() => active.every((c) => c.state?.paused === false));
    await host.command("cancel", { confirm: true });
    await until(() => active.every((c) => c.state?.match === null));
    for (const c of active) {
      assert.equal(c.patches, c === rejoined ? 0 : patchBase.get(c));
      assert.equal(c.requests, 0);
      assert.deepEqual(c.state, wire(room.view(c.id || null)));
    }
  } finally {
    await close();
  }
});

test("drawing uses snapshots, echoes canonical points only to authorized viewers and restores undo", async () => {
  const { connect, room, close } = await fixture();
  try {
    const host = await connect("Host");
    const players = [
      host,
      await connect("Two"),
      await connect("Three"),
      await connect("Four"),
    ];
    const display = await connect(),
      spectator = await connect("Spectator");
    await host.command("display", { enabled: false });
    const participants = players.map((c) => c.id);
    await host.command("start", {
      game: "artist",
      participants,
      judge: null,
      settings: { artistMode: "free" },
    });
    await until(() => !!spectator.state?.game?.current);
    const artist = players.find((c) => c.id === spectator.state.game.current)!;
    const count = spectator.patches;
    const stroke = { strokeId: "test", points: [[0.12345, 0.98765]] };
    await artist.command("stroke", stroke);
    await until(
      () => spectator.strokes.length === 1 && artist.strokes.length === 1,
    );
    assert.deepEqual(spectator.strokes[0].stroke.points, [[0.123, 0.988]]);
    assert.equal(room.game!.s.strokes.length, 1);
    const full = spectator.full;
    await artist.command("undo");
    await until(() => spectator.full > full);
    assert.deepEqual(spectator.state.game.strokes, []);
    assert.equal(spectator.patches, count);
    await host.command("display", { enabled: true });
    await until(() => !!display.state?.game);
    assert.equal(display.strokes.length, 0);
    await artist.command("stroke", stroke);
    await until(() => display.strokes.length === 1);
    await host.command("cancel", { confirm: true });
    await host.command("start", {
      game: "telephone",
      participants,
      judge: null,
      settings: {},
    });
    await until(() => spectator.state?.match?.game === "telephone");
    const before = spectator.full;
    await host.command("pause");
    await until(() => spectator.state?.paused);
    assert.equal(spectator.full, before + 1);
    assert.equal(spectator.state.game.previous, undefined);
  } finally {
    await close();
  }
});
