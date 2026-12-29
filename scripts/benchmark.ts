// Reusable local benchmark harness.
// Usage:
//   npm run benchmark -- --label before --players 6,10,20 --runs 3 --out output/benchmarks/before.json
//   npm run benchmark -- --compare output/benchmarks/before.json output/benchmarks/after.json
import { fork, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { performance } from "node:perf_hooks";
import { io, type Socket } from "socket.io-client";
import { partyQuiz } from "../server/banks.ts";
import { ViewReceiver } from "../shared/sync.ts";

export type Workload = "normal" | "burst";
export type Config = {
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
  instrumentSql: boolean;
  out?: string;
  compare?: [string, string];
};
export type CommandOutcome =
  | "accepted"
  | "rejected"
  | "timeout"
  | "transport_error";
export type CommandResult = {
  outcome: CommandOutcome;
  ms: number;
  error?: string;
};
export type CommandOutcomeCounts = {
  accepted: number;
  rejected: number;
  timeouts: number;
  transportErrors: number;
};
export type RunMetrics = {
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
  sqlQueries: number | null;
  pointQueries: number | null;
  views: number | null;
  p50LatencyMs: number;
  p95LatencyMs: number;
  acceptedCommands: number;
  rejectedCommands: number;
  timedOutCommands: number;
  transportErrors: number;
  latencySamples: number;
  bandwidthInKBps: number;
  bandwidthOutKBps: number;
  bytesRead: number;
  bytesWritten: number;
  sqlBreakdown: Record<string, number> | null;
};
export type Report = {
  meta: {
    schemaVersion: number;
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

const REPORT_SCHEMA_VERSION = 3;
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const PERFORMANCE_METRIC_KEYS = [
  "durationMs",
  "cpuPct",
  "peakRssMiB",
  "p50LatencyMs",
  "p95LatencyMs",
  "acceptedCommands",
  "rejectedCommands",
  "timedOutCommands",
  "transportErrors",
  "bandwidthInKBps",
  "bandwidthOutKBps",
] as const;
const SQL_METRIC_KEYS = ["sqlQueries", "pointQueries", "views"] as const;
const METRIC_KEYS = [
  ...PERFORMANCE_METRIC_KEYS,
  ...SQL_METRIC_KEYS,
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
  --instrument-sql               Count SQL statements in a separate audit run
  --out <file>                   Write JSON report

Performance runs are uninstrumented by default. Use --instrument-sql only for a
separate SQL-count audit; do not compare its CPU, RAM or latency with a
performance run. Comparisons reject mismatched schedules, modes or conditions.`);
}

export function parseArgs(argv: string[]): Config {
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
    instrumentSql: false,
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
    else if (arg === "--instrument-sql") config.instrumentSql = true;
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
      auth: { sync: 1 },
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

type AckResult =
  | { status: "ack"; response: any; ms: number }
  | { status: "timeout"; ms: number }
  | { status: "transport_error"; ms: number; error: string };

function emitAck(
  socket: Socket,
  event: string,
  data: any,
  timeoutMs = 15000,
): Promise<AckResult> {
  const started = performance.now();
  if (!socket.connected)
    return Promise.resolve({
      status: "transport_error",
      ms: performance.now() - started,
      error: "socket disconnected",
    });
  return new Promise((resolve) => {
    let settled = false;
    let timer: NodeJS.Timeout;
    const finish = (result: AckResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.off("disconnect", onDisconnect);
      resolve(result);
    };
    const onDisconnect = (reason: string) => {
      finish({
        status: "transport_error",
        ms: performance.now() - started,
        error: `socket disconnected: ${reason}`,
      });
    };
    timer = setTimeout(() => {
      finish({ status: "timeout", ms: performance.now() - started });
    }, timeoutMs);
    socket.once("disconnect", onDisconnect);
    try {
      socket.emit(event, data, (response: any) => {
        finish({
          status: "ack",
          response,
          ms: performance.now() - started,
        });
      });
    } catch (error) {
      finish({
        status: "transport_error",
        ms: performance.now() - started,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  });
}

async function joinClient(
  socket: Socket,
  data: Record<string, unknown>,
): Promise<any> {
  const result = await emitAck(socket, "join", data);
  if (result.status !== "ack" || !result.response?.ok)
    throw new Error(
      `Join failed: ${
        result.status === "timeout"
          ? "timeout"
          : result.status === "transport_error"
            ? result.error
            : result.response?.error || "unknown"
      }`,
    );
  return result.response;
}

export async function sendCommand(
  socket: Socket,
  payload: Record<string, unknown>,
  timeoutMs = 15000,
): Promise<CommandResult> {
  const result = await emitAck(
    socket,
    "command",
    {
      requestId: randomUUID(),
      ...payload,
    },
    timeoutMs,
  );
  if (result.status === "timeout")
    return { outcome: "timeout", ms: result.ms, error: "timeout" };
  if (result.status === "transport_error")
    return {
      outcome: "transport_error",
      ms: result.ms,
      error: result.error,
    };
  if (!result.response?.ok)
    return {
      outcome: "rejected",
      ms: result.ms,
      error: result.response?.error || "unknown error",
    };
  return { outcome: "accepted", ms: result.ms };
}

export function tallyCommandOutcomes(
  results: Array<Pick<CommandResult, "outcome">>,
): CommandOutcomeCounts {
  const counts: CommandOutcomeCounts = {
    accepted: 0,
    rejected: 0,
    timeouts: 0,
    transportErrors: 0,
  };
  for (const result of results) {
    if (result.outcome === "accepted") counts.accepted++;
    else if (result.outcome === "rejected") counts.rejected++;
    else if (result.outcome === "timeout") counts.timeouts++;
    else counts.transportErrors++;
  }
  return counts;
}

function describeCommandFailure(result: CommandResult) {
  if (result.outcome === "timeout") return "timed out";
  if (result.outcome === "transport_error")
    return `transport error (${result.error})`;
  return result.error || "unknown error";
}

class ClientState {
  state: any = null;
  private waiters: Array<{
    predicate: (state: any) => boolean;
    resolve: (state: any) => void;
    reject: (error: Error) => void;
    timer: NodeJS.Timeout;
    description: string;
  }> = [];

  constructor(socket: Socket) {
    const views = new ViewReceiver(
      (state) => {
        this.state = state;
        if (state) this.flush();
      },
      () => socket.emit("resync"),
    );
    socket.on("state", (state, revision) => views.full(state, revision));
    socket.on("patch", (patch) => views.patch(patch));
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

export async function runOnce(
  config: Config,
  players: number,
  workload: Workload,
  run: number,
  metricsTimeoutMs = 30000,
): Promise<RunMetrics> {
  const child = fork(path.join(scriptDir, "benchmark-server.ts"), [], {
    execArgv: ["--import", "tsx"],
    stdio: ["ignore", "pipe", "pipe", "ipc"],
    env: {
      ...process.env,
      FORCE_COLOR: "0",
      BENCHMARK_SQL_INSTRUMENTATION: config.instrumentSql ? "1" : "0",
    },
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
    const tracker = new ClientState(host);
    const hostIdentity = await joinClient(host, {
      name: "Host",
      hostCode: "benchmark-host",
    });
    const ids: string[] = [hostIdentity.id];
    for (let i = 1; i < players; i++) {
      const socket = await connectClient(url);
      sockets.push(socket);
      new ClientState(socket);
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
    if (start.outcome !== "accepted")
      throw new Error(`Start failed: ${describeCommandFailure(start)}`);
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
    let timeouts = 0;
    let transportErrors = 0;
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
          if (result.outcome !== "accepted")
            throw new Error(
              `Normal answer failed in round ${roundNumber}: ${describeCommandFailure(result)}`,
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
          const counts = tallyCommandOutcomes(group);
          accepted += counts.accepted;
          rejected += counts.rejected;
          timeouts += counts.timeouts;
          transportErrors += counts.transportErrors;
          if (counts.accepted !== 1)
            throw new Error(
              `Burst expected one accepted answer per player in round ${roundNumber}, got ${counts.accepted} accepted, ${counts.timeouts} timed out, ${counts.transportErrors} transport errors`,
            );
          const ok = group.find((result) => result.outcome === "accepted")!;
          latencies.push(ok.ms);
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
      if (next.outcome !== "accepted")
        throw new Error(
          `Host next failed in round ${roundNumber}: ${describeCommandFailure(next)}`,
        );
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

    // Start the metrics timeout only now, after gameplay has finished.
    const metricsPromise = waitMessage<{
      metrics: {
        elapsedMs: number;
        cpuPct: number;
        cpuUserMs: number;
        cpuSystemMs: number;
        peakRssMiB: number;
        queries: number | null;
        sql: Record<string, number> | null;
        views: number | null;
        bytesRead: number;
        bytesWritten: number;
      };
    }>(child, "metrics", metricsTimeoutMs, () => childStderr);
    metricsPromise.catch(() => {});
    child.send({ type: "stop" });
    const { metrics } = await metricsPromise;
    const sorted = [...latencies].sort((a, b) => a - b);
    const sqlBreakdown = metrics.sql;
    const pointQueries = sqlBreakdown
      ? Object.entries(sqlBreakdown)
          .filter(([sql]) => sql.includes("FROM rewards WHERE player_id"))
          .reduce((total, [, count]) => total + count, 0)
      : null;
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
      timedOutCommands: timeouts,
      transportErrors,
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
      const raw = group.map((item) => item[key]);
      const values = raw.filter((value): value is number => value !== null);
      if (!values.length) continue;
      if (values.length !== raw.length)
        throw new Error(`Inconsistent ${key} values in benchmark run group`);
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
  const instrumented = report.meta.config.instrumentSql;
  console.log(
    `\nBenchmark "${report.meta.label}" (${instrumented ? "instrumented SQL audit; counts only" : "uninstrumented performance"}; runs per condition: ${report.meta.config.runs}, median shown)`,
  );
  if (instrumented) {
    console.log("| Players | Workload | SQL queries | Point reads | Views |");
    console.log("|---:|---|---:|---:|---:|");
    for (const row of report.summary) {
      const m = row.median;
      console.log(
        `| ${row.players} | ${row.workload} | ${m.sqlQueries} | ${m.pointQueries} | ${m.views} |`,
      );
    }
  } else {
    console.log(
      "| Players | Workload | CPU % | Peak RAM MiB | p50 ms | p95 ms | In kB/s | Out kB/s |",
    );
    console.log("|---:|---|---:|---:|---:|---:|---:|---:|");
    for (const row of report.summary) {
      const m = row.median;
      console.log(
        `| ${row.players} | ${row.workload} | ${m.cpuPct} | ${m.peakRssMiB} | ${m.p50LatencyMs} | ${m.p95LatencyMs} | ${m.bandwidthInKBps} | ${m.bandwidthOutKBps} |`,
      );
    }
  }
  console.log("\nCommand outcomes (median per run):");
  console.log(
    "| Players | Workload | Accepted | Rejected | Timed out | Transport errors |",
  );
  console.log("|---:|---|---:|---:|---:|---:|");
  for (const row of report.summary) {
    const m = row.median;
    console.log(
      `| ${row.players} | ${row.workload} | ${m.acceptedCommands} | ${m.rejectedCommands} | ${m.timedOutCommands} | ${m.transportErrors} |`,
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

const COMPARISON_SCHEDULE_KEYS = [
  ["normalRounds", "normal rounds"],
  ["normalSpreadMs", "normal pacing"],
  ["burstRounds", "burst rounds"],
  ["burstIntervalMs", "burst pacing"],
  ["burstSubmissions", "burst submissions"],
  ["seconds", "deadlines"],
] as const;

function conditionKey(row: { players: number; workload: string }) {
  return `${row.players}:${row.workload}`;
}

export function validateComparison(before: Report, after: Report) {
  for (const [name, report] of [
    ["before", before],
    ["after", after],
  ] as const) {
    if (report.meta?.schemaVersion !== REPORT_SCHEMA_VERSION)
      throw new Error(
        `Incompatible ${name} report: expected schema version ${REPORT_SCHEMA_VERSION}, got ${report.meta?.schemaVersion ?? "none"}; rerun the benchmark with this harness`,
      );
    if (
      !report.meta.config ||
      !Array.isArray(report.meta.config.players) ||
      !Array.isArray(report.meta.config.workloads) ||
      !Array.isArray(report.summary)
    )
      throw new Error(`Invalid ${name} report`);
  }
  const bc = before.meta.config;
  const ac = after.meta.config;
  if (
    typeof bc.instrumentSql !== "boolean" ||
    typeof ac.instrumentSql !== "boolean"
  )
    throw new Error("Invalid benchmark report: missing instrumentation mode");
  if (bc.instrumentSql !== ac.instrumentSql)
    throw new Error(
      `Incompatible benchmark reports: cannot compare ${bc.instrumentSql ? "instrumented SQL audit" : "uninstrumented performance"} with ${ac.instrumentSql ? "instrumented SQL audit" : "uninstrumented performance"}`,
    );
  for (const [key, label] of COMPARISON_SCHEDULE_KEYS) {
    if (bc[key] !== ac[key])
      throw new Error(
        `Incompatible benchmark reports: ${label} (${key}) differs (${bc[key]} vs ${ac[key]})`,
      );
  }
  const checkConditions = (report: Report, role: string) => {
    const expected = new Set<string>();
    for (const players of report.meta.config.players)
      for (const workload of report.meta.config.workloads)
        expected.add(`${players}:${workload}`);
    const seen = new Set<string>();
    for (const row of report.summary) {
      const key = conditionKey(row);
      if (seen.has(key))
        throw new Error(`Duplicate condition in ${role} report: ${key}`);
      if (!expected.has(key))
        throw new Error(`Unexpected condition in ${role} report: ${key}`);
      seen.add(key);
    }
    for (const key of expected)
      if (!seen.has(key))
        throw new Error(`Missing condition in ${role} report: ${key}`);
  };
  checkConditions(before, "before");
  checkConditions(after, "after");
  const afterKeys = new Set(after.summary.map(conditionKey));
  for (const row of before.summary) {
    const key = conditionKey(row);
    if (!afterKeys.has(key))
      throw new Error(`Missing condition in after report: ${key}`);
  }
  const beforeKeys = new Set(before.summary.map(conditionKey));
  for (const row of after.summary) {
    const key = conditionKey(row);
    if (!beforeKeys.has(key))
      throw new Error(`Missing condition in before report: ${key}`);
  }
}

export function compareReports(beforeFile: string, afterFile: string) {
  const before = readReport(beforeFile);
  const after = readReport(afterFile);
  validateComparison(before, after);
  const instrumented = before.meta.config.instrumentSql;
  const metrics: Array<[string, string]> = [
    ...(instrumented
      ? [
          ["SQL queries", "sqlQueries"] as [string, string],
          ["Point SQL reads", "pointQueries"] as [string, string],
          ["Instrumented views", "views"] as [string, string],
        ]
      : [
          ["CPU %", "cpuPct"] as [string, string],
          ["Peak RAM MiB", "peakRssMiB"] as [string, string],
          ["p50 ms", "p50LatencyMs"] as [string, string],
          ["p95 ms", "p95LatencyMs"] as [string, string],
          ["In kB/s", "bandwidthInKBps"] as [string, string],
          ["Out kB/s", "bandwidthOutKBps"] as [string, string],
        ]),
    ["Accepted commands", "acceptedCommands"],
    ["Rejected commands", "rejectedCommands"],
    ["Timed-out commands", "timedOutCommands"],
    ["Transport errors", "transportErrors"],
  ];
  const lines = [
    `\nComparison: "${before.meta.label}" (before) vs "${after.meta.label}" (after) [${instrumented ? "instrumented SQL audit" : "uninstrumented performance"}]`,
    "| Players | Workload | Metric | Before | After | Change |",
    "|---:|---|---|---:|---:|---:|",
  ];
  for (const beforeRow of before.summary) {
    const afterRow = after.summary.find(
      (row) =>
        row.players === beforeRow.players &&
        row.workload === beforeRow.workload,
    );
    if (!afterRow)
      throw new Error(
        `Missing condition in after report: ${conditionKey(beforeRow)}`,
      );
    for (const [label, key] of metrics) {
      const a = beforeRow.median[key];
      const b = afterRow.median[key];
      if (typeof a !== "number" || typeof b !== "number")
        throw new Error(
          `Missing ${key} metric for ${beforeRow.players}p ${beforeRow.workload}`,
        );
      lines.push(
        `| ${beforeRow.players} | ${beforeRow.workload} | ${label} | ${a} | ${b} | ${formatChange(a, b)} |`,
      );
    }
  }
  return lines.join("\n");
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
    console.log(compareReports(config.compare[0], config.compare[1]));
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
        const sqlText = config.instrumentSql
          ? ` sql=${result.sqlQueries} (points=${result.pointQueries})`
          : "";
        console.log(
          `[${config.label}] run ${run}/${config.runs} ${players}p ${workload}: cpu=${result.cpuPct}% rss=${result.peakRssMiB}MiB${sqlText} p50=${result.p50LatencyMs}ms p95=${result.p95LatencyMs}ms out=${result.bandwidthOutKBps}kB/s acc=${result.acceptedCommands} rej=${result.rejectedCommands} timeout=${result.timedOutCommands} transport=${result.transportErrors} (${sorted.length} sample${sorted.length === 1 ? "" : "s"})`,
        );
      }
    }
  }
  const report: Report = {
    meta: {
      schemaVersion: REPORT_SCHEMA_VERSION,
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

const isDirectRun =
  !!process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isDirectRun) {
  main().catch((error) => {
    console.error(
      error instanceof Error ? error.stack || error.message : String(error),
    );
    process.exit(1);
  });
}
