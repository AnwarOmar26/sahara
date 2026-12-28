# Local performance baseline

Historical measurements from the pre-optimization session. The temporary harness was removed. No raw trace, exact benchmark commit or controlled repeatability study is available. These numbers are not a new run or a hosting capacity guarantee.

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

1. **Measure and cache.** Each publish builds a view per socket and queries SQLite points for every registered player per view. Ten players can cause 100 point reads per broadcast. Count reads first. Cache committed scores, then consider roster, topics and host history. Investigate synchronous snapshot serialization on each accepted action, including strokes. Preserve atomic finish/reset and file-backed recovery.
2. **Target recipients and send small changes.** Avoid repeating unchanged room data. Start with Quick progress. Preserve private views and full snapshots on join, recovery and major transitions. Detect revision gaps and clear revoked data. Check stroke visibility, growing canvas payloads and React rerenders.
3. **Coalesce non-critical updates.** Try 50–100 ms for progress only. Validate, time, lock and acknowledge immediately. Flush or discard stale batches on transitions. Never delay buzzers, bidding, judge actions, deadlines or cancellations.
4. **Retest before further decisions.** Repeat per change, add real 30-minute runs, drawing, reconnects, latency injection and restricted resources. Multi-room implementation and hosting remain deferred.

## Rebuilding a comparable harness

Use isolated temporary scripts after approval. Never attach to an active party.

1. Build and start separate Node child processes importing `createApp` from [server/index.ts](server/index.ts) with tsx, an in-memory store, disposable host setup and ephemeral loopback ports. Sample RSS every 100 ms, process.cpuUsage deltas, HTTP requests, Engine.IO packet/packetCreate and socket bytesRead/bytesWritten including closed sockets.
2. Fetch root, API info, index JS/CSS, QuizView and WOFF2 assets per client. Join sequentially per room, rooms in parallel. Wait for WebSocket upgrade. Use [tests/platform.test.ts](tests/platform.test.ts) for the client pattern and fresh request IDs, match IDs and current keys. Record join failures separately.
3. Start quick with 30 configured rounds, no judge and up to 24 participants per room. Follow the schedule above. Rotate option by player index modulo four. Measure elapsed time with a monotonic clock. Record successful ack latency and rejected counts separately. Wait for the server phase before advancing.
4. Divide counter differences by actual elapsed time, aggregate server processes only and close all test sockets and servers. Record environment, commit, repetitions and variance. Compare identical workloads before and after changes.
