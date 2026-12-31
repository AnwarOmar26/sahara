import { test } from "node:test";
import QRCode from "qrcode";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { AddressInfo } from "node:net";
import { cloudClient, displayCode } from "./cloud-client.ts";
import { io, type Socket } from "socket.io-client";
import { Socket as Transport } from "engine.io-client";
import { createApp } from "../server/index.ts";
import { loadConfig } from "../server/config.ts";
import { ViewReceiver } from "../shared/sync.ts";

const accessCode = "cloud-test-access";
const origin = "https://party.example.com";
const config = () =>
  loadConfig({
    SAHARA_MODE: "cloud",
    PORT: "10000",
    SAHARA_PUBLIC_ORIGIN: origin,
    SAHARA_ACCESS_CODE_HASH: createHash("sha256")
      .update(accessCode)
      .digest("hex"),
    SAHARA_INVITATION_TTL_MINUTES: "1",
  });

async function until(condition: () => boolean) {
  for (let i = 0; i < 300; i++) {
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
  const { post, prepare } = cloudClient(address, headers);
  const create = async (name = "Owner") => {
    const response = await post("session", { name, accessCode });
    assert.equal(response.status, 201);
    return response;
  };
  const connect = async (auth: Record<string, unknown>) => {
    const options = await prepare(auth);
    const socket = io(address, {
      ...options,
      transports: ["websocket"],
      reconnection: false,
      timeout: 2000,
    });
    sockets.push(socket);
    const client = {
      socket,
      state: null as any,
      identity: options.identity as any,
      frames: 0,
      closed: 0,
      async command(type: string, data: any = {}) {
        return socket.timeout(2000).emitWithAck("command", {
          type,
          requestId: `cloud-${++sequence}`,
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
      views.full(view, revision);
    });
    socket.on("patch", (patch) => {
      client.frames++;
      views.patch(patch);
    });

    socket.on("sessionClosed", () => client.closed++);
    return new Promise<typeof client>((resolve, reject) => {
      socket.once("connect", () => resolve(client));
      socket.once("connect_error", reject);
    });
  };
  const connectError = async (auth: Record<string, unknown>) => {
    let options;
    try {
      options = await prepare(auth);
    } catch (error) {
      return error as Error;
    }
    const socket = io(address, {
      ...options,
      transports: ["websocket"],
      reconnection: false,
      timeout: 2000,
    });
    sockets.push(socket);
    let frames = 0;
    socket.on("state", () => frames++);
    socket.on("patch", () => frames++);
    const error = await new Promise<Error>((resolve) =>
      socket.once("connect_error", resolve),
    );
    assert.equal(frames, 0, "unauthorized visitors receive no room view");
    socket.close();
    return error;
  };
  return {
    app,
    address,
    headers,
    post,
    create,
    connect,
    connectError,
    expireInvitations: () => (time += 60001),
    close: async () => {
      for (const socket of sockets) socket.close();
      await app.close();
    },
  };
}

test("pending transports are bounded independently of approved players and release capacity", async () => {
  const { app, address, headers, create, connect, close } = await launch();
  const pending: Transport[] = [];
  const once = (transport: Transport, event: "open" | "error") =>
    new Promise<void>((resolve, reject) => {
      transport.once("open", () =>
        event === "open"
          ? resolve()
          : reject(new Error("unexpected admission")),
      );
      transport.once("error", (error) =>
        event === "error" ? resolve() : reject(error),
      );
    });
  const open = () => {
    const socket = new Transport(address, {
      path: "/socket.io",
      transports: ["websocket"],
      extraHeaders: headers,
    });
    pending.push(socket);
    return socket;
  };
  try {
    const owner = await create();
    const host = await connect({ credential: owner.credential });
    await Promise.all(Array.from({ length: 24 }, () => once(open(), "open")));
    await once(open(), "error");
    assert.equal(app.io.engine.clientsCount, 25);
    assert.ok(host.socket.connected);
    pending[0].close();
    await until(() => app.io.engine.clientsCount === 24);
    await once(open(), "open");
    assert.equal(app.manager.active!.connections, 1);
  } finally {
    pending.forEach((socket) => socket.close());
    await close();
  }
});

test("display capacity is isolated from shared-network players and reclaimed on disconnect", async () => {
  const { app, create, connect, connectError, close } = await launch();
  try {
    const c = await create();
    const host = await connect({ credential: c.credential });
    await until(() => !!host.state?.invitation);
    const display = { display: true, roomCode: displayCode(host) };
    const screens = await Promise.all(
      Array.from({ length: 4 }, () => connect(display)),
    );
    assert.equal((await connectError(display)).message, "RATE_LIMIT");
    for (let i = 1; i < 20; i++)
      await connect({ name: "Guest" + i, roomCode: c.roomCode });
    assert.equal(app.manager.active!.connections, 24);
    screens[0].socket.disconnect();
    await until(() => app.manager.active!.connections === 23);
    await connect(display);
    assert.equal(app.manager.active!.connections, 24);
    await app.manager.close();
    await until(() => app.io.engine.clientsCount === 0);
  } finally {
    await close();
  }
});

test("optional history read failure cannot interrupt reconnect or disconnect publication", async () => {
  const { app, create, connect, close } = await launch();
  try {
    const c = await create();
    app.store.history = () => {
      throw new Error("private SQL detail");
    };
    const host = await connect({ credential: c.credential });
    const guest = await connect({ roomCode: c.roomCode, name: "Guest" });
    await until(() => host.state?.players.length === 2);
    assert.equal(host.state.history, undefined);
    guest.socket.disconnect();
    await until(() => host.state.players[1].connected === false);
    assert.ok(host.socket.connected);
  } finally {
    await close();
  }
});

test("session identity limits allow reconnects and a new session starts fresh", async () => {
  const { app, create, connect, close } = await launch();
  try {
    const c = await create();
    const room = app.room;
    for (let i = 1; i < 40; i++) room.join(null, { name: "Guest " + i });
    assert.throws(() => room.join(null, { name: "Extra" }));
    for (let i = 40; i < 160; i++) {
      room.command(c.id, { type: "remove", target: room.players[i - 39].id });
      room.join(null, { name: "Guest " + i });
    }
    room.command(c.id, { type: "remove", target: room.players[159].id });
    assert.throws(() => room.join(null, { name: "Extra" }));
    const owner = await connect({ credential: c.credential });
    assert.ok(owner.socket.connected);
    assert.equal(room.players.length, 160);
    await app.manager.close();
    await create();
    assert.equal(app.room.players.length, 1);
  } finally {
    await close();
  }
});

test("creator is host/player and invited friends receive isolated credentials and gameplay permissions", async () => {
  const { app, create, connect, connectError, close } = await launch();
  try {
    const created = await create();
    assert.equal(created.hostCode, undefined);
    assert.ok(created.credential.length >= 32);
    assert.equal(app.room.hostId, created.id);
    assert.equal(app.room.players.length, 1);
    assert.equal(app.room.connections.size, 0);
    assert.equal((await connectError({})).message, "IDENTITY_INVALID");
    assert.equal(
      (await connectError({ roomCode: accessCode, name: "Intruder" })).message,
      "INVITE_INVALID",
    );

    const host = await connect({ credential: created.credential });
    await until(() => host.state?.selfId === created.id);
    assert.equal(host.state.hostId, created.id);
    assert.equal(host.state.invitation.code, created.roomCode);
    const guest = await connect({ roomCode: created.roomCode, name: "Guest" });
    await until(() => guest.state?.selfId === guest.identity?.id);
    assert.notEqual(guest.identity.credential, created.credential);
    assert.equal(guest.state.invitation, undefined);
    await until(() => host.state?.players?.length === 2);

    const started = await host.command("start", {
      game: "quick",
      participants: [created.id, guest.identity.id],
      judge: null,
      settings: { rounds: 1, seconds: 10 },
    });
    assert.equal(started.ok, true, started.error);
    await until(() => guest.state?.match?.game === "quick");
    assert.equal((await guest.command("renewInvitation")).ok, false);
    assert.equal(
      (await guest.command("endSession", { confirm: true })).ok,
      false,
    );
    assert.equal(app.room.match.participants.length, 2);
  } finally {
    await close();
  }
});

test("cloud sockets cannot use LAN admission or erase the host, and removal detaches streams", async () => {
  const { app, create, connect, connectError, close } = await launch();
  try {
    const { credential, roomCode } = await create();
    const host = await connect({ credential });
    const display = await connect({
      roomCode: displayCode(host),
      display: true,
    });
    const guest = await connect({ roomCode, name: "Guest" });
    await until(() => !!guest.state && !!guest.identity);
    for (const client of [host, display, guest])
      assert.equal(
        app.io.sockets.sockets.get(client.socket.id!)!.listenerCount("join"),
        0,
      );
    assert.equal(
      (await host.command("removeAllUsers", { confirm: true })).ok,
      false,
    );
    assert.equal(app.room.players.length, 2);
    const serverSocket = app.io.sockets.sockets.get(guest.socket.id!)!;
    let cleared = false;
    guest.socket.on("identityCleared", () => (cleared = true));
    const frames = guest.frames;
    const save = app.store.save;
    app.store.save = () => {
      throw new Error("private storage detail");
    };
    try {
      assert.equal(
        (await host.command("remove", { target: guest.identity.id })).ok,
        false,
      );
      assert.ok(app.room.connected(guest.identity.id));
      assert.equal(app.room.view(guest.identity.id).selfId, guest.identity.id);
    } finally {
      app.store.save = save;
    }
    assert.equal(
      (await host.command("remove", { target: guest.identity.id })).ok,
      true,
    );
    await until(() => cleared && !guest.socket.connected);
    assert.equal(serverSocket.data.stream, undefined);
    assert.equal(app.manager.active!.connections, 2);
    assert.equal(guest.frames, frames);
    assert.equal(
      (await connectError({ credential: guest.identity.credential })).message,
      "IDENTITY_INVALID",
    );
    assert.equal(display.socket.connected, true);
  } finally {
    await close();
  }
});

test("busy and unavailable credentials remain usable after admission failure", async () => {
  const { app, create, connect, connectError, close } = await launch();
  try {
    const { credential, id, roomCode } = await create();
    assert.equal(
      (await connectError({ credential, display: true, roomCode })).message,
      "INVITE_INVALID",
    );
    const save = app.store.save;
    app.store.save = () => {
      throw new Error("private storage detail");
    };
    try {
      assert.equal(
        (await connectError({ credential })).message,
        "IDENTITY_UNAVAILABLE",
      );
      assert.equal(app.room.connections.size, 0);
      assert.equal(
        (await connectError({ roomCode, name: "Guest" })).message,
        "JOIN_FAILED",
      );
      assert.equal(app.room.players.length, 1);
    } finally {
      app.store.save = save;
    }
    await connect({ credential });
    assert.equal(
      (await connectError({ credential })).message,
      "IDENTITY_ACTIVE",
    );
    assert.ok(app.room.connected(id));
    assert.equal(
      (await connectError({ credential: "", roomCode, name: "Guest" })).message,
      "IDENTITY_INVALID",
    );
  } finally {
    await close();
  }
});

test("newer invitation decisions supersede delayed QR work, including failed renewal", async () => {
  const { create, connect, connectError, close } = await launch();
  const original = QRCode.toDataURL;
  try {
    const { credential, roomCode, qr } = await create();
    const host = await connect({ credential });
    const pending: Array<(value: string) => void> = [];
    QRCode.toDataURL = (() =>
      new Promise<string>((resolve) =>
        pending.push(resolve),
      )) as typeof original;
    const first = host.command("renewInvitation");
    await until(() => pending.length === 1);
    assert.ok((await host.command("revokeInvitation")).ok);
    pending[0](qr);
    assert.equal((await first).ok, false);
    assert.equal(
      (await connectError({ roomCode, display: true })).message,
      "INVITE_INVALID",
    );
    const older = host.command("renewInvitation");
    await until(() => pending.length === 2);
    const newer = host.command("renewInvitation");
    await until(() => pending.length === 3);
    pending[2](qr);
    assert.ok((await newer).ok);
    await until(() => host.state.invitation.code !== roomCode);
    const current = host.state.invitation.code;
    pending[1](qr);
    assert.equal((await older).ok, false);
    const stale = host.command("renewInvitation");
    await until(() => pending.length === 4);
    const guest = await connect({ roomCode: current, name: "Guest" });
    await until(() => !!guest.identity);
    assert.ok(
      (await host.command("transferHost", { target: guest.identity.id })).ok,
    );
    assert.ok(
      (await guest.command("transferHost", { target: host.state.selfId })).ok,
    );
    pending[3](qr);
    assert.equal((await stale).ok, false);
    QRCode.toDataURL = (async () => {
      throw new Error("private QR detail");
    }) as typeof original;
    const failed = await host.command("renewInvitation");
    assert.equal(failed.ok, false);
    assert.doesNotMatch(failed.error, /private/);
    await connect({ roomCode: displayCode(host), display: true });
  } finally {
    QRCode.toDataURL = original;
    await close();
  }
});

test("delayed endSession cannot close a replacement", async () => {
  const { app, create, connect, close } = await launch();
  const manager = app.manager;
  const finish = manager.closeSession.bind(manager);
  try {
    const { credential } = await create();
    const host = await connect({ credential });
    const original = manager.active!;
    let delayed: (() => Promise<void>) | undefined;
    manager.closeSession = (session, reason) => {
      assert.equal(session, original);
      assert.equal(reason, "ended");
      delayed = () => finish(session, reason);
      return Promise.resolve();
    };
    assert.ok((await host.command("endSession", { confirm: true })).ok);
    await until(() => !!delayed);
    manager.closeSession = finish;
    await manager.close();
    const replacement = await create();
    await delayed!();
    assert.equal(app.room.hostId, replacement.id);
  } finally {
    manager.closeSession = finish;
    await close();
  }
});

test("invitation renewal, revocation and expiration affect only new joins", async () => {
  const { create, connect, connectError, expireInvitations, close } =
    await launch();
  try {
    const created = await create();
    const host = await connect({ credential: created.credential });
    await until(() => host.state?.invitation?.code === created.roomCode);
    const oldCode = created.roomCode;
    assert.equal((await host.command("renewInvitation")).ok, true);
    await until(() => host.state?.invitation?.code !== oldCode);
    const renewed = host.state.invitation.code;
    assert.match(renewed, /^[A-Z2-9]{8}$/);
    assert.equal(
      (await connectError({ roomCode: oldCode, name: "Old" })).message,
      "INVITE_INVALID",
    );

    const guest = await connect({ roomCode: renewed, name: "Guest" });
    await until(() => guest.state?.selfId === guest.identity?.id);
    expireInvitations();
    assert.equal(
      (await connectError({ roomCode: renewed, name: "Late" })).message,
      "INVITE_EXPIRED",
    );
    assert.equal(guest.socket.connected, true);
    assert.ok(guest.state.selfId);

    assert.equal((await host.command("revokeInvitation")).ok, true);
    await until(() => host.state?.invitation?.revoked);
    assert.equal(
      (await connectError({ roomCode: renewed, name: "Revoked" })).message,
      "INVITE_INVALID",
    );
    assert.equal(guest.socket.connected, true);
    assert.equal((await host.command("renewInvitation")).ok, true);
    await until(() => !host.state?.invitation?.revoked);
    const display = await connect({
      roomCode: displayCode(host),
      display: true,
    });
    await until(() => !!display.state);
    assert.equal(display.state.selfId, null);
  } finally {
    await close();
  }
});

test("Socket.IO requires the same origin, actual cookie and matching identity", async () => {
  const { create, address, headers, close } = await launch();
  try {
    const c = await create();
    for (const [origin, cookie, auth] of [
      ["https://other.example.com", c.credential, { playerId: c.id }],
      ["", c.credential, { playerId: c.id }],
      [
        headers.Origin,
        "",
        { playerId: c.id, credential: c.credential.split("=")[1] },
      ],
      [headers.Origin, c.credential, { playerId: "other" }],
    ] as const) {
      const socket = io(address, {
        auth,
        extraHeaders: { ...headers, Origin: origin, Cookie: cookie },
        transports: ["websocket"],
        reconnection: false,
        timeout: 1500,
      });
      try {
        await new Promise<void>((resolve, reject) => {
          socket.once("connect_error", () => resolve());
          socket.once("connect", () =>
            reject(new Error("unexpected admission")),
          );
        });
      } finally {
        socket.close();
      }
    }
  } finally {
    await close();
  }
});

test("cookie scope, origin, logout and display separation survive host failover", async () => {
  const { app, create, post, connect, connectError, close, expireInvitations } =
    await launch();
  try {
    const c = await create();
    const owner = await connect({ credential: c.credential });
    await until(() => !!owner.state?.invitation);
    const code = displayCode(owner);
    const join = { name: "First", roomCode: c.roomCode };
    assert.equal(
      (await post("join", join, "", "https://other.example.com")).status,
      403,
    );
    assert.equal((await post("join", join, "", "")).status, 403);
    assert.equal((await post("join", { ...join, roomCode: code })).status, 403);
    assert.equal(
      (await connectError({ display: true, roomCode: c.roomCode })).message,
      "INVITE_INVALID",
    );
    const display = await connect({
      display: true,
      roomCode: code,
      credential: c.credential,
    });
    await until(() => !!display.state);
    assert.equal(display.state.selfId, null);
    assert.equal(display.state.invitation, undefined);
    assert.equal(
      (await post("logout", { id: c.id }, c.credential)).status,
      409,
    );
    const first = await connect(join);
    const second = await connect({ ...join, name: "Second" });
    const { id, credential } = first.identity;
    assert.equal(first.identity.cookieExpiry, c.cookieExpiry);
    assert.ok(c.cookieExpiry <= Date.parse(c.expiresAt));
    assert.ok(Date.parse(c.expiresAt) - c.cookieExpiry < 1000);
    assert.equal(
      (await post("logout", { id }, credential, "https://other.example.com"))
        .status,
      403,
    );
    assert.ok((await owner.command("renewInvitation")).ok);
    await until(() => displayCode(owner) !== code);
    assert.equal(
      (await connectError({ display: true, roomCode: code })).message,
      "INVITE_INVALID",
    );
    expireInvitations();
    assert.equal(
      (await connectError({ display: true, roomCode: displayCode(owner) }))
        .message,
      "INVITE_EXPIRED",
    );
    owner.socket.disconnect();
    await until(() => app.room.hostId === id);
    assert.equal((await post("logout", { id }, credential)).status, 204);
    await until(
      () =>
        !first.socket.connected && second.state.hostId === second.identity.id,
    );
    assert.equal(
      (await connectError({ credential })).message,
      "IDENTITY_INVALID",
    );
    await connect({ credential: c.credential });
    await until(() => app.room.hostId === c.id);
  } finally {
    await close();
  }
});

test("authorized display is read-only and preserves display visibility controls", async () => {
  const { create, connect, close } = await launch();
  try {
    const created = await create();
    const host = await connect({ credential: created.credential });
    const guest = await connect({ roomCode: created.roomCode, name: "Guest" });
    const display = await connect({
      roomCode: displayCode(host),
      display: true,
    });
    await until(() => display.state?.players?.length === 2);
    assert.equal(display.state.selfId, null);
    assert.equal(display.identity, null);
    assert.equal(
      (await display.command("display", { enabled: false })).ok,
      false,
    );
    assert.equal(
      (
        await host.command("start", {
          game: "quick",
          participants: [created.id, guest.identity.id],
          judge: null,
          settings: { rounds: 1 },
        })
      ).ok,
      true,
    );
    await until(() => display.state?.match?.game === "quick");
    assert.equal((await display.command("answer", { option: 0 })).ok, false);
    assert.equal((await host.command("display", { enabled: false })).ok, true);
    await until(
      () => display.state && !display.state.game && !display.state.match,
    );
    assert.equal(display.socket.connected, true);
    assert.deepEqual(Object.keys(display.state).sort(), [
      "displayEnabled",
      "serverTime",
    ]);
  } finally {
    await close();
  }
});

test("reconnect preserves identity and points, while host transfer and failover keep the room usable", async () => {
  const { app, create, connect, close } = await launch();
  try {
    const created = await create();
    const first = await connect({ credential: created.credential });
    const second = await connect({ roomCode: created.roomCode, name: "Guest" });
    await until(() => second.state?.selfId === second.identity?.id);
    assert.equal(
      (
        await first.command("start", {
          game: "quick",
          participants: [created.id, second.identity.id],
          judge: null,
          settings: { rounds: 1 },
        })
      ).ok,
      true,
    );
    app.room.complete([second.identity.id], {});
    app.room.onChange();
    await until(
      () =>
        second.state?.players.find((p: any) => p.id === second.identity.id)
          ?.points === 1,
    );

    second.socket.disconnect();
    await until(() => !app.room.connected(second.identity.id));
    const reconnected = await connect({
      credential: second.identity.credential,
    });
    await until(() => reconnected.state?.selfId === second.identity.id);
    assert.equal(
      reconnected.state.players.find((p: any) => p.id === second.identity.id)
        .points,
      1,
    );

    assert.equal(
      (await first.command("transferHost", { target: second.identity.id })).ok,
      true,
    );
    await until(() => reconnected.state?.hostId === second.identity.id);
    assert.equal((await first.command("renewInvitation")).ok, false);
    reconnected.socket.disconnect();
    await until(() => app.room.hostId === created.id);
    assert.equal(first.state.hostId, created.id);
    assert.equal(app.room.hostId, created.id);
  } finally {
    await close();
  }
});

test("ending a session revokes every credential and old credentials cannot enter a replacement", async () => {
  const { app, create, connect, connectError, close } = await launch();
  try {
    const first = await create();
    const host = await connect({ credential: first.credential });
    const guest = await connect({ roomCode: first.roomCode, name: "Guest" });
    await until(() => guest.state?.selfId === guest.identity?.id);
    assert.equal(
      (await guest.command("endSession", { confirm: true })).ok,
      false,
    );
    assert.equal(
      (await host.command("endSession", { confirm: true })).ok,
      true,
    );
    await until(() => app.manager.state === "closed");
    assert.ok(host.closed + guest.closed >= 1);
    assert.equal(app.manager.active, null);
    assert.equal(
      (await connectError({ credential: first.credential })).message,
      "NO_SESSION",
    );

    const replacement = await create("New Host");
    assert.notEqual(replacement.credential, first.credential);
    assert.equal(
      (await connectError({ credential: first.credential })).message,
      "IDENTITY_INVALID",
    );
    assert.equal(
      (await connectError({ credential: guest.identity.credential })).message,
      "IDENTITY_INVALID",
    );
    assert.equal(
      (await connectError({ roomCode: first.roomCode, name: "Old Invite" }))
        .message,
      "INVITE_INVALID",
    );
    const fresh = await connect({ credential: replacement.credential });
    await until(() => fresh.state?.selfId === replacement.id);
    assert.equal(fresh.state.players.length, 1);
  } finally {
    await close();
  }
});
