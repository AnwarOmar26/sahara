# Current handover

## Baseline

- One public baseline commit `697629c` introduced all 11 games, LAN joining, phone hosting and judging, optional display, reconnects, session scoring, local content and automated tests. Earlier development predates Git history.
- `main` is stable at annotated tag `v0.1.0`. `dev` started there and carries this documentation handover. The package metadata version is separate from Git releases.
- Recent gameplay included 2v2 Thirty, dated Career clues, judge replacements and a 50-point wrong-buzz penalty in Career. Fastest Finger questions are judge-only.
- Environment re-verified on `dev`: Node 26.13.0, npm 11.20.0 (`npm.cmd`; `npm.ps1` blocked by PowerShell execution policy), Git 2.56.0, Chrome 159, Playwright 1.65, Python 3.14.5, ripgrep. All 9 project-local skills under `.agents/skills` are exposed by the current harness. GitHub CLI (`gh`) is absent from PATH; not required for local work. Physical phone coverage remains unverified. [TESTING.md](TESTING.md) records an older run.

## Completed: Performance Optimization Phase 1 (2026-12-29)

- `Room` now caches session points in memory. SQLite stays authoritative: the cache loads committed points on restore, new joins start at 0, completed winners increment only after a successful finish transaction, `resetScores` refreshes from SQLite, removal drops the player, `removeAllUsers` clears it, and cancellation, duplicate completion or failed transactions leave the cache unchanged. `Room.view()` no longer queries `store.points()` for every player on every broadcast.
- Added reusable benchmark harness: `npm run benchmark` (`scripts/benchmark.ts` + `scripts/benchmark-server.ts`) supports 6/10/20 players, normal and burst workloads, multiple fresh-process runs, JSON reports and `--compare before.json after.json`. TypeScript checks the harness files.
- Measured before/after with identical workloads (3 runs per condition, medians; full table and ranges in [BENCHMARKS.md](BENCHMARKS.md)): point SQL reads dropped 100%. 10p normal: 4493 → 93 SQL queries, CPU 3.30% → 0.58%, RAM 120.4 → 91.6 MiB. 10p burst: 8981 → 181 queries, CPU 4.87% → 3.51%, RAM 133.1 → 110.0 MiB, p50 18.194 → 11.558 ms, p95 39.365 → 25.270 ms. 20p burst: 67541 → 341 queries, CPU 19.06% → 5.22%, RAM 211.8 → 117.2 MiB, p50 72.001 → 20.616 ms, p95 170.237 → 38.050 ms. Bandwidth stayed within ±1% because payloads and full broadcasts are unchanged; small-load latency differences are mostly run noise.
- Added [tests/points-cache.test.ts](tests/points-cache.test.ts): 10-player Quick broadcasts use cached points only; finish/duplicate/cancel/rollback consistency; reset/removal/reconnect/failed-reset consistency; file-backed restore and reconnect read committed points once.
- Verification after Phase 1: `npm run check` built the UI and passed 64/64 server/game tests; `npm run test:browser` passed 6/6 scenarios. Raw benchmark JSON is left in ignored `output/benchmarks/`; only harness code and docs are tracked.

## Next task

**Await approval before any further optimization.** Phase 1 points caching is complete. Remaining hot paths are full snapshots per accepted command, per-socket full views, roster/topics rebuild, one host `history()` SQL SELECT per broadcast cycle, and stroke/canvas payloads. Follow-up phases in [BENCHMARKS.md](BENCHMARKS.md) are proposals only; request scope approval before implementing them.

## Open work and decisions

- Preserve private, offline single-room play. Investigate full broadcasts, snapshots and stroke payloads in [BENCHMARKS.md](BENCHMARKS.md) only after approval.
- Review question accuracy, ambiguous wording and difficulty. Verify quiz score visibility and drawing recipient boundaries before expanding access.
- Future interests include a UI redesign, new games, selected removals and eventual public release of the playable service. No target games or designs selected. The source repository is public.
- Multiple rooms deferred. Zero recurring cost is a priority. Render Free is one candidate. No hosting decision, deployment or public access changes authorized.

Replace this status after meaningful work. Record what changed, checks and failures, remaining risks and the next approved step.
