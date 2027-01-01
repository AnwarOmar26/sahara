import { createServer as httpsServer, type ServerOptions } from "node:https";
import express from "express";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Server, type Socket } from "socket.io";
import { ViewStream } from "../shared/sync.ts";
import QRCode from "qrcode";
import { IdentityError, Room } from "./room.ts";
import { PlayerError } from "./games/base.ts";
import type { AcceptedGuessUpdate, Qarrabet } from "./games/qarrabet.ts";
import { Store } from "./store.ts";
import { ConfigError, loadConfig, type AppConfig } from "./config.ts";
import {
  createRoomCode,
  SessionDisposedError,
  SessionStateError,
  SingleSessionManager,
  type ManagedSession,
} from "./session.ts";
import { AuthenticationAttempts } from "./auth-attempts.ts";
import {
  authorizeInvitation,
  invitationUrl,
  makeInvitation,
  type CloudInvitation,
} from "./invitations.ts";

export function privateIP(value: string) {
  const ip = value.replace(/^::ffff:/, "");
  return (
    ip === "::1" ||
    /^127\./.test(ip) ||
    /^10\./.test(ip) ||
    /^192\.168\./.test(ip) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ||
    /^169\.254\./.test(ip)
  );
}

export function lanAddresses(interfaces = networkInterfaces()) {
  const rank = (name: string) =>
    /(wi-?fi|wlan|wireless)/i.test(name)
      ? 0
      : /(virtual|vmware|vbox|vpn|wsl|docker|hyper-v|tailscale|tun|tap)/i.test(
            name,
          )
        ? 3
        : 1;
  return Object.entries(interfaces)
    .flatMap(([name, rows]) =>
      (rows || [])
        .filter(
          (i) => i.family === "IPv4" && !i.internal && privateIP(i.address),
        )
        .map((i) => ({
          address: i.address,
          rank: rank(name) + (i.address.startsWith("169.254.") ? 5 : 0),
        })),
    )
    .sort((a, b) => a.rank - b.rank)
    .map((i) => i.address);
}

type CreateAppOptions = {
  tls?: ServerOptions;
  db?: string;
  hostCode?: string;
  port?: number;
  config?: AppConfig;
  now?: () => number;
};

type SessionRuntime = {
  sockets: Set<Socket>;
  joinAttempts: Map<string, { at: number; n: number }>;
  cloudAttempts: AuthenticationAttempts;
  invitation: CloudInvitation | null;
  invitationGeneration: number;
  timer: NodeJS.Timeout;
};

const accessCodeMatches = (candidate: unknown, expectedHex: string) => {
  if (typeof candidate !== "string" || candidate.length > 256) return false;
  const actual = createHash("sha256").update(candidate).digest();
  const expected = Buffer.from(expectedHex, "hex");
  return timingSafeEqual(actual, expected);
};

export function createApp(options: CreateAppOptions = {}) {
  const config = options.config ?? loadConfig();
  const cloud = config.mode === "cloud";
  const now = options.now ?? Date.now;
  if (cloud && options.db && options.db !== ":memory:")
    throw new ConfigError("Cloud sessions always use in-memory SQLite.");
  const port = options.port ?? config.port;
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const publicOrigin = config.publicOrigin;
  const socketOrigin = cloud ? publicOrigin!.replace(/^https:/, "wss:") : "ws:";
  const app = express();
  app.disable("x-powered-by");
  // Express parses forwarded addresses only for an explicitly verified Render deployment.
  if (config.trustProxy) app.set("trust proxy", 1);
  const http = options.tls ? httpsServer(options.tls, app) : createServer(app);
  if (cloud) {
    // Allow concurrent polling GET/POST pairs, upgrades and static requests.
    http.maxConnections = 192;
    http.headersTimeout = 15_000;
    http.requestTimeout = 30_000;
  }
  const runtimes = new Map<Room, SessionRuntime>();
  let manager: SingleSessionManager;

  const lanHostCode = () => {
    if (options.hostCode) return options.hostCode;
    const file = path.join(root, "runtime/host-code.txt");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (!fs.existsSync(file))
      fs.writeFileSync(file, randomBytes(6).toString("hex"));
    return fs.readFileSync(file, "utf8").trim();
  };

  const allowedHost = (host: string) => {
    if (cloud) return host === new URL(publicOrigin!).host;
    const name = host.split(":")[0];
    return (
      name === "localhost" ||
      lanAddresses().includes(name) ||
      name === "127.0.0.1"
    );
  };
  const allowedOrigin = (
    origin: string | undefined,
    host: string | undefined,
  ) => {
    if (!origin) return true;
    try {
      if (cloud) return new URL(origin).origin === publicOrigin;
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  };

  app.use((req, res, next) => {
    if (
      (!cloud && !privateIP(req.socket.remoteAddress || "")) ||
      !allowedHost(req.headers.host || "")
    )
      return res.status(403).send(cloud ? "Forbidden" : "LAN only");
    res.setHeader(
      "Content-Security-Policy",
      `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' ${socketOrigin}; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`,
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    next();
  });
  app.get("/health", (_req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({ status: "ok" });
  });

  const io = new Server(http, {
    connectTimeout: cloud ? 10_000 : 45_000,
    maxHttpBufferSize: 64000,
    serveClient: false,
    allowRequest: (req, callback) =>
      callback(
        null,
        (cloud
          ? io.engine.clientsCount - io.of("/").sockets.size < 24
          : !!manager?.active) &&
          allowedHost(req.headers.host || "") &&
          (cloud ||
            (privateIP(req.socket.remoteAddress || "") &&
              allowedOrigin(req.headers.origin, req.headers.host))),
      ),
  });

  // Engine middleware also covers upgrades and subsequent polling requests.
  if (cloud)
    io.engine.use(
      (
        req: import("node:http").IncomingMessage,
        _res: unknown,
        next: (err?: Error) => void,
      ) => {
        const headers = req.headers;
        const sameOriginPoll =
          req.method === "GET" &&
          !headers.upgrade &&
          headers.origin === undefined &&
          headers["sec-fetch-site"] === "same-origin";
        if (
          !allowedHost(headers.host || "") ||
          (headers.origin !== publicOrigin && !sameOriginPoll)
        )
          return next(new Error("Forbidden"));
        next();
      },
    );

  const sendView = (
    session: ManagedSession,
    socket: Socket,
    force = false,
    cache?: Map<object, any>,
  ) => {
    if (manager.active !== session) return;
    let view: any;
    try {
      view =
        cloud && socket.data.cloudDisplay && !session.room.displayEnabled
          ? { serverTime: now(), displayEnabled: false }
          : session.room.view(socket.data.playerId || null);
    } catch {
      // Never keep a previous privileged projection after a failed read.
      console.error("Room view unavailable. Recovery required.");
      session.room.enterRecovery();
      view = { serverTime: now(), recovering: true, players: [], selfId: null };
      force = true;
    }
    if (cloud && view.selfId && view.selfId === view.ownerId) {
      const invitation = runtimes.get(session.room)!.invitation;
      view.invitation = invitation
        ? {
            code: invitation.code,
            url: invitation.url,
            displayUrl: invitation.displayUrl,
            qr: invitation.qr,
            expiresAt: invitation.expiresAt,
            revoked: invitation.revoked,
            expired: now() >= invitation.expiresAt,
          }
        : null;
    }
    const stream: ViewStream = socket.data.stream;
    const snapshotsOnly =
      socket.handshake.auth?.sync !== 1 ||
      view.match?.game === "artist" ||
      view.match?.game === "telephone";
    const frame = stream.next(view, force, snapshotsOnly, cache);
    if (!frame) return;
    if ("full" in frame) socket.emit("state", frame.full, frame.revision);
    else socket.emit("patch", frame.patch);
  };
  const publish = (session: ManagedSession) => {
    if (manager.active !== session) return;
    // Share detached copies within one broadcast, never across sessions.
    const cache = new Map<object, any>();
    for (const socket of runtimes.get(session.room)!.sockets) {
      if (
        socket.data.playerId &&
        !session.room.players.some(
          (p) => p.id === socket.data.playerId && !p.removed,
        )
      ) {
        socket.data.playerId = null;
        socket.emit("identityCleared");
        if (cloud) {
          socket.disconnect(true);
          continue;
        }
      }
      sendView(session, socket, false, cache);
    }
  };

  manager = new SingleSessionManager({
    ttlMs: config.sessionTtlMs,
    idleMs: config.sessionIdleMs,
    cleanupIntervalMs: config.cleanupIntervalMs,
    now,
    onError: () => console.error("Session cleanup failed."),
    factory: () => {
      // Every creation gets independent state, credentials and SQLite storage.
      const store = new Store(cloud ? ":memory:" : (options.db ?? ":memory:"));
      let room: Room;
      try {
        room = new Room(
          store,
          cloud ? randomBytes(24).toString("base64url") : lanHostCode(),
          cloud,
        );
      } catch (error) {
        store.close();
        throw error;
      }
      const runtime: SessionRuntime = {
        sockets: new Set(),
        joinAttempts: new Map(),
        cloudAttempts: new AuthenticationAttempts({
          perIp: 60,
          globalBudget: 200,
        }),
        invitation: null,
        invitationGeneration: 0,
        timer: setInterval(() => {
          const session = manager.active;
          if (!session || session.room !== room) return;
          try {
            room.tick();
          } catch {
            console.error(
              "Room timer failed. Check storage and room recovery status.",
            );
            room.enterRecovery();
          }
        }, 100),
      };
      runtimes.set(room, runtime);
      room.onChange = () => {
        const session = manager.active;
        if (session?.room === room) publish(session);
      };
      return {
        room,
        store,
        close: () => {
          clearInterval(runtime.timer);
          room.onChange = () => {};
          let failure: unknown;
          for (const socket of [...runtime.sockets]) {
            try {
              if (cloud) socket.emit("sessionClosed");
              socket.data.playerId = null;
              delete socket.data.stream;
              socket.disconnect(true);
            } catch (error) {
              failure ??= error;
            }
          }
          runtime.sockets.clear();
          runtime.joinAttempts.clear();
          runtime.cloudAttempts.clear();
          runtime.invitation = null;
          try {
            room.dispose();
          } finally {
            runtimes.delete(room);
            try {
              store.close();
            } catch (error) {
              failure ??= error;
            }
          }
          if (failure) throw failure;
        },
      };
    },
  });

  const cookieName = "__Host-sahara";
  const cookieOptions = {
    secure: true,
    httpOnly: true,
    sameSite: "strict",
    path: "/",
  } as const;
  const token = (header?: string) =>
    header
      ?.split(";")
      .map((v) => v.trim())
      .find((v) => v.startsWith(cookieName + "="))
      ?.slice(cookieName.length + 1) ?? "";
  const issue = (
    res: express.Response,
    credential: string,
    session: ManagedSession,
  ) => {
    res.cookie(cookieName, credential, {
      ...cookieOptions,
      expires: new Date(session.expiresAt!),
    });
  };
  io.use((socket, next) => {
    if (!cloud) return next();
    const session = manager.active;
    if (!session) return next(new Error("NO_SESSION"));
    const runtime = runtimes.get(session.room)!;
    const auth = socket.handshake.auth || {};
    if (auth.credential !== undefined)
      return next(new Error("IDENTITY_INVALID"));
    if (auth.display === true) {
      const ip = socket.handshake.address;
      if (!runtime.cloudAttempts.check(ip))
        return next(new Error("RATE_LIMIT"));
      const access = authorizeInvitation(
        runtime.invitation,
        auth.roomCode,
        now(),
        true,
      );
      if (access !== "ok")
        return next(
          new Error(access === "expired" ? "INVITE_EXPIRED" : "INVITE_INVALID"),
        );
      if ([...runtime.sockets].filter((s) => s.data.cloudDisplay).length >= 4)
        return next(new Error("RATE_LIMIT"));
      socket.data.cloudDisplay = true;
      runtime.cloudAttempts.accepted(ip);
    } else {
      const credential = token(socket.request.headers.cookie);
      const id = session.room.cloudIdentity(credential);
      if (!id || auth.playerId !== id || auth.roomCode !== undefined)
        return next(new Error("IDENTITY_INVALID"));
      try {
        session.room.join(socket.id, { credential });
        socket.data.playerId = id;
      } catch (error) {
        return next(
          new Error(
            error instanceof IdentityError
              ? error.reason
              : "IDENTITY_UNAVAILABLE",
          ),
        );
      }
    }
    socket.data.session = session;
    next();
  });

  io.on("connection", (socket) => {
    const session = manager.active;
    if (!session || (cloud && socket.data.session !== session)) {
      socket.disconnect(true);
      return;
    }
    const runtime = runtimes.get(session.room)!;
    runtime.sockets.add(socket);
    manager.connectionOpened(session);
    socket.data.stream = new ViewStream();
    delete socket.data.session;
    sendView(session, socket);
    if (cloud) publish(session);
    let nextResync = 0;
    socket.on("resync", () => {
      const now = Date.now();
      if (now < nextResync || manager.active !== session) return;
      nextResync = now + 1000;
      manager.touch(session);
      try {
        sendView(session, socket, true);
      } catch {
        console.error("Could not refresh a client view.");
      }
    });
    let counter = 0,
      windowAt = Date.now();
    const handled = new Map<string, any>();
    if (!cloud)
      socket.on("join", (data, ack) => {
        if (typeof ack !== "function" || manager.active !== session) return;
        manager.touch(session);
        try {
          if (socket.data.playerId) throw new PlayerError("إنت فاتح بالغرفة");
          const ip = socket.handshake.address;
          let attempts = runtime.joinAttempts.get(ip);
          if (!attempts || Date.now() - attempts.at > 60000) {
            attempts = { at: Date.now(), n: 0 };
            runtime.joinAttempts.set(ip, attempts);
          }
          if (++attempts.n > 60) throw new PlayerError("جرّب بعد دقيقة");
          const identity = session.room.join(socket.id, data);
          handled.clear();
          socket.data.playerId = identity.id;
          ack({ ok: true, ...identity });
          publish(session);
        } catch (error) {
          ack({
            ok: false,
            error: error instanceof Error ? error.message : "بيانات غير صحيحة",
          });
        }
      });
    socket.on("command", async (data, ack) => {
      if (typeof ack !== "function" || manager.active !== session) return;
      manager.touch(session);
      try {
        if (Date.now() - windowAt > 1000) {
          windowAt = Date.now();
          counter = 0;
        }
        if (++counter > 70) throw new PlayerError("خفّف سرعة الحركات");
        const id = socket.data.playerId;
        if (!id || session.room.connections.get(id) !== socket.id)
          throw new PlayerError("فوت عالغرفة أول");
        if (
          !data ||
          typeof data.requestId !== "string" ||
          data.requestId.length > 80
        )
          throw new PlayerError("طلب غير صحيح");
        if (handled.has(data.requestId)) {
          ack(handled.get(data.requestId));
          return;
        }
        if (
          ["cancel", "pause", "resume", "judgeTransfer"].includes(data.type) &&
          data.matchId !== session.room.match?.id
        )
          throw new PlayerError("هالمباراة تغيّرت. حدّث الشاشة");
        if (cloud && data.type === "removeAllUsers")
          throw new PlayerError("هالخطوة مش متاحة أونلاين");
        if (cloud && data.type === "claimHost")
          throw new PlayerError("استرجاع المضيف برمز محلي غير متاح أونلاين");
        if (
          cloud &&
          ["renewInvitation", "revokeInvitation", "endSession"].includes(
            data.type,
          )
        ) {
          if (id !== session.room.ownerId)
            throw new PlayerError("هيدا القرار لصاحب السهرة بس");
          if (data.type === "endSession") {
            if (data.confirm !== true)
              throw new PlayerError("أكّد إنهاء السهرة قبل ما نكمّل");
            const response = { ok: true };
            handled.set(data.requestId, response);
            ack(response);
            setImmediate(() => {
              void manager
                .closeSession(session, "ended")
                .catch(() => console.error("Session cleanup failed."));
            });
            return;
          }
          const generation = ++runtime.invitationGeneration;
          if (data.type === "revokeInvitation") {
            if (!runtime.invitation) throw new PlayerError("ما في دعوة متاحة");
            runtime.invitation.revoked = true;
          } else {
            const code = createRoomCode();
            const qr = await QRCode.toDataURL(
              invitationUrl(publicOrigin!, code),
              { margin: 2, width: 240 },
            ).catch(() => {
              throw new PlayerError("ما قدرنا نجدّد الدعوة. جرّب مرّة تانية.");
            });
            if (
              manager.active !== session ||
              generation !== runtime.invitationGeneration ||
              id !== session.room.ownerId ||
              session.room.connections.get(id) !== socket.id
            )
              throw new PlayerError("السهرة أو صلاحيات المضيف تغيّرت");
            runtime.invitation = makeInvitation(
              code,
              publicOrigin!,
              qr,
              now(),
              config.invitationTtlMs,
            );
          }
          manager.touch(session);
          const response = { ok: true };
          handled.set(data.requestId, response);
          if (handled.size > 500) handled.delete(handled.keys().next().value!);
          ack(response);
          publish(session);
          return;
        }
        session.room.command(id, data);
        let qarrabetLive: {
          game: Qarrabet;
          update: AcceptedGuessUpdate;
        } | null = null;
        if (
          data.type === "guess" &&
          session.room.game?.id === "qarrabet" &&
          session.room.match
        ) {
          const game = session.room.game as Qarrabet;
          const update = game.takeLastAccepted();
          if (update) qarrabetLive = { game, update };
        }
        if (cloud && data.type === "transferHost")
          runtime.invitationGeneration++;
        const response = { ok: true };
        handled.set(data.requestId, response);
        if (handled.size > 500) handled.delete(handled.keys().next().value!);
        ack(response);
        if (data.type === "stroke" && session.room.game?.id === "artist") {
          const stroke = session.room.game.s.strokes.find(
            (s: any) => s.id === data.strokeId,
          );
          const chunk = {
            matchId: session.room.match.id,
            stroke: {
              ...stroke,
              points: stroke.points.slice(-data.points.length),
            },
            append: true,
          };
          for (const recipient of runtime.sockets) {
            if (session.room.canViewGame(recipient.data.playerId || null)) {
              (recipient.data.stream as ViewStream | undefined)?.invalidate();
              recipient.emit("stroke", chunk);
            }
          }
        } else if (qarrabetLive && session.room.match) {
          // Accepted non-exact Qarrabet guesses use small authorized incremental
          // events instead of a full view diff for every recipient. Each
          // recipient's snapshot baseline is invalidated so the next normal
          // publish/results restores a complete authorized snapshot.
          const matchId = session.room.match.id;
          for (const recipient of runtime.sockets) {
            const pid = recipient.data.playerId || null;
            if (
              pid &&
              !session.room.players.some(
                (player) => player.id === pid && !player.removed,
              )
            )
              continue;
            if (!session.room.canViewGame(pid)) continue;
            if (
              cloud &&
              recipient.data.cloudDisplay &&
              !session.room.displayEnabled
            )
              continue;
            const payload = qarrabetLive.game.liveUpdateFor(
              pid,
              qarrabetLive.update,
            );
            if (!payload) continue;
            (recipient.data.stream as ViewStream | undefined)?.invalidate();
            recipient.emit("qarrabet:update", { matchId, ...payload });
          }
        } else publish(session);
      } catch (error) {
        ack({
          ok: false,
          error:
            session.room.recovering ||
            !(error instanceof Error) ||
            "code" in error ||
            (cloud && !(error instanceof PlayerError))
              ? "ما قدرنا نكمّل هالخطوة. جرّب مرّة تانية بعد شوي."
              : error.message,
        });
      }
    });
    socket.on("disconnect", () => {
      handled.clear();
      runtime.sockets.delete(socket);
      manager.connectionClosed(session);
      const id = socket.data.playerId;
      socket.data.playerId = null;
      delete socket.data.stream;
      // A namespace-only disconnect otherwise leaves the underlying transport
      // open after Socket.IO has cancelled its initial admission timeout.
      if (cloud && socket.conn.readyState === "open") socket.conn.close();
      if (id && manager.active === session)
        session.room.disconnect(id, socket.id, cloud);
    });
  });

  app.post(
    ["/api/join", "/api/logout"],
    (req, res, next) => {
      res.set("Cache-Control", "no-store");
      if (!cloud) return res.sendStatus(404);
      if (req.headers.origin !== publicOrigin || !req.is("application/json"))
        return res.status(403).json({ error: "FORBIDDEN" });
      next();
    },
    express.json({ limit: "4kb", strict: true }),
    (req, res) => {
      const session = manager.active;
      if (!session) return res.status(409).json({ error: "NO_SESSION" });
      const room = session.room;
      const existing = room.cloudIdentity(token(req.headers.cookie));
      if (req.path === "/api/logout") {
        if (!existing || existing !== req.body?.id)
          return res.status(409).json({ error: "IDENTITY_INVALID" });
        try {
          room.logout(existing);
        } catch {
          return res.status(409).json({ error: "LOGOUT_UNAVAILABLE" });
        }
        res.clearCookie(cookieName, cookieOptions);
        publish(session);
        return res.sendStatus(204);
      }
      if (existing) return res.status(409).json({ error: "IDENTITY_ACTIVE" });
      const runtime = runtimes.get(room)!;
      const ip = req.ip || req.socket.remoteAddress || "unknown";
      if (!runtime.cloudAttempts.check(ip))
        return res.status(429).json({ error: "RATE_LIMIT" });
      const access = authorizeInvitation(
        runtime.invitation,
        req.body?.roomCode,
        now(),
      );
      if (access !== "ok")
        return res.status(403).json({
          error: access === "expired" ? "INVITE_EXPIRED" : "INVITE_INVALID",
        });
      let identity;
      try {
        identity = room.join(null, { name: req.body?.name });
      } catch {
        return res.status(400).json({ error: "JOIN_FAILED" });
      }
      const { id, credential } = identity;
      runtime.cloudAttempts.accepted(ip);
      manager.touch(session);
      res.once("close", () => {
        if (
          !res.writableFinished &&
          manager.active === session &&
          !room.connected(id)
        ) {
          try {
            room.logout(id);
          } catch {
            console.error("Could not discard unfinished join.");
          }
        }
      });
      issue(res, credential, session);
      res.status(201).json({ id });
    },
  );
  const accessAttempts = new AuthenticationAttempts();
  app.post(
    "/api/session",
    (req, res, next) => {
      if (!cloud) return res.status(404).json({ error: "Not found" });
      // Health, static assets and read-only discovery are public. Creation is a
      // sensitive browser operation and requires the exact configured Origin.
      if (req.headers.origin !== publicOrigin)
        return res.status(403).send("Forbidden");
      next();
    },
    express.json({ limit: "4kb", strict: true }),
    async (req, res, next) => {
      res.set("Cache-Control", "no-store");
      if (manager.state !== "closed")
        return res.status(409).json({ error: "Session already active" });
      // req.ip ignores forwarded headers unless verified Render trust was set above.
      const ip = req.ip || req.socket.remoteAddress || "unknown";
      if (!accessAttempts.check(ip))
        return res.status(429).json({ error: "Too many attempts" });
      if (!accessCodeMatches(req.body?.accessCode, config.accessCodeHash!))
        return res.status(401).json({ error: "Unauthorized" });
      if (
        typeof req.body?.name !== "string" ||
        req.body.name.trim().length < 2 ||
        req.body.name.length > 80
      )
        return res.status(400).json({ error: "Invalid display name" });
      const generation = manager.generation;
      let installed: ManagedSession | undefined;
      const discard = () => {
        if (installed) manager.discardUndelivered(installed);
        installed = undefined;
      };
      try {
        const roomCode = createRoomCode();
        const invitation = new URL(publicOrigin!);
        invitation.searchParams.set("room", roomCode);
        const url = invitation.toString();
        // A QR failure cannot orphan a session. While awaiting, another request
        // may win creation; this request then conflicts without touching it.
        const qr = await QRCode.toDataURL(url, { margin: 2, width: 240 });
        if (res.destroyed || res.writableEnded || req.socket.destroyed) return;
        const session = manager.create(roomCode, generation);
        installed = session;
        runtimes.get(session.room)!.invitation = makeInvitation(
          roomCode,
          publicOrigin!,
          qr,
          now(),
          config.invitationTtlMs,
        );
        const identity = session.room.createCloudHost(req.body.name);
        // A normal response also emits close. Only an unfinished write owns
        // cleanup, and only for the session installed by this request.
        res.once("close", discard);
        res.once("error", discard);
        res.once("finish", () => {
          installed = undefined;
        });
        accessAttempts.accepted(ip);
        issue(res, identity.credential, session);
        res.status(201).json({
          id: identity.id,
          roomCode: session.roomCode,
          url,
          qr,
          expiresAt: session.expiresAt
            ? new Date(session.expiresAt).toISOString()
            : null,
        });
      } catch (error) {
        discard();
        if (res.destroyed || req.socket.destroyed) return;
        if (res.headersSent) return res.destroy();
        if (error instanceof SessionStateError)
          return res.status(409).json({ error: "Session changed" });
        if (error instanceof SessionDisposedError)
          return res.status(503).json({ error: "Server shutting down" });
        next(error);
      }
    },
  );

  app.get("/api/info", async (req, res) => {
    const session = manager.active;
    const addresses = cloud ? [] : lanAddresses();
    const url = cloud
      ? publicOrigin!
      : addresses.map((ip) => `http://${ip}:${port}`)[0] ||
        `http://127.0.0.1:${port}`;
    res.set("Cache-Control", "no-store");
    res.json({
      mode: config.mode,
      url,
      addresses: cloud ? [] : addresses.map((ip) => `http://${ip}:${port}`),
      qr: cloud
        ? undefined
        : await QRCode.toDataURL(url, { margin: 2, width: 240 }),
      hostClaimed: cloud ? false : !!session?.room.hostId,
      playerId: cloud
        ? session?.room.cloudIdentity(token(req.headers.cookie))
        : undefined,
      sessionActive: cloud ? manager.state !== "closed" : undefined,
    });
  });
  app.use(express.static(path.join(root, "dist"), { index: false }));
  app.get("/{*path}", (_req, res) => {
    const file = path.join(root, "dist/index.html");
    if (fs.existsSync(file)) res.sendFile(file);
    else res.status(503).send("Build the frontend first: npm run build");
  });
  app.use((err: any, _req: any, res: any, next: any) => {
    void next;
    if (err?.type === "entity.parse.failed" || err?.type === "entity.too.large")
      return res.status(400).json({ error: "Invalid request" });
    console.error("Request failed.");
    res.status(500).json({ error: "Server error" });
  });

  // LAN starts immediately as before. Cloud stays closed until an authorized
  // creation request; neither mode ever restores another session implicitly.
  if (!cloud) manager.create();
  return {
    app,
    http,
    io,
    manager,
    config,
    get room() {
      const session = manager.active;
      if (!session) throw new Error("No active session.");
      return session.room;
    },
    get store() {
      const session = manager.active;
      if (!session) throw new Error("No active session.");
      return session.store;
    },
    close: async () => {
      try {
        await manager.dispose();
      } finally {
        await new Promise<void>((resolve) => io.close(() => resolve()));
      }
    },
  };
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const config = loadConfig();
  const server = createApp({ config, port: config.port });
  server.http.listen(config.port, "0.0.0.0", () => {
    if (config.mode === "cloud") {
      console.log(`Sahra cloud: ${config.publicOrigin}`);
      console.log("Cloud mode: authenticated single-session gameplay.");
    } else {
      console.log(
        `Sahra LAN: http://${lanAddresses()[0] || "localhost"}:${config.port}`,
      );
      console.log(
        "Host code: open runtime/host-code.txt on this laptop, then enter it on your phone.",
      );
    }
  });
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    try {
      server.manager.active?.room.persist();
    } catch {
      console.error("Could not save the final room snapshot before shutdown.");
    }
    try {
      await server.close();
    } finally {
      process.exit(0);
    }
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}
