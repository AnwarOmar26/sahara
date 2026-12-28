# Local performance baseline

The sections below "Measured workload" through "Estimates only" are historical measurements from the pre-optimization session. No raw trace or exact benchmark commit is available for them. They are not a hosting capacity guarantee. The Phase 1 section is a newer controlled measurement.

## Phase 1 results: room points cache (measured)

Measured 2026-12-29 on Windows with Node 26.13.0, matching the existing stack. The reusable harness is [scripts/benchmark.ts](scripts/benchmark.ts) with [scripts/benchmark-server.ts](scripts/benchmark-server.ts); run `npm run benchmark -- --label before --players 6,10,20 --runs 3 --out output/benchmarks/before.json`, then rerun with a new label and compare with `npm run benchmark -- --compare before.json after.json`. Each run starts a fresh child server process with an in-memory store, then drives simulated Socket.IO clients over loopback WebSocket. The harness does not fetch frontend assets, so RSS is not directly comparable with the historical table.

Workload (identical before and after): one Quick room with everyone playing, 10-second deadlines. **Normal** runs 4 rounds; each player submits one answer spread evenly over 2000 ms per round, then the host advances. **Burst** runs 8 rounds paced at 1000 ms; each player sends 10 nearly simultaneous answers with distinct request IDs per round, then the host advances. Player 0 answers correctly and the others answer wrong options so every match has the same deterministic winner. The measured window starts after the start broadcast, excluding joins and setup. Latency is successful command round-trip time (answers and host advances; rejected duplicates excluded). CPU is child `process.cpuUsage()` delta divided by wall time as percent of one core. Peak RAM is peak sampled child RSS (20 ms interval) during the measured window. SQL counts are executed SQLite statements, including the point SELECT (`FROM rewards WHERE player_id`) counted separately. Bandwidth is server TCP `bytesRead`/`bytesWritten` delta divided by elapsed time (decimal kB/s). Three fresh runs per condition; medians shown.

| Players | Workload | CPU % | Peak RAM MiB | SQL queries | Point reads | p50 ms | p95 ms | In kB/s | Out kB/s |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 6 | normal | 2.52 → 0.77 | 94.3 → 88.5 | 1069 → 61 | 1008 → 0 | 1.714 → 1.693 | 3.187 → 2.478 | 0.62 → 0.63 | 53.61 → 53.49 |
| 6 | burst | 2.92 → 2.32 | 112.3 → 104.9 | 2133 → 117 | 2016 → 0 | 7.306 → 7.552 | 16.456 → 18.628 | 11.10 → 11.10 | 112.23 → 111.89 |
| 10 | normal | 3.30 → 0.58 | 120.4 → 91.6 | 4493 → 93 | 4400 → 0 | 1.435 → 2.013 | 2.800 → 2.995 | 0.99 → 0.99 | 178.11 → 177.32 |
| 10 | burst | 4.87 → 3.51 | 133.1 → 110.0 | 8981 → 181 | 8800 → 0 | 18.194 → 11.558 | 39.365 → 25.270 | 18.35 → 18.36 | 363.52 → 364.79 |
| 20 | normal | 11.96 → 2.13 | 141.4 → 104.8 | 33773 → 173 | 33600 → 0 | 1.930 → 1.765 | 4.175 → 2.414 | 1.88 → 1.89 | 1032.74 → 1038.70 |
| 20 | burst | 19.06 → 5.22 | 211.8 → 117.2 | 67541 → 341 | 67200 → 0 | 72.001 → 20.616 | 170.237 → 38.050 | 36.54 → 36.61 | 2097.60 → 2100.67 |

Reading the Phase 1 results:

- Point SQL reads were eliminated from broadcasts (100% fewer; SQLite remains authoritative through the room cache). SQL counts were identical across all three runs per condition because the command schedule is fixed; the remaining SQL is one snapshot save per accepted command, the completion transaction, and one host `history()` SELECT per broadcast cycle.
- Outbound and inbound bandwidth are effectively unchanged (within ±1%) because view payloads, broadcasts, history queries and recipient handling are out of Phase 1 scope.
- CPU, peak RAM and high-load latency improved most at 10–20 players. All 20-player burst medians improved (CPU about 73% lower, p95 about 78% lower). Small-condition latency changes (for example 6-player burst and 10-player normal) are within observed run-to-run variation; ranges are preserved in the JSON reports.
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

1. **Measure and cache (points cache landed).** Phase 1 added the reusable harness and cached session points in `Room`; see the Phase 1 results above for before/after measurements. Each publish still builds a view per socket and serializes full snapshots; one host `history()` SELECT per broadcast and roster/topics rebuilding remain. Investigate synchronous snapshot serialization on each accepted action, including strokes. Preserve atomic finish/reset and file-backed recovery.
2. **Target recipients and send small changes.** Avoid repeating unchanged room data. Start with Quick progress. Preserve private views and full snapshots on join, recovery and major transitions. Detect revision gaps and clear revoked data. Check stroke visibility, growing canvas payloads and React rerenders.
3. **Coalesce non-critical updates.** Try 50–100 ms for progress only. Validate, time, lock and acknowledge immediately. Flush or discard stale batches on transitions. Never delay buzzers, bidding, judge actions, deadlines or cancellations.
4. **Retest before further decisions.** Repeat per change, add real 30-minute runs, drawing, reconnects, latency injection and restricted resources. Multi-room implementation and hosting remain deferred.

## Rebuilding a comparable harness

Use isolated temporary scripts after approval. Never attach to an active party.

1. Build and start separate Node child processes importing `createApp` from [server/index.ts](server/index.ts) with tsx, an in-memory store, disposable host setup and ephemeral loopback ports. Sample RSS every 100 ms, process.cpuUsage deltas, HTTP requests, Engine.IO packet/packetCreate and socket bytesRead/bytesWritten including closed sockets.
2. Fetch root, API info, index JS/CSS, QuizView and WOFF2 assets per client. Join sequentially per room, rooms in parallel. Wait for WebSocket upgrade. Use [tests/platform.test.ts](tests/platform.test.ts) for the client pattern and fresh request IDs, match IDs and current keys. Record join failures separately.
3. Start quick with 30 configured rounds, no judge and up to 24 participants per room. Follow the schedule above. Rotate option by player index modulo four. Measure elapsed time with a monotonic clock. Record successful ack latency and rejected counts separately. Wait for the server phase before advancing.
4. Divide counter differences by actual elapsed time, aggregate server processes only and close all test sockets and servers. Record environment, commit, repetitions and variance. Compare identical workloads before and after changes.
