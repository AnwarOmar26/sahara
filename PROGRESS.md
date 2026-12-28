# Current handover

## Baseline

- One public baseline commit `697629c` introduced all 11 games, LAN joining, phone hosting and judging, optional display, reconnects, session scoring, local content and automated tests. Earlier development predates Git history.
- `main` is stable at annotated tag `v0.1.0`. `dev` started there and carries this documentation handover. The package metadata version is separate from Git releases.
- Recent gameplay included 2v2 Thirty, dated Career clues, judge replacements and a 50-point wrong-buzz penalty in Career. Fastest Finger questions are judge-only.
- Last reported pre-handover run passed 60 server/game tests and 6 Playwright scenarios. [TESTING.md](TESTING.md) records an older run. Handover checks cover documentation, paths, repository state and tool inventory only. Physical phone coverage remains unverified.

## Next task

**Await approval before Phase 1.** The first proposed code task is to count leaderboard reads during a 10-player Quick match, then cache session points in the room. Keep SQLite commits authoritative. Test finish, cancellation, duplicate completion, reset, removal, reconnect and optional restore. Compare identical workloads before and after. No optimization code has landed.

## Open work and decisions

- Preserve private, offline single-room play. Investigate repeated SQL, full broadcasts and snapshots in [BENCHMARKS.md](BENCHMARKS.md). Subsequent phases are proposals, not approved implementation.
- Review question accuracy, ambiguous wording and difficulty. Verify quiz score visibility and drawing recipient boundaries before expanding access.
- Future interests include a UI redesign, new games, selected removals and eventual public release of the playable service. No target games or designs selected. The source repository is public.
- Multiple rooms deferred. Zero recurring cost is a priority. Render Free is one candidate. No hosting decision, deployment or public access changes authorized.

Replace this status after meaningful work. Record what changed, checks and failures, remaining risks and the next approved step.
