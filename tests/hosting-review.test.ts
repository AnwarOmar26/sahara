import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { AddressInfo } from "node:net";
import { request as httpRequest } from "node:http";
import QRCode from "qrcode";
import { ConfigError, loadConfig, type AppConfig } from "../server/config.ts";
import { SingleSessionManager } from "../server/session.ts";
import { Room } from "../server/room.ts";
import { Store } from "../server/store.ts";
import { createApp } from "../server/index.ts";

const accessCode = "review-access-code";
const cloudConfig = (extra: NodeJS.ProcessEnv = {}): AppConfig =>
  loadConfig({
    SAHARA_MODE: "cloud",
    PORT: "10000",
    SAHARA_PUBLIC_ORIGIN: "https://party.example.com",
    SAHARA_ACCESS_CODE_HASH: createHash("sha256")
      .update(accessCode)
      .digest("hex"),
    ...extra,
  });

const resources = () => {
  const store = new Store(":memory:");
  const room = new Room(store, "review-host");
  return {
    room,
    store,
    close: () => {
      room.dispose();
      store.close();
    },
  };
};

const managerFixture = (ttlMs = 0) => {
  let now = 0;
  const manager = new SingleSessionManager({
    ttlMs,
    idleMs: 0,
    cleanupIntervalMs: 3600000,
    now: () => now,
    factory: resources,
  });
  return { manager, advance: (value: number) => (now = value) };
};

async function launch(options: Parameters<typeof createApp>[0] = {}) {
  const app = createApp({ config: cloudConfig(), port: 0, ...options });
  await new Promise<void>((resolve) =>
    app.http.listen(0, "127.0.0.1", resolve),
  );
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
    requestHeaders: Record<string, string> = headers,
    signal?: AbortSignal,
  ) =>
    new Promise<{ status: number; body: any }>((resolve, reject) => {
      const req = httpRequest(
        new URL(route, address),
        { method, headers: requestHeaders, signal },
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
      const payload =
        method === "POST" &&
        route === "/api/session" &&
        body &&
        typeof body === "object"
          ? { name: "Review Host", ...body }
          : body;
      if (payload !== undefined) req.write(JSON.stringify(payload));
      req.end();
    });
  return { app, call, headers };
}

test("QR generation failure does not orphan a newly created session", async () => {
  const original = QRCode.toDataURL;
  QRCode.toDataURL = (async () => {
    throw new Error("simulated QR failure");
  }) as any;
  const { app, call } = await launch();
  try {
    const response = await call("POST", "/api/session", { accessCode });
    assert.equal(response.status, 500);
    assert.equal(app.manager.state, "closed");
    assert.equal(app.manager.active, null);
  } finally {
    QRCode.toDataURL = original;
    await app.close();
  }
});

function delayQR() {
  let markStarted!: () => void;
  const started = new Promise<void>((resolve) => (markStarted = resolve));
  let release!: (qr: string) => void;
  const qr = new Promise<string>((resolve) => (release = resolve));
  const originalQr = QRCode.toDataURL;
  QRCode.toDataURL = (() => {
    QRCode.toDataURL = originalQr;
    markStarted();
    return qr;
  }) as any;
  return {
    started,
    release: () => {
      QRCode.toDataURL = originalQr;
      release("data:image/png;base64,delayed");
    },
  };
}

test("a delayed QR response cannot expose a stale session or alter its replacement", async () => {
  const { app, call } = await launch();
  const qr = delayQR();
  try {
    const pending = call("POST", "/api/session", { accessCode });
    await qr.started;
    const replacement = app.manager.create();
    qr.release();
    const response = await pending;
    assert.equal(response.status, 409);
    assert.equal(app.manager.active, replacement);
    assert.equal(response.body.hostCode, undefined);
  } finally {
    qr.release();
    await app.close();
  }
});

test("a delayed creator cannot reopen the room after a winner creates and closes", async () => {
  const { app, call } = await launch();
  const qr = delayQR();
  try {
    const create = () => call("POST", "/api/session", { accessCode });
    const pending = create();
    await qr.started;
    assert.equal((await create()).status, 201);
    await app.manager.close();
    qr.release();
    const stale = await pending;
    assert.equal(stale.status, 409);
    assert.equal(stale.body.hostCode, undefined);
    assert.equal(app.manager.state, "closed");
    assert.equal((await create()).status, 201);
  } finally {
    qr.release();
    await app.close();
  }
});

test("creator disconnect during QR generation leaves the slot available", async () => {
  const { app, call, headers } = await launch();
  const qr = delayQR();
  const abort = new AbortController();
  const closed = new Promise<void>((resolve) =>
    app.http.prependOnceListener("request", (_, res) =>
      res.once("close", resolve),
    ),
  );
  try {
    const failed = assert.rejects(
      call("POST", "/api/session", { accessCode }, headers, abort.signal),
      { name: "AbortError" },
    );
    await qr.started;
    abort.abort();
    await Promise.all([failed, closed]);
    qr.release();
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(app.manager.state, "closed");
    assert.equal(
      (await call("POST", "/api/session", { accessCode })).status,
      201,
    );
  } finally {
    abort.abort();
    qr.release();
    await app.close();
  }
});

test("a synchronous creator response failure releases the room for retry", async () => {
  const { app, call } = await launch();
  app.http.prependOnceListener("request", (_, res) => {
    const end = res.end;
    res.end = () => {
      res.end = end;
      throw new Error("simulated response failure");
    };
  });
  try {
    const create = () => call("POST", "/api/session", { accessCode });
    const failed = await create();
    assert.equal(failed.status, 500);
    assert.equal(failed.body.hostCode, undefined);
    assert.equal(app.manager.state, "closed");
    assert.equal((await create()).status, 201);
    assert.ok(app.manager.active);
  } finally {
    await app.close();
  }
});

for (const replace of [false, true]) {
  test(`unfinished creator response cleans up only its session (replacement: ${replace})`, async () => {
    const { app, call, headers } = await launch();
    const abort = new AbortController();
    let writing!: () => void;
    const started = new Promise<void>((resolve) => (writing = resolve));
    const closed = new Promise<void>((resolve) => {
      app.http.prependOnceListener("request", (_, res) => {
        res.once("close", resolve);
        // Stall the HTTP write after installation, before the finish event.
        res.end = () => {
          writing();
          return res;
        };
      });
    });
    try {
      const failed = assert.rejects(
        call("POST", "/api/session", { accessCode }, headers, abort.signal),
        { name: "AbortError" },
      );
      await started;
      const original = app.manager.active!;
      assert.ok(original.room.hostCode);
      if (replace) await app.manager.close();
      const replacement = replace ? app.manager.create() : null;
      abort.abort();
      await Promise.all([failed, closed]);
      assert.equal(app.manager.active, replacement);
      assert.equal(original.room.hostCode, "");
      assert.throws(() => original.store.history());
      if (replacement) assert.ok(replacement.room.hostCode);
    } finally {
      abort.abort();
      await app.close();
    }
  });
}

test("absolute expiration is enforced at active and activity boundaries", async () => {
  const { manager, advance } = managerFixture(100);
  const session = manager.create();
  try {
    advance(99);
    assert.equal(manager.active, session);
    advance(100);
    assert.equal(manager.active, null);
    assert.notEqual(manager.state, "active");
    assert.equal(manager.touch(session), false);
    manager.connectionOpened(session);
    assert.equal(session.connections, 0);
    assert.throws(() => manager.create());
    await manager.close();
    assert.equal(manager.state, "closed");
  } finally {
    await manager.dispose();
  }
});

test("manager disposal is terminal and idempotent", async () => {
  let closes = 0;
  const store = new Store(":memory:");
  const room = new Room(store, "dispose-host");
  const manager = new SingleSessionManager({
    ttlMs: 0,
    idleMs: 0,
    cleanupIntervalMs: 3600000,
    factory: () => ({
      room,
      store,
      close: () => {
        closes++;
        room.dispose();
        store.close();
      },
    }),
  });
  manager.create();
  const first = manager.dispose();
  const second = manager.dispose();
  assert.equal(first, second);
  await Promise.all([first, second, manager.dispose()]);
  assert.equal(closes, 1);
  assert.equal(manager.state, "closed");
  assert.throws(() => manager.create());
  await manager.sweep();
  assert.equal(closes, 1);
});

test("every cloud session ignores LAN overrides and gets fresh random host credentials", async () => {
  const { app } = await launch({ hostCode: "fixed-test-override" });
  try {
    const first = app.manager.create();
    const firstCode = first.room.hostCode;
    assert.notEqual(firstCode, "fixed-test-override");
    assert.ok(firstCode.length >= 32);
    await app.manager.close();
    const second = app.manager.create();
    assert.notEqual(second.room.hostCode, "fixed-test-override");
    assert.notEqual(second.room.hostCode, firstCode);
    assert.ok(second.room.hostCode.length >= 32);
  } finally {
    await app.close();
  }
});

test("authentication attempts expire, stay bounded and enforce a global budget", async () => {
  const { AuthenticationAttempts } = await import("../server/auth-attempts.ts");
  let now = 0;
  const attempts = new AuthenticationAttempts({
    perIp: 2,
    globalBudget: 4,
    maxEntries: 2,
    windowMs: 60,
    now: () => now,
  });
  assert.equal(attempts.check("a"), true);
  assert.equal(attempts.check("a"), true);
  assert.equal(attempts.check("a"), false);
  assert.equal(attempts.check("b"), true);
  assert.equal(attempts.check("c"), true);
  assert.equal(attempts.tracked <= 2, true);
  assert.equal(
    attempts.check("d"),
    false,
    "global budget is shared across IPs",
  );
  now = 60;
  attempts.prune();
  assert.equal(attempts.tracked, 0);
  assert.equal(attempts.check("d"), true, "global window expires too");
});

test("Render proxy trust is opt-in, verified and never uses raw forwarded headers", async () => {
  assert.throws(
    () => cloudConfig({ SAHARA_TRUST_PROXY: "render" }),
    ConfigError,
  );
  const { app, call, headers } = await launch({
    config: cloudConfig({ SAHARA_TRUST_PROXY: "render", RENDER: "true" }),
  });
  try {
    assert.equal(app.app.get("trust proxy"), 1);
    for (let i = 0; i < 11; i++) {
      const response = await call(
        "POST",
        "/api/session",
        { accessCode: "wrong" },
        { ...headers, "X-Forwarded-For": `203.0.113.${i}` },
      );
      assert.equal(
        response.status,
        401,
        "distinct verified proxy clients have separate budgets",
      );
    }
    let last = 0;
    for (let i = 0; i < 11; i++) {
      const response = await call(
        "POST",
        "/api/session",
        { accessCode: "wrong" },
        { ...headers, "X-Forwarded-For": "198.51.100.8" },
      );
      last = response.status;
    }
    assert.equal(last, 429);
  } finally {
    await app.close();
  }
});

test("forwarded headers are ignored without verified Render trust", async () => {
  const { app, call, headers } = await launch();
  try {
    assert.equal(app.app.get("trust proxy"), false);
    let last = 0;
    for (let i = 0; i < 11; i++) {
      const response = await call(
        "POST",
        "/api/session",
        { accessCode: "wrong" },
        { ...headers, "X-Forwarded-For": `203.0.113.${i}` },
      );
      last = response.status;
    }
    assert.equal(last, 429);
  } finally {
    await app.close();
  }
});

test("cloud health/static/discovery are public while creation requires the canonical Origin", async () => {
  const { app, call, headers } = await launch();
  try {
    const foreign = { ...headers, Origin: "https://untrusted.example.com" };
    const withoutOrigin = {
      Host: headers.Host,
      "Content-Type": headers["Content-Type"],
    };
    const [health, staticPage, info] = await Promise.all([
      call("GET", "/health", undefined, foreign),
      call("GET", "/", undefined, foreign),
      call("GET", "/api/info", undefined, foreign),
    ]);
    assert.equal(health.status, 200);
    assert.equal(staticPage.status, 200);
    assert.equal(info.status, 200);
    const missing = await call(
      "POST",
      "/api/session",
      { accessCode },
      withoutOrigin,
    );
    assert.equal(missing.status, 403);
    assert.equal(app.manager.state, "closed");
    const wrong = await call("POST", "/api/session", { accessCode }, foreign);
    assert.equal(wrong.status, 403);
    assert.equal(app.manager.state, "closed");
  } finally {
    await app.close();
  }
});
