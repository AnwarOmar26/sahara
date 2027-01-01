# Local performance baseline

## Qarrabet (قرّبت!) integration benchmark (2027-01-01)

Measured with `npm run benchmark:qarrabet` ([scripts/benchmark-qarrabet.ts](scripts/benchmark-qarrabet.ts)
+ [scripts/qarrabet-benchmark-server.ts](scripts/qarrabet-benchmark-server.ts))
on Windows, Node **26.13.0**, 11th Gen Intel Core i7-11850H (16 logical CPUs).
Each scenario forks a fresh child process running the real Sahara app
(`createApp`, in-memory SQLite, real Room/Store/Socket.IO/Qarrabet engine and
real server timers). Programmatic Socket.IO clients run in the parent over
loopback `127.0.0.1`. CPU is child `process.cpuUsage()`; RSS is child
`process.memoryUsage().rss`; bytes are server TCP read/write payload counted in
the child. These are **single local runs**, not Render capacity guarantees.
Raw JSON is ignored at `output/benchmarks/qarrabet.json`.

### Combined Sahara memory and lazy lexicon/ranking initialization

Qarrabet's dataset is loaded **once lazily per server process** on the first
Qarrabet start (`lexiconLoadedBeforeStart:false` in all scenarios):

| Item | Observation |
| --- | ---: |
| Runtime dataset on disk (`data/qarrabet/`) | 6,506,903 B = **6.21 MiB** (20,030 words, 300 secrets, 300-d int8 vectors + scales) |
| Lexicon lazy-load time (parse + validate 20k keys/vectors) | **32–48 ms** across the four scenarios (39.1 ms in the real-time run) |
| First-secret ranking compute (20,030 int8 dots + sort + mean/std) | **23.0–44.6 ms** across the four scenarios (24.6 ms quick 20p; 44.6 ms real-time run) |
| Ranking cache bound | LRU **64** entries × 80,120 B = ~4.89 MiB nominal |
| Combined Sahara server RSS before Qarrabet start (20 players joined, lexicon not loaded) | **99.61 MiB** |
| RSS after Qarrabet start (lexicon loaded + 1 cached ranking) | **119.81 MiB** (+20.20 MiB) |
| RSS peak during the five-minute match | **130.63 MiB** |
| Sampled RSS mean during the match (148 samples) | **112.95 MiB** |
| Heap used after start → at result | 32.59 → 42.82 MiB |
| Array buffers after start | 8.24 MiB |

This is well inside the documented Render Free 512 MiB limit in this single
room/20-player run; it excludes browser/client memory and is not a multi-room
projection.

### Quick multi-mode scenarios (exact win after one concurrent wave)

| Players / mode | Accepted guesses | End | Ack p50 / p95 ms | Start command ms | Lexicon load / rank ms | Server RSS before → peak MiB | Wire bytes |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 6 / co-op | 7/7 | exact, group | 3.852 / 6.763 | 68.99 | 37.96 / 23.02 | 90.66 → 111.55 | 96,084 |
| 10 / teams (2×5) | 11/11 | exact, team | 9.676 / 15.086 | 84.65 | 47.88 / 27.01 | 88.16 → 112.70 | 183,450 |
| 20 / teams (4×5) | 21/21 | exact, team | 13.466 / 20.443 | 64.31 | 32.18 / 24.57 | 98.56 → 120.63 | 635,983 |

All three exact-win scenarios ended with the expected winner/5 winners,
`topClosest` count 5 and zero errors. The quick scenarios deliberately fire all
guess submissions simultaneously from one rendered key immediately after a cold
start, so their very short windows are dominated by the one-time lexicon load,
ranking build and full start/results snapshots; their per-command latency and
bytes are not human-paced traffic estimates.

### Complete real-time five-minute match (20 players / 4 teams of 5)

One real **300,000 ms** round ran to the authoritative timeout (wall window
300.34 s). Every client guessed every 2.25–2.625 s inside the 2 s cooldown using
unique accepted non-secret words; the host confirmed the result.

| Metric | Result |
| --- | ---: |
| Players / teams | 20 / 4 teams of 5 |
| Round duration | **300,000 ms** exactly (wall 300,338.77 ms) |
| End reason / winning team | `timeout` / `team-3` (5 winners), best rank #7 |
| Accepted guesses (acks) / server total | **2,441 / 2,441** |
| Errors / exact-ended acks | **0 / 0** |
| Ack latency n | 2,441 |
| Ack latency min / mean | 0.731 / 2.634 ms |
| Ack latency p50 / p95 / p99 / max | **2.548 / 4.023 / 5.580 / 10.500 ms** |
| Server CPU time during the round | 5,484 ms user + 2,250 ms system = **7,734 ms** over 300.199 s = **2.58% of one core** |
| Server RSS before Qarrabet / after start / at result / peak | 99.61 / 119.81 / 129.84 / **130.63 MiB** |
| Raw TCP bytes received (in) / sent (out) | 540,965 B / 8,350,918 B |
| Total bytes / average bandwidth | **8,891,883 B ≈ 8,683 KiB**, **28.93 KiB/s** |
| Bytes per accepted guess (all traffic incl. broadcasts/results) | **3,643 B** |
| Start / finish host command latency | 92.63 ms (includes lazy load + ranking + start broadcast) / 3.23 ms |
| Playing view secret-key / topClosest / secret-word leak check | absent / absent / absent |
| Session points after finish / lastResult winners | 5 / 5 |

**Why the live update path looks like this (pre-fix measurement).** An initial
five-minute run of the same harness with unbounded live history projected as
full ViewStream patches measured **92.2 s CPU (30.7% of one core)**, ack p95
**60.95 ms**, **10.24 MB** total bytes and **205.6 MiB** peak RSS: diffing and
copying hundreds of per-guess view fields across 20 personalized streams every
submission was too expensive for Render Free's 0.1 CPU. The final implementation
keeps duplicate detection and best evidence complete, bounds the projected live
history window to the latest **60** guesses per scope, persists a compact
snapshot, and emits small server-projected `qarrabet:update` events to
authorized recipients (like Sahara's existing Artist stroke chunks), invalidating
snapshot baselines so the next normal publish/results restores a full
authorized snapshot. The final measured number above is **2.58% of one core**,
**130.63 MiB** peak RSS and **8.89 MB** over the full match.

### Qarrabet limitations / not measured

- Single loopback run per scenario; no TLS, proxy, Render CPU throttling or
  physical phones. 20 players in one room only; ranking LRU is bounded at 64
  but only one secret per match is computed, so a multi-match fill was not
  benchmarked. The benchmark parent already knows the test secret/word pool
  only inside the harness; the runtime server never exposes it.
- Client rendering cost for the 60-row live history is not included; result
  payloads do not contain full histories. Internal storage still keeps accepted
  word indices for duplicate detection (bounded by 3,200/scope and the 5-minute
  cooldown), not every rendered guess.

## Secret Message real-time multiplayer workload (2027-01-01)

> Note after the final corrections on `4eabaed`: Secret Message now starts in `msgReady` and the harness issues one host `skipReady` command before the clue phase, and waits for the updated interception view without requiring a per-submission key change. The table below remains the historical measurement taken on `1b8d797`; it was not re-run after the correction pass because the broadcast hot path was not materially changed. A single-match 4-player smoke after the correction accepted 17/17 commands with 0 errors (`output/benchmarks/final-corrections-smoke.json`, ignored).

Measured with the new real-time harness [scripts/benchmark-message.ts](scripts/benchmark-message.ts) (`npm run benchmark:message -- ...`) on Windows Node **26.13.0**. Each condition starts a fresh child server through [scripts/benchmark-server.ts](scripts/benchmark-server.ts) with an in-memory SQLite store and connects simulated Socket.IO clients over loopback WebSocket. Clients play **30 complete Secret Message matches back-to-back per player count** using real `start`/`clue`/`guess`/`intercept`/`next`/`finish` commands, real 4-ranked-round settings/timers and real personalized view broadcasts; the host skips each reveal pause so the workload focuses on command handling and broadcast cost with no artificial sleep or pacing. CPU is child `process.cpuUsage()` delta divided by elapsed wall time as percent of one core, peak RSS is sampled child RSS, bandwidth is server TCP `bytesWritten`/`bytesRead` divided by elapsed time (decimal kB/s), and p50/p95 are accepted-command round-trip latencies. Raw report is ignored at `output/benchmarks/message.json`.

| Players | Complete matches | Seconds | CPU % | Peak RSS MiB | p50 ms | p95 ms | Out kB/s | TCP bytes out | Accepted | Rejected | Timeouts | Transport errors |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 4 | 30/30 | 7.4 | 19.96 | 116.2 | 1.203 | 6.822 | 328.77 | 2,419,368 | 480 | 0 | 0 | 0 |
| 5 | 30/30 | 7.5 | 19.09 | 117.0 | 1.294 | 9.144 | 400.98 | 3,020,428 | 480 | 0 | 0 | 0 |
| 6 | 30/30 | 7.4 | 21.34 | 117.8 | 1.578 | 10.844 | 499.66 | 3,695,069 | 480 | 0 | 0 | 0 |
| 10 | 30/30 | 7.4 | 25.37 | 117.1 | 1.346 | 8.382 | 885.77 | 6,550,329 | 480 | 0 | 0 | 0 |
| 20 | 30/30 | 6.8 | 42.87 | 140.7 | 1.034 | 7.111 | 2,271.88 | 15,484,531 | 480 | 0 | 0 | 0 |

Each condition accepted **480/480** commands (30 matches × 16 commands: start, 4 clues, 4 active guesses, 2 interceptions, 3 reveal advances and finish), with zero rejected commands, timeouts or transport errors and all 30 matches completed. This is a high-rate burst workload (roughly 64–70 commands/second across the condition) because simulated clients react immediately and the host skips reveals; the higher 20-player CPU/outbound figures reflect broadcasting each action to 20 personalized streams and are not a human-pace estimate or a Render capacity guarantee. No optimization was added before measuring. No earlier Secret Message benchmark report was found for comparison.

## Hot Potato interactive real-time workload (2027-01-01)

Measured with the new real-time harness: [scripts/benchmark-hotpotato.ts](scripts/benchmark-hotpotato.ts) (`npm run benchmark:hotpotato -- ...`) on Windows Node **26.13.0**. Each condition starts a fresh child server via [scripts/benchmark-server.ts](scripts/benchmark-server.ts) with an in-memory SQLite store and connects simulated Socket.IO clients over loopback WebSocket. Simulated clients solve **public** Hot Potato challenge payloads (no answer keys) and send real `answer`/`next`/`finish` commands; the server uses real wall-clock timers. Clients do not render a browser; CPU is child `process.cpuUsage()` delta divided by elapsed wall time as percent of one core, peak RSS is sampled child RSS, bandwidth is actual server TCP `bytesWritten`/`bytesRead` divided by elapsed time (decimal kB/s), and p50/p95 are accepted-command round-trip latencies. One run per condition was executed because complete matches use real 8–18s hidden fuses; these are single-run observations, not three-run medians or hosting capacity guarantees. Raw reports are ignored at `output/benchmarks/hotpotato-complete-6-10.json`, `output/benchmarks/hotpotato-complete-20.json` and `output/benchmarks/hotpotato-sustained.json`.

**Complete matches (lives 1, normal difficulty, fast fuse, real-time to last survivor; host skips boom):**

| Players | Seconds | CPU % | Peak RSS MiB | p50 ms | p95 ms | Out kB/s | TCP bytes out | Accepted | Rejected | Timeouts | Transport errors |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 6 | 50.0 | 2.09 | 98.6 | 2.104 | 2.837 | 16.03 | 801,175 | 151 | 0 | 0 | 0 |
| 10 | 96.4 | 2.34 | 107.0 | 1.781 | 2.477 | 26.68 | 2,571,238 | 286 | 0 | 0 | 0 |
| 20 | 194.9 | 2.54 | 106.7 | 1.459 | 2.238 | 57.72 | 11,249,709 | 594 | 0 | 0 | 0 |

All three complete matches reached the final winner with zero rejected commands, timeouts or transport errors; 146/277/575 accepted answers and all 15 challenge types were exercised in each match.

**Sustained real-time window (30s, lives 3, normal difficulty, fast fuse, active solving; stopped intentionally without completing the match):**

| Players | Seconds | CPU % | Peak RSS MiB | p50 ms | p95 ms | Out kB/s | TCP bytes out | Accepted | Rejected | Timeouts | Transport errors |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 6 | 30.0 | 2.29 | 104.8 | 2.133 | 2.734 | 15.90 | 476,977 | 95 | 0 | 0 | 0 |
| 10 | 30.0 | 1.56 | 105.2 | 1.938 | 2.481 | 26.37 | 791,469 | 94 | 0 | 0 | 0 |
| 20 | 30.0 | 2.61 | 108.6 | 1.624 | 2.473 | 50.54 | 1,516,404 | 89 | 0 | 0 | 0 |

Sustained clients sent 93/91/86 accepted answers and exercised all 15 types with zero rejected commands, timeouts or transport errors. Outbound traffic is bounded by revisioned view patches and exists only on real state changes (commands and discrete tick transitions); CSS animations run locally and never trigger server broadcasts. Numbers are loopback measurements without browser rendering, TLS, TCP/IP framing overhead, proxy or mobile-network latency.

**Accelerated verification (not network performance):** `tests/hotpotato.test.ts` includes **4,050 deterministic seeded generator samples** and complete matches under a mocked engine clock (completing in milliseconds); `scripts/content-simulation.ts` runs another **4,500 deterministic generator samples**. These accelerated checks verify correctness/unambiguity/privacy and are deliberately excluded from the CPU/RSS/latency/bandwidth table above.

**Comparison with Codex's previous Hot Potato measurements:** no prior Hot Potato performance report or raw measurement was found in the repository, `output/`, or documentation (only the earlier content-simulation type-draw result and the pre-Phase-B verbal/manual implementation). A numeric before/after comparison is therefore unavailable; the old implementation also had different gameplay/network behavior, so it would not be a like-for-like baseline.

## Phase 3C local cloud-mode checks

An isolated Node 26.13.0 server with production-only dependencies ran separately from simulated Socket.IO clients on Windows loopback. Each fresh session used HTTP creation and cookie admission with an explicit test Host and Origin, WebSocket transport and revisioned views. Each Quick round spread one answer per player over two seconds, with one correct player. The host advanced after reveal. Each group ran once with a 320 MiB V8 old-space limit.

| Players | Seconds | Accepted commands | CPU, % of one core | Peak RSS MiB | Outbound kB/s | Ack p95 ms |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 6 | 63.0 | 210 | 1.07 | 98.14 | 4.16 | 2.21 |
| 10 | 63.1 | 330 | 1.76 | 104.07 | 9.60 | 2.27 |
| 20 | 63.0 | 630 | 3.75 | 105.93 | 32.97 | 2.19 |

A separate 20-player run used a Windows Job Object on the server process with a 512 MiB process commit limit and a CPU hard cap of 63/10000 across 16 logical processors (about 0.10 core). Forty rounds with three-second answer spreads took 124.3 seconds. All 840 commands succeeded, CPU averaged 2.37% of one core, sampled peak RSS was 107.28 MiB, outbound averaged 22.11 kB/s and p95 was 2.14 ms. Different pacing prevents direct comparison. The parent launcher and clients were outside the job.

All four matches finished with the expected connected player count. No measured command failed or timed out. The temporary local harness sampled process RSS every 200 ms, used process CPU deltas and summed server TCP socket bytesWritten deltas from the first question through completion. Decimal kB/s excludes the initial join, static assets, TLS, TCP/IP headers and proxy overhead. These short sessions do not measure drawing traffic, long-term growth, real mobile latency or hosting capacity. The existing Phase 2 benchmark remains unchanged.

The sections below "Measured workload" through "Estimates only" are historical measurements from the pre-optimization session. No raw trace or exact benchmark commit is available for them. They are not a hosting capacity guarantee.

## Phase 2A and 2B results (2026-12-29)

Before testing, the temporary Quick analyzer was corrected to detach each captured view with a JSON round trip. Previously, live score references could mutate earlier samples. Corrected simulated merge-patch payload shares were 2.03% for normal and 1.73% for burst at 20 players. Those estimates exclude production protocol costs. The results below use actual server TCP counters, independent of those simulations.

Compared `8cbea6b` with the Phase 2B integration on Windows, Node 26.13.0. The same Quick schedules described under Phase 1 ran in both versions, with three fresh uninstrumented child servers per condition on each side (36 runs). Phase 2 clients requested revisioned updates and reconstructed complete views. Commands, pacing, deadlines, outcome accounting and server sampling were unchanged. Each column shows independent medians. Reductions use TCP bytes written including patches, completion snapshots, acknowledgements and framing.

| Players | Load | TCP bytes before → after | Reduction | Out kB/s | CPU % of one core | Peak RSS MiB | p50 ms | p95 ms |
|---:|---|---:|---:|---:|---:|---:|---:|---:|
| 6 | normal | 432,957 → 41,193 | 90.49% | 53.99 → 5.14 | 0.99 → 1.36 | 90.3 → 90.7 | 1.175 → 0.967 | 1.920 → 1.527 |
| 6 | burst | 904,448 → 105,732 | 88.31% | 113.07 → 13.22 | 2.34 → 2.73 | 103.6 → 102.1 | 4.111 → 4.201 | 8.225 → 8.212 |
| 10 | normal | 1,432,993 → 95,068 | 93.37% | 178.76 → 11.86 | 1.56 → 1.17 | 91.2 → 94.1 | 1.086 → 0.928 | 1.650 → 1.442 |
| 10 | burst | 2,929,872 → 224,110 | 92.35% | 366.44 → 28.01 | 5.27 → 3.51 | 110.8 → 110.9 | 7.760 → 5.574 | 17.237 → 12.420 |
| 20 | normal | 8,364,733 → 328,111 | 96.08% | 1043.27 → 40.94 | 2.92 → 2.53 | 103.3 → 104.2 | 1.037 → 0.881 | 1.707 → 1.374 |
| 20 | burst | 16,903,012 → 698,709 | 95.87% | 2111.93 → 87.30 | 7.22 → 6.05 | 118.0 → 114.9 | 17.600 → 13.261 | 36.511 → 31.432 |

All conditions cleared 80%. Normal play cleared 90% at every size. The six-player burst fell short of 90% and six-player CPU increased by 0.37–0.39 percentage points. Small CPU, memory and latency differences on short local runs are noisy. Accepted and rejected command counts matched in all paired runs with zero timeouts or transport errors. The window excludes initial assets, joins, match startup and reconnects. These are local Quick measurements only. Artist and Telephone still use snapshot delivery (unchanged-snapshot suppression was added in the follow-up below) and no hosting capacity is implied.

Run `npm run benchmark -- --label before --out output/benchmarks/sync-before.json` on the baseline and use `--label after --out output/benchmarks/sync-after.json` on the integration. Compare with `npm run benchmark -- --compare output/benchmarks/sync-before.json output/benchmarks/sync-after.json`. The ignored JSON reports contain per-run TCP byte totals.

A separate 10-player, 40-round normal run lasted 80.13 seconds. All 440 commands succeeded. The server wrote 801,108 TCP bytes at 10.00 kB/s, used 0.92% of one CPU core and peaked at 102.1 MiB RSS. Median latency was 0.911 ms and p95 was 1.561 ms. This single extended check does not establish long-session memory stability.

## Snapshot-only no-op suppression results (2026-12-29)

Before testing, the realistic Artist and Telephone measurement driver (`output/review/measure-drawing.ts`, ignored) was run against the accepted Phase 2B baseline `b99d4f0` and again after the follow-up. Each scenario used one anonymous display socket plus 6 or 10 players, three uninstrumented clean child-server runs and one detailed run. Artist used classic 2 passes at 10-second turns with 64 points per turn (160 for the 10-player heavy case). Telephone used the default 60-second draw and 30-second guess timers with 200 points per drawing (400 for the 10-player heavy case). Timers ran compressed; TCP bytes are actual socket `bytesWritten` totals, CPU is child `process.cpuUsage()` divided by the nominal scenario duration, and RSS is peak sampled child RSS. The harness excludes joins and startup from measurement.

| Scenario | TCP bytes before → after | Reduction | Out kB/s | CPU ms before → after (% of one core over nominal) | Peak RSS MiB | No-op state bytes |
|---|---:|---:|---:|---:|---:|---:|
| Artist 6p | 1,698,871 → 1,246,709 | 26.62% | 9.44 → 6.93 | 78 → 94 (0.043% → 0.052%) | 98.1 → 90.5 | 451,604 → 0 |
| Artist 10p | 6,543,921 → 4,372,897 | 33.18% | 25.17 → 16.82 | 250 → 141 (0.096% → 0.054%) | 109.4 → 103.8 | 2,171,277 → 0 |
| Artist 10p heavy | 13,218,708 → 8,666,355 | 34.44% | 50.84 → 33.33 | 437 → 220 (0.168% → 0.085%) | 111.4 → 109.4 | 4,552,070 → 0 |
| Telephone 6p | 3,194,113 → 3,194,663 | ≈0% | 11.83 → 11.83 | 140 → 124 (0.052% → 0.046%) | 104.8 → 104.8 | 0 → 0 |
| Telephone 10p | 18,663,838 → 18,665,148 | ≈0% | 41.48 → 41.48 | 625 → 547 (0.139% → 0.122%) | 126.0 → 123.8 | 0 → 0 |
| Telephone 10p heavy | 29,135,697 → 29,140,151 | ≈0% | 64.75 → 64.76 | 1077 → 813 (0.239% → 0.181%) | 145.5 → 143.6 | 0 → 0 |

Artist unchanged states (30 at 6 players, 90 at 10 players) dropped to zero, removing the vote snapshots that were identical except for `serverTime`. Telephone has no unchanged states in this workload. Each condition accepted the same commands as before (Artist 45, 73 and 133; Telephone 79, 211 and 211) with zero rejected commands, timeouts, transport errors or client resync requests. Mean bytes per recipient dropped for Artist from 242.4 to 178.0 kB, 594.6 to 397.2 kB and 1,201.1 to 787.1 kB. CPU and RSS differences on these short runs are noisy; absolute CPU stayed below 0.3% of one core over the nominal scenario duration and RSS below 146 MiB. These are loopback measurements, not a Render Free capacity guarantee.

## Phase 1 results: room points cache (measured)

Measured 2026-12-29 on Windows with Node 26.13.0, matching the existing stack. **Before** is the server code at `ffe1f05` (pre-cache, same server code as `697629c`); **after** is Phase 1 with the review corrections on `dev`. Both sides used the same harness: [scripts/benchmark.ts](scripts/benchmark.ts) and [scripts/benchmark-server.ts](scripts/benchmark-server.ts). Each run starts a fresh child server process with an in-memory store, then drives simulated Socket.IO clients over loopback WebSocket. The harness does not fetch frontend assets, so RSS is not directly comparable with the historical table.

### Measurement modes

The harness separates performance runs from SQL tracing:

- **Uninstrumented performance (default):** SQL tracing and room-view wrapping are disabled. Only these runs are used for CPU, peak RAM, latency and bandwidth comparisons. Run with `npm run benchmark -- --label before --players 6,10,20 --runs 3 --out output/benchmarks/before.json`, then rerun with a new label and compare with `npm run benchmark -- --compare before.json after.json`.
- **Instrumented SQL audit (`--instrument-sql`):** temporarily wraps `DatabaseSync` and room view calls to count executed SQLite statements. These runs are only for query counts; their CPU, RAM and latency are not performance measurements because the tracing overhead is especially large on the baseline, which executes many point queries. Run with `npm run benchmark -- --instrument-sql --runs 1 --out output/benchmarks/sql-audit.json`.

The comparison command rejects reports from different harness schemas, measurement modes, workload schedules (rounds, submissions, pacing, deadlines) or missing conditions. Current reports use schema version 3, which records command outcomes separately; schema-version-2 reports from before that accounting change must be regenerated. The earlier draft mixed instrumented timing/CPU/RAM figures with separate independent uninstrumented checks; it is superseded by the separated tables below. The performance table is a fresh matched pair of uninstrumented before/after runs; an independent uninstrumented review check also confirmed the high-load speedup.

Command outcomes are tracked separately in run metrics and summaries: `acceptedCommands` (server acknowledged `ok: true`), `rejectedCommands` (server acknowledged `ok: false`, including intentional burst duplicates), `timedOutCommands` (no acknowledgement before the command timeout) and `transportErrors` (socket unavailable/disconnected or emit failed). Only accepted commands contribute latency samples; comparisons include all four counters.

Workload (identical before and after): one Quick room with everyone playing, 10-second deadlines. **Normal** runs 4 rounds; each player submits one answer spread evenly over 2000 ms per round, then the host advances. **Burst** runs 8 rounds paced at 1000 ms; each player sends 10 nearly simultaneous answers with distinct request IDs per round, then the host advances. Player 0 answers correctly and the others answer wrong options so every match has the same deterministic winner. The measured window starts after the start broadcast, excluding joins and setup. Latency is successful command round-trip time (accepted answers and host advances; rejected duplicates, timed-out commands and transport errors excluded). CPU is child `process.cpuUsage()` delta divided by wall time as percent of one core. Peak RAM is peak sampled child RSS (20 ms interval) during the measured window. Bandwidth is server TCP `bytesRead`/`bytesWritten` delta divided by elapsed time (decimal kB/s). Performance uses three fresh runs per condition and shows medians; ranges are preserved in the ignored JSON reports. The SQL audit uses one fresh run per condition; counts are deterministic for this fixed command schedule.

### Uninstrumented performance (median of 3 fresh runs)

| Players | Workload | CPU % | Peak RAM MiB | p50 ms | p95 ms | In kB/s | Out kB/s |
|---:|---|---:|---:|---:|---:|---:|---:|
| 6 | normal | 1.94 → 0.97 | 90.8 → 88.9 | 1.174 → 1.050 | 2.039 → 1.703 | 0.63 → 0.63 | 53.90 → 53.87 |
| 6 | burst | 2.34 → 1.96 | 107.6 → 104.4 | 5.996 → 4.847 | 17.366 → 9.885 | 11.14 → 11.14 | 112.57 → 112.38 |
| 10 | normal | 2.91 → 1.17 | 103.8 → 92.4 | 1.090 → 1.058 | 2.403 → 1.640 | 0.99 → 0.99 | 178.84 → 179.52 |
| 10 | burst | 5.26 → 3.73 | 119.7 → 111.4 | 13.482 → 8.025 | 32.480 → 18.131 | 18.46 → 18.46 | 364.81 → 366.03 |
| 20 | normal | 10.84 → 3.30 | 138.1 → 104.5 | 0.998 → 1.001 | 1.765 → 1.815 | 1.89 → 1.90 | 1036.96 → 1045.17 |
| 20 | burst | 18.94 → 6.64 | 183.8 → 118.7 | 69.734 → 17.620 | 160.890 → 35.078 | 36.75 → 36.75 | 2111.16 → 2111.52 |

### Instrumented SQL audit (one fresh run per condition; counts only)

| Players | Workload | SQL queries | Point SQL reads | Views (both) |
|---:|---|---:|---:|---:|
| 6 | normal | 1069 → 61 | 1008 → 0 | 168 |
| 6 | burst | 2133 → 117 | 2016 → 0 | 336 |
| 10 | normal | 4493 → 93 | 4400 → 0 | 440 |
| 10 | burst | 8981 → 181 | 8800 → 0 | 880 |
| 20 | normal | 33773 → 173 | 33600 → 0 | 1680 |
| 20 | burst | 67541 → 341 | 67200 → 0 | 3360 |

Reading the Phase 1 results:

- Point SQL reads were eliminated from broadcasts (100% fewer; SQLite remains authoritative through the room cache). The remaining SQL is one snapshot save per accepted command, the completion transaction, and one host `history()` SELECT per broadcast cycle.
- Uninstrumented high-load improvements are clear: 20-player burst CPU 18.94% → 6.64%, peak RAM 183.8 → 118.7 MiB, p50 69.734 → 17.620 ms and p95 160.890 → 35.078 ms; 10-player burst p50 13.482 → 8.025 ms and p95 32.480 → 18.131 ms; 20-player normal CPU 10.84% → 3.30% and peak RAM 138.1 → 104.5 MiB.
- **Small-load latency changes are inconclusive.** At 6 players (both workloads), 10-player normal and 20-player normal, p50 run ranges overlap and p95 changes are small relative to run-to-run variance across three runs; treat those latency differences as inconclusive rather than confirmed gains. Likewise some low-load CPU/RAM differences (for example 6-player burst CPU) are small relative to observed variance.
- Inbound and outbound bandwidth are effectively unchanged (within ±1%) because view payloads, full broadcasts, history queries and recipient handling are out of Phase 1 scope.
- The lower RSS is consistent with fewer transient SQLite statement allocations; it is a local observation, not a memory-leak or hosting guarantee.

## Measured workload

Windows, Intel Core i7-11850H, Node 26.13.0, built frontend, loopback, simulated Socket.IO clients outside the measured server processes. Fresh in-memory stores. Each room used an independent process. The app has no native multi-room mode.

Idle ran 6 seconds. Quick used 10-second deadlines but advanced early. Normal ran four rounds in 12 seconds with one submission per active player spread over about two seconds each round. Burst followed for eight rounds in eight seconds. Each player sent ten nearly simultaneous submissions per round with distinct request IDs. Only one answer per person could count. Host advancement was included. One initial stress attempt advanced prematurely. The reported high-load rerun waited for reveal and next-round synchronization.

| Label | Connections and participants |
|---|---|
| 6, 10, 20 | One room, everyone playing |
| 50×1 | 50 sockets, 40 accepted identities, 10 rejected joins still connected, 24 playing |
| 50×2 | Two processes of 25, 48 playing and 2 spectators |
| 50×3 | Three processes of 17, 17 and 16, all playing |
| 50×4 | Four processes of 13, 13, 12 and 12, all playing |
| 50×5 | Five processes of 10, all playing |

## Measured results

Each pair is **normal / burst**. CPU is mean process time as percent of one logical core. RAM is sampled peak RSS in MiB, summed per-process peaks for multiple rooms. Latency in ms covers successful command round trips to acknowledgement, including host advances. It excludes rejected duplicates and is not screen delivery latency. Idle measured 81.09 MiB, 0.00% CPU at sample resolution and zero traffic.

| Load | RSS MiB | CPU % | Median ms | p95 ms |
|---|---:|---:|---:|---:|
| 6 | 104 / 109 | 1.42 / 3.90 | 2.22 / 9.23 | 2.90 / 22.06 |
| 10 | 115 / 122 | 2.87 / 5.86 | 2.04 / 16.46 | 2.50 / 28.20 |
| 20 | 143 / 164 | 10.02 / 21.45 | 1.34 / 74.99 | 2.27 / 179.50 |
| 50×1 | 187 / 247 | 36.94 / 95.63 | 1.69 / 414.73 | 2.30 / 818.37 |
| 50×2 | 308 / 374 | 33.97 / 76.11 | 1.68 / 143.41 | 2.55 / 304.71 |
| 50×3 | 416 / 423 | 25.64 / 45.28 | 1.66 / 49.96 | 2.53 / 115.95 |
| 50×4 | 492 / 514 | 17.05 / 36.09 | 1.46 / 29.13 | 2.62 / 66.33 |
| 50×5 | 581 / 615 | 13.67 / 32.94 | 1.34 / 21.82 | 2.29 / 39.76 |

Server TCP-stream rates in decimal kB/s exclude lower network layers. WS counts both directions of Engine.IO packets over WebSocket, including acknowledgements. Gameplay HTTP was zero in every sample. Join columns are separate one-time measurements of simulated cold loading and joining.

| Load | In kB/s | Out kB/s | WS/s | Join HTTP/s | Join MB |
|---|---:|---:|---:|---:|---:|
| 6 | 0.42 / 11.16 | 36.57 / 113.87 | 19 / 164 | 71 | 3.06 |
| 10 | 0.66 / 18.49 | 121.05 / 370.61 | 44 / 312 | 93 | 5.14 |
| 20 | 1.27 / 36.76 | 705.81 / 2132.72 | 154 / 820 | 113 | 10.56 |
| 50×1 | 1.51 / 44.13 | 2997.08 / 9067.36 | 433 / 1731 | 137 | 28.06 |
| 50×2 | 3.02 / 88.25 | 2420.13 / 7337.14 | 450 / 2212 | 242 | 26.86 |
| 50×3 | 3.20 / 92.09 | 1314.35 / 3987.42 | 330 / 1889 | 301 | 26.14 |
| 50×4 | 3.25 / 92.18 | 839.67 / 2565.15 | 261 / 1681 | 366 | 25.86 |
| 50×5 | 3.31 / 92.33 | 602.81 / 1851.23 | 220 / 1557 | 359 | 25.72 |

Five-room burst included 400 accepted answers and 3,600 rejected duplicates plus 40 advances. Short samples omit much heartbeat activity. The load generator shared the machine. Results exclude phone rendering, Wi-Fi, internet, other games, constrained cloud CPUs and long-session memory behavior.

## Estimates only

30-minute bidirectional MB ≈ join MB + (in kB/s + out kB/s) × 1.8. Rounded projections assume uninterrupted play at those rates. These are not outbound-only billing figures.

| Load | Normal MB | Continuous burst MB |
|---|---:|---:|
| 6 | 70 | 228 |
| 10 | 224 | 705 |
| 20 | 1283 | 3916 |
| 50×1 | 5426 | 16429 |
| 50×2 | 4389 | 13392 |
| 50×3 | 2398 | 7369 |
| 50×4 | 1543 | 4809 |
| 50×5 | 1117 | 3524 |

Earlier combined hypotheses were 70–95% less outbound traffic, 40–80% lower active CPU, 95–99%+ fewer repeated score queries and 60–95% fewer redundant burst updates. These overlap, are unvalidated and are not acceptance criteria. Caching may increase memory. A single process with five rooms was speculated at 140–280 MiB and has never been implemented or measured.

Render Free was considered against historical assumptions of 512 MB, 0.1 CPU and 5 GB monthly outbound. At ten players, normal outgoing traffic projects to about 223 MB per half hour including startup. Assuming 85% less gameplay egress gives roughly 38 MB. Recheck provider terms before any decision. LAN guards, QR links, host setup and session loss on restart would need explicit review.

## Suspected costs and proposed sequence

1. **Measure and cache (completed).** Phase 1 added the reusable harness and cached session points. Each publish still builds a view per socket. Host history reads, roster/topics rebuilding and SQLite snapshot serialization remain.
2. **Target recipients and send small changes (Phase 2A and 2B completed).** Ordinary games use revisioned field updates. Drawing snapshots and growing canvas payloads remain separate, deferred work.
3. **Coalesce non-critical updates.** Try 50–100 ms for progress only. Validate, time, lock and acknowledge immediately. Flush or discard stale batches on transitions. Never delay buzzers, bidding, judge actions, deadlines or cancellations.
4. **Retest before further decisions.** Repeat per change, add real 30-minute runs, drawing, reconnects, latency injection and restricted resources. Multi-room implementation and hosting remain deferred.

## Rebuilding a comparable harness

Use isolated temporary scripts after approval. Never attach to an active party.

1. Build and start separate Node child processes importing `createApp` from [server/index.ts](server/index.ts) with tsx, an in-memory store, disposable host setup and ephemeral loopback ports. Sample RSS every 100 ms, process.cpuUsage deltas, HTTP requests, Engine.IO packet/packetCreate and socket bytesRead/bytesWritten including closed sockets.
2. Fetch root, API info, index JS/CSS, QuizView and WOFF2 assets per client. Join sequentially per room, rooms in parallel. Wait for WebSocket upgrade. Use [tests/platform.test.ts](tests/platform.test.ts) for the client pattern and fresh request IDs, match IDs and current keys. Record join failures separately.
3. Start quick with 30 configured rounds, no judge and up to 24 participants per room. Follow the schedule above. Rotate option by player index modulo four. Measure elapsed time with a monotonic clock. Record successful ack latency and rejected counts separately. Wait for the server phase before advancing.
4. Divide counter differences by actual elapsed time, aggregate server processes only and close all test sockets and servers. Record environment, commit, repetitions and variance. Compare identical workloads before and after changes.
