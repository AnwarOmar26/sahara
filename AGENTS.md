# Sahara agent guide

Sahara is a mobile-first Lebanese Arabic party game collection for one trusted LAN room. Keep the React, TypeScript, Node.js, Socket.IO and SQLite stack.

## Working rules

- Read [PROGRESS.md](PROGRESS.md) for current scope. Load other docs only as needed.
- Check `git status -sb` before editing. Preserve user changes. All development and fixes go on `dev`. Permanently preserve `main` and `v0.1.0` as the original LAN game.
- Reserve `production` for stable online releases and Render Auto-Deploy. Create it only from an approved `dev` revision when deployment is explicitly authorized. Never use `main` or `dev` for Auto-Deploy.
- Commit scoped changes. Push, merge, tag or deploy only when requested. Never publish secrets, real session data, machine-specific paths or unreviewed screenshots.
- Keep runtime offline, dependencies open source, UI Arabic and RTL, and controls usable from phones. Preserve existing rules and original banks unless the user requests changes.
- Validate actions, identity, permissions, timing and scoring on the server. Send only authorized views. Preserve reconnects and atomic, exactly-once session rewards. Cancellation awards zero.
- Avoid unrelated refactors. No hosting, multiple rooms or performance work without scope approval.

## Commands

From the repository root with Node 24+ and npm (use npm.cmd if PowerShell blocks npm).

- `npm ci` installs locked dependencies on a fresh checkout.
- `npm run build` checks types and builds the UI. `npm start` serves it on the LAN.
- `npm run check` builds and runs server tests. Run `npm run test:browser` after a fresh build for UI and synchronization changes.
- `npm run validate:content` validates all banks plus the Qarrabet lexicon/calibration probes.
- `npm run benchmark:qarrabet` runs 6/10/20-player quick scenarios and a real five-minute match (about six minutes total).
- Starting the normal server creates a fresh session. Never restart an active party without warning.

## Read on demand

- [SETUP.md](SETUP.md) for tool inventory, installation, browser tests and agent migration.
- [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) for architecture, file ownership, rules and extension points.
- [CLOUD.md](CLOUD.md) for cloud configuration, session lifecycle and release workflow.
- [BENCHMARKS.md](BENCHMARKS.md) for historical measurements, limitations and proposed experiments.
- [LOCAL-PLAY.md](LOCAL-PLAY.md) for LAN troubleshooting and content imports. [CAREER.md](CAREER.md) for football data and modes.
- [DESIGN.md](DESIGN.md) for visuals, [SECURITY.md](SECURITY.md) for trust boundaries, [TESTING.md](TESTING.md) for early verification notes. [docs/QARRABET.md](docs/QARRABET.md) covers قرّبت! rules, calibrated scoring, data attribution and integration.

After meaningful tasks, refresh PROGRESS with outcomes, tests actually run, remaining issues and next action. Replace stale status. Update the relevant reference when behavior, commands or decisions change. Keep this guide short and documentation in English. Separate measurements, estimates and proposals.
