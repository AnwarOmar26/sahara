import express from "express";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Server, type Socket } from "socket.io";
import { ViewStream } from "../shared/sync.ts";
import QRCode from "qrcode";
import { Room } from "./room.ts";
import { Store } from "./store.ts";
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
export function createApp(
  options: { db?: string; hostCode?: string; port?: number } = {},
) {
  const port = options.port ?? 5050;
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  // A normal launch starts a new party. Only explicit database paths restore a room.
  const store = new Store(options.db ?? ":memory:");
  let hostCode = options.hostCode;
  if (!hostCode) {
    const file = path.join(root, "runtime/host-code.txt");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (!fs.existsSync(file))
      fs.writeFileSync(file, randomBytes(6).toString("hex"));
    hostCode = fs.readFileSync(file, "utf8").trim();
  }
  const room = new Room(store, hostCode);
  const app = express();
  app.disable("x-powered-by");
  const http = createServer(app);
  const allowedHost = (host: string) =>
    host.split(":")[0] === "localhost" ||
    lanAddresses().includes(host.split(":")[0]) ||
    host.split(":")[0] === "127.0.0.1";
  const allowedOrigin = (
    origin: string | undefined,
    host: string | undefined,
  ) => {
    if (!origin) return true;
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  };
  app.use((req, res, next) => {
    if (
      !privateIP(req.socket.remoteAddress || "") ||
      !allowedHost(req.headers.host || "")
    )
      return res.status(403).send("LAN only");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' ws:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    next();
  });
  const io = new Server(http, {
    maxHttpBufferSize: 64000,
    serveClient: false,
    allowRequest: (req, callback) =>
      callback(
        null,
        privateIP(req.socket.remoteAddress || "") &&
          allowedHost(req.headers.host || "") &&
          allowedOrigin(req.headers.origin, req.headers.host),
      ),
  });
  const sendView = (
    socket: Socket,
    force = false,
    cache?: Map<object, any>,
  ) => {
    const view = room.view(socket.data.playerId || null);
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
  const publish = () => {
    // Share detached copies of unchanged-by-recipient values within one
    // broadcast, but never across broadcasts because live views mutate.
    const cache = new Map<object, any>();
    for (const socket of io.sockets.sockets.values()) {
      if (
        socket.data.playerId &&
        !room.players.some((p) => p.id === socket.data.playerId && !p.removed)
      ) {
        socket.data.playerId = null;
        socket.emit("identityCleared");
      }
      sendView(socket, false, cache);
    }
  };
  room.onChange = publish;
  const joinAttempts = new Map<string, { at: number; n: number }>();
  io.on("connection", (socket) => {
    socket.data.stream = new ViewStream();
    sendView(socket);
    let nextResync = 0;
    socket.on("resync", () => {
      const now = Date.now();
      if (now < nextResync) return;
      nextResync = now + 1000;
      try {
        sendView(socket, true);
      } catch {
        console.error("Could not refresh a client view.");
      }
    });
    let counter = 0,
      windowAt = Date.now();
    const handled = new Map<string, any>();
    socket.on("join", (data, ack) => {
      if (typeof ack !== "function") return;
      try {
        if (socket.data.playerId) throw new Error("إنت فاتح بالغرفة");
        const ip = socket.handshake.address;
        let attempts = joinAttempts.get(ip);
        if (!attempts || Date.now() - attempts.at > 60000) {
          attempts = { at: Date.now(), n: 0 };
          joinAttempts.set(ip, attempts);
        }
        if (++attempts.n > 60) throw new Error("جرّب بعد دقيقة");
        const identity = room.join(socket.id, data);
        handled.clear();
        socket.data.playerId = identity.id;
        ack({ ok: true, ...identity });
        publish();
      } catch (error) {
        ack({
          ok: false,
          error: error instanceof Error ? error.message : "بيانات غير صحيحة",
        });
      }
    });
    socket.on("command", (data, ack) => {
      if (typeof ack !== "function") return;
      try {
        if (Date.now() - windowAt > 1000) {
          windowAt = Date.now();
          counter = 0;
        }
        if (++counter > 70) throw new Error("خفّف سرعة الحركات");
        const id = socket.data.playerId;
        if (!id || room.connections.get(id) !== socket.id)
          throw new Error("فوت عالغرفة أول");
        if (
          !data ||
          typeof data.requestId !== "string" ||
          data.requestId.length > 80
        )
          throw new Error("طلب غير صحيح");
        if (handled.has(data.requestId)) {
          ack(handled.get(data.requestId));
          return;
        }
        if (
          ["cancel", "pause", "resume", "judgeTransfer"].includes(data.type) &&
          data.matchId !== room.match?.id
        )
          throw new Error("هالمباراة تغيّرت. حدّث الشاشة");
        room.command(id, data);
        const response = { ok: true };
        handled.set(data.requestId, response);
        if (handled.size > 500) handled.delete(handled.keys().next().value!);
        ack(response);
        if (data.type === "stroke" && room.game?.id === "artist") {
          const stroke = room.game.s.strokes.find(
            (s: any) => s.id === data.strokeId,
          );
          const chunk = {
            matchId: room.match.id,
            stroke: { ...stroke, points: stroke.points.slice(-data.points.length) },
            append: true,
          };
          for (const recipient of io.sockets.sockets.values()) {
            if (room.canViewGame(recipient.data.playerId || null)) {
              (recipient.data.stream as ViewStream | undefined)?.invalidate();
              recipient.emit("stroke", chunk);
            }
          }
        } else publish();
      } catch (error) {
        ack({
          ok: false,
          error:
            room.recovering || !(error instanceof Error) || "code" in error
              ? "ما قدرنا نكمّل هالخطوة. جرّب مرّة تانية بعد شوي."
              : error.message,
        });
      }
    });
    socket.on("disconnect", () => {
      if (socket.data.playerId)
        room.disconnect(socket.data.playerId, socket.id);
    });
  });
  app.get("/api/info", async (req, res) => {
    const addresses = lanAddresses().map((ip) => `http://${ip}:${port}`);
    const url = addresses[0] || `http://127.0.0.1:${port}`;
    res.set("Cache-Control", "no-store");
    res.json({
      url,
      addresses,
      qr: await QRCode.toDataURL(url, { margin: 2, width: 240 }),
      hostClaimed: !!room.hostId,
    });
  });
  app.use(express.static(path.join(root, "dist"), { index: false }));
  app.get("/{*path}", (_req, res) => {
    const file = path.join(root, "dist/index.html");
    if (fs.existsSync(file)) res.sendFile(file);
    else res.status(503).send("Build the frontend first: npm run build");
  });
  app.use((_err: any, _req: any, res: any, _next: any) =>
    res.status(500).json({ error: "Server error" }),
  );
  const timer = setInterval(() => {
    try {
      room.tick();
    } catch {
      console.error("Room timer failed. Check storage and room recovery status.");
      room.enterRecovery();
    }
  }, 100);
  return {
    app,
    http,
    io,
    room,
    store,
    close: async () => {
      clearInterval(timer);
      await new Promise<void>((resolve) => io.close(() => resolve()));
      store.close();
    },
  };
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const port = Number(process.env.PORT || 5050);
  const server = createApp({ port });
  server.http.listen(port, "0.0.0.0", () => {
    console.log(
      `Sahra LAN: ${
        `http://${lanAddresses()[0] || "localhost"}:${port}`
      }`,
    );
    console.log(
      "Host code: open runtime/host-code.txt on this laptop, then enter it on your phone.",
    );
  });
  const stop = async () => {
    server.room.persist();
    await server.close();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}
