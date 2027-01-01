# Sahara overnight new-games progress

Baseline: `dev 60ef991`, `production 49ae575`, `main 697629c`, `v0.1.0 d51fb82`.
Do not touch `main`/`v0.1.0`; work only on `dev`, preserve existing games and infrastructure.

## Approved new games — priority order

1. **غمزة (`wink`)** — 4–20; roles, individual/double accusation, hidden killer, timers. — **done** (`354213f`)
2. **مرّقها! (`hotpotato`)** — 3–20; hidden bomb timer, 15 procedural challenge types, lives, server validation. — **done** (this commit)
3. **عَ نفس الموجة (`wave`)** — 4–20; two teams, spectrum pairs (150+). — **done** (this commit)
4. **ضحّكني (`laugh`)** — 3–20; prompts (250+), anonymous answers, head-to-head voting. — **done** (this commit)
5. **المحكمة (`court`)** — 5–20; roles, cases (150+ with 2+ coherent evidence), jury voting. — **done** (this commit)
6. **الرسالة السرّية (`message`)** — 4–20; two teams, 500+ private keywords, interception game. — **done** (this commit)
7. **المهمّة السرّية (`mission`)** — 4–20; private missions (200+), timed standalone social activity. — next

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

### عَ نفس الموجة (`wave`)

- Engine `server/games/wave.ts`: 4–20 even players split into two alternating teams; even rounds 2–20 (Lobby default 6), guess timer 10–120s (default 30), clue phase 45s; one rotating guide per active team; hidden target center 20–80 drawn per round; 3/2/1 points for distance ≤4/≤10/≤18, else 0; first active-team non-guide guess resolves immediately; timeout with no guess scores 0; host can open guessing if guide is absent; host-only next/overtime/finish; tie triggers overtime (+2 rounds); winning team members get the session point via base finish while team totals are recorded in scores; roles/target center shown only to the guide or on reveal (verified absent from non-guide/display views); pause/recovery preserves round/card/target/team state.
- Content: `data/spectrum-bank.json` 160 original Arabic spectrum pairs (`server/banks.ts` export). `scripts/validate-content.mjs` checks ≥150, unique ids/unordered pairs, Arabic sides, equality, length; `scripts/content-simulation.ts` ran 20 matches × 8 rounds = 160 draws: **160 unique, 0 duplicates, 0 immediate repeats, 0 exhaustion**. Report: 0 errors / 0 warnings.
- UI `client/games/WaveView.tsx` + CSS + `/art/wave.svg` + lobby settings (rounds select, guess seconds, team labels, even-player validation) + catalog/room validation. Team score cards, active/guide badges, LTR spectrum bar with scoring zones and target/guess markers, interactive RTL-aware slider, reveal/legend, tie overtime.
- Tests: `tests/wave.test.ts` 5/5 passing (teams/guide rotation/privacy, guess validation + exact zone scoring, timeouts, finish/tie/overtime/scoring, settings/Room privacy/pause-recovery/stale actions). Browser suite extended with 4-player wave flow (art/settings, guide-only target, clue→guess slider→reveal, participant restore) — **8/8** browser scenarios passing.
- Screenshots (ignored `output/overnight/wave/`): clue-guide at 360×800, 390×844, 430×932 in dark/light; guess + reveal at 390×844 dark/light; desktop `/display` 1440×900 dark/light. Capture reported `errors []`.

### ضحّكني (`laugh`)

- Engine `server/games/laugh.ts`: 3–20 players; rounds 1–20 (Lobby default 3), write time 10–120s (default 40), vote time 20s, matchup result 4.5s auto-advance with host skip; anonymous shuffled answer IDs; duplicate-answer rejection using `norm`; timed write (all submit early starts tournament; 0/1 answers handled); knockout head-to-head bracket with byes, all eligible voters (participants excluding the two answer authors) must vote, timeout resolves, vote ties resolved by random tie-break; host-only next; one point per round champion; final highest score or host-resolved score tie; hidden authors until `laughRoundReveal`. Views leak no answer text to others during writing, no authors during voting/result, and never expose non-current matchup answers.
- Content: `data/laugh-prompts.json` **260** original Arabic funny prompts (`server/banks.ts` `laughBank`). Validation: unique ids/prompts, ≥250, Arabic, clean, length ≤120; 0 errors / 0 warnings. Simulation `25 matches × 10 rounds = 250 draws`: 250 unique, 0 immediate repeats, 0 exhaustion.
- UI `client/games/LaughView.tsx` + CSS + `/art/laugh.svg` + lobby settings (rounds, write seconds, explanation) + catalog/room validation. Write form with anonymous hint, duel cards, result bars with winner/tie copy, champion/answer reveal with authors, score list; RTL mobile-first.
- Tests: `tests/laugh.test.ts` 5/5 passing (validation/privacy/write, 3-player bracket/bye/author exclusion/anonymity/finish, timeouts/zero-one answers/tie-break, 4-player bracket multi-matchup/ties, settings + Room pause-recovery/anonymity/stale votes/final reward). Browser suite extended with 5-phone laugh flow (write, full 5-answer bracket voting, result bars, round reveal with 5 answers, cancel) — 8/8 scenarios passing.
- Screenshots (ignored `output/overnight/laugh/`): write at 360×800, 390×844, 430×932 dark/light; vote + reveal at 390×844 dark/light; desktop `/display` 1440×900 dark/light. Capture reported `errors []`.

### المحكمة (`court`)

- Engine `server/games/court.ts`: 5–20 players; cases draw without repeat per match/session; rotating roles each round — judge, prosecutor, defense, defendant, and jury (remaining players, ≥1); argument phase 10–120s (Lobby default 45), vote phase 25s; judge-only `openVote` (host has no privilege if not judge); jury-only secret vote guilty/innocent with all-voted early resolve and timeout resolve; tie or zero votes → innocent (benefit of doubt); scoring: guilty = prosecutor +2 and guilty jurors +1; innocent = defense +2, defendant +1, innocent jurors +1; host-only next; final highest score or host-resolved score tie; vote choices hidden from all views until `courtVerdict`; roles/case/evidence public; display view sends no votes/verdict during voting.
- Content: `data/court-cases.json` **155** original Arabic cases with **315 evidence lines** (all ≥2 evidence per case, coherent/related to charge, unique ids/titles, no CJK/placeholders). Validation report: 0 errors / 0 warnings. Simulation `20 matches × 8 rounds = 160 draws` from 155: 155 unique, 5 repeats only after pool exhaustion, **0 immediate repeats**, renewal works.
- UI `client/games/CourtView.tsx` + CSS + `/art/court.svg` + lobby settings (rounds, argument seconds, role/verdict explanation) + catalog/room validation. Case/evidence card, role roster, private role hints, judge open-vote + juror secret vote controls, verdict bars/voter chips/awards/ScoreList, tie handling via App; RTL mobile-first.
- Tests: `tests/court.test.ts` 5/5 passing (roles/case/privacy, guilty verdict/rotation, innocent/tie awards, timeouts/score tie/host decide, settings + Room secrecy/pause-recovery/stale/reward). Browser suite extended with 5-phone court flow (judge open vote, single juror secret vote, verdict/awards) — 8/8 scenarios passing.
- Screenshots (ignored `output/overnight/court/`): open at 360×800, 390×844, 430×932 dark/light; vote + verdict at 390×844 dark/light; desktop `/display` 1440×900 dark/light. Capture reported `errors []`.

### الرسالة السرّية (`message`)

- Engine `server/games/message.ts`: 4–20 even players split into two alternating teams; even rounds 2–20 (Lobby default 6), 10–120s per clue/guess phase (default 30); rotating sender per active team; private keyword from bank drawn without repeats; clue limited to ≤2 words/≤40 chars, cannot contain the keyword or be contained by it; every non-sender (active receivers + interceptors) gets one typed guess; first normalized correct guess ends the round — active team decode +2, interceptor steal +3; all-wrong, timeout, or clue timeout → reveal with 0; host-only next/overtime/finish; team tie triggers overtime (+2 rounds); winning team members get the session point via base finish while team totals populate scores; keyword hidden from all non-sender views during clue and guess (sender keeps it; display receives none); guesses hidden until reveal.
- Content: `data/message-keywords.json` **916** unique Arabic single-word/phrase keywords (`server/banks.ts` `messageBank`). Validation checks ≥500, unique ids/normalized words, Arabic-only characters, length/spacing; 0 errors / 0 warnings. Simulation `92 matches × 10 rounds = 920 draws`: 916 unique, 4 repeats only after exhaustion, **0 immediate repeats**, min gap 48.
- UI `client/games/MessageView.tsx` + CSS + `/art/message.svg` + lobby settings (even rounds select, seconds, team labels, parity validation, explanation) + catalog/room validation. Team score cards with sender badge, secret keyword card, ≤2-word clue form, clue/legend card, one-attempt guess form with hidden keyword, reveal keyword/clue/solver/guesses, tie overtime; RTL mobile-first.
- Tests: `tests/message.test.ts` 5/5 passing (private keyword/roles/clue rules, interception +3/active +2/guess privacy, timeouts/all-wrong, alternation/tie/overtime/finish, settings + Room secrecy/pause-recovery/stale/final reward). Browser suite extended with 4-player message flow (sender keyword hidden from others, clue, non-sender guess form, reveal) — 8/8 scenarios passing.
- Screenshots (ignored `output/overnight/message/`): clue-sender at 360×800, 390×844, 430×932 dark/light; guess + reveal at 390×844 dark/light; desktop `/display` 1440×900 dark/light. Capture reported `errors []`.

## Tests actually performed

- `npm.cmd run check` passed: build + **204/204** server tests.
- `npm.cmd run test:browser` passed **8/8** scenarios.
- `npm.cmd run validate:content` passed 0 errors / 0 warnings.
- `git diff --check` passed.
- Wink and Hotpotato capture scripts completed with `errors []`.

## Known issues / notes

- New games must stay original, lightweight and offline; no external APIs or runtime AI.
- Remaining content bank not created yet: mission (200+ missions).
- Production promotion requires explicit `/api/info` `sessionActive:false` gate.

## Release eligibility

Wink, Hotpotato, Wave, Laugh, Court and Message are implemented/tested locally; full release gate pending after remaining game.

## Next action if interrupted

Finish **المهمّة السرّية (`mission`)** engine/UI/tests/art/screenshots/docs, run full release gate, commit on `dev`, push `dev`, update docs/PROGRESS, then evaluate production release gate.
