# Sahara overnight new-games progress

Baseline: `dev 60ef991`, `production 49ae575`, `main 697629c`, `v0.1.0 d51fb82`.
Do not touch `main`/`v0.1.0`; work only on `dev`, preserve existing games and infrastructure.

## Approved new games — priority order

1. **غمزة (`wink`)** — 4–20; roles, individual/double accusation, hidden killer, timers. — **done** (`354213f`)
2. **مرّقها! (`hotpotato`)** — 3–20; hidden bomb timer, 15 procedural challenge types, lives, server validation. — **done** (this commit)
3. **عَ نفس الموجة (`wave`)** — 4–20; two teams, spectrum pairs (150+). — next
4. **ضحّكني (`laugh`)** — 3–20; prompts (250+), anonymous answers, head-to-head voting.
5. **المحكمة (`court`)** — 5–20; roles, cases (150+ with 2+ coherent evidence), jury voting.
6. **الرسالة السرّية (`message`)** — 4–20; two teams, 500+ private keywords, interception game.
7. **المهمّة السرّية (`mission`)** — 4–20; private missions (200+), timed standalone social activity.

## Completed this session

### غمزة (`wink`) — commit `354213f`

- Engine/UI/tests/art/screenshots complete (see earlier checkpoint). 173/173 server tests, 8/8 browser scenarios at commit time; screenshots in ignored `output/overnight/wink/`.

### مرّقها! (`hotpotato`)

- Engine `server/games/hotpotato.ts`: 3–20 players; random starting holder; hidden per-round fuse (calm 30–55s, normal 18–38s, fast 8–18s) using shared `s.deadline` for pause/resume/recovery but omitted from every view during play; 4s hold cooldown; pass only by current holder to another connected alive player; 15 procedural Arabic challenge types (`server/games/hotpotatoChallenges.ts`, >10 variants each); boom state (4.5s auto-advance or host skip) reveals the explosion and life loss; disconnected holder auto-passes after cooldown to next connected alive player (skipped if nobody connected; fuse still explodes); last survivor reveal, host-only finish, winner gets the single session point exactly once.
- View security: fuse deadline never sent while play; `lastBoom`/explosion deadline shown only in boom/reveal; targets only sent to current holder; all actions server-validated; host has no gameplay privilege (only skip boom and final finish).
- UI `client/games/HotPotatoView.tsx` + `client/pocket.css` + `/art/hotpotato.svg` + lobby settings (`hotpotatoLives` 1–5 default 3, `hotpotatoSpeed` calm/normal/fast default normal) + validation in `server/room.ts` / engine + local art card.
- Tests: `tests/hotpotato.test.ts` 6/6 passing (15 challenge types + hidden view, pass validation/targets/cooldown, boom/next-round/host skip, elimination/last-survivor/finish scoring, settings/Room pause-recovery/stale rejection, disconnect auto-pass/skip and stuck-fuse explosion). `tests/browser.spec.ts` extended with 5-phone hotpotato flow (lobby settings/art, hidden timer, holder cooldown enabling, pass); full suite 8/8 browser scenarios.
- `scripts/validate-content.mjs`: validates 15 challenge types, Arabic text, placeholders, length and parameter variation; `validate:content` 0 errors / 0 warnings (new count `hotpotatoChallengeTypes: 15`).
- Screenshots (ignored `output/overnight/hotpotato/`): play at 360×800, 390×844, 430×932 in dark/light; boom + reveal at 390×844 dark/light; desktop `/display` 1440×900 dark/light. Capture reported `errors []`.

## Tests actually performed

- `npm.cmd run check` passed: build + **180/180** server tests.
- `npm.cmd run test:browser` passed **8/8** scenarios.
- `npm.cmd run validate:content` passed 0 errors / 0 warnings.
- `git diff --check` passed.
- Wink and Hotpotato capture scripts completed with `errors []`.

## Known issues / notes

- New games must stay original, lightweight and offline; no external APIs or runtime AI.
- Remaining content banks not created yet: wave (150+ pairs), laugh (250+ prompts), court (150+ cases with 2+ evidence), message (500+ keywords), mission (200+ missions).
- Production promotion requires explicit `/api/info` `sessionActive:false` gate.

## Release eligibility

Wink and Hotpotato are implemented/tested locally; full release gate pending after remaining games.

## Next action if interrupted

Finish current game's engine/UI/tests/art/screenshots/docs, run checks, commit on `dev`, push `dev`, update this file, then continue with **عَ نفس الموجة (`wave`)**.
