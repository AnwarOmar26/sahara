import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { AddressInfo } from "node:net";
import { request as httpRequest } from "node:http";
import { io, type Socket } from "socket.io-client";
import { ConfigError, loadConfig, type AppConfig } from "../server/config.ts";
import {
  SessionStateError,
  SingleSessionManager,
  type SessionResources,
} from "../server/session.ts";
import { Room } from "../server/room.ts";
import { Store } from "../server/store.ts";
import { createApp } from "../server/index.ts";

const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const cloudEnv = (extra: NodeJS.ProcessEnv = {}) => ({
  SAHARA_MODE: "cloud",
  PORT: "10000",
  SAHARA_PUBLIC_ORIGIN: "https://party.example.com",
  SAHARA_ACCESS_CODE_HASH: digest("test-access-code"),
  ...extra,
});

const cloudConfig = (extra: NodeJS.ProcessEnv = {}): AppConfig =>
  loadConfig(cloudEnv(extra));

const socketOnce = (socket: Socket, event: string) =>
  new Promise<any[]>((resolve) =>
    socket.once(event, (...args: any[]) => resolve(args)),
  );

const actualResources = (() => {
  let sequence = 0;
  return (): SessionResources => {
    const store = new Store(":memory:");
    const room = new Room(store, `session-host-${++sequence}`);
    return {
      room,
      store,
      close: () => {
        room.dispose();
        store.close();
      },
    };
  };
})();

const managerFixture = (
  overrides: {
    now?: () => number;
    ttlMs?: number;
    idleMs?: number;
    close?: () => void | Promise<void>;
  } = {},
) => {
  const created: SessionResources[] = [];
  const manager = new SingleSessionManager({
    ttlMs: overrides.ttlMs ?? 0,
    idleMs: overrides.idleMs ?? 0,
    cleanupIntervalMs: 3600000,
    now: overrides.now,
    factory: () => {
      const resources = actualResources();
      if (overrides.close) resources.close = overrides.close;
      created.push(resources);
      return resources;
    },
  });
  return { manager, created };
};

test("configuration defaults to LAN and validates mode, port and durations", () => {
  for (const SAHARA_MODE of [undefined, "lan"])
    assert.throws(() => loadConfig({ RENDER: "true", SAHARA_MODE }), ConfigError);
  const lan = loadConfig({});
  assert.equal(lan.mode, "lan");
  assert.equal(lan.port, 5050);
  assert.equal(lan.publicOrigin, null);
  assert.equal(lan.accessCodeHash, null);
  assert.equal(lan.sessionTtlMs, 0);
  assert.equal(lan.sessionIdleMs, 0);
  assert.throws(() => loadConfig({ SAHARA_MODE: "public" }), ConfigError);
  assert.throws(() => loadConfig({ PORT: "not-a-port" }), ConfigError);
  assert.throws(() => loadConfig({ PORT: "70000" }), ConfigError);
  assert.throws(
    () => loadConfig({ SAHARA_SESSION_TTL_MINUTES: "-1" }),
    ConfigError,
  );
  assert.throws(
    () => loadConfig({ SAHARA_CLEANUP_INTERVAL_SECONDS: "0" }),
    ConfigError,
  );
});

test("cloud configuration fails closed without valid security settings", () => {
  assert.throws(() => loadConfig({ SAHARA_MODE: "cloud" }), ConfigError);
  assert.throws(
    () =>
      loadConfig({
        ...cloudEnv(),
        SAHARA_PUBLIC_ORIGIN: "http://party.example.com",
      }),
    ConfigError,
  );
  assert.throws(
    () =>
      loadConfig({
        ...cloudEnv(),
        SAHARA_PUBLIC_ORIGIN: "https://party.example.com/private",
      }),
    ConfigError,
  );
  assert.throws(
    () => loadConfig(cloudEnv({ SAHARA_ACCESS_CODE_HASH: "plaintext" })),
    ConfigError,
  );
  assert.throws(
    () => loadConfig(cloudEnv({ SAHARA_SESSION_IDLE_MINUTES: "0" })),
    ConfigError,
  );
});

test("cloud configuration accepts Render port/origin and normalized limits", () => {
  const config = loadConfig({
    SAHARA_MODE: "cloud",
    PORT: "10000",
    RENDER_EXTERNAL_URL: "https://party.example.com/",
    SAHARA_ACCESS_CODE_HASH: `sha256:${"A".repeat(64)}`,
    SAHARA_SESSION_TTL_MINUTES: "120",
    SAHARA_SESSION_IDLE_MINUTES: "15",
    SAHARA_CLEANUP_INTERVAL_SECONDS: "10",
  });
  assert.equal(config.mode, "cloud");
  assert.equal(config.port, 10000);
  assert.equal(config.publicOrigin, "https://party.example.com");
  assert.equal(config.accessCodeHash, "a".repeat(64));
  assert.equal(config.sessionTtlMs, 7200000);
  assert.equal(config.sessionIdleMs, 900000);
  assert.equal(config.cleanupIntervalMs, 10000);
  assert.ok(Object.isFrozen(config));
});

test("single-session creation is atomic under concurrent callers", async () => {
  const { manager, created } = managerFixture();
  try {
    assert.equal(manager.state, "closed");
    const attempts = await Promise.allSettled(
      Array.from({ length: 24 }, () =>
        Promise.resolve().then(() => manager.create()),
      ),
    );
    assert.equal(attempts.filter((a) => a.status === "fulfilled").length, 1);
    assert.equal(attempts.filter((a) => a.status === "rejected").length, 23);
    assert.equal(created.length, 1);
    assert.equal(manager.state, "active");
    assert.match(manager.active!.roomCode, /^[A-Z2-9]{8}$/);
    for (const attempt of attempts)
      if (attempt.status === "rejected")
        assert.ok(attempt.reason instanceof SessionStateError);
  } finally {
    await manager.dispose();
  }
});

test("closing excludes new creation until asynchronous cleanup finishes", async () => {
  let release!: () => void;
  let cleaned = false;
  const { manager } = managerFixture({
    close: () =>
      new Promise<void>((resolve) => {
        release = () => {
          cleaned = true;
          resolve();
        };
      }),
  });
  const first = manager.create();
  const closing = manager.close();
  assert.equal(manager.state, "closing");
  assert.equal(manager.active, null);
  assert.throws(() => manager.create(), SessionStateError);
  assert.equal(manager.close(), closing);
  release();
  await closing;
  assert.equal(cleaned, true);
  assert.equal(manager.state, "closed");
  const second = manager.create();
  assert.notEqual(second, first);
  assert.notEqual(second.roomCode, first.roomCode);
  const secondClosing = manager.close();
  release();
  await secondClosing;
  await manager.dispose();
});

test("replacement sessions isolate rooms, stores, identities and credentials", async () => {
  const { manager } = managerFixture();
  const first = manager.create();
  const firstHostCode = first.room.hostCode;
  const identity = first.room.join("old-socket", {
    name: "Old Host",
    hostCode: firstHostCode,
  });
  first.store.save({ private: "first-only" });
  const oldStore = first.store;
  await manager.close();
  assert.equal(first.room.players.length, 0);
  assert.equal(first.room.hostCode, "");
  assert.throws(() => oldStore.points(identity.id));

  const second = manager.create();
  try {
    assert.notEqual(second.room, first.room);
    assert.notEqual(second.store, oldStore);
    assert.equal(second.room.players.length, 0);
    assert.equal(second.store.load(), null);
    assert.equal(second.store.points(identity.id), 0);
    assert.throws(() =>
      second.room.join("another-socket", { credential: identity.credential }),
    );
    assert.notEqual(second.room.hostCode, firstHostCode);
    second.room.join("new-socket", {
      name: "New Host",
      hostCode: second.room.hostCode,
    });
  } finally {
    await manager.dispose();
  }
});

test("absolute expiration closes resources even while connected", async () => {
  let now = 1000;
  const { manager } = managerFixture({ now: () => now, ttlMs: 100 });
  const session = manager.create();
  const store = session.store;
  manager.connectionOpened(session);
  now = 1099;
  await manager.sweep();
  assert.equal(manager.state, "active");
  now = 1100;
  await manager.sweep();
  assert.equal(manager.state, "closed");
  assert.equal(session.room.players.length, 0);
  assert.throws(() => store.history());
  await manager.dispose();
});

test("abandoned cleanup waits for disconnection and honors activity", async () => {
  let now = 0;
  const { manager } = managerFixture({ now: () => now, idleMs: 50 });
  const session = manager.create();
  now = 40;
  manager.touch(session);
  manager.connectionOpened(session);
  now = 1000;
  await manager.sweep();
  assert.equal(manager.state, "active");
  manager.connectionClosed(session);
  now += 49;
  await manager.sweep();
  assert.equal(manager.state, "active");
  now += 1;
  await manager.sweep();
  assert.equal(manager.state, "closed");
  await manager.dispose();
});

test("cloud health is minimal and creation requires the shared Access Code", async (t) => {
  const app = createApp({ config: cloudConfig(), port: 0 });
  await new Promise<void>((resolve) =>
    app.http.listen(0, "127.0.0.1", resolve),
  );
  t.after(async () => {
    if (app.http.listening) await app.close();
  });
  const address = `http://127.0.0.1:${(app.http.address() as AddressInfo).port}`;
  const headers = {
    Host: "party.example.com",
    Origin: "https://party.example.com",
    "Content-Type": "application/json",
  };
  const call = (
    method: string,
    route: string,
    body?: unknown,
    requestHeaders = headers,
  ) =>
    new Promise<{ status: number; body: any }>((resolve, reject) => {
      const req = httpRequest(
        new URL(route, address),
        { method, headers: requestHeaders },
        (res) => {
          let text = "";
          res.setEncoding("utf8");
          res.on("data", (chunk) => (text += chunk));
          res.on("end", () =>
            resolve({
              status: res.statusCode!,
              body: res.headers["content-type"]?.includes("application/json")
                ? JSON.parse(text)
                : text,
            }),
          );
        },
      );
      req.on("error", reject);
      if (body !== undefined) req.write(JSON.stringify(body));
      req.end();
    });
  const request = (body: unknown) =>
    call("POST", "/api/session", {
      name: "Cloud Host",
      ...(body as Record<string, unknown>),
    });

  const health = await call("GET", "/health");
  assert.equal(health.status, 200);
  assert.deepEqual(health.body, { status: "ok" });
  const wrongOrigin = await call("GET", "/health", undefined, {
    ...headers,
    Origin: "https://untrusted.example.com",
  });
  assert.equal(wrongOrigin.status, 200);
  assert.deepEqual(wrongOrigin.body, { status: "ok" });
  assert.equal(app.manager.state, "closed");
  assert.throws(() => app.room, /No active session/);

  const wrong = await request({ accessCode: "wrong" });
  assert.equal(wrong.status, 401);
  assert.deepEqual(wrong.body, { error: "Unauthorized" });
  assert.equal(app.manager.state, "closed");

  const [created, concurrent] = await Promise.all([
    request({ accessCode: "test-access-code" }),
    request({ accessCode: "test-access-code" }),
  ]);
  assert.deepEqual([created.status, concurrent.status].sort(), [201, 409]);
  const success = created.status === 201 ? created : concurrent;
  const body = success.body;
  assert.match(body.roomCode, /^[A-Z2-9]{8}$/);
  assert.equal(body.url, `https://party.example.com/?room=${body.roomCode}`);
  assert.match(body.qr, /^data:image\/png;base64,/);
  assert.equal(body.credential, undefined);
  assert.equal(body.hostCode, undefined);
  assert.ok(Date.parse(body.expiresAt) > Date.now());
  const active = app.manager.active!;
  assert.equal(active.room.hostId, body.id);
  assert.equal(active.room.players.length, 1);
  assert.equal(active.room.connections.size, 0);
  const info = await call("GET", "/api/info");
  assert.equal(info.status, 200);
  assert.deepEqual(info.body.addresses, []);
  assert.equal(info.body.hostClaimed, false);
  assert.equal(info.body.playerId,undefined);
  assert.ok(!JSON.stringify(info.body).includes(app.config.accessCodeHash!));

  // The shared creation code cannot replace or claim an existing session.
  const takeover = await request({ accessCode: "test-access-code" });
  assert.equal(takeover.status, 409);
  assert.equal(app.manager.active, active);
  assert.equal(takeover.body.hostCode, undefined);

  const socket = io(address, {
    transports: ["websocket"],
    reconnection: false,
    timeout: 1000,
    extraHeaders: headers,
  });
  const [error] = await socketOnce(socket, "connect_error");
  assert.ok(error instanceof Error);
  assert.equal(socket.connected, false);
  socket.close();

  const oldCode = active.roomCode;

  await app.manager.close();
  const replacement = await request({ accessCode: "test-access-code" });
  assert.equal(replacement.status, 201);
  const next = replacement.body;
  assert.notEqual(next.roomCode, oldCode);
  assert.equal(next.credential,undefined);
  assert.equal(app.manager.active!.room.players.length, 1);
  assert.notEqual(app.manager.active!.room.hostId, body.id);
});

test("closing a real LAN session disconnects sockets and clears SQLite and credentials", async (t) => {
  const app = createApp({ hostCode: "test-host", port: 0 });
  await new Promise<void>((resolve) =>
    app.http.listen(0, "127.0.0.1", resolve),
  );
  t.after(async () => {
    if (app.http.listening) await app.close();
  });
  const address = `http://127.0.0.1:${(app.http.address() as AddressInfo).port}`;
  const socket = io(address, {
    auth: { sync: 1 },
    transports: ["websocket"],
    reconnection: false,
  });
  await socketOnce(socket, "connect");
  const joined = await socket.timeout(1000).emitWithAck("join", {
    name: "Host",
    hostCode: "test-host",
  });
  assert.equal(joined.ok, true);
  const session = app.manager.active!;
  const store = session.store;
  const disconnected = socketOnce(socket, "disconnect");
  await app.manager.close();
  await disconnected;
  assert.equal(socket.connected, false);
  assert.equal(session.room.players.length, 0);
  assert.equal(session.room.connections.size, 0);
  assert.equal(session.room.hostCode, "");
  assert.throws(() => store.points(joined.id));

  const replacement = app.manager.create();
  assert.notEqual(replacement.room, session.room);
  assert.equal(replacement.room.players.length, 0);
  assert.throws(() =>
    replacement.room.join("old", { credential: joined.credential }),
  );
});

test("cloud rejects file-backed stores before creating resources", () => {
  assert.throws(
    () =>
      createApp({
        config: cloudConfig(),
        db: "runtime/should-not-exist.sqlite",
        port: 0,
      }),
    ConfigError,
  );
});
