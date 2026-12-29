// Isolated benchmark server process. Instrumented only for measurement;
// it imports the real application through createApp with an in-memory store.
import { DatabaseSync } from "node:sqlite";
import { performance } from "node:perf_hooks";
import type { AddressInfo } from "node:net";

const instrumentSql = process.env.BENCHMARK_SQL_INSTRUMENTATION === "1";
let current = {
  queries: 0,
  sql: new Map<string, number>(),
  views: 0,
};
const recordQuery = (sql: string) => {
  current.queries++;
  const key = sql.replace(/\s+/g, " ").trim();
  current.sql.set(key, (current.sql.get(key) || 0) + 1);
};

if (instrumentSql) {
  // Count actual statement executions (get/run/all/exec) without changing Store.
  // This mode is only for SQL auditing; keep performance runs uninstrumented.
  const originalPrepare = DatabaseSync.prototype.prepare;
  const originalExec = DatabaseSync.prototype.exec;
  (DatabaseSync.prototype as any).prepare = function (sql: string) {
    const statement = originalPrepare.call(this, sql);
    for (const method of ["get", "run", "all", "iterate"] as const) {
      const original = (statement as any)[method];
      if (typeof original !== "function") continue;
      (statement as any)[method] = (...args: any[]) => {
        recordQuery(sql);
        return original.apply(statement, args);
      };
    }
    return statement;
  };
  (DatabaseSync.prototype as any).exec = function (sql: string) {
    recordQuery(sql);
    return originalExec.call(this, sql);
  };
}

type Bytes = { read: number; written: number };

async function main() {
  const { createApp } = await import("../server/index.ts");
  const server = createApp({
    db: ":memory:",
    hostCode: "benchmark-host",
    port: 0,
  });
  const tcpSockets: any[] = [];
  server.http.on("connection", (socket) => tcpSockets.push(socket));
  const snapshotBytes = (): Bytes =>
    tcpSockets.reduce(
      (total, socket) => ({
        read: total.read + Number(socket.bytesRead || 0),
        written: total.written + Number(socket.bytesWritten || 0),
      }),
      { read: 0, written: 0 },
    );

  if (instrumentSql) {
    const originalView = server.room.view.bind(server.room);
    (server.room as any).view = (id: string | null) => {
      current.views++;
      return originalView(id);
    };
  }

  await new Promise<void>((resolve) =>
    server.http.listen(0, "127.0.0.1", resolve),
  );
  const port = (server.http.address() as AddressInfo).port;

  let sampleTimer: NodeJS.Timeout | null = null;
  let bytesStart: Bytes = { read: 0, written: 0 };
  let cpuStart = process.cpuUsage();
  let timeStart = performance.now();
  let peakRss = 0;
  const sampleRss = () => {
    const rss = process.memoryUsage().rss;
    if (rss > peakRss) peakRss = rss;
  };

  const send = (message: any) => {
    if (process.send) process.send(message);
  };

  process.on("message", async (message: any) => {
    if (!message || typeof message !== "object") return;
    if (message.type === "start") {
      current = { queries: 0, sql: new Map(), views: 0 };
      bytesStart = snapshotBytes();
      cpuStart = process.cpuUsage();
      timeStart = performance.now();
      peakRss = 0;
      sampleRss();
      if (sampleTimer) clearInterval(sampleTimer);
      sampleTimer = setInterval(sampleRss, 20);
      send({ type: "started" });
    } else if (message.type === "stop") {
      if (sampleTimer) clearInterval(sampleTimer);
      sampleTimer = null;
      sampleRss();
      const elapsedMs = Math.max(0.001, performance.now() - timeStart);
      const cpu = process.cpuUsage(cpuStart);
      const bytesEnd = snapshotBytes();
      send({
        type: "metrics",
        metrics: {
          elapsedMs,
          cpuUserMs: cpu.user / 1000,
          cpuSystemMs: cpu.system / 1000,
          cpuPct: ((cpu.user + cpu.system) / 1000 / elapsedMs) * 100,
          peakRssMiB: peakRss / (1024 * 1024),
          queries: instrumentSql ? current.queries : null,
          sql: instrumentSql ? Object.fromEntries(current.sql) : null,
          views: instrumentSql ? current.views : null,
          bytesRead: Math.max(0, bytesEnd.read - bytesStart.read),
          bytesWritten: Math.max(0, bytesEnd.written - bytesStart.written),
        },
      });
    } else if (message.type === "shutdown") {
      if (sampleTimer) clearInterval(sampleTimer);
      await server.close();
      process.exit(0);
    }
  });

  send({ type: "ready", port });
  // Keep the process alive while waiting for parent commands.
}

main().catch((error) => {
  if (process.send)
    process.send({
      type: "error",
      error: error instanceof Error ? error.stack || error.message : String(error),
    });
  process.exit(1);
});
