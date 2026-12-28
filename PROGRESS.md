# Current handover

## Baseline

- One public baseline commit `697629c` introduced all 11 games, LAN joining, phone hosting and judging, optional display, reconnects, session scoring, local content and automated tests. Earlier development predates Git history.
- `main` is stable at annotated tag `v0.1.0`. `dev` started there and carries this documentation handover. The package metadata version is separate from Git releases.
- Recent gameplay included 2v2 Thirty, dated Career clues, judge replacements and a 50-point wrong-buzz penalty in Career. Fastest Finger questions are judge-only.
- Environment re-verified on `dev` at `1c358f7`: Node 26.13.0, npm 11.20.0 (`npm.cmd`; `npm.ps1` blocked by PowerShell execution policy), Git 2.56.0, Chrome 159, Playwright 1.65, Python 3.14.5, ripgrep. `npm run check` built the UI and passed 60/60 server/game tests; `npm run test:browser` passed 6/6 scenarios. GitHub CLI (`gh`) is absent from PATH; not required for local work. Physical phone coverage remains unverified. [TESTING.md](TESTING.md) records an older run.

## Next task

**Await approval before Phase 1.** The first proposed code task is to count leaderboard reads during a 10-player Quick match, then cache session points in the room. Keep SQLite commits authoritative. Test finish, cancellation, duplicate completion, reset, removal, reconnect and optional restore. Compare identical workloads before and after. No optimization code has landed. Implementation and testing plan proposed; waiting for approval.

## Open work and decisions

- Preserve private, offline single-room play. Investigate repeated SQL, full broadcasts and snapshots in [BENCHMARKS.md](BENCHMARKS.md). Subsequent phases are proposals, not approved implementation.
- Review question accuracy, ambiguous wording and difficulty. Verify quiz score visibility and drawing recipient boundaries before expanding access.
- Future interests include a UI redesign, new games, selected removals and eventual public release of the playable service. No target games or designs selected. The source repository is public.
- Multiple rooms deferred. Zero recurring cost is a priority. Render Free is one candidate. No hosting decision, deployment or public access changes authorized.

Replace this status after meaningful work. Record what changed, checks and failures, remaining risks and the next approved step.
