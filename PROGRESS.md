# Current handover

## Baseline

- One public baseline commit `697629c` introduced all 11 games, LAN joining, phone hosting and judging, optional display, reconnects, session scoring, local content and automated tests. Earlier development predates Git history.
- `main` is stable at annotated tag `v0.1.0`. `dev` started there and carries this documentation handover. The package metadata version is separate from Git releases.
- Recent gameplay included 2v2 Thirty, dated Career clues, judge replacements and a 50-point wrong-buzz penalty in Career. Fastest Finger questions are judge-only.
- Environment re-verified on `dev`: Node 26.13.0, npm 11.20.0 (`npm.cmd`; `npm.ps1` blocked by PowerShell execution policy), Git 2.56.0, Chrome 159, Playwright 1.65, Python 3.14.5, ripgrep. All 9 project-local skills under `.agents/skills` are exposed by the current harness. GitHub CLI (`gh`) is absent from PATH; not required for local work. Physical phone coverage remains unverified. [TESTING.md](TESTING.md) records an older run.

## Completed: Snapshot no-op suppression and view listener cleanup (2026-12-29)

- Phase 2A and 2B were accepted after independent review. The deployment target is private cloud hosting on Render Free, not LAN-only play. The full Phase 2C drawing delta protocol is deferred.
- `ViewStream` now keeps a detached baseline in snapshot-only mode and uses the same field diff to return only revisioned full snapshots for changed views, suppressing unchanged snapshots such as Artist votes. Copy-on-write reuses unchanged nested values, and a per-broadcast detach cache shares copied values (including large drawing arrays) between recipients without sharing across broadcasts. Artist stroke chunks invalidate recipient baselines so a later undo or other publish cannot be suppressed by stale local strokes. Authorization, display, recovery, reconnect and forced-resync boundaries still send full snapshots.
- `listenForViews` cleanup now clears its retry timer and detaches only its own `state`, `patch` and `disconnect` listeners with `socket.off`, leaving unrelated listeners intact. A repeated resync gap no longer creates duplicate retry intervals.
- Added focused tests in [tests/sync.test.ts](tests/sync.test.ts) and [tests/sync-network.test.ts](tests/sync-network.test.ts): snapshot-only suppression and detached baselines, access/recovery boundaries, listener cleanup, and real-socket Artist stroke/undo/vote/reconnect/pause/cancel behavior.
- Repeated realistic Artist and Telephone measurements on the accepted baseline versus this change: Artist TCP bytes fell 26.62%, 33.18% and 34.44% at 6p, 10p and 10p heavy, with unchanged-state bytes reduced to zero; Telephone bandwidth stayed effectively unchanged because every reveal changes the view. All commands were accepted with zero rejected commands, timeouts, transport errors or resync requests. Details are in [BENCHMARKS.md](BENCHMARKS.md).
- Verification: `npm run check` built the UI and passed 101/101 server/game tests; `npm run test:browser` passed 6/6 scenarios. Raw measurement JSON is left in ignored `output/review/`; only source, tests and docs are tracked.

## Completed: Performance Optimization Phase 1 with review corrections (2026-12-29)

- `Room` caches session points in memory; SQLite stays authoritative. Cache loads committed points on restore, new joins start at 0, completed winners increment only after a successful finish transaction, removal drops the player, and `removeAllUsers` clears it. Cancellation, duplicate winner/already-finished transactions and failed transactions leave the cache and in-memory match state unchanged. `Room.view()` no longer queries `store.points()` for every player on every broadcast.
- Review correction: `resetScores` previously re-read SQLite after the reset transaction committed, so a read failure could leave stale points on screen. After the committed reset, active players' cached points are now set to zero directly (matching the committed baselines) with no post-commit SQL reads; `lastResult`, the saved snapshot and cache stay consistent, and failed resets still roll back unchanged.
- Added reusable benchmark harness: `npm run benchmark` (`scripts/benchmark.ts` + `scripts/benchmark-server.ts`) supports 6/10/20 players, normal and burst workloads, multiple fresh-process runs, JSON reports, extended schedules and `--compare before.json after.json`.
- Review corrections to the harness: default performance runs are **uninstrumented**; SQL tracing moved to a separate `--instrument-sql` audit mode so tracing overhead cannot bias CPU/RAM/latency comparisons. The metrics response timeout now starts only after gameplay finishes (verified with a 16-round, 32.1-second workload). Comparisons reject mismatched report schemas, instrumentation modes, workload schedules (rounds, spread/pacing, burst submissions, deadlines) and missing/extra conditions.
- Fresh measurements are separated in [BENCHMARKS.md](BENCHMARKS.md): uninstrumented performance (3 runs/condition, medians) and an instrumented SQL audit (1 run/condition). Point SQL reads dropped 100% (e.g. 20p burst 67200 → 0; total SQL 67541 → 341). Uninstrumented 20p burst: CPU 18.94% → 6.64%, peak RAM 183.8 → 118.7 MiB, p50 69.734 → 17.620 ms, p95 160.890 → 35.078 ms. 10p burst: CPU 5.26% → 3.73%, RAM 119.7 → 111.4 MiB, p50 13.482 → 8.025 ms, p95 32.480 → 18.131 ms. 20p normal: CPU 10.84% → 3.30%, RAM 138.1 → 104.5 MiB; latency effectively unchanged. Bandwidth stayed within ±1% because payloads and full broadcasts are unchanged. Small-load latency changes are inconclusive.
- Added regression coverage in [tests/points-cache.test.ts](tests/points-cache.test.ts) and [tests/benchmark.test.ts](tests/benchmark.test.ts): post-commit reset consistency, duplicate-winner and already-finished transaction rollback, repeated wins/reset/subsequent win/file-backed restore, removing a previous winner and rejoining with a fresh identity, extended benchmark timeout behavior, and incompatible benchmark comparisons.
- Verification: `npm run check` built the UI and passed 72/72 server/game tests; `npm run test:browser` passed 6/6 scenarios; the 16-round extended benchmark completed in 32.1s; before/after performance and SQL-audit reports compared successfully with the new compatibility checks. Raw benchmark JSON is left in ignored `output/benchmarks/`; only harness code and docs are tracked.

## Completed: Rollback consistency and benchmark outcome accounting (2026-12-29)

- `Room.finalize()` restores the game and context from the committed snapshot after a failed reward transaction. The follow-up below covers failed reads and timer exceptions.
- Regression tests in [tests/platform.test.ts](tests/platform.test.ts) reproduced the original defect before the fix: a failed Taboo final-turn reward insertion left in-memory phase `between`, assigned scores and `deadline: null` while SQLite still held the running turn. Tests now verify Taboo restores the committed turn, card privacy, used history and persists nothing until the retry succeeds; a Telephone final-scoring failure verifies score rollback and successful retry across another game.
- Benchmark command accounting in [scripts/benchmark.ts](scripts/benchmark.ts): `sendCommand`/`emitAck` now distinguish accepted, server-rejected, timed-out and transport-error commands (offline socket, disconnect while awaiting acknowledgement, or emit failure). Burst tallying counts each outcome separately instead of treating timeouts as rejections; only accepted commands feed latency samples. Reports use schema version 3 and add `timedOutCommands` and `transportErrors` to run metrics, medians/min/max, console summaries and comparisons. Schema-2 reports are rejected by `--compare`.
- Added benchmark tests for outcome classification, tallying mixed outcomes, a real 2-player burst run (`3 accepted, 4 rejected, 0 timed out, 0 transport errors`), comparison output of all four counters, and schema-2 rejection.
- Verification: `npm run check` built the UI and passed 76/76 server/game tests; `npm run test:browser` passed 6/6 scenarios; a CLI smoke benchmark and self-comparison succeeded with schema 3 outcome tables; comparing schema-2 Phase 1 reports was rejected as expected.

## Completed: Gameplay recovery safeguards (2026-12-29)

- Reproduced both failures on `1d2a955`. The real server interval let a Taboo reward exception escape, and a simultaneous snapshot read failure left mutated gameplay active.
- The interval now catches failures and stops automatic retries. Failed snapshot recovery discards the live engine and blocks gameplay, new identities and snapshot writes. Existing players can reconnect. Views omit game data and history. The host can restore a matching, running SQLite snapshot outside a transaction and then explicitly resume. No per-action cloning or benchmark changes.
- Verification: `npm run check` built the UI and passed 79/79 tests. `npm run test:browser` passed 6/6. A separate two-client Chromium check exercised the host-only recovery screen, resume and exactly-once team scoring. [Recovery tests](tests/recovery.test.ts) cover the real interval, failed reads, privacy, reconnect, cancellation, transaction state and remaining time.
- Limitation: recovery stays blocked if SQLite cannot provide a consistent running match. Normal launches use an in-memory database. Restarting loses that session. See [LOCAL-PLAY.md](LOCAL-PLAY.md).

## Completed: Phase 2A and 2B synchronization (2026-12-29)

- Phase 2A (`ea2916b`) introduced the [field protocol](shared/sync.ts) and round-trip tests across all eleven games. Phase 2B integrated personalized revisions, unchanged-view suppression, explicit field removal, complete snapshots at access boundaries and rate-limited client refresh. A transport gap clears the client view and blocks commands until a fresh state arrives. Gameplay recovery remains independent.
- Artist and Telephone retain full snapshots. Live Artist chunks now use server-normalized coordinates, reach only authorized viewers and still echo to the sender. Undo sends authoritative snapshots. Clients without protocol support continue receiving full states.
- Corrected the ignored Quick analyzer to detach previous wire values before comparison. [Actual TCP measurements](BENCHMARKS.md) across 36 fresh runs showed 90.49%, 93.37% and 96.08% fewer normal Quick bytes at 6, 10 and 20 players. Burst reductions were 88.31%, 92.35% and 95.87%. Six-player CPU rose slightly. All command counts matched with no timeouts or transport errors.
- Verification: `npm run check` built the UI and passed 97/97 tests. `npm run test:browser` passed 6/6 scenarios. A separate phone-sized Chromium check dropped a real patch, confirmed one full refresh and verified canvas rendering and undo. The benchmark comparison passed. Resource limits, physical phones, whole-session egress and drawing-heavy bandwidth remain unverified.

## Next task

**Stop for review of snapshot no-op suppression and view listener cleanup.** No Phase 2C array or drawing protocol, batching, compression, hosting or UI redesign is approved. Follow-up phases in [BENCHMARKS.md](BENCHMARKS.md) remain proposals.

## Open work and decisions

- Preserve private single-room play. The deployment target is private cloud hosting on Render Free, not LAN-only gameplay; implementation and deployment remain separate, unapproved work. Snapshot persistence, personalized view construction, host history queries and drawing payloads remain possible future work.
- Review question accuracy, ambiguous wording and difficulty. Verify quiz score visibility and drawing recipient boundaries before expanding access.
- Future interests include a UI redesign, new games, selected removals and eventual public release of the playable service. No target games or designs selected. The source repository is public.
- Multiple rooms deferred. Zero recurring cost is a priority. No hosting implementation, deployment or public access changes authorized.

Replace this status after meaningful work. Record what changed, checks and failures, remaining risks and the next approved step.
