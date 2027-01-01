# Sahara overnight new-games progress

Baseline: `dev 60ef991`, `production 49ae575`, `main 697629c`, `v0.1.0 d51fb82`.
Do not touch `main`/`v0.1.0`; work only on `dev`, preserve existing games and infrastructure.

## Approved new games — priority order

1. **غمزة (`wink`)** — 4–20; roles, individual/double accusation, hidden killer, timers. — **done**
2. **مرّقها! (`hotpotato`)** — 3–20; hidden bomb timer, procedural challenges, lives, server validation. — next
3. **عَ نفس الموجة (`wave`)** — 4–20; two teams, spectrum pairs (150+).
4. **ضحّكني (`laugh`)** — 3–20; prompts (250+), anonymous answers, head-to-head voting.
5. **المحكمة (`court`)** — 5–20; roles, cases (150+ with 2+ coherent evidence), jury voting.
6. **الرسالة السرّية (`message`)** — 4–20; two teams, 500+ private keywords, interception game.
7. **المهمّة السرّية (`mission`)** — 4–20; private missions (200+), timed standalone social activity.

## Completed this session

### غمزة (`wink`)

- Engine `server/games/wink.ts`: private killer assignment, role confirmation (30s timeout starts play), victim-reported death, death cooldown not applicable, timer 0/2/3/5 min, `double` (two accusers must name same killer; failed accusation eliminates both, including killer, and killer elimination ends for innocents) and `individual` accusation modes, `accuseAfterFirst` restriction in both modes, 15s accusation deadline cancellation/resolution, last-innocent endgame, reveal-only role/killer disclosure, host-only finish, exactly-once scoring via base finish. Pause/resume uses shared `s.deadline`; recovery keeps roles/killer/eliminated/accusation state.
- UI `client/games/WinkView.tsx` + `client/pocket.css` + `/art/wink.svg` + lobby settings and validation in `server/room.ts` / `shared/catalog.ts`. Arabic RTL states for roles, play, accuse, reveal, spectator/dead players; hidden role reminder; responsive mobile layout; local SVG artwork; art fallback in lobby.
- Tests: `tests/wink.test.ts` 6/6 passing (role privacy, death/endgame, individual accusations and killer self-accusation, double accusations and timeouts, killer joining accusation, timer + Room pause/recovery). `tests/browser.spec.ts` extended with full 5-phone Wink flow (role distribution, restricted accusation, death, double accusation, reveal) — 8/8 browser scenarios passing.
- Screenshots (ignored `output/overnight/wink/`): play at 360×800, 390×844, 430×932 in dark/light, roles-open/reveal at 390×844 dark/light, desktop `/display` 1440×900 dark/light. No runtime page errors or horizontal overflow.

## Status

- Wink committed and pushed to `origin/dev` (hash recorded in git log).
- Remaining: six games plus content banks, validation, simulations, tests, artwork, docs, final release gate and optional deployment.

## Tests actually performed

- `node --import tsx --test tests/wink.test.ts` 6/6.
- `npm.cmd run build` passed; `npm.cmd run test:browser` 8/8 passed.
- Wink capture script completed with `errors []`.
- Full `npm.cmd run validate:content`, full `npm.cmd run check` and final release gate pending/queued.

## Known issues / notes

- Game content must stay original, lightweight and offline; no external APIs or runtime AI.
- New games should follow existing Pocket Party visual system and add their own local SVG artwork.
- Production promotion requires explicit `/api/info` `sessionActive:false` gate.
- No content banks yet for wave/laugh/court/message/mission.

## Release eligibility

Wink is implemented/tested locally; release eligibility requires the full release gate after all work.

## Next action if interrupted

Finish current game's engine/UI/tests/art/screenshots/docs, run checks, commit the game on `dev`, push `dev`, and update this file before starting the next priority.
