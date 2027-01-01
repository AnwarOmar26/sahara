/**
 * Isolated child server for Qarrabet benchmarks. Runs the real Sahara HTTP,
 * Socket.IO, Room, Store and Qarrabet engine with in-memory SQLite, and reports
 * server-only CPU, memory, TCP bytes and lexicon cache stats over IPC.
 */
import type { Socket } from "node:net";
import { createApp } from "../server/index.ts";
import { qarrabetLexiconStats } from "../server/games/qarrabetLexicon.ts";

const server = createApp({
  db: ":memory:",
  hostCode: "benchmark-host",
  port: 0,
});
const room = server.room;
let timeOffset = 0;
room.now = () => Date.now() + timeOffset;

let bytesIn = 0;
let bytesOut = 0;
server.http.on("connection", (socket: Socket) => {
  socket.on("data", (chunk: Buffer) => {
    bytesIn += chunk.length;
  });
  const originalWrite = socket.write.bind(socket) as (...args: any[]) => boolean;
  (socket as any).write = (chunk: any, encoding?: any, callback?: any) => {
    if (typeof chunk === "string")
      bytesOut += Buffer.byteLength(
        chunk,
        (typeof encoding === "string" ? encoding : "utf8") as BufferEncoding,
      );
    else if (Buffer.isBuffer(chunk) || chunk instanceof Uint8Array)
      bytesOut += chunk.length;
    return originalWrite(chunk, encoding, callback);
  };
});

server.http.listen(0, "127.0.0.1", () => {
  const address = server.http.address();
  const port =
    typeof address === "object" && address ? address.port : 0;
  process.send?.({ type: "ready", port, pid: process.pid });
});

process.on("message", (message: any) => {
  if (!message || typeof message !== "object") return;
  if (message.type === "stats") {
    process.send?.({
      type: "stats",
      id: message.id,
      now: Date.now(),
      cpu: process.cpuUsage(),
      mem: process.memoryUsage(),
      bytesIn,
      bytesOut,
      lexicon: qarrabetLexiconStats(),
      room: {
        players: room.players.length,
        paused: room.paused,
        matchGame: room.match?.game ?? null,
        phase: room.game?.s?.phase ?? null,
        secretWord:
          room.game?.id === "qarrabet" ? room.game.s.secretWord : null,
        secretIndex:
          room.game?.id === "qarrabet" ? room.game.s.secretIndex : null,
        deadline:
          room.game?.id === "qarrabet" ? room.game.s.deadline : null,
        lastResult: room.lastResult
          ? {
              game: room.lastResult.game,
              winners: room.lastResult.winners,
              cancelled: room.lastResult.cancelled,
            }
          : null,
      },
      points: room.players.map((player) => ({
        id: player.id,
        points: server.store.points(player.id),
      })),
    });
  } else if (message.type === "resetBytes") {
    bytesIn = 0;
    bytesOut = 0;
    process.send?.({ type: "resetBytesAck", id: message.id });
  } else if (message.type === "setClockOffset") {
    timeOffset = Number(message.offset) || 0;
    process.send?.({ type: "setClockOffsetAck", id: message.id });
  } else if (message.type === "shutdown") {
    server
      .close()
      .catch(() => {})
      .finally(() => process.exit(0));
    setTimeout(() => process.exit(0), 1500).unref();
  }
});
