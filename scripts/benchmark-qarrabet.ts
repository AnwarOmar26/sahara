/**
 * Qarrabet (قرّبت!) benchmark for Sahara.
 *
 * Usage:
 *   npm run benchmark:qarrabet -- [--mode all|quick|realtime] [--out output/benchmarks/qarrabet.json]
 *
 * Each scenario forks scripts/qarrabet-benchmark-server.ts (real Sahara server
 * in a separate process) and connects real Socket.IO clients on loopback.
 * Quick rounds run at 6, 10 and 20 players (exact win after concurrent guesses
 * from one stable view key). The realtime scenario plays one complete real
 * five-minute 20-player / 4-team round with guesses paced inside the 2 s
 * cooldown until the authoritative timeout, then confirms the result as host.
 * Server CPU/RSS/TCP bytes and lexicon load/rank-cache timings are reported by
 * the child over IPC; accepted-command latency is measured in the parent.
 */
import { fork, type ChildProcess } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";
import { io as ioClient, type Socket } from "socket.io-client";
import { ViewReceiver } from "../shared/sync.ts";
import { applyQarrabetUpdate } from "../shared/qarrabet.ts";
import { getQarrabetLexicon } from "../server/games/qarrabetLexicon.ts";
import { normalizeArabic } from "../server/games/qarrabetText.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const CHILD = fileURLToPath(new URL("./qarrabet-benchmark-server.ts", import.meta.url));

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, Math.max(0, ms)));

type ModeName = "all" | "quick" | "realtime";
function parseArgs(argv: string[]) {
  const config: {
    mode: ModeName;
    out: string;
  } = {
    mode: "all",
    out: "output/benchmarks/qarrabet.json",
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--mode") {
      const value = argv[++i];
      if (value !== "all" && value !== "quick" && value !== "realtime")
        throw new Error("--mode must be all, quick or realtime");
      config.mode = value;
    } else if (arg === "--out") config.out = argv[++i];
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return config;
}

function pct(sorted: number[], p: number) {
  return sorted[
    Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))
  ];
}
function stats(values: number[]) {
  if (!values.length) return { n: 0 };
  const s = [...values].sort((a, b) => a - b);
  const sum = s.reduce((a, b) => a + b, 0);
  const r = (value: number) => Number(value.toFixed(3));
  return {
    n: s.length,
    min: r(s[0]),
    p50: r(pct(s, 50)),
    p95: r(pct(s, 95)),
    p99: r(pct(s, 99)),
    max: r(s[s.length - 1]),
    mean: r(sum / s.length),
  };
}
const mib = (bytes: number) => Number((bytes / (1024 * 1024)).toFixed(2));
const kib = (bytes: number) => Number((bytes / 1024).toFixed(2));
const round2 = (value: number) => Number(value.toFixed(2));

interface ServerStats {
  now: number;
  cpu: { user: number; system: number };
  mem: {
    rss: number;
    heapUsed: number;
    heapTotal: number;
    external: number;
    arrayBuffers: number;
  };
  bytesIn: number;
  bytesOut: number;
  lexicon: {
    loaded: boolean;
    loadCount: number;
    loadMs: number;
    rankCache: {
      entries: number;
      maxEntries: number;
      hits: number;
      misses: number;
      bytesPerRanking: number;
      computeMs: number;
      lastComputeMs: number;
    } | null;
  };
  room: {
    players: number;
    paused: boolean;
    matchGame: string | null;
    phase: string | null;
    secretWord: string | null;
    secretIndex: number | null;
    deadline: number | null;
    lastResult: {
      game: string;
      winners: string[];
      cancelled: boolean;
    } | null;
  };
  points: Array<{ id: string; points: number }>;
}

class ChildServer {
  private child: ChildProcess;
  private pending = new Map<number, (message: any) => void>();
  private nextId = 1;
  readonly ready: Promise<{ port: number; pid: number }>;
  stderr = "";
  constructor() {
    this.child = fork(CHILD, [], {
      cwd: ROOT,
      execArgv: ["--import", "tsx"],
      stdio: ["ignore", "ignore", "pipe", "ipc"],
    });
    this.child.stderr?.on("data", (chunk) => {
      this.stderr += String(chunk);
    });
    this.child.on("message", (message: any) => {
      if (!message) return;
      if (message.id && this.pending.has(message.id)) {
        const resolve = this.pending.get(message.id)!;
        this.pending.delete(message.id);
        resolve(message);
      }
    });
    this.ready = new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`Benchmark server not ready: ${this.stderr.slice(-1000)}`)),
        30000,
      );
      const onMessage = (message: any) => {
        if (message?.type === "ready") {
          clearTimeout(timer);
          this.child.off("message", onMessage);
          resolve({ port: message.port, pid: message.pid });
        }
      };
      this.child.on("message", onMessage);
      this.child.once("exit", (code) => {
        clearTimeout(timer);
        reject(new Error(`Benchmark server exited early (${code}): ${this.stderr.slice(-1000)}`));
      });
    });
  }
  ask<T = any>(type: string, extra: Record<string, unknown> = {}): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`IPC ${type} timed out`));
      }, 15000);
      this.pending.set(id, (message) => {
        clearTimeout(timer);
        resolve(message as T);
      });
      this.child.send({ type, id, ...extra });
    });
  }
  async stats(): Promise<ServerStats> {
    return (await this.ask<ServerStats>("stats")) as ServerStats;
  }
  async shutdown() {
    if (this.child.exitCode !== null) return;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        this.child.kill();
        resolve();
      }, 5000);
      this.child.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
      try {
        this.child.send({ type: "shutdown" });
      } catch {
        clearTimeout(timer);
        this.child.kill();
        resolve();
      }
    });
  }
}

class BenchClient {
  readonly socket: Socket;
  state: any = null;
  id = "";
  private readonly listeners: Array<() => void> = [];
  constructor(url: string) {
    this.socket = ioClient(url, {
      auth: { sync: 1 },
      transports: ["websocket"],
      reconnection: false,
      forceNew: true,
      timeout: 10000,
    });
    const views = new ViewReceiver(
      (view) => {
        this.state = view;
        for (const listener of this.listeners) listener();
      },
      () => this.socket.emit("resync"),
    );
    this.socket.on("state", (view, revision) => views.full(view, revision));
    this.socket.on("patch", (patch) => views.patch(patch));
    this.socket.on("qarrabet:update", (data) => {
      this.state = applyQarrabetUpdate(this.state, data);
      for (const listener of this.listeners) listener();
    });
    this.socket.on("disconnect", () => views.reset());
  }
  onState(listener: () => void) {
    this.listeners.push(listener);
  }
  async connect() {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("client connect timeout")), 10000);
      this.socket.once("connect", () => {
        clearTimeout(timer);
        resolve();
      });
      this.socket.once("connect_error", (error) => {
        clearTimeout(timer);
        reject(error);
      });
    });
  }
  async join(name: string, host: boolean) {
    const result = await this.socket.timeout(5000).emitWithAck("join", {
      name,
      hostCode: host ? "benchmark-host" : undefined,
    });
    if (!result?.ok) throw new Error(`join failed: ${result?.error}`);
    this.id = result.id;
  }
  async waitFor(predicate: () => boolean, timeoutMs: number, label: string) {
    const started = Date.now();
    while (!predicate()) {
      if (Date.now() - started > timeoutMs)
        throw new Error(`waiting for ${label} timed out after ${timeoutMs} ms`);
      await sleep(10);
    }
  }
  async command(type: string, data: Record<string, unknown> = {}) {
    const started = performance.now();
    const res = await this.socket.timeout(15000).emitWithAck("command", {
      type,
      requestId: `bench-${type}-${Math.random().toString(36).slice(2)}-${Date.now()}`,
      matchId: this.state?.match?.id,
      key: this.state?.key,
      ...data,
    });
    return { res, ms: performance.now() - started };
  }
  close() {
    this.socket.removeAllListeners();
    this.socket.disconnect();
  }
}

/** Parent-side lexicon is used only to pick unique valid benchmark words. */
const PARENT_LEXICON = getQarrabetLexicon();
const CANDIDATE_WORDS = (() => {
  const out: Array<{ word: string; index: number }> = [];
  const seen = new Set<number>();
  for (const word of PARENT_LEXICON.words) {
    if (!/^[\u0621-\u063A\u0641-\u064A]{2,}$/.test(word)) continue;
    const resolved = PARENT_LEXICON.resolveGuess(normalizeArabic(word));
    if (!resolved || seen.has(resolved.index)) continue;
    seen.add(resolved.index);
    out.push({ word, index: resolved.index });
    if (out.length >= 6000) break;
  }
  return out;
})();

function wordPool(secretIndex: number, count: number): string[] {
  const out: string[] = [];
  for (const candidate of CANDIDATE_WORDS) {
    if (candidate.index === secretIndex) continue;
    out.push(candidate.word);
    if (out.length === count) return out;
  }
  throw new Error(`Not enough benchmark words (${out.length}/${count})`);
}

async function setupClients(players: number) {
  const child = new ChildServer();
  const sockets: BenchClient[] = [];
  try {
    const { port } = await child.ready;
    const url = `http://127.0.0.1:${port}`;
    for (let i = 0; i < players; i++) {
      const client = new BenchClient(url);
      await client.connect();
      sockets.push(client);
    }
    await sockets[0].join("Player 0", true);
    for (let i = 1; i < players; i++)
      await sockets[i].join(`Player ${i}`, false);
    for (const client of sockets)
      await client.waitFor(
        () =>
          client.state?.players?.length === players &&
          client.state.players.every((player: any) => player.connected),
        15000,
        "all joined",
      );
    return { child, sockets };
  } catch (error) {
    for (const client of sockets) client.close();
    await child.shutdown();
    throw error;
  }
}

function energyWindow(start: ServerStats, end: ServerStats, wallMs: number) {
  const cpuMs = (end.cpu.user - start.cpu.user + end.cpu.system - start.cpu.system) / 1000;
  const bytesIn = Math.max(0, end.bytesIn - start.bytesIn);
  const bytesOut = Math.max(0, end.bytesOut - start.bytesOut);
  return {
    wallMs: round2(wallMs),
    cpuUserMs: round2((end.cpu.user - start.cpu.user) / 1000),
    cpuSystemMs: round2((end.cpu.system - start.cpu.system) / 1000),
    cpuMs: round2(cpuMs),
    cpuPctOfOneCore: round2((cpuMs / Math.max(1, wallMs)) * 100),
    bytesIn,
    bytesOut,
    totalBytes: bytesIn + bytesOut,
  };
}

async function runQuick(
  players: number,
  mode: "individual" | "teams" | "coop",
  teamCount: number,
) {
  const { child, sockets: clients } = await setupClients(players);
  try {
    const host = clients[0];
    await child.ask("resetBytes");
    const before = await child.stats();
    const startPerf = performance.now();
    const start = await host.command("start", {
      game: "qarrabet",
      participants: clients.map((client) => client.id),
      judge: null,
      settings: { qarrabetMode: mode, qarrabetTeams: teamCount },
    });
    if (!start.res?.ok) throw new Error(`start failed: ${start.res?.error}`);
    for (const client of clients)
      await client.waitFor(() => client.state?.game?.phase === "qPlaying", 10000, "playing");
    const afterStart = await child.stats();
    const secretWord = afterStart.room.secretWord!;
    const secretIndex = afterStart.room.secretIndex!;
    const roundId = host.state.game.roundId;
    const words = wordPool(secretIndex, players);
    const latencies: number[] = [];
    const errors: string[] = [];
    const wave = await Promise.all(
      clients.map(async (client, index) => {
        const result = await client.command("guess", {
          roundId,
          guess: words[index],
        });
        return { index, ...result };
      }),
    );
    let accepted = 0;
    for (const result of wave) {
      if (result.res?.ok) {
        accepted++;
        latencies.push(result.ms);
      } else errors.push(`guess ${result.index}: ${result.res?.error}`);
    }
    const expectedScopeCount =
      mode === "coop" ? players : mode === "teams" ? players / teamCount : 1;
    for (const client of clients)
      await client.waitFor(
        () =>
          Object.keys(client.state?.game ?? {}).filter((key) => key.startsWith("g_")).length ===
          expectedScopeCount,
        5000,
        "guess broadcasts",
      );
    await child.ask("setClockOffset", { offset: 2200 });
    const exact = await clients[players - 1].command("guess", {
      roundId,
      guess: secretWord,
    });
    if (!exact.res?.ok) errors.push(`exact: ${exact.res?.error}`);
    else {
      accepted++;
      latencies.push(exact.ms);
    }
    await host.waitFor(
      () => host.state?.game?.phase === "qResults",
      10000,
      "quick results",
    );
    const result = host.state.game.result;
    const finish = await host.command("finish");
    if (!finish.res?.ok) errors.push(`finish: ${finish.res?.error}`);
    await host.waitFor(() => !host.state?.game, 10000, "finish view");
    const end = await child.stats();
    const wallMs = performance.now() - startPerf;
    const lex = afterStart.lexicon.rankCache!;
    return {
      mode,
      players,
      teams: mode === "teams" ? teamCount : null,
      teamSize: mode === "teams" ? players / teamCount : null,
      errors,
      acceptedGuesses: accepted,
      expectedAccepted: players + 1,
      commandLatencyMs: stats(latencies),
      startCommandMs: round2(start.ms),
      finishCommandMs: round2(finish.ms),
      endReason: result.endReason,
      winnerKind: result.winner.kind,
      winnerRank: result.winner.rank,
      totalGuesses: result.totalGuesses,
      topClosestCount: result.topClosest.length,
      rankingInit: {
        lexiconLoadedBeforeStart: before.lexicon.loaded,
        lexiconLoadMs: round2(afterStart.lexicon.loadMs),
        rankComputeMs: round2(lex.computeMs),
        rankCacheEntries: lex.entries,
        rankCacheMisses: lex.misses,
      },
      serverMemory: {
        rssBeforeQarrabetMiB: mib(before.mem.rss),
        rssAfterQarrabetStartMiB: mib(afterStart.mem.rss),
        rssAfterFinishMiB: mib(end.mem.rss),
        rssDeltaOnLoadMiB: mib(afterStart.mem.rss - before.mem.rss),
        rssPeakMiB: mib(
          Math.max(before.mem.rss, afterStart.mem.rss, end.mem.rss),
        ),
        heapUsedAfterStartMiB: mib(afterStart.mem.heapUsed),
        arrayBuffersAfterStartMiB: mib(afterStart.mem.arrayBuffers),
      },
      serverUsage: energyWindow(before, end, wallMs),
      bandwidthKiBPerSecond: round2(
        (end.bytesIn + end.bytesOut) / 1024 / Math.max(0.001, wallMs / 1000),
      ),
      bytesPerAcceptedGuess: accepted
        ? Math.round((end.bytesIn + end.bytesOut) / accepted)
        : null,
      pointsAfterFinish: end.points.filter((p) => p.points > 0).length,
      lastResultWinners: end.room.lastResult?.winners.length ?? 0,
    };
  } finally {
    for (const client of clients) client.close();
    await child.shutdown();
  }
}

async function runRealtime(players: number, teamCount: number, durationMs: number) {
  const { child, sockets: clients } = await setupClients(players);
  try {
    const host = clients[0];
    await child.ask("resetBytes");
    const before = await child.stats();
    const windowPerf = performance.now();
    const windowWall = Date.now();
    const start = await host.command("start", {
      game: "qarrabet",
      participants: clients.map((client) => client.id),
      judge: null,
      settings: { qarrabetMode: "teams", qarrabetTeams: teamCount },
    });
    if (!start.res?.ok) throw new Error(`start failed: ${start.res?.error}`);
    for (const client of clients)
      await client.waitFor(() => client.state?.game?.phase === "qPlaying", 10000, "playing");
    const afterStart = await child.stats();
    const secretWord = afterStart.room.secretWord!;
    const secretIndex = afterStart.room.secretIndex!;
    const playingViewText = JSON.stringify(host.state.game);
    const playingViewHadSecretKey = playingViewText.includes('"secretWord"');
    const playingViewHadTopClosest = playingViewText.includes('"topClosest"');
    const roundId = host.state.game.roundId;
    const poolNeeded = Math.ceil((durationMs / 2200 + 4) * players);
    const words = wordPool(secretIndex, poolNeeded);
    let cursor = 0;
    const nextWord = () => {
      if (cursor >= words.length) throw new Error("benchmark word pool exhausted");
      return words[cursor++];
    };
    const latencies: number[] = [];
    const errors: Array<{ player: number; error: string }> = [];
    let accepted = 0;
    let endedAcks = 0;
    const stopAt = windowWall + durationMs - 4000;
    const rssSamples: number[] = [afterStart.mem.rss];
    let sampling = true;
    const sampler = (async () => {
      while (sampling) {
        for (let tick = 0; tick < 10 && sampling; tick++) await sleep(500);
        if (!sampling) break;
        try {
          const sample = await child.stats();
          rssSamples.push(sample.mem.rss);
        } catch {
          break;
        }
      }
    })();
    const loops = clients.map(async (client, index) => {
      let nextAt = Date.now() + 250 + index * 90;
      let done = 0;
      while (Date.now() < stopAt) {
        const wait = nextAt - Date.now();
        if (wait > 0) await sleep(wait);
        if (Date.now() >= stopAt) break;
        if (client.state?.game?.phase !== "qPlaying") break;
        const word = nextWord();
        let result: { res: any; ms: number };
        try {
          result = await client.command("guess", { roundId, guess: word });
        } catch (error) {
          errors.push({ player: index + 1, error: String(error) });
          break;
        }
        if (result.res?.ok) {
          accepted++;
          done++;
          latencies.push(result.ms);
          if (done % 25 === 0) {
            const s = await child.stats();
            rssSamples.push(s.mem.rss);
          }
        } else {
          errors.push({ player: index + 1, error: String(result.res?.error ?? "unknown") });
          if (
            result.res?.error?.includes("خلص وقت") ||
            result.res?.error?.includes("الجولة خلصت")
          )
            break;
        }
        nextAt = Date.now() + 2250 + (index % 6) * 75;
      }
    });
    let resultSeen = false;
    for (const client of clients)
      client.onState(() => {
        if (client.state?.game?.phase === "qResults") resultSeen = true;
      });
    await Promise.all(loops);
    await host.waitFor(() => resultSeen, durationMs + 30000, "realtime results");
    const resultSeenPerf = performance.now();
    const atResult = await child.stats();
    const result = host.state.game.result;
    const resultWallMs = Math.max(0.001, resultSeenPerf - windowPerf);
    sampling = false;
    await sampler;
    const finish = await host.command("finish");
    if (!finish.res?.ok) errors.push({ player: 0, error: `finish: ${finish.res?.error}` });
    await host.waitFor(() => !host.state?.game, 10000, "finish view");
    const end = await child.stats();
    const wallMs = performance.now() - windowPerf;
    const lex = afterStart.lexicon.rankCache!;
    const peakRss = Math.max(
      before.mem.rss,
      afterStart.mem.rss,
      end.mem.rss,
      ...rssSamples,
    );
    return {
      mode: "teams",
      players,
      teams: teamCount,
      teamSize: players / teamCount,
      durationSettingMs: durationMs,
      roundDurationMs: result.durationMs,
      endReason: result.endReason,
      winnerKey: result.winner.key,
      winnerRank: result.winner.rank,
      winningPlayers: result.winner.playerIds.length,
      totalGuessesReportedByServer: result.totalGuesses,
      acceptedGuesses: accepted,
      endedAcks,
      errors,
      ackLatencyMs: stats(latencies),
      startCommandMs: round2(start.ms),
      finishCommandMs: round2(finish.ms),
      resultCommandWindowMs: round2(resultWallMs),
      totalWindowMs: round2(wallMs),
      rankingInit: {
        lexiconLoadedBeforeStart: before.lexicon.loaded,
        lexiconLoadMs: round2(afterStart.lexicon.loadMs),
        rankComputeMs: round2(lex.computeMs),
        rankCacheEntries: lex.entries,
        rankCacheMaxEntries: lex.maxEntries,
        rankCacheMisses: lex.misses,
        bytesPerRanking: lex.bytesPerRanking,
      },
      serverMemory: {
        rssBeforeQarrabetMiB: mib(before.mem.rss),
        rssAfterQarrabetStartMiB: mib(afterStart.mem.rss),
        rssAtResultMiB: mib(atResult.mem.rss),
        rssAfterFinishMiB: mib(end.mem.rss),
        rssPeakMiB: mib(peakRss),
        rssSampledMeanMiB: mib(
          rssSamples.reduce((sum, value) => sum + value, 0) /
            Math.max(1, rssSamples.length),
        ),
        rssSampleCount: rssSamples.length,
        rssDeltaOnLoadMiB: mib(afterStart.mem.rss - before.mem.rss),
        heapUsedAfterStartMiB: mib(afterStart.mem.heapUsed),
        heapUsedAtResultMiB: mib(atResult.mem.heapUsed),
        arrayBuffersAfterStartMiB: mib(afterStart.mem.arrayBuffers),
      },
      roundUsage: energyWindow(before, atResult, resultWallMs),
      totalWindowUsage: energyWindow(before, end, wallMs),
      bytesPerAcceptedGuess: accepted
        ? Math.round(
            (atResult.bytesIn + atResult.bytesOut) / accepted,
          )
        : null,
      bandwidthKiBPerSecond: round2(
        (atResult.bytesIn + atResult.bytesOut) / 1024 / Math.max(0.001, resultWallMs / 1000),
      ),
      privacy: {
        playingViewHadSecretKey,
        playingViewHadTopClosest,
        playingViewHadSecretWord: playingViewText.includes(secretWord),
      },
      pointsAfterFinish: end.points.filter((point) => point.points > 0).length,
      lastResultWinners: end.room.lastResult?.winners.length ?? 0,
    };
  } finally {
    for (const client of clients) client.close();
    await child.shutdown();
  }
}

async function main() {
  const config = parseArgs(process.argv.slice(2));
  const report: any = {
    generatedBy: "scripts/benchmark-qarrabet.ts",
    note:
      "Sahara server runs as a separate child process per scenario (createApp, in-memory SQLite, real Room/Store/Qarrabet engine, real timers); programmatic Socket.IO clients run in the parent over loopback 127.0.0.1. Values are single local runs, not Render capacity guarantees.",
    environment: {
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      logicalCpus: cpus().length,
      cpuModel: cpus()[0]?.model ?? "unknown",
      qarrabetLexiconInParentForWordPool: {
        words: PARENT_LEXICON.count,
        secrets: PARENT_LEXICON.secrets.length,
        candidateWords: CANDIDATE_WORDS.length,
      },
    },
    startedAt: new Date().toISOString(),
  };
  if (config.mode === "all" || config.mode === "quick") {
    report.quick = [];
    for (const scenario of [
      { players: 6, mode: "coop" as const, teamCount: 2 },
      { players: 10, mode: "teams" as const, teamCount: 2 },
      { players: 20, mode: "teams" as const, teamCount: 4 },
    ]) {
      const metrics = await runQuick(
        scenario.players,
        scenario.mode,
        scenario.teamCount,
      );
      report.quick.push(metrics);
      console.log(
        `quick ${scenario.players}p ${scenario.mode}: ${metrics.acceptedGuesses} accepted, ack p50=${metrics.commandLatencyMs.p50}ms, start=${metrics.startCommandMs}ms, load=${metrics.rankingInit.lexiconLoadMs}ms rank=${metrics.rankingInit.rankComputeMs}ms, rss ${metrics.serverMemory.rssBeforeQarrabetMiB}->${metrics.serverMemory.rssAfterQarrabetStartMiB}MiB, out=${kib(metrics.serverUsage.bytesOut)}KiB`,
      );
    }
  }
  if (config.mode === "all" || config.mode === "realtime") {
    console.log("running real-time 300s round (20 players / 4 teams)...");
    report.realtime = await runRealtime(20, 4, 300_000);
    const rt = report.realtime;
    console.log(
      `realtime: wall=${rt.totalWindowMs}ms round=${rt.roundDurationMs}ms accepted=${rt.acceptedGuesses} errors=${rt.errors.length} p50=${rt.ackLatencyMs.p50}ms p95=${rt.ackLatencyMs.p95}ms cpu=${rt.roundUsage.cpuPctOfOneCore}% rssPeak=${rt.serverMemory.rssPeakMiB}MiB bytes=${rt.roundUsage.totalBytes} (${rt.bandwidthKiBPerSecond}KiB/s)`,
    );
  }
  report.finishedAt = new Date().toISOString();
  const out = path.resolve(ROOT, config.out);
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(report, null, 2) + "\n", "utf8");
  console.log("wrote", out);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
