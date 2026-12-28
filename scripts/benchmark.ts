// Reusable local benchmark harness.
// Usage:
//   npm run benchmark -- --label before --players 6,10,20 --runs 3 --out output/benchmarks/before.json
//   npm run benchmark -- --compare output/benchmarks/before.json output/benchmarks/after.json
import { fork, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";
import { io, type Socket } from "socket.io-client";
import { partyQuiz } from "../server/banks.ts";

type Workload = "normal" | "burst";
type Config = {
  label: string;
  players: number[];
  workloads: Workload[];
  runs: number;
  normalRounds: number;
  normalSpreadMs: number;
  burstRounds: number;
  burstIntervalMs: number;
  burstSubmissions: number;
  seconds: number;
  out?: string;
  compare?: [string, string];
};
type RunMetrics = {
  label: string;
  players: number;
  workload: Workload;
  run: number;
  rounds: number;
  durationMs: number;
  cpuPct: number;
  cpuUserMs: number;
  cpuSystemMs: number;
  peakRssMiB: number;
  sqlQueries: number;
  pointQueries: number;
  views: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  acceptedCommands: number;
  rejectedCommands: number;
  latencySamples: number;
  bandwidthInKBps: number;
  bandwidthOutKBps: number;
  bytesRead: number;
  bytesWritten: number;
  sqlBreakdown: Record<string, number>;
};
type Report = {
  meta: {
    label: string;
    startedAt: string;
    finishedAt: string;
    node: string;
    platform: string;
    arch: string;
    config: Omit<Config, "out" | "compare">;
  };
  runs: RunMetrics[];
  summary: Array<{
    players: number;
    workload: Workload;
    runs: number;
    median: Record<string, number>;
    min: Record<string, number>;
    max: Record<string, number>;
  }>;
};

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const METRIC_KEYS = [
  "durationMs",
  "cpuPct",
  "peakRssMiB",
  "sqlQueries",
  "pointQueries",
  "views",
  "p50LatencyMs",
  "p95LatencyMs",
  "acceptedCommands",
  "rejectedCommands",
  "bandwidthInKBps",
  "bandwidthOutKBps",
] as const;

function usage() {
  console.log(`Usage:
  npm run benchmark -- [options]
  npm run benchmark -- --compare before.json after.json

Options:
  --label <name>                 Label stored in output (default: run)
  --players <list>               Comma-separated player counts (default: 6,10,20)
  --workloads <list>             Comma-separated: normal,burst (default: normal,burst)
  --runs <n>                     Runs per condition (default: 3)
  --normal-rounds <n>            Normal rounds (default: 4)
  --normal-spread <ms>           Normal submissions spread per round (default: 2000)
  --burst-rounds <n>             Burst rounds (default: 8)
  --burst-interval <ms>          Burst pacing per round (default: 1000)
  --burst-submissions <n>        Submissions per player per burst round (default: 10)
  --seconds <n>                  Quick round deadline setting (default: 10)
  --out <file>                   Write JSON report`);
}

function parseArgs(argv: string[]): Config {
  const config: Config = {
    label: "run",
    players: [6, 10, 20],
    workloads: ["normal", "burst"],
    runs: 3,
    normalRounds: 4,
    normalSpreadMs: 2000,
    burstRounds: 8,
    burstIntervalMs: 1000,
    burstSubmissions: 10,
    seconds: 10,
  };
  const numberValue = (name: string, value: string) => {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) throw new Error(`Invalid ${name}: ${value}`);
    return n;
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      const value = argv[++i];
      if (value === undefined) throw new Error(`Missing value for ${arg}`);
      return value;
    };
    if (arg === "--help" || arg === "-h") {
      usage();
      process.exit(0);
    } else if (arg === "--label") config.label = next();
    else if (arg === "--players")
      config.players = next()
        .split(",")
        .filter(Boolean)
        .map((p) => numberValue("--players", p));
    else if (arg === "--workloads")
      config.workloads = next()
        .split(",")
        .filter(Boolean)
        .map((w) => {
          if (w !== "normal" && w !== "burst")
            throw new Error(`Invalid workload: ${w}`);
          return w;
        });
    else if (arg === "--runs") config.runs = Math.floor(numberValue(arg, next()));
    else if (arg === "--normal-rounds")
      config.normalRounds = Math.floor(numberValue(arg, next()));
    else if (arg === "--normal-spread")
      config.normalSpreadMs = numberValue(arg, next());
    else if (arg === "--burst-rounds")
      config.burstRounds = Math.floor(numberValue(arg, next()));
    else if (arg === "--burst-interval")
      config.burstIntervalMs = numberValue(arg, next());
    else if (arg === "--burst-submissions")
      config.burstSubmissions = Math.floor(numberValue(arg, next()));
    else if (arg === "--seconds")
      config.seconds = numberValue(arg, next());
    else if (arg === "--out") config.out = next();
    else if (arg === "--compare") {
      const before = next();
      const after = next();
      config.compare = [before, after];
    } else if (arg.startsWith("--") && arg.includes("=")) {
      const [name, ...rest] = arg.split("=");
      argv.splice(i, 1, name, rest.join("="));
      i--;
    } else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!config.players.every((p) => Number.isInteger(p) && p >= 2 && p <= 24))
    throw new Error("Players must be integers between 2 and 24");
  if (!config.workloads.length) throw new Error("No workloads selected");
  if (config.players.length < 1) throw new Error("No player counts selected");
  if (config.runs < 1) throw new Error("At least one run is required");
  return config;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function waitMessage<T>(
  child: ChildProcess,
  type: string,
  timeoutMs = 20000,
  stderrText: () => string = () => "",
): Promise<T> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      child.off("message", onMessage);
      child.off("exit", onExit);
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`Timed out waiting for benchmark server message: ${type}`));
    }, timeoutMs);
    const onMessage = (message: any) => {
      if (message?.type === "error") {
        cleanup();
        reject(new Error(`Benchmark server error: ${message.error}`));
      } else if (message?.type === type) {
        cleanup();
        resolve(message as T);
      }
    };
    const onExit = (code: number | null, signal: NodeJS.Signals | null) => {
      cleanup();
      reject(
        new Error(
          `Benchmark server exited early (${code ?? "null"}/${signal ?? "null"})${stderrText() ? `: ${stderrText()}` : ""}`,
        ),
      );
    };
    child.on("message", onMessage);
    child.on("exit", onExit);
  });
}

async function shutdown(child: ChildProcess) {
  if (child.exitCode !== null) return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      child.kill();
      resolve();
    }, 5000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
    try {
      child.send({ type: "shutdown" });
    } catch {
      clearTimeout(timer);
      child.kill();
      resolve();
    }
  });
}

function connectClient(url: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = io(url, {
      forceNew: true,
      transports: ["websocket"],
      reconnection: false,
      timeout: 10000,
    });
    const timer = setTimeout(() => {
      socket.disconnect();
      reject(new Error("Timed out connecting benchmark client"));
    }, 10000);
    socket.once("connect", () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.once("connect_error", (error) => {
      clearTimeout(timer);
      socket.disconnect();
      reject(error);
    });
  });
}

function emitAck(
  socket: Socket,
  event: string,
  data: any,
  timeoutMs = 15000,
): Promise<{ response: any; ms: number; timedOut: boolean }> {
  const started = performance.now();
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve({ response: null, ms: performance.now() - started, timedOut: true });
    }, timeoutMs);
    socket.emit(event, data, (response: any) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ response, ms: performance.now() - started, timedOut: false });
    });
  });
}

async function joinClient(
  socket: Socket,
  data: Record<string, unknown>,
): Promise<any> {
  const { response, timedOut } = await emitAck(socket, "join", data);
  if (timedOut || !response?.ok)
    throw new Error(`Join failed: ${timedOut ? "timeout" : response?.error || "unknown"}`);
  return response;
}

async function sendCommand(
  socket: Socket,
  payload: Record<string, unknown>,
): Promise<{ ok: boolean; ms: number; error?: string }> {
  const { response, ms, timedOut } = await emitAck(socket, "command", {
    requestId: randomUUID(),
    ...payload,
  });
  if (timedOut) return { ok: false, ms, error: "timeout" };
  if (!response?.ok)
    return { ok: false, ms, error: response?.error || "unknown error" };
  return { ok: true, ms };
}

class HostState {
  state: any = null;
  private waiters: Array<{
    predicate: (state: any) => boolean;
    resolve: (state: any) => void;
    reject: (error: Error) => void;
    timer: NodeJS.Timeout;
    description: string;
  }> = [];

  constructor(socket: Socket) {
    socket.on("state", (state: any) => {
      this.state = state;
      this.flush();
    });
  }

  wait(
    predicate: (state: any) => boolean,
    description: string,
    timeoutMs = 20000,
  ): Promise<any> {
    if (this.state && predicate(this.state)) return Promise.resolve(this.state);
    return new Promise((resolve, reject) => {
      const waiter = {
        predicate,
        resolve,
        reject,
        description,
        timer: setTimeout(() => {
          this.waiters = this.waiters.filter((item) => item !== waiter);
          const summary = this.state
            ? `match=${!!this.state.match} phase=${this.state.game?.phase} round=${this.state.game?.round} players=${this.state.players?.length}`
            : "no state";
          reject(
            new Error(`Timed out waiting for ${description} (${summary})`),
          );
        }, timeoutMs),
      };
      this.waiters.push(waiter);
    });
  }

  private flush() {
    const ready = this.waiters.filter((waiter) => waiter.predicate(this.state));
    if (!ready.length) return;
    this.waiters = this.waiters.filter((waiter) => !ready.includes(waiter));
    for (const waiter of ready) {
      clearTimeout(waiter.timer);
      waiter.resolve(this.state);
    }
  }
}

function percentile(sorted: number[], value: number) {
  if (!sorted.length) return 0;
  const index = (sorted.length - 1) * value;
  const low = Math.floor(index);
  const high = Math.ceil(index);
  return sorted[low] + (sorted[high] - sorted[low]) * (index - low);
}

const round = (value: number, digits = 3) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

async function runOnce(
  config: Config,
  players: number,
  workload: Workload,
  run: number,
): Promise<RunMetrics> {
  const child = fork(path.join(scriptDir, "benchmark-server.ts"), [], {
    execArgv: ["--import", "tsx"],
    stdio: ["ignore", "pipe", "pipe", "ipc"],
    env: { ...process.env, FORCE_COLOR: "0" },
  });
  let childStderr = "";
  child.stderr?.on("data", (chunk) => {
    childStderr += chunk.toString();
  });
  const sockets: Socket[] = [];
  try {
    const ready = await waitMessage<{ port: number }>(
      child,
      "ready",
      30000,
      () => childStderr,
    );
    const url = `http://127.0.0.1:${ready.port}`;
    const host = await connectClient(url);
    sockets.push(host);
    const tracker = new HostState(host);
    const hostIdentity = await joinClient(host, {
      name: "Host",
      hostCode: "benchmark-host",
    });
    const ids: string[] = [hostIdentity.id];
    for (let i = 1; i < players; i++) {
      const socket = await connectClient(url);
      sockets.push(socket);
      const identity = await joinClient(socket, { name: `Player ${i}` });
      ids.push(identity.id);
    }
    await tracker.wait(
      (state) =>
        state.players?.length === players &&
        state.players.every((player: any) => player.connected),
      "all players connected",
    );

    const rounds =
      workload === "normal" ? config.normalRounds : config.burstRounds;
    const start = await sendCommand(host, {
      type: "start",
      game: "quick",
      participants: ids,
      judge: null,
      settings: { rounds, seconds: config.seconds },
    });
    if (!start.ok) throw new Error(`Start failed: ${start.error}`);
    await tracker.wait(
      (state) =>
        !!state.match &&
        state.game?.phase === "question" &&
        state.game?.round === 1,
      "round 1 question",
    );
    await sleep(50);

    const latencies: number[] = [];
    let accepted = 0;
    let rejected = 0;
    const metricsPromise = waitMessage<{
      metrics: {
        elapsedMs: number;
        cpuPct: number;
        cpuUserMs: number;
        cpuSystemMs: number;
        peakRssMiB: number;
        queries: number;
        sql: Record<string, number>;
        views: number;
        bytesRead: number;
        bytesWritten: number;
      };
    }>(child, "metrics", 30000, () => childStderr);
    metricsPromise.catch(() => {});
    child.send({ type: "start" });
    await waitMessage(child, "started", 5000, () => childStderr);

    for (let roundNumber = 1; roundNumber <= rounds; roundNumber++) {
      const roundStart = performance.now();
      const state = await tracker.wait(
        (current) =>
          !!current.match &&
          current.game?.phase === "question" &&
          current.game?.round === roundNumber,
        `round ${roundNumber} question`,
      );
      const base = { matchId: state.match.id, key: state.key };
      const question = partyQuiz.find(
        (item: any) => item.question === state.game.question,
      );
      const correct = question
        ? state.game.options.indexOf(question.answer)
        : -1;
      if (correct < 0)
        throw new Error(
          `Could not resolve benchmark answer for question: ${state.game.question}`,
        );
      const optionFor = (index: number) =>
        index === 0 ? correct : (correct + 1 + ((index - 1) % 3)) % 4;
      if (workload === "normal") {
        const step =
          players > 1 ? config.normalSpreadMs / (players - 1) : 0;
        const sends = ids.map((_, index) =>
          (index === 0 ? Promise.resolve() : sleep(index * step)).then(() =>
            sendCommand(sockets[index], {
              ...base,
              type: "answer",
              option: optionFor(index),
            }),
          ),
        );
        const results = await Promise.all(sends);
        for (const result of results) {
          if (!result.ok)
            throw new Error(
              `Normal answer failed in round ${roundNumber}: ${result.error}`,
            );
          latencies.push(result.ms);
          accepted++;
        }
      } else {
        const groups = await Promise.all(
          ids.map((_, index) =>
            Promise.all(
              Array.from({ length: config.burstSubmissions }, () =>
                sendCommand(sockets[index], {
                  ...base,
                  type: "answer",
                  option: optionFor(index),
                }),
              ),
            ),
          ),
        );
        for (const group of groups) {
          const ok = group.filter((result) => result.ok);
          rejected += group.length - ok.length;
          if (ok.length !== 1)
            throw new Error(
              `Burst expected one accepted answer per player in round ${roundNumber}, got ${ok.length}`,
            );
          latencies.push(ok[0].ms);
          accepted++;
        }
      }
      const reveal = await tracker.wait(
        (current) =>
          !!current.match &&
          current.game?.phase === "reveal" &&
          current.game?.round === roundNumber,
        `round ${roundNumber} reveal`,
      );
      const next = await sendCommand(sockets[0], {
        matchId: reveal.match.id,
        key: reveal.key,
        type: "next",
      });
      if (!next.ok)
        throw new Error(`Host next failed in round ${roundNumber}: ${next.error}`);
      latencies.push(next.ms);
      accepted++;
      if (roundNumber < rounds) {
        await tracker.wait(
          (current) =>
            !!current.match &&
            current.game?.phase === "question" &&
            current.game?.round === roundNumber + 1,
          `round ${roundNumber + 1} question`,
        );
      } else {
        await tracker.wait(
          (current) =>
            !current.match &&
            !!current.lastResult &&
            !current.lastResult.cancelled,
          "match completion",
        );
      }
      if (workload === "burst") {
        const elapsed = performance.now() - roundStart;
        if (elapsed < config.burstIntervalMs)
          await sleep(config.burstIntervalMs - elapsed);
      }
    }

    child.send({ type: "stop" });
    const { metrics } = await metricsPromise;
    const sorted = [...latencies].sort((a, b) => a - b);
    const sqlBreakdown = metrics.sql || {};
    const pointQueries = Object.entries(sqlBreakdown)
      .filter(([sql]) => sql.includes("FROM rewards WHERE player_id"))
      .reduce((total, [, count]) => total + count, 0);
    return {
      label: config.label,
      players,
      workload,
      run,
      rounds,
      durationMs: round(metrics.elapsedMs, 1),
      cpuPct: round(metrics.cpuPct, 2),
      cpuUserMs: round(metrics.cpuUserMs, 2),
      cpuSystemMs: round(metrics.cpuSystemMs, 2),
      peakRssMiB: round(metrics.peakRssMiB, 1),
      sqlQueries: metrics.queries,
      pointQueries,
      views: metrics.views,
      p50LatencyMs: round(percentile(sorted, 0.5), 3),
      p95LatencyMs: round(percentile(sorted, 0.95), 3),
      acceptedCommands: accepted,
      rejectedCommands: rejected,
      latencySamples: latencies.length,
      bandwidthInKBps: round(metrics.bytesRead / metrics.elapsedMs, 2),
      bandwidthOutKBps: round(metrics.bytesWritten / metrics.elapsedMs, 2),
      bytesRead: metrics.bytesRead,
      bytesWritten: metrics.bytesWritten,
      sqlBreakdown,
    };
  } finally {
    for (const socket of sockets) socket.disconnect();
    await shutdown(child);
  }
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function summarize(runs: RunMetrics[], config: Config): Report["summary"] {
  const groups = new Map<string, RunMetrics[]>();
  for (const run of runs) {
    const key = `${run.players}:${run.workload}`;
    groups.set(key, [...(groups.get(key) || []), run]);
  }
  return [...groups.values()].map((group) => {
    const { players, workload } = group[0];
    const medianValues: Record<string, number> = {};
    const minValues: Record<string, number> = {};
    const maxValues: Record<string, number> = {};
    for (const key of METRIC_KEYS) {
      const values = group.map((item) => item[key]);
      medianValues[key] = round(median(values), 3);
      minValues[key] = round(Math.min(...values), 3);
      maxValues[key] = round(Math.max(...values), 3);
    }
    return {
      players,
      workload,
      runs: group.length,
      median: medianValues,
      min: minValues,
      max: maxValues,
    };
  });
}

function printSummary(report: Report) {
  console.log(
    `\nBenchmark "${report.meta.label}" (runs per condition: ${report.meta.config.runs}, median shown)`,
  );
  console.log(
    "| Players | Workload | CPU % | Peak RAM MiB | SQL queries | Point reads | p50 ms | p95 ms | In kB/s | Out kB/s |",
  );
  console.log("|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|");
  for (const row of report.summary) {
    const m = row.median;
    console.log(
      `| ${row.players} | ${row.workload} | ${m.cpuPct} | ${m.peakRssMiB} | ${m.sqlQueries} | ${m.pointQueries} | ${m.p50LatencyMs} | ${m.p95LatencyMs} | ${m.bandwidthInKBps} | ${m.bandwidthOutKBps} |`,
    );
  }
}

function readReport(file: string): Report {
  return JSON.parse(fs.readFileSync(path.resolve(file), "utf8")) as Report;
}

function formatChange(before: number, after: number) {
  const delta = after - before;
  const pct = before === 0 ? (after === 0 ? 0 : Infinity) : (delta / before) * 100;
  const sign = delta > 0 ? "+" : "";
  const pctText = Number.isFinite(pct) ? `${sign}${pct.toFixed(1)}%` : "n/a";
  return `${sign}${round(delta, 3)} (${pctText})`;
}

function compareReports(beforeFile: string, afterFile: string) {
  const before = readReport(beforeFile);
  const after = readReport(afterFile);
  const metrics: Array<[string, string, keyof Report["runs"][number]]> = [
    ["CPU %", "cpuPct", "cpuPct"],
    ["Peak RAM MiB", "peakRssMiB", "peakRssMiB"],
    ["SQL queries", "sqlQueries", "sqlQueries"],
    ["Point SQL reads", "pointQueries", "pointQueries"],
    ["p50 ms", "p50LatencyMs", "p50LatencyMs"],
    ["p95 ms", "p95LatencyMs", "p95LatencyMs"],
    ["In kB/s", "bandwidthInKBps", "bandwidthInKBps"],
    ["Out kB/s", "bandwidthOutKBps", "bandwidthOutKBps"],
  ];
  console.log(
    `\nComparison: "${before.meta.label}" (before) vs "${after.meta.label}" (after)`,
  );
  console.log(
    "| Players | Workload | Metric | Before | After | Change |",
  );
  console.log("|---:|---|---|---:|---:|---:|");
  for (const beforeRow of before.summary) {
    const afterRow = after.summary.find(
      (row) =>
        row.players === beforeRow.players &&
        row.workload === beforeRow.workload,
    );
    if (!afterRow) continue;
    for (const [label, key, property] of metrics) {
      const a = beforeRow.median[key];
      const b = afterRow.median[key];
      console.log(
        `| ${beforeRow.players} | ${beforeRow.workload} | ${label} | ${a} | ${b} | ${formatChange(a, b)} |`,
      );
    }
  }
}

async function main() {
  let config: Config;
  try {
    config = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    usage();
    process.exit(1);
  }
  if (config.compare) {
    compareReports(config.compare[0], config.compare[1]);
    return;
  }
  const startedAt = new Date().toISOString();
  const runs: RunMetrics[] = [];
  const { out, compare: _compare, ...storedConfig } = config;
  for (let run = 1; run <= config.runs; run++) {
    for (const players of config.players) {
      for (const workload of config.workloads) {
        const result = await runOnce(config, players, workload, run);
        runs.push(result);
        const sorted = runs.filter(
          (item) => item.players === players && item.workload === workload,
        );
        console.log(
          `[${config.label}] run ${run}/${config.runs} ${players}p ${workload}: cpu=${result.cpuPct}% rss=${result.peakRssMiB}MiB sql=${result.sqlQueries} (points=${result.pointQueries}) p50=${result.p50LatencyMs}ms p95=${result.p95LatencyMs}ms out=${result.bandwidthOutKBps}kB/s (${sorted.length} sample${sorted.length === 1 ? "" : "s"})`,
        );
      }
    }
  }
  const report: Report = {
    meta: {
      label: config.label,
      startedAt,
      finishedAt: new Date().toISOString(),
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      config: storedConfig,
    },
    runs,
    summary: summarize(runs, config),
  };
  printSummary(report);
  if (out) {
    const target = path.resolve(out);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, JSON.stringify(report, null, 2));
    console.log(`\nWrote ${target}`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : String(error));
  process.exit(1);
});
