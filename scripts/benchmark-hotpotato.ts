// Real-time Hot Potato multiplayer benchmark.
// Complete mode plays real matches to completion with real server timers.
// Sustained mode plays continuously for a fixed real-time window.
// Accelerated engine simulations are separate (tests/simulations), not this file.
import { fork, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { performance } from "node:perf_hooks";
import { io, type Socket } from "socket.io-client";
import { ViewReceiver } from "../shared/sync.ts";
import { solveHotpotatoChallenge } from "../server/games/hotpotatoChallenges.ts";
import {
  sendCommand,
  type CommandOutcomeCounts,
  type CommandResult,
} from "./benchmark.ts";

type Mode = "complete" | "sustained";

type HotPotatoConfig = {
  label: string;
  players: number[];
  runs: number;
  mode: Mode;
  seconds: number;
  difficulty: "easy" | "normal" | "hard";
  fuseSpeed: "calm" | "normal" | "fast";
  lives: number;
  out?: string;
};

type HotPotatoRunMetrics = {
  label: string;
  players: number;
  mode: Mode;
  run: number;
  settings: {
    difficulty: string;
    fuseSpeed: string;
    lives: number;
  };
  completed: boolean;
  winner: string | null;
  durationMs: number;
  cpuPct: number;
  cpuUserMs: number;
  cpuSystemMs: number;
  peakRssMiB: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  acceptedCommands: number;
  rejectedCommands: number;
  timedOutCommands: number;
  transportErrors: number;
  latencySamples: number;
  answersAccepted: number;
  challengeTypesSeen: string[];
  bandwidthInKBps: number;
  bandwidthOutKBps: number;
  bytesRead: number;
  bytesWritten: number;
  rejectedByError: Record<string, number>;
};

type HotPotatoReport = {
  meta: {
    schemaVersion: number;
    label: string;
    mode: Mode;
    startedAt: string;
    finishedAt: string;
    node: string;
    platform: string;
    arch: string;
    config: Omit<HotPotatoConfig, "out">;
    note: string;
  };
  runs: HotPotatoRunMetrics[];
  summary: Array<{
    players: number;
    mode: Mode;
    runs: number;
    median: Record<string, number>;
    min: Record<string, number>;
    max: Record<string, number>;
  }>;
};

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const REPORT_SCHEMA_VERSION = 1;

const usage = `Usage:
  npm run benchmark:hotpotato -- [options]

Options:
  --label <name>        Label stored in output (default: hotpotato)
  --players <list>      Comma-separated player counts (default: 6,10,20)
  --runs <n>            Runs per condition (default: 1)
  --mode <mode>         complete (full match) or sustained (fixed seconds)
  --seconds <n>         Sustained window in seconds (default: 30)
  --difficulty <level>  easy, normal or hard (default: normal)
  --speed <speed>       calm, normal or fast hidden fuse speed (default: fast)
  --lives <n>           Lives per player 1-3 (default 1 complete, 3 sustained)
  --out <file>          Write JSON report

Complete mode plays real matches to the last survivor with real server
timers. Sustained mode keeps active players solving for the given real-time
window. Simulated clients solve the public puzzle payloads; they are not
WebSocket/browser rendering benchmarks.`;

function parseArgs(argv: string[]): HotPotatoConfig {
  const config: HotPotatoConfig = {
    label: "hotpotato",
    players: [6, 10, 20],
    runs: 1,
    mode: "complete",
    seconds: 30,
    difficulty: "normal",
    fuseSpeed: "fast",
    lives: 1,
  };
  const positive = (name: string, value: string) => {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0)
      throw new Error(`Invalid ${name}: ${value}`);
    return n;
  };
  let livesSpecified = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      const value = argv[++i];
      if (value === undefined) throw new Error(`Missing value for ${arg}`);
      return value;
    };
    if (arg === "--help" || arg === "-h") {
      console.log(usage);
      process.exit(0);
    } else if (arg === "--label") config.label = next();
    else if (arg === "--players")
      config.players = next()
        .split(",")
        .filter(Boolean)
        .map((value) => positive("--players", value));
    else if (arg === "--runs")
      config.runs = Math.floor(positive("--runs", next()));
    else if (arg === "--mode") {
      const mode = next();
      if (mode !== "complete" && mode !== "sustained")
        throw new Error(`Invalid --mode: ${mode}`);
      config.mode = mode;
    } else if (arg === "--seconds")
      config.seconds = positive("--seconds", next());
    else if (arg === "--difficulty") {
      const difficulty = next();
      if (!["easy", "normal", "hard"].includes(difficulty))
        throw new Error(`Invalid --difficulty: ${difficulty}`);
      config.difficulty = difficulty as HotPotatoConfig["difficulty"];
    } else if (arg === "--speed") {
      const speed = next();
      if (!["calm", "normal", "fast"].includes(speed))
        throw new Error(`Invalid --speed: ${speed}`);
      config.fuseSpeed = speed as HotPotatoConfig["fuseSpeed"];
    } else if (arg === "--lives") {
      const lives = Number(next());
      if (!Number.isInteger(lives) || lives < 1 || lives > 3)
        throw new Error("Invalid --lives: expected integer 1-3");
      config.lives = lives;
      livesSpecified = true;
    } else if (arg === "--out") config.out = next();
    else if (arg.startsWith("--") && arg.includes("=")) {
      const [name, ...rest] = arg.split("=");
      argv.splice(i, 1, name, rest.join("="));
      i--;
    } else throw new Error(`Unknown argument: ${arg}`);
  }
  if (
    !config.players.every(
      (p) => Number.isInteger(p) && p >= 3 && p <= 20,
    )
  )
    throw new Error("Players must be integers between 3 and 20");
  if (config.runs < 1) throw new Error("At least one run is required");
  if (config.mode === "sustained" && !livesSpecified) config.lives = 3;
  if (config.mode === "complete" && config.lives !== 1)
    throw new Error("Complete mode expects --lives 1 for a bounded full match");
  return config;
}

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

function waitMessage<T>(
  child: ChildProcess,
  type: string,
  timeoutMs = 30000,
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
  timeoutMs = 10000,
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
      `Join failed: ${result.status === "ack" ? result.response?.error || "unknown" : result.status}`,
    );
  return result.response;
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
          reject(
            new Error(
              `Timed out waiting for ${description} (phase=${this.state?.game?.phase} match=${!!this.state?.match})`,
            ),
          );
        }, timeoutMs),
      };
      this.waiters.push(waiter);
    });
  }

  private flush() {
    const ready = this.waiters.filter((waiter) =>
      waiter.predicate(this.state),
    );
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

export async function runHotpotatoOnce(
  config: HotPotatoConfig,
  players: number,
  run: number,
  metricsTimeoutMs = 30000,
): Promise<HotPotatoRunMetrics> {
  const child = fork(path.join(scriptDir, "benchmark-server.ts"), [], {
    execArgv: ["--import", "tsx"],
    stdio: ["ignore", "pipe", "pipe", "ipc"],
    env: {
      ...process.env,
      FORCE_COLOR: "0",
      BENCHMARK_SQL_INSTRUMENTATION: "0",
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
    const trackers: ClientState[] = [new ClientState(host)];
    const hostIdentity = await joinClient(host, {
      name: "Host",
      hostCode: "benchmark-host",
    });
    const ids: string[] = [hostIdentity.id];
    for (let i = 1; i < players; i++) {
      const socket = await connectClient(url);
      sockets.push(socket);
      trackers.push(new ClientState(socket));
      const identity = await joinClient(socket, { name: `Player ${i}` });
      ids.push(identity.id);
    }
    await trackers[0].wait(
      (state) =>
        state.players?.length === players &&
        state.players.every((player: any) => player.connected),
      "all players connected",
    );
    const startCommand = await sendCommand(host, {
      type: "start",
      game: "hotpotato",
      participants: ids,
      judge: null,
      settings: {
        hotpotatoLives: config.lives,
        hotpotatoDifficulty: config.difficulty,
        hotpotatoSpeed: config.fuseSpeed,
      },
    });
    if (startCommand.outcome !== "accepted")
      throw new Error(
        `Hot Potato start failed: ${startCommand.error || startCommand.outcome}`,
      );
    const started = await trackers[0].wait(
      (state) =>
        !!state.match &&
        state.game?.phase === "play" &&
        !!state.game?.challenge,
      "hotpotato started",
    );
    const matchId = started.match.id;
    await sleep(50);

    const latencies: number[] = [];
    const counts: CommandOutcomeCounts = {
      accepted: 0,
      rejected: 0,
      timeouts: 0,
      transportErrors: 0,
    };
    const rejectedByError: Record<string, number> = {};
    const record = (result: CommandResult) => {
      if (result.outcome === "accepted") {
        counts.accepted++;
        latencies.push(result.ms);
      } else if (result.outcome === "rejected") {
        counts.rejected++;
        const key = result.error || "unknown";
        rejectedByError[key] = (rejectedByError[key] || 0) + 1;
      } else if (result.outcome === "timeout") {
        counts.timeouts++;
      } else {
        counts.transportErrors++;
      }
      return result;
    };
    const command = async (
      socket: Socket,
      payload: Record<string, unknown>,
    ) => record(await sendCommand(socket, payload, 5000));

    let answersAccepted = 0;
    let completed = false;
    let winner: string | null = null;
    const seenTypes = new Set<string>();
    const capturedSequences = new Map<string, string[]>();
    const answeredChallenges = new Set<string>();
    let lastHostAction = "";

    child.send({ type: "start" });
    await waitMessage(child, "started", 5000, () => childStderr);

    const deadline =
      Date.now() + (config.mode === "complete" ? 8 * 60_000 : config.seconds * 1000);
    let lastProgress = Date.now();
    while (Date.now() < deadline) {
      const hostState = trackers[0].state;
      if (hostState?.lastResult?.matchId === matchId) {
        completed = !hostState.lastResult.cancelled;
        winner = hostState.lastResult.winners?.[0] ?? null;
        break;
      }
      const game = hostState?.match?.id === matchId ? hostState.game : null;
      if (game?.phase === "boom") {
        const actionKey = "next:" + hostState.key;
        if (lastHostAction !== actionKey) {
          lastHostAction = actionKey;
          const result = await command(host, {
            matchId,
            key: hostState.key,
            type: "next",
          });
          if (result.outcome !== "accepted") lastHostAction = "";
          lastProgress = Date.now();
        }
        await sleep(5);
        continue;
      }
      if (game?.phase === "reveal") {
        const actionKey = "finish:" + hostState.key;
        if (lastHostAction !== actionKey) {
          lastHostAction = actionKey;
          const result = await command(host, {
            matchId,
            key: hostState.key,
            type: "finish",
          });
          if (result.outcome !== "accepted") lastHostAction = "";
          lastProgress = Date.now();
        }
        await sleep(5);
        continue;
      }
      let acted = false;
      for (let index = 0; index < players; index++) {
        const state = trackers[index].state;
        if (state?.match?.id !== matchId || state.game?.phase !== "play")
          continue;
        if (!state.game.isHolder || !state.game.aliveHere) continue;
        const challenge = state.game.challenge;
        if (!challenge) continue;
        const stage = state.game.stage;
        if (stage === "cooldown") break;
        if (
          (challenge.type === "colorMemory" ||
            challenge.type === "buttonSequence") &&
          stage === "show"
        ) {
          if (Array.isArray(challenge.sequence) && challenge.sequence.length)
            capturedSequences.set(challenge.id, [...challenge.sequence]);
          break;
        }
        if (stage === "waiting" || stage === "show") break;
        if (stage !== "answer" && stage !== "go") break;
        if (answeredChallenges.has(challenge.id)) break;
        const answer = solveHotpotatoChallenge(challenge, {
          sequence: capturedSequences.get(challenge.id),
        });
        answeredChallenges.add(challenge.id);
        const result = await command(sockets[index], {
          matchId,
          key: state.key,
          type: "answer",
          challengeId: challenge.id,
          answer,
        });
        if (result.outcome === "accepted") {
          answersAccepted++;
          seenTypes.add(challenge.type);
        } else if (result.outcome === "rejected")
          answeredChallenges.delete(challenge.id);
        acted = true;
        lastProgress = Date.now();
        break;
      }
      if (!acted) {
        if (config.mode === "sustained" && Date.now() - lastProgress > 10_000) {
          throw new Error("Sustained hotpotato workload stalled");
        }
        await sleep(8);
      }
    }
    if (config.mode === "complete" && !completed)
      throw new Error(
        `Hot Potato complete workload did not finish (round=${trackers[0].state?.game?.round})`,
      );

    const metricsPromise = waitMessage<{
      metrics: {
        elapsedMs: number;
        cpuPct: number;
        cpuUserMs: number;
        cpuSystemMs: number;
        peakRssMiB: number;
        bytesRead: number;
        bytesWritten: number;
      };
    }>(child, "metrics", metricsTimeoutMs, () => childStderr);
    metricsPromise.catch(() => {});
    child.send({ type: "stop" });
    const { metrics } = await metricsPromise;
    const sorted = [...latencies].sort((a, b) => a - b);
    return {
      label: config.label,
      players,
      mode: config.mode,
      run,
      settings: {
        difficulty: config.difficulty,
        fuseSpeed: config.fuseSpeed,
        lives: config.lives,
      },
      completed,
      winner,
      durationMs: round(metrics.elapsedMs, 1),
      cpuPct: round(metrics.cpuPct, 2),
      cpuUserMs: round(metrics.cpuUserMs, 2),
      cpuSystemMs: round(metrics.cpuSystemMs, 2),
      peakRssMiB: round(metrics.peakRssMiB, 1),
      p50LatencyMs: round(percentile(sorted, 0.5), 3),
      p95LatencyMs: round(percentile(sorted, 0.95), 3),
      acceptedCommands: counts.accepted,
      rejectedCommands: counts.rejected,
      timedOutCommands: counts.timeouts,
      transportErrors: counts.transportErrors,
      latencySamples: latencies.length,
      answersAccepted,
      challengeTypesSeen: [...seenTypes].sort(),
      bandwidthInKBps: round(metrics.bytesRead / metrics.elapsedMs, 2),
      bandwidthOutKBps: round(metrics.bytesWritten / metrics.elapsedMs, 2),
      bytesRead: metrics.bytesRead,
      bytesWritten: metrics.bytesWritten,
      rejectedByError,
    };
  } finally {
    for (const socket of sockets) socket.disconnect();
    await shutdown(child);
  }
}

const NUMERIC_KEYS = [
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
  "answersAccepted",
] as const;

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function summarize(runs: HotPotatoRunMetrics[]) {
  const groups = new Map<string, HotPotatoRunMetrics[]>();
  for (const run of runs) {
    const key = `${run.players}:${run.mode}`;
    groups.set(key, [...(groups.get(key) || []), run]);
  }
  return [...groups.values()].map((group) => {
    const medianValues: Record<string, number> = {};
    const minValues: Record<string, number> = {};
    const maxValues: Record<string, number> = {};
    for (const key of NUMERIC_KEYS) {
      const values = group.map((item) => item[key]);
      medianValues[key] = round(median(values), 3);
      minValues[key] = round(Math.min(...values), 3);
      maxValues[key] = round(Math.max(...values), 3);
    }
    return {
      players: group[0].players,
      mode: group[0].mode,
      runs: group.length,
      median: medianValues,
      min: minValues,
      max: maxValues,
    };
  });
}

function printSummary(report: HotPotatoReport) {
  console.log(
    `\nHot Potato benchmark "${report.meta.label}" (real-time ${report.meta.mode} mode; runs per condition: ${report.meta.config.runs}, median shown)`,
  );
  console.log(
    "| Players | Mode | Completed | Seconds | CPU % | Peak RAM MiB | p50 ms | p95 ms | Out kB/s | Accepted | Rejected | Timeouts | Transport errors |",
  );
  console.log(
    "|---:|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
  );
  for (const row of report.summary) {
    const m = row.median;
    const runsForGroup = report.runs.filter(
      (run) => run.players === row.players && run.mode === row.mode,
    );
    const completed =
      runsForGroup.length && runsForGroup.every((run) => run.completed)
        ? "yes"
        : runsForGroup.some((run) => run.completed)
          ? "some"
          : "no";
    console.log(
      `| ${row.players} | ${row.mode} | ${completed} | ${(m.durationMs / 1000).toFixed(1)} | ${m.cpuPct} | ${m.peakRssMiB} | ${m.p50LatencyMs} | ${m.p95LatencyMs} | ${m.bandwidthOutKBps} | ${m.acceptedCommands} | ${m.rejectedCommands} | ${m.timedOutCommands} | ${m.transportErrors} |`,
    );
  }
}

async function main() {
  let config: HotPotatoConfig;
  try {
    config = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    console.log(usage);
    process.exit(1);
  }
  const startedAt = new Date().toISOString();
  const runs: HotPotatoRunMetrics[] = [];
  const { out, ...storedConfig } = config;
  for (let run = 1; run <= config.runs; run++) {
    for (const players of config.players) {
      const result = await runHotpotatoOnce(config, players, run);
      runs.push(result);
      console.log(
        `[${config.label}] run ${run}/${config.runs} ${players}p ${config.mode}: completed=${result.completed} duration=${result.durationMs}ms cpu=${result.cpuPct}% rss=${result.peakRssMiB}MiB p50=${result.p50LatencyMs}ms p95=${result.p95LatencyMs}ms out=${result.bandwidthOutKBps}kB/s acc=${result.acceptedCommands} rej=${result.rejectedCommands} timeout=${result.timedOutCommands} transport=${result.transportErrors} answers=${result.answersAccepted} types=${result.challengeTypesSeen.length}`,
      );
    }
  }
  const report: HotPotatoReport = {
    meta: {
      schemaVersion: REPORT_SCHEMA_VERSION,
      label: config.label,
      mode: config.mode,
      startedAt,
      finishedAt: new Date().toISOString(),
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      config: storedConfig,
      note:
        "Real-time loopback Socket.IO workload using real server timers. Simulated clients solve public challenge payloads; no browser rendering or TLS/proxy overhead. Accelerated engine simulations are reported separately and are not interchangeable with these real-time numbers.",
    },
    runs,
    summary: summarize(runs),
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
