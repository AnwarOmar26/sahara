import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { AddressInfo } from "node:net";
import { request as httpRequest } from "node:http";
import { io, type Socket } from "socket.io-client";
import { createApp } from "../server/index.ts";
import { loadConfig } from "../server/config.ts";
import { Room } from "../server/room.ts";
import { Store } from "../server/store.ts";
import { ViewReceiver } from "../shared/sync.ts";

const accessCode = "owner-test-access";
const origin = "https://party.example.com";
const config = () =>
  loadConfig({
    SAHARA_MODE: "cloud",
    PORT: "10000",
    SAHARA_PUBLIC_ORIGIN: origin,
    SAHARA_ACCESS_CODE_HASH: createHash("sha256")
      .update(accessCode)
      .digest("hex"),
    SAHARA_INVITATION_TTL_MINUTES: "5",
  });

async function until(condition: () => boolean) {
  for (let i = 0; i < 400; i++) {
    if (condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.fail("Timed out waiting for cloud state");
}

async function launch() {
  let time = Date.now();
  const app = createApp({ config: config(), port: 0, now: () => time });
  await new Promise<void>((resolve) =>
    app.http.listen(0, "127.0.0.1", resolve),
  );
  const address = `http://127.0.0.1:${(app.http.address() as AddressInfo).port}`;
  const headers = {
    Host: "party.example.com",
    Origin: origin,
    "Content-Type": "application/json",
  };
  const sockets: Socket[] = [];
  let sequence = 0;
  const create = async (name = "Owner") => {
    const response = await new Promise<{ status: number; body: any }>(
      (resolve, reject) => {
        const req = httpRequest(
          `${address}/api/session`,
          { method: "POST", headers },
          (res) => {
            let text = "";
            res.on("data", (chunk) => (text += chunk));
            res.on("end", () =>
              resolve({ status: res.statusCode!, body: JSON.parse(text) }),
            );
          },
        );
        req.on("error", reject);
        req.end(JSON.stringify({ name, accessCode }));
      },
    );
    assert.equal(response.status, 201, JSON.stringify(response.body));
    return response.body;
  };
  const connect = (auth: Record<string, unknown>) => {
    const socket = io(address, {
      auth: { sync: 1, ...auth },
      extraHeaders: headers,
      transports: ["websocket"],
      reconnection: false,
      timeout: 2000,
    });
    sockets.push(socket);
    const client = {
      socket,
      state: null as any,
      identity: null as any,
      frames: 0,
      fulls: 0,
      closed: 0,
      async command(type: string, data: Record<string, unknown> = {}) {
        return socket.timeout(2000).emitWithAck("command", {
          type,
          requestId: `owner-${++sequence}`,
          matchId: client.state?.match?.id,
          key: client.state?.key,
          ...data,
        });
      },
    };
    const views = new ViewReceiver(
      (view) => (client.state = view),
      () => socket.emit("resync"),
    );
    socket.on("state", (view, revision) => {
      client.frames++;
      client.fulls++;
      views.full(view, revision);
    });
    socket.on("patch", (patch) => {
      client.frames++;
      views.patch(patch);
    });
    socket.on("cloudIdentity", (identity) => (client.identity = identity));
    socket.on("sessionClosed", () => client.closed++);
    return new Promise<typeof client>((resolve, reject) => {
      socket.once("connect", () => resolve(client));
      socket.once("connect_error", reject);
    });
  };
  return {
    app,
    create,
    connect,
    advanceTime: (ms: number) => (time += ms),
    close: async () => {
      for (const socket of sockets) socket.close();
      await app.close();
    },
  };
}

test("owner failover follows join order, skips removed players and displays, and restores on owner reconnect", async () => {
  const { app, create, connect, close } = await launch();
  try {
    const created = await create("Owner");
    assert.equal(created.hostCode, undefined);
    const owner = await connect({ credential: created.credential });
    await until(() => owner.state?.selfId === created.id);
    assert.equal(owner.state.ownerId, created.id);
    assert.equal(owner.state.hostId, created.id);
    assert.equal(owner.state.invitation.code, created.roomCode);
    assert.equal(app.room.ownerId, created.id);
    assert.equal(app.room.hostId, created.id);

    const p1 = await connect({ roomCode: created.roomCode, name: "First" });
    await until(() => p1.state?.selfId === p1.identity?.id);
    const p2 = await connect({ roomCode: created.roomCode, name: "Second" });
    await until(() => p2.state?.selfId === p2.identity?.id);
    const p3 = await connect({ roomCode: created.roomCode, name: "Removed" });
    await until(() => p3.state?.selfId === p3.identity?.id);
    const display = await connect({
      roomCode: created.roomCode,
      display: true,
    });
    await until(() => !!display.state);
    assert.notEqual(p1.identity.credential, p2.identity.credential);
    assert.notEqual(p2.identity.credential, p3.identity.credential);
    assert.equal(p1.state.ownerId, created.id);
    assert.equal(p1.state.hostId, created.id);
    assert.equal(p1.state.invitation, undefined);
    assert.equal(display.state.selfId, null);

    assert.equal(
      (await owner.command("remove", { target: p3.identity.id })).ok,
      true,
    );
    await until(() => owner.state?.players?.length === 3);
    assert.equal(
      app.room.players.some(
        (player) => player.id === p3.identity.id && player.removed,
      ),
      true,
    );

    const p1Fulls = p1.fulls;
    const p2Fulls = p2.fulls;
    const displayFulls = display.fulls;
    owner.socket.disconnect();
    await until(() => app.room.hostId === p1.identity.id);
    assert.equal(app.room.ownerId, created.id);
    await until(() => p1.state?.hostId === p1.identity.id);
    assert.equal(p2.state.hostId, p1.identity.id);
    assert.equal(display.state.hostId, p1.identity.id);
    assert.equal(p1.state.ownerId, created.id);
    assert.equal(p1.state.invitation, undefined);
    assert.ok(p1.fulls > p1Fulls);
    assert.ok(p2.fulls > p2Fulls);
    assert.ok(display.fulls > displayFulls);

    p1.socket.disconnect();
    await until(() => app.room.hostId === p2.identity.id);
    await until(() => p2.state?.hostId === p2.identity.id);
    assert.equal(app.room.ownerId, created.id);

    p2.socket.disconnect();
    await until(() => app.room.connections.size === 0);
    assert.equal(app.room.ownerId, created.id);
    assert.equal(app.room.hostId, created.id);
    await until(() => display.state?.hostId === created.id);
    assert.equal(display.socket.connected, true);

    const p2Back = await connect({ credential: p2.identity.credential });
    await until(() => p2Back.state?.selfId === p2.identity.id);
    assert.equal(app.room.hostId, p2.identity.id);
    assert.equal(app.room.ownerId, created.id);
    assert.equal(p2Back.state.hostId, p2.identity.id);

    const p1Back = await connect({ credential: p1.identity.credential });
    await until(() => p1Back.state?.selfId === p1.identity.id);
    assert.equal(app.room.hostId, p2.identity.id);
    assert.equal(p1Back.state.hostId, p2.identity.id);

    const p1BackFulls = p1Back.fulls;
    const ownerBack = await connect({ credential: created.credential });
    await until(() => ownerBack.state?.selfId === created.id);
    assert.equal(app.room.ownerId, created.id);
    assert.equal(app.room.hostId, created.id);
    assert.equal(ownerBack.state.hostId, created.id);
    assert.equal(ownerBack.state.invitation.code, created.roomCode);
    await until(
      () =>
        p1Back.state?.hostId === created.id &&
        p2Back.state?.hostId === created.id,
    );
    assert.ok(p1Back.fulls > p1BackFulls);
    assert.equal(p1Back.state.invitation, undefined);
    assert.equal(p2Back.state.invitation, undefined);

    ownerBack.socket.disconnect();
    await until(() => app.room.hostId === p1.identity.id);
    assert.equal(app.room.ownerId, created.id);
  } finally {
    await close();
  }
});

test("explicit transfer permanently changes ownership and former owners never regain it automatically", async () => {
  const { app, create, connect, close } = await launch();
  try {
    const created = await create("Owner");
    const owner = await connect({ credential: created.credential });
    await until(() => owner.state?.selfId === created.id);
    const guest1 = await connect({
      roomCode: created.roomCode,
      name: "New Owner",
    });
    await until(() => guest1.state?.selfId === guest1.identity?.id);
    const guest2 = await connect({
      roomCode: created.roomCode,
      name: "Friend",
    });
    await until(() => guest2.state?.selfId === guest2.identity?.id);

    const save = app.store.save;
    app.store.save = () => {
      throw new Error("private storage detail");
    };
    try {
      const failed = await owner.command("transferHost", {
        target: guest1.identity.id,
      });
      assert.equal(failed.ok, false);
      assert.doesNotMatch(failed.error, /private/);
      assert.equal(app.room.ownerId, created.id);
      assert.equal(app.room.hostId, created.id);
      assert.equal(guest1.state.ownerId, created.id);
    } finally {
      app.store.save = save;
    }

    assert.equal(
      (
        await owner.command("transferHost", {
          target: guest1.identity.id,
        })
      ).ok,
      true,
    );
    assert.equal(app.room.ownerId, guest1.identity.id);
    assert.equal(app.room.hostId, guest1.identity.id);
    await until(
      () =>
        guest1.state?.ownerId === guest1.identity.id &&
        guest1.state?.hostId === guest1.identity.id &&
        guest1.state?.invitation?.code === created.roomCode,
    );
    await until(
      () =>
        owner.state?.ownerId === guest1.identity.id &&
        owner.state?.invitation === undefined,
    );
    assert.equal(owner.state.invitation, undefined);

    const ownerOnly: Array<[string, Record<string, unknown>]> = [
      ["renewInvitation", {}],
      ["revokeInvitation", {}],
      ["endSession", { confirm: true }],
      ["display", { enabled: false }],
      ["resetScores", { confirm: true }],
      ["transferHost", { target: guest2.identity.id }],
      ["remove", { target: guest2.identity.id }],
    ];
    for (const [type, data] of ownerOnly) {
      const denied = await owner.command(type, data);
      assert.equal(denied.ok, false, `${type} must be denied to former owner`);
    }
    assert.equal(app.room.ownerId, guest1.identity.id);
    assert.equal(app.room.hostId, guest1.identity.id);
    assert.equal(app.room.displayEnabled, true);
    assert.equal(
      app.room.players.some(
        (player) => player.id === guest2.identity.id && player.removed,
      ),
      false,
    );

    assert.equal(
      (await guest1.command("resetScores", { confirm: true })).ok,
      true,
    );
    assert.equal(
      (await guest1.command("display", { enabled: false })).ok,
      true,
    );
    await until(() => owner.state?.displayEnabled === false);
    assert.equal(
      (await guest1.command("display", { enabled: true })).ok,
      true,
    );
    await until(() => owner.state?.displayEnabled === true);

    guest1.socket.disconnect();
    await until(() => app.room.hostId === created.id);
    assert.equal(app.room.ownerId, guest1.identity.id);
    await until(() => owner.state?.hostId === created.id);
    assert.equal(owner.state.ownerId, guest1.identity.id);
    assert.equal(owner.state.invitation, undefined);

    for (const [type, data] of [
      ["renewInvitation", {}],
      ["endSession", { confirm: true }],
      ["display", { enabled: false }],
      ["transferHost", { target: guest2.identity.id }],
      ["remove", { target: guest2.identity.id }],
    ] as Array<[string, Record<string, unknown>]>) {
      const denied = await owner.command(type, data);
      assert.equal(
        denied.ok,
        false,
        `${type} must stay denied to the temporary host`,
      );
    }
    assert.equal(app.room.ownerId, guest1.identity.id);
    assert.equal(app.room.hostId, created.id);

    assert.equal(
      (
        await owner.command("start", {
          game: "quick",
          participants: [created.id, guest2.identity.id],
          judge: null,
          settings: { rounds: 1 },
        })
      ).ok,
      true,
    );
    await until(() => !!owner.state?.match);
    assert.equal(
      (
        await owner.command("cancel", {
          confirm: true,
          matchId: app.room.match.id,
        })
      ).ok,
      true,
    );
    assert.equal((await owner.command("lobby")).ok, true);

    const guest1Back = await connect({ credential: guest1.identity.credential });
    await until(() => guest1Back.state?.selfId === guest1.identity.id);
    assert.equal(app.room.ownerId, guest1.identity.id);
    assert.equal(app.room.hostId, guest1.identity.id);
    await until(() => owner.state?.hostId === guest1.identity.id);
    assert.equal(owner.state.ownerId, guest1.identity.id);
    assert.equal(owner.state.invitation, undefined);
    assert.equal(
      guest1Back.state.invitation.code,
      created.roomCode,
    );

    assert.equal(
      (await guest1Back.command("endSession", { confirm: true })).ok,
      true,
    );
    await until(() => app.manager.state === "closed");
  } finally {
    await close();
  }
});

test("temporary host can run and recover games but cannot perform owner-only actions", async () => {
  const { app, create, connect, close } = await launch();
  try {
    const created = await create("Owner");
    const owner = await connect({ credential: created.credential });
    await until(() => owner.state?.selfId === created.id);
    const temp = await connect({ roomCode: created.roomCode, name: "Temp" });
    await until(() => temp.state?.selfId === temp.identity?.id);
    const judge = await connect({ roomCode: created.roomCode, name: "Judge" });
    await until(() => judge.state?.selfId === judge.identity?.id);
    const other = await connect({ roomCode: created.roomCode, name: "Other" });
    await until(() => other.state?.selfId === other.identity?.id);
    const spare = await connect({ roomCode: created.roomCode, name: "Spare" });
    await until(() => spare.state?.selfId === spare.identity?.id);
    await until(() => temp.state?.players?.length === 5);
    const invitationCode = owner.state.invitation.code;

    owner.socket.disconnect();
    await until(() => app.room.hostId === temp.identity.id);
    assert.equal(app.room.ownerId, created.id);
    await until(
      () =>
        temp.state?.hostId === temp.identity.id &&
        temp.state?.invitation === undefined,
    );

    const forbidden: Array<[string, Record<string, unknown>]> = [
      ["transferHost", { target: spare.identity.id }],
      ["remove", { target: spare.identity.id }],
      ["resetScores", { confirm: true }],
      ["display", { enabled: false }],
      ["renewInvitation", {}],
      ["revokeInvitation", {}],
      ["endSession", { confirm: true }],
      ["removeAllUsers", { confirm: true }],
      ["claimHost", { hostCode: "wrong" }],
    ];
    for (const [type, data] of forbidden) {
      const denied = await temp.command(type, data);
      assert.equal(denied.ok, false, `${type} must be denied to temporary host`);
    }
    assert.equal(app.room.ownerId, created.id);
    assert.equal(app.room.hostId, temp.identity.id);
    assert.equal(app.room.displayEnabled, true);
    assert.equal(app.room.players.filter((p) => !p.removed).length, 5);
    assert.equal(app.manager.state, "active");

    assert.equal(
      (
        await temp.command("start", {
          game: "finger",
          participants: [temp.identity.id, other.identity.id],
          judge: judge.identity.id,
          settings: { rounds: 1, seconds: 10 },
        })
      ).ok,
      true,
    );
    await until(() => temp.state?.match?.game === "finger");
    const fingerMatchId = app.room.match.id;
    assert.equal(
      (await temp.command("pause", { matchId: fingerMatchId })).ok,
      true,
    );
    assert.equal(app.room.paused, true);
    assert.equal(
      (await temp.command("resume", { matchId: fingerMatchId })).ok,
      true,
    );
    assert.equal(app.room.paused, false);

    const connectedJudgeTransfer = await temp.command("judgeTransfer", {
      matchId: fingerMatchId,
      target: spare.identity.id,
    });
    assert.equal(connectedJudgeTransfer.ok, false);
    assert.match(connectedJudgeTransfer.error, /فاصل/);
    assert.equal(app.room.match.judge, judge.identity.id);

    judge.socket.disconnect();
    await until(() => !app.room.connected(judge.identity.id));
    assert.equal(app.room.paused, true);
    assert.match(app.room.pauseReason, /الحكم/);
    assert.equal(
      (
        await temp.command("judgeTransfer", {
          matchId: fingerMatchId,
          target: spare.identity.id,
        })
      ).ok,
      true,
    );
    assert.equal(app.room.match.judge, spare.identity.id);
    assert.equal(app.room.game!.c.judge, spare.identity.id);
    assert.equal(
      (await temp.command("resume", { matchId: fingerMatchId })).ok,
      true,
    );
    assert.equal(app.room.paused, false);

    assert.equal(
      (await temp.command("cancel", { matchId: fingerMatchId })).ok,
      false,
    );
    assert.ok(app.room.match);
    assert.equal(
      (
        await temp.command("cancel", {
          matchId: fingerMatchId,
          confirm: true,
        })
      ).ok,
      true,
    );
    assert.equal(app.room.match, null);
    assert.equal(app.room.lastResult.cancelled, true);
    assert.equal((await temp.command("lobby")).ok, true);
    assert.equal(app.room.lastResult, null);

    const judgeBack = await connect({ credential: judge.identity.credential });
    await until(() => judgeBack.state?.selfId === judge.identity.id);
    assert.equal(
      (
        await temp.command("start", {
          game: "taboo",
          participants: [
            temp.identity.id,
            judge.identity.id,
            other.identity.id,
            spare.identity.id,
          ],
          judge: null,
          settings: { turns: 2 },
        })
      ).ok,
      true,
    );
    await until(() => temp.state?.match?.game === "taboo");
    const tabooMatchId = app.room.match!.id;
    const next = await temp.command("next", {
      matchId: tabooMatchId,
      key: app.room.key(),
    });
    assert.equal(next.ok, true, next.error);
    assert.equal(app.room.game!.s.phase, "turn");
    assert.equal(
      (
        await temp.command("cancel", {
          matchId: tabooMatchId,
          confirm: true,
        })
      ).ok,
      true,
    );
    assert.equal((await temp.command("lobby")).ok, true);

    assert.equal(
      (
        await temp.command("start", {
          game: "quick",
          participants: [temp.identity.id, other.identity.id],
          judge: null,
          settings: { rounds: 1, seconds: 10 },
        })
      ).ok,
      true,
    );
    const recoveryMatchId = app.room.match!.id;
    app.room.enterRecovery();
    await until(() => temp.state?.recovering === true);
    assert.equal(temp.state.match, null);
    const recovered = await temp.command("recover");
    assert.equal(recovered.ok, true, recovered.error);
    assert.equal(app.room.recovering, false);
    assert.equal(app.room.match!.id, recoveryMatchId);
    assert.equal(app.room.ownerId, created.id);
    assert.equal(app.room.hostId, temp.identity.id);
    assert.equal(
      (
        await temp.command("cancel", {
          matchId: recoveryMatchId,
          confirm: true,
        })
      ).ok,
      true,
    );
    assert.equal((await temp.command("lobby")).ok, true);

    const ownerBack = await connect({ credential: created.credential });
    await until(() => ownerBack.state?.selfId === created.id);
    assert.equal(app.room.ownerId, created.id);
    assert.equal(app.room.hostId, created.id);
    await until(() => temp.state?.hostId === created.id);
    assert.equal(ownerBack.state.invitation.code, invitationCode);
    assert.equal(temp.state.invitation, undefined);
    assert.equal(
      (
        await temp.command("start", {
          game: "quick",
          participants: [temp.identity.id, other.identity.id],
          judge: null,
          settings: { rounds: 1 },
        })
      ).ok,
      false,
    );
  } finally {
    await close();
  }
});

for (const playing of [false, true]) {
  test(`disconnect save failure locks ${playing ? "match" : "lobby"} until explicit recovery`, async () => {
    const { app, create, connect, close } = await launch();
    try {
      const c = await create();
      const owner = await connect({ credential: c.credential });
      const guest = await connect({ roomCode: c.roomCode, name: "Guest" });
      await until(() => !!guest.identity);
      if (playing) assert.ok((await owner.command("start", {
        game: "quick", participants: [c.id, guest.identity.id], judge: null,
      })).ok);
      app.store.db.exec("CREATE TRIGGER fail_save BEFORE UPDATE ON room BEGIN SELECT RAISE(ABORT,'save failed'); END");
      owner.socket.disconnect();
      await until(() => guest.state?.recovering);
      assert.equal(guest.state.hostId, guest.identity.id);
      assert.equal(guest.state.ownerId, c.id);
      assert.equal(guest.state.invitation, undefined);
      assert.equal(app.room.connected(c.id), false);
      assert.equal((await guest.command("endSession", {confirm:true})).ok, false);
      assert.equal((await guest.command("recover")).ok, false);
      assert.ok(app.room.recovering);
      app.store.db.exec("DROP TRIGGER fail_save");
      await new Promise(resolve => setTimeout(resolve, 220));
      assert.ok(app.room.recovering);
      assert.ok((await guest.command("recover")).ok);
      assert.equal(app.store.load().hostId, guest.identity.id);
      assert.equal(app.room.paused, playing);
      const back = await connect({credential:c.credential});
      await until(() => back.state?.hostId === c.id && guest.state.hostId === c.id);
      assert.equal(app.store.load().ownerId, c.id);
    } finally { await close(); }
  });
}

test("cloud snapshots preserve ownership across restart, rollback and reconnect ordering", () => {
  const store = new Store(":memory:");
  try {
    const room = new Room(store, "unused", true);
    const owner = room.createCloudHost("Owner");
    const ownerSocket = room.join("s0", { credential: owner.credential });
    const first = room.join("s1", { name: "First" });
    const second = room.join("s2", { name: "Second" });
    assert.equal(ownerSocket.id, owner.id);
    assert.equal(room.ownerId, owner.id);
    assert.equal(room.hostId, owner.id);
    assert.equal(room.snapshot().ownerId, owner.id);
    assert.equal(room.view(null).ownerId, owner.id);
    assert.throws(() =>
      room.join("sx", { name: "Wrong", hostCode: "anything" }),
    );
    assert.throws(() =>
      room.command(first.id, { type: "claimHost", hostCode: "anything" }),
    );

    room.disconnect(owner.id, "s0");
    assert.equal(room.hostId, first.id);
    assert.equal(room.ownerId, owner.id);
    assert.equal(room.view(first.id).hostId, first.id);
    assert.equal(room.view(first.id).ownerId, owner.id);
    const saved = store.load();
    assert.equal(saved.ownerId, owner.id);
    assert.equal(saved.hostId, first.id);

    const restored = new Room(store, "unused", true);
    assert.equal(restored.ownerId, owner.id);
    assert.equal(restored.hostId, first.id);
    assert.equal(restored.connections.size, 0);
    restored.join("r2", { credential: second.credential });
    assert.equal(restored.hostId, second.id);
    assert.equal(restored.ownerId, owner.id);
    restored.join("r1", { credential: first.credential });
    assert.equal(restored.hostId, second.id);
    restored.join("r0", { credential: owner.credential });
    assert.equal(restored.hostId, owner.id);
    assert.equal(restored.ownerId, owner.id);

    const save = store.save;
    store.save = () => {
      throw new Error("storage fail");
    };
    try {
      assert.throws(
        () =>
          restored.command(owner.id, {
            type: "transferHost",
            target: second.id,
          }),
        /ما قدرنا ننقل الملكية/,
      );
      const playersBefore = restored.players.length;
      const connectionsBefore = new Map(restored.connections);
      assert.throws(
        () => restored.join("new", { name: "New Player" }),
        /JOIN_FAILED/,
      );
      assert.equal(restored.ownerId, owner.id);
      assert.equal(restored.hostId, owner.id);
      assert.equal(restored.players.length, playersBefore);
      assert.deepEqual([...restored.connections], [...connectionsBefore]);
    } finally {
      store.save = save;
    }

    restored.disconnect(owner.id, restored.connections.get(owner.id)!);
    assert.equal(restored.hostId, first.id);
    assert.equal(restored.ownerId, owner.id);
    store.save = () => {
      throw new Error("storage fail");
    };
    try {
      assert.throws(
        () =>
          restored.join("failed-owner", {
            credential: owner.credential,
          }),
        /JOIN_FAILED/,
      );
      assert.equal(restored.hostId, first.id);
      assert.equal(restored.ownerId, owner.id);
      assert.equal(restored.connected(owner.id), false);
    } finally {
      store.save = save;
    }
    restored.join("owner-back", { credential: owner.credential });
    assert.equal(restored.hostId, owner.id);
    assert.equal(restored.ownerId, owner.id);
  } finally {
    store.close();
  }
});
