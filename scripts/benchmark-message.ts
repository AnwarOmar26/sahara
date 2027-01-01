// Real-time Secret Message multiplayer benchmark.
// Runs complete matches through real Socket.IO commands and real server timers.
import { fork, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { performance } from "node:perf_hooks";
import { io, type Socket } from "socket.io-client";
import { ViewReceiver } from "../shared/sync.ts";
import { messageKeywordKey } from "../server/games/message.ts";
import {
  sendCommand,
  type CommandOutcomeCounts,
  type CommandResult,
} from "./benchmark.ts";

type MessageConfig = {
  label: string;
  players: number[];
  runs: number;
  matches: number;
  rounds: number;
  seconds: number;
  out?: string;
};

type MessageRunMetrics = {
  label: string;
  players: number;
  run: number;
  roundsSetting: number;
  secondsSetting: number;
  matches: number;
  completedMatches: number;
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
  bandwidthInKBps: number;
  bandwidthOutKBps: number;
  bytesRead: number;
  bytesWritten: number;
  rejectedByError: Record<string, number>;
};

type MessageReport = {
  meta: {
    schemaVersion: number;
    label: string;
    startedAt: string;
    finishedAt: string;
    node: string;
    platform: string;
    arch: string;
    config: Omit<MessageConfig, "out">;
    note: string;
  };
  runs: MessageRunMetrics[];
  summary: Array<{
    players: number;
    runs: number;
    median: Record<string, number>;
    min: Record<string, number>;
    max: Record<string, number>;
  }>;
};

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const REPORT_SCHEMA_VERSION = 1;

const usage = `Usage:
  npm run benchmark:message -- [options]

Options:
  --label <name>     Label stored in output (default: secret-message)
  --players <list>   Comma-separated player counts 4-20 (default: 4,5,6,10,20)
  --runs <n>         Runs per condition (default: 1)
  --matches <n>      Complete matches per condition/run (default: 10)
  --rounds <n>       Maximum paired rounds setting (default: 4)
  --seconds <n>      Clue/guess timer setting (default: 30)
  --out <file>       Write JSON report

Simulated Socket.IO clients play complete matches with real server timers and
real clue/guess/interception/next/finish commands; host skips reveal pauses to
keep the workload focused on server command handling and view broadcasts.`;

function parseArgs(argv: string[]): MessageConfig {
  const config: MessageConfig = {
    label: "secret-message",
    players: [4, 5, 6, 10, 20],
    runs: 1,
    matches: 10,
    rounds: 4,
    seconds: 30,
  };
  const positive = (name: string, value: string) => {
    const number = Number(value);
    if (!Number.isFinite(number) || number <= 0)
      throw new Error(`Invalid ${name}: ${value}`);
    return number;
  };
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
    else if (arg === "--matches")
      config.matches = Math.floor(positive("--matches", next()));
    else if (arg === "--rounds")
      config.rounds = Math.floor(positive("--rounds", next()));
    else if (arg === "--seconds")
      config.seconds = Math.floor(positive("--seconds", next()));
    else if (arg === "--out") config.out = next();
    else if (arg.startsWith("--") && arg.includes("=")) {
      const [name, ...rest] = arg.split("=");
      argv.splice(i, 1, name, rest.join("="));
      i--;
    } else throw new Error(`Unknown argument: ${arg}`);
  }
  if (
    !config.players.every(
      (p) => Number.isInteger(p) && p >= 4 && p <= 20,
    )
  )
    throw new Error("Players must be integers between 4 and 20");
  if (!Number.isInteger(config.rounds) || config.rounds < 1 || config.rounds > 20)
    throw new Error("Rounds must be an integer 1-20");
  if (!Number.isInteger(config.seconds) || config.seconds < 10 || config.seconds > 120)
    throw new Error("Seconds must be an integer 10-120");
  if (config.runs < 1 || config.matches < 1)
    throw new Error("Runs and matches must be positive");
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
        finish({ status: "ack", response, ms: performance.now() - started });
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

  constructor(socket: Socket) {
    const views = new ViewReceiver(
      (state) => {
        this.state = state;
      },
      () => socket.emit("resync"),
    );
    socket.on("state", (state, revision) => views.full(state, revision));
    socket.on("patch", (patch) => views.patch(patch));
  }
}

const CLUE_CANDIDATES = [
  "لمحة بعيدة",
  "إشارة غامضة",
  "علامة واضحة",
  "صدى قديم",
  "ظل خفيف",
  "نسمة باردة",
  "لون داكن",
  "صوت هادئ",
  "حركة بطيئة",
  "رائحة غريبة",
];
const NUMBER_WORDS = [
  "واحد",
  "واحده",
  "اثنين",
  "اثنان",
  "تنين",
  "ثلاثه",
  "ثلاث",
  "تلاته",
  "تلات",
  "اربعه",
  "اربع",
].map(messageKeywordKey);

function safeClues(state: any): string[] {
  const keywords = (state.game.myTeamKeywords || []).map(
    (item: any) => item.word as string,
  );
  const safe = CLUE_CANDIDATES.filter((clue) => {
    const ck = messageKeywordKey(clue);
    if (/[0-9٠-٩]/.test(clue)) return false;
    if (NUMBER_WORDS.some((word) => ck.includes(word))) return false;
    return keywords.every((keyword: string) => {
      const kk = messageKeywordKey(keyword);
      if (ck.includes(kk) || kk.includes(ck)) return false;
      return keyword
        .split(/\s+/)
        .map(messageKeywordKey)
        .filter((token) => token.length >= 2)
        .every((token) => !ck.includes(token));
    });
  });
  if (safe.length < 3)
    throw new Error(`Not enough safe clues for ${keywords.join(", ")}`);
  return safe.slice(0, 3);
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

export async function runMessageOnce(
  config: MessageConfig,
  players: number,
  run: number,
  metricsTimeoutMs = 30000,
): Promise<MessageRunMetrics> {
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
    // Wait until all views are connected and populated.
    for (let attempt = 0; attempt < 400; attempt++) {
      if (
        trackers.every(
          (tracker) =>
            tracker.state?.players?.length === players &&
            tracker.state.players.every((player: any) => player.connected),
        )
      )
        break;
      await sleep(10);
    }
    if (
      !trackers.every(
        (tracker) =>
          tracker.state?.players?.length === players &&
          tracker.state.players.every((player: any) => player.connected),
      )
    )
      throw new Error("All players did not connect in time");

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
      } else if (result.outcome === "timeout") counts.timeouts++;
      else counts.transportErrors++;
      return result;
    };
    const command = async (
      socket: Socket,
      payload: Record<string, unknown>,
    ) => record(await sendCommand(socket, payload, 5000));

    const waitFor = async (
      predicate: () => boolean,
      description: string,
      timeoutMs = 10000,
    ) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        if (predicate()) return;
        await sleep(4);
      }
      throw new Error(`Timed out waiting for ${description}`);
    };

    child.send({ type: "start" });
    await waitMessage(child, "started", 5000, () => childStderr);

    let completedMatches = 0;
    for (let matchIndex = 0; matchIndex < config.matches; matchIndex++) {
      const previousMatch = trackers[0].state?.match?.id;
      const start = await command(host, {
        type: "start",
        game: "message",
        participants: ids,
        judge: null,
        settings: {
          rounds: config.rounds,
          seconds: config.seconds,
        },
      });
      if (start.outcome !== "accepted")
        throw new Error(
          `Match ${matchIndex + 1} start failed: ${start.error || start.outcome}`,
        );
      await waitFor(
        () =>
          !!trackers[0].state?.match &&
          trackers[0].state.match.id !== previousMatch &&
          ["msgReady", "msgClue"].includes(
            trackers[0].state.game?.phase,
          ),
        "new match ready phase",
      );
      const matchId = trackers[0].state.match.id;
      if (trackers[0].state.game?.phase === "msgReady") {
        const skip = await command(host, {
          type: "skipReady",
          matchId,
          key: trackers[0].state.key,
        });
        if (skip.outcome !== "accepted")
          throw new Error(
            `skipReady failed: ${skip.error || skip.outcome}`,
          );
      }
      await waitFor(
        () =>
          trackers[0].state?.match?.id === matchId &&
          trackers[0].state.game?.phase === "msgClue",
        "new match clue phase",
      );
      let guard = 0;
      while (guard++ < 60) {
        const hostState = trackers[0].state;
        if (hostState?.lastResult?.matchId === matchId) break;
        const game = hostState?.game;
        if (!game) {
          await sleep(4);
          continue;
        }
        if (game.phase === "msgFinished") {
          const finish = await command(host, {
            type: "finish",
            matchId,
            key: hostState.key,
          });
          if (finish.outcome !== "accepted")
            throw new Error(
              `finish failed: ${finish.error || finish.outcome}`,
            );
          await waitFor(
            () => trackers[0].state?.lastResult?.matchId === matchId,
            "match result",
          );
          break;
        }
        if (game.phase === "msgReveal") {
          const next = await command(host, {
            type: "next",
            matchId,
            key: hostState.key,
          });
          if (next.outcome !== "accepted")
            throw new Error(`next failed: ${next.error || next.outcome}`);
          await waitFor(
            () =>
              trackers[0].state?.game?.phase !== "msgReveal" ||
              trackers[0].state?.lastResult?.matchId === matchId,
            "post-reveal phase",
          );
          continue;
        }
        if (game.phase === "msgClue") {
          let senderIndex = -1;
          for (let i = 0; i < players; i++) {
            if (trackers[i].state?.game?.canClue) {
              senderIndex = i;
              break;
            }
          }
          if (senderIndex < 0) {
            await sleep(4);
            continue;
          }
          const senderState = trackers[senderIndex].state;
          const result = await command(sockets[senderIndex], {
            type: "clue",
            matchId,
            key: senderState.key,
            transmissionId: senderState.game.transmissionId,
            clues: safeClues(senderState),
          });
          if (result.outcome !== "accepted")
            throw new Error(`clue failed: ${result.error || result.outcome}`);
          await waitFor(
            () =>
              trackers[0].state?.game?.phase === "msgGuess" &&
              trackers[0].state.game.transmissionId ===
                senderState.game.transmissionId,
            "guess phase",
          );
          continue;
        }
        if (game.phase === "msgGuess") {
          let senderState: any = null;
          for (let i = 0; i < players; i++) {
            if (trackers[i].state?.game?.role === "sender") {
              senderState = trackers[i].state;
              break;
            }
          }
          if (!senderState?.game?.sequence) {
            await sleep(4);
            continue;
          }
          const actual = [...senderState.game.sequence];
          const transmissionNumber = senderState.game.transmissionNumber;
          const planIndex = ((transmissionNumber - 1) % 4) + 1;
          const protectedTransmission =
            !!senderState.game.protectedTransmission;
          const activeCorrect =
            planIndex === 2 || planIndex === 3;
          let guesserIndex = -1;
          for (let i = 0; i < players; i++) {
            if (trackers[i].state?.game?.canGuess) {
              guesserIndex = i;
              break;
            }
          }
          if (guesserIndex < 0) {
            await sleep(4);
            continue;
          }
          const guesserState = trackers[guesserIndex].state;
          const activeSequence = activeCorrect
            ? actual
            : [actual[1], actual[0], actual[2]];
          const guess = await command(sockets[guesserIndex], {
            type: "guess",
            matchId,
            key: guesserState.key,
            transmissionId: guesserState.game.transmissionId,
            sequence: activeSequence,
          });
          if (guess.outcome !== "accepted")
            throw new Error(
              `guess failed: ${guess.error || guess.outcome}`,
            );
          if (protectedTransmission) {
            await waitFor(
              () =>
                trackers[0].state?.game?.phase === "msgReveal" ||
                trackers[0].state?.lastResult?.matchId === matchId,
              "protected reveal",
            );
            continue;
          }
          await waitFor(
            () => {
              for (let i = 0; i < players; i++) {
                const s = trackers[i].state;
                if (s?.game?.canIntercept && s.game.activeGuessSubmitted)
                  return true;
              }
              return trackers[0].state?.game?.phase === "msgReveal";
            },
            "interception actor",
          );
          if (trackers[0].state?.game?.phase === "msgReveal") continue;
          let interceptorIndex = -1;
          for (let i = 0; i < players; i++) {
            if (trackers[i].state?.game?.canIntercept) {
              interceptorIndex = i;
              break;
            }
          }
          if (interceptorIndex < 0) {
            await sleep(4);
            continue;
          }
          const interceptorState = trackers[interceptorIndex].state;
          const intercept = await command(sockets[interceptorIndex], {
            type: "intercept",
            matchId,
            key: interceptorState.key,
            transmissionId: interceptorState.game.transmissionId,
            sequence: [actual[1], actual[0], actual[2]],
          });
          if (intercept.outcome !== "accepted")
            throw new Error(
              `intercept failed: ${intercept.error || intercept.outcome}`,
            );
          await waitFor(
            () =>
              trackers[0].state?.game?.phase === "msgReveal" ||
              trackers[0].state?.lastResult?.matchId === matchId,
            "reveal after interception",
          );
          continue;
        }
        await sleep(4);
      }
      if (trackers[0].state?.lastResult?.matchId !== matchId)
        throw new Error(`Match ${matchIndex + 1} did not complete`);
      if (
        trackers[0].state.lastResult.game !== "message" ||
        trackers[0].state.lastResult.cancelled
      )
        throw new Error(`Match ${matchIndex + 1} finished unexpectedly`);
      completedMatches++;
    }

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
      run,
      roundsSetting: config.rounds,
      secondsSetting: config.seconds,
      matches: config.matches,
      completedMatches,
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
  "completedMatches",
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

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function summarize(runs: MessageRunMetrics[]) {
  const groups = new Map<number, MessageRunMetrics[]>();
  for (const run of runs)
    groups.set(run.players, [...(groups.get(run.players) || []), run]);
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
      runs: group.length,
      median: medianValues,
      min: minValues,
      max: maxValues,
    };
  });
}

function printSummary(report: MessageReport) {
  console.log(
    `\nSecret Message benchmark "${report.meta.label}" (real-time complete matches; runs per condition: ${report.meta.config.runs}, median shown)`,
  );
  console.log(
    "| Players | Matches | Seconds | CPU % | Peak RAM MiB | p50 ms | p95 ms | Out kB/s | Accepted | Rejected | Timeouts | Transport errors |",
  );
  console.log(
    "|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
  );
  for (const row of report.summary) {
    const m = row.median;
    console.log(
      `| ${row.players} | ${m.completedMatches} | ${(m.durationMs / 1000).toFixed(1)} | ${m.cpuPct} | ${m.peakRssMiB} | ${m.p50LatencyMs} | ${m.p95LatencyMs} | ${m.bandwidthOutKBps} | ${m.acceptedCommands} | ${m.rejectedCommands} | ${m.timedOutCommands} | ${m.transportErrors} |`,
    );
  }
}

async function main() {
  let config: MessageConfig;
  try {
    config = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    console.log(usage);
    process.exit(1);
  }
  const startedAt = new Date().toISOString();
  const runs: MessageRunMetrics[] = [];
  const { out, ...storedConfig } = config;
  for (let run = 1; run <= config.runs; run++) {
    for (const players of config.players) {
      const result = await runMessageOnce(config, players, run);
      runs.push(result);
      console.log(
        `[${config.label}] run ${run}/${config.runs} ${players}p: matches=${result.completedMatches}/${result.matches} duration=${result.durationMs}ms cpu=${result.cpuPct}% rss=${result.peakRssMiB}MiB p50=${result.p50LatencyMs}ms p95=${result.p95LatencyMs}ms out=${result.bandwidthOutKBps}kB/s acc=${result.acceptedCommands} rej=${result.rejectedCommands} timeout=${result.timedOutCommands} transport=${result.transportErrors}`,
      );
    }
  }
  const report: MessageReport = {
    meta: {
      schemaVersion: REPORT_SCHEMA_VERSION,
      label: config.label,
      startedAt,
      finishedAt: new Date().toISOString(),
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      config: storedConfig,
      note:
        "Real-time loopback Socket.IO workload with real server timers and complete Secret Message matches. Simulated clients issue real clue/guess/intercept/next/finish commands; host skips reveal pauses. No browser rendering, TLS or proxy overhead.",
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
