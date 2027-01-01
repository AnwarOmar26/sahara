# Sahara overnight new-games progress

Baseline: `dev 60ef991`, `production 49ae575`, `main 697629c`, `v0.1.0 d51fb82`.
Do not touch `main`/`v0.1.0`; work only on `dev`, preserve existing games and infrastructure.

## Approved new games — priority order

1. **غمزة (`wink`)** — 4–20; roles, individual/double accusation, hidden killer, timers. — **done** (`354213f`)
2. **مرّقها! (`hotpotato`)** — 3–20; hidden bomb timer, 15 procedural challenge types, lives, server validation. — **done** (`82b2399`)
3. **عَ نفس الموجة (`wave`)** — 4–20; two teams, spectrum pairs (150+). — **done** (`278eef5`)
4. **ضحّكني (`laugh`)** — 3–20; prompts (250+), anonymous answers, head-to-head voting. — **done** (`19bac60`)
5. **المحكمة (`court`)** — 5–20; roles, cases (150+ with 2+ coherent evidence), jury voting. — **done** (`cdf441e`)
6. **الرسالة السرّية (`message`)** — 4–20; two teams, 500+ private keywords, interception game. — **done** (`ff7b464`)
7. **المهمّة السرّية (`mission`)** — 4–20; private missions (200+), timed standalone social activity. — **done** (`e48afd8`)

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

### المهمّة السرّية (`mission`)

- Engine `server/games/mission.ts`: 4–20 players; rounds 1–20 (Lobby default 2), mission duration 10–600s (Lobby default 180, field 30–600); each player privately receives a distinct mission from bank drawn without repeats; completion is self-only `complete` action during `missionPlay` (participant, before deadline, duplicate-safe); all participants completing ends the round early, otherwise timer ends it; `finishRound` awards +1 exactly once per completed mission; reveal exposes all missions/completion status; host-only `next`; multi-round scores accumulate; final highest score wins or host resolves score tie via base tie mechanics; `complete` and `next` actions after phase/state change rejected; host has no view or scoring privilege. Views expose only the viewer's own mission during play (none for display), and only `completed`/`completedCount` counts; missions become public only in `missionReveal`.
- Content: `data/missions.json` **220** unique Arabic social missions (`server/banks.ts` `missionBank`). Validation: ≥200, unique ids/normalized text, Arabic-only characters, length 10–120, no placeholders; 0 errors / 0 warnings. Simulation `22 matches × 10 rounds = 220 draws`: **220 unique, 0 duplicates, 0 immediate repeats, 0 exhaustion**.
- UI `client/games/MissionView.tsx` + CSS + `/art/mission.svg` + lobby settings (rounds, seconds, explanation) + catalog/room validation (including generic seconds range override for 600s mission). Secret mission card with local art/lock, self-complete action with success state, progress bar/count, display waiting screen, mission reveal list with completed/missed badges, ScoreList, tie state; RTL mobile-first.
- Tests: `tests/mission.test.ts` 4/4 passing (private mission views/validation, self-only completion/duplicate/early-all finish/reveal/awards, timeout/mixed reveal/score tie/unique winner, Room secrecy/pause-recovery/stale-duplicate actions/tie decision/final reward). Browser suite extended with 5-phone mission flow (unique private missions, cross-page non-leak, all complete, reveal badges) — 8/8 scenarios passing (also made quiz option clicks robust against option-substring collisions in `browser.spec.ts` and `cloud-browser.spec.ts`, and court evidence count ≥2 assertion).
- Screenshots (ignored `output/overnight/mission/`): play at 360×800, 390×844, 430×932 dark/light; reveal at 390×844 dark/light; desktop `/display` 1440×900 dark/light. Capture reported `errors []`.

## Tests actually performed

- `npm.cmd run check` passed: build + **209/209** server tests.
- `npm.cmd run validate:content` passed 0 errors / 0 warnings.
- `node --import tsx scripts/content-simulation.ts` passed with 0 immediate repeats across all banks (new banks: wave 160/160 unique, laugh 250/250, court 160 draws/155 unique after exhaustion, message 920 draws/916 unique after exhaustion, mission 220/220, hotpotato 15 types 0 immediate).
- `npm.cmd run test:browser` final gate passed **8/8** scenarios (43.3 s).
- `git diff --check` passed.
- All seven capture scripts completed with `errors []`; screenshot directories under ignored `output/overnight/` (wink 11, hotpotato 12, wave 12, laugh 12, court 12, message 12, mission 10 PNGs).

## Known issues / notes

- New games stay original, lightweight and offline; no external APIs or runtime AI.
- Mission completion is trust-based self-report by design (party social activity); server validates timing, identity, phase and exactly-once scoring. Mission bank is subjective/social content, not fact-checked content.
- Production promotion requires explicit `/api/info` `sessionActive:false` gate. Latest live check returned `/health` 200 ok and `/api/info` 200 with `sessionActive:true`; promotion was withheld and `production` remains `49ae575` (`main 697629c`, `v0.1.0 d51fb82` unchanged). Recheck live and fast-forward `production` from the final tested `dev` commit only when `sessionActive:false`.

## Release eligibility

All seven games are release-eligible locally: full gate passed on code commit `e48afd8` (validate 0/0, simulation 0 immediate repeats, 209/209 server tests, 8/8 browser scenarios, git diff --check), docs commit `062c7bc`, per-game commits pushed to `origin/dev`. Production deployment withheld solely by the live active-session gate: `/api/info` still reported `sessionActive:true` when rechecked after the docs commit, so `production` stays at `49ae575`.

## Next action if interrupted

If live `/api/info` shows `sessionActive:false`: create/verify remote access, fast-forward `production` from the final tested `dev` commit, push `origin/production`, verify Render Auto-Deploy assets/health/API, and record live verification. If a live session is active, do not deploy; wait until it is safe.

## Independent review correction pass (2027-01-01)

Five games corrected per Codex review of `5871a3a`; Hot Potato and Secret Message untouched; `قرّبت!` not started; no deploy; `main`/`production`/`v0.1.0` unchanged.

- `9805cbf` shared support: `Room.key()` includes monotonic `interaction`; optional `disconnectPauseReason`/`canResume` hooks used by Room; `Room.complete([])` allows zero-winner completed matches with no rewards; App shows no-winner result copy.
- `27da10f` Wink: deadlines enforced inside all actions; bounded accusation phases (fixed 15s deadline, max 3/game, once per initiator, cancel only before second join, no extension on join); innocents-only accusations with generic killer denial before mutation; success keeps accusers; killer disconnect auto-pauses with generic reason and blocks engine/actions/resume until reconnect including untimed games; stale accusationId/Room key rejection; UI/instructions updated; 7 tests.
- `b812fcc` Wave: discrete 1–10 scale; 4/3/2/1/0 distance scoring; odd balanced teams allowed; optional guess timer (`seconds=0`); disconnected guide auto-replaced by connected teammate / host fallback only when guide absent; deadlines inside actions; UI 1–10 button grid (46px targets); 5 tests.
- `a3d7f49` Laugh: fair bracket builder with bye counts (no repeated byes, bye rewarded +2 like win), reshuffled levels; correct vote +1 and matchup win +2, delayed to reveal for anonymity; configurable `laughVoteSeconds` (5–120 default 20); tie/zero votes sudden-death runoff, zero-vote runoff random with no rewards; disconnected voters abstain and early connected-voter resolution in action+tick; stale matchupId/Room key rejection; UI/instructions updated; 6 tests.
- `7c6ff2b` Court: no judge role (prosecutor/defense/defendant/jury with fair rotation); three separate timed speaking phases with current-speaker early finish and auto-advance; initial evidence + surprise evidence revealed only at defendant phase; aggregate-only jury results (no individual votes/myVote/chips); no juror scoring (role-based only: guilty prosecutor +2; innocent defense +2 defendant +1); disconnected jury early/timeout resolution; UI/instructions updated; 5 tests.
- `e7809b1` Mission: private reveal/hide UI controls; claim action; sequential group review with confirm/challenge votes, no self-confirmation, strict majority of all non-claimants required, accepted-only +1 once, rejected/unclaimed 0; review result auto-advance; mission reveal statuses; no tie phase/host-selected winner — auto top scorers, multiple ties share win, zero accepted completions finish with no winners and zero session points; stale reviewId/Room keys; UI/instructions updated; 5 tests.
- Final verification on code tip `e7809b1`: `npm.cmd run validate:content` 0 errors / 0 warnings; `node --import tsx scripts/content-simulation.ts` passed 0 immediate repeats; `npm.cmd run check` build + **212/212** server tests; `npm.cmd run test:browser` **8/8** scenarios (45.5s); `git diff --check` passed. Docs commit follows on `dev` and is pushed to `origin/dev`. No deployment; production remains `49ae575`.
