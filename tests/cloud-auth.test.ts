import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { AddressInfo } from "node:net";
import { request as httpRequest } from "node:http";
import { io, type Socket } from "socket.io-client";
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
  const create = async (name = "Host") => {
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
    socket.on("cloudIdentity", (identity) => (client.identity = identity));
    socket.on("sessionClosed", () => client.closed++);
    return new Promise<typeof client>((resolve, reject) => {
      socket.once("connect", () => resolve(client));
      socket.once("connect_error", reject);
    });
  };
  const connectError = async (auth: Record<string, unknown>) => {
    const socket = io(address, {
      auth: { sync: 1, ...auth },
      extraHeaders: headers,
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

test("creator is host/player and invited friends receive isolated credentials and gameplay permissions", async () => {
  const { app, create, connect, connectError, close } = await launch();
  try {
    const created = await create();
    assert.equal(created.hostCode, undefined);
    assert.ok(created.credential.length >= 32);
    assert.equal(app.room.hostId, created.id);
    assert.equal(app.room.players.length, 1);
    assert.equal(app.room.connections.size, 0);
    assert.equal((await connectError({})).message, "INVITE_INVALID");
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
      roomCode: host.state.invitation.code,
      display: true,
    });
    await until(() => !!display.state);
    assert.equal(display.state.selfId, null);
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
      roomCode: created.roomCode,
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
