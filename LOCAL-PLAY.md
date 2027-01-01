# سهرة — local multiplayer party games

A persistent Lebanese Arabic party room for phones on the same Wi-Fi. The Windows laptop runs Node.js; it does not need to participate. React, the question banks, fonts, QR generator, sounds and Socket.IO are all served locally on port **5050** by default. LAN runtime does not contact external services. Phase 3B also supports authenticated private cloud sessions with invitations, while remaining separate from this offline LAN flow; see [CLOUD.md](CLOUD.md). Nothing is deployed by the local development setup.

## Start on Windows

1. Install **Node.js 24 LTS or newer**. Node's bundled SQLite is used; no separate database installation is needed. Development and verification used Node 26.13.0.
2. Double-click **`setup.bat`** once. It installs the locked open-source dependencies and builds the frontend. Internet is needed for this step only.
3. Double-click **`start.bat`**. Leave its terminal open. Stop with **Ctrl+C**. `start.ps1` is an alternative when your PowerShell execution policy permits scripts. No policy change is needed for the batch launcher.
4. Read the actual `http://192.168.…:5050` address printed in the terminal. Connect every phone to the **same Wi-Fi** and open that address in a browser. Do not use `localhost` on a phone.
5. On the host's phone, enter a name, expand **أنا مضيف السهرة**, and enter the generated code from **`runtime/host-code.txt`** on the laptop. The code protects the initial host claim; ordinary players do not need it.
6. Open **جيب باقي الرفقة** to show the locally generated QR code. Friends scan it using their phone cameras. Once joined, players keep their identities and session points across games.
7. Choose a game, participants and (when required) a separate judge. Adjust settings and press **بلّش اللعبة**. Hosts and judges operate from phones.

The server binds to `0.0.0.0`; request and Socket.IO guards accept loopback and private IPv4 LAN addresses and validate Host/Origin. It does not contact external services at runtime. When there are multiple network adapters, `/api/info` lists all detected private addresses, preferring Wi-Fi. The QR and startup link prefer Wi-Fi even when the laptop opened a secondary adapter address.

Optional display: open **`http://<laptop-IP>:5050/display`** on a TV/browser/projector. It is read-only and does not consume a player identity. The host can switch it off and on. Fullscreen is available through the topbar icon. Private roles, words, unrevealed truths and judge panels are excluded from the server's display projection.

## If a match stops for recovery

Keep the server running. A normal restart starts a fresh party and loses the in-memory session. Existing players can reconnect from the same browser while gameplay and new joins are blocked.

On the host phone, tap **استرجع اللعبة** to reload the last saved turn. If recovery fails, leave the game stopped and check the laptop and storage before trying again. Once the saved game appears, check the turn and tap **كمّل اللعبة**. An expired turn can advance immediately. A failed finish awards no points.

## The games


| Game | Implemented flow |
|---|---|
| مين اللاعب؟ | Guess a footballer from selected club milestones. Type an Arabic or English name, buzz for a judge or wager virtual coins. Supports individuals or two teams. See [career game rules](CAREER.md). |
| حطّ مصرياتك | 3-12 players, 1000 virtual coins each. Closest estimates earn 100 each. Bet up to 500 on any anonymous estimate for even odds or pass. Fewer than two distinct guesses skips betting. Highest balance wins. |
| أسرع إصبع | Only the judge receives the question and reads it aloud. The first buzz received by the server locks the turn. The judge validates verbal answers. Incorrect players cannot rebuzz that question. +100 internal points per correct answer. Everyone sees the correct answer at reveal. |
| ارسم الكارثة | One simultaneous private chain per player; timed alternating drawing/guessing; missing turns become placeholders; step-by-step public reveal. The group/host explicitly selects the best-chain winners. |
| الجواب الكذّاب | Private fake answers; shuffled anonymous choices; coauthored duplicate lies; no voting for one's own answer; +100 for truth and +50 per voter fooled for each coauthor. |
| ممنوع تقولها | The speaker and opposing monitors see the card. Only the speaker’s teammates guess. Correct +1, skip 0, violation −1. Teams alternate turns and ties add two turns. |
| المزيف | Private word/fake role, randomized drawing order, consistent colors, live compact strokes, two passes by default, 10-second turns, classic mode (default) ends the turn on finger lift or timeout with one continuous stroke and no undo, free mode allows multiple strokes with undo and manual early completion, secret votes, tied-candidate revote, 15-second fake guess and stroke highlighting. |
| برا السالفة | All 10 source categories and 671 words; configurable spies; one elimination ballot per spy; only remaining players vote; mandatory revote on ties; every spy gets four final choices; original caught/survived/guessed scoring. |
| مافيا | Source roles and validated setup; introduction-only first night; judge-controlled public voting; one-use triple mayor vote; doctor save; one vigilante shot; private killer succession; elimination reveals; original faction victory and repeat/skip ties. |
| تحدّي الثلاثين | Complete source banks and difficulty/category selection; four original rounds; five-second knowledge turns; open/closed auctions; server buzzers, steals, compensation careers and golden tiebreaker; private answer controls; timers, skip, score correction and pre-commit undo. Choose one or two players per team plus a separate judge. Players alternate between teams in roster order. Either teammate can bid or buzz. |
| أسرع جواب | Simultaneous four-choice quiz, locked answers, five proportional speed intervals calculated from server receipt, reveal and internal leaderboard. Defaults: 10 questions, 10 seconds. |
| قرّبت! | Five-minute Arabic semantic word guessing. Individual 2–20 (private history), teams 4–20 (2–4 balanced teams, shared team history, hidden opponents), or co-op 1–20 (shared authored history). Calibrated proximity, true rank, top-percent, closest guesses and top-five reveal. See [docs/QARRABET.md](docs/QARRABET.md). |

**Two scores:** internal game points decide that game's winner. On official completion SQLite commits **exactly +1 session point per winning player**, including all winning teammates. A unique `(match_id, player_id)` reward key and transaction prevent duplicate rewards. A tied individual score requires an explicit host decision. Fake Artist faction wins are independent of its voting points; Mafia includes eliminated members of the winning faction.

**Cancellation:** host opens إدارة المباراة → إلغاء المباراة, then confirms. Timers/actions stop, the record becomes cancelled, no new session points are awarded, and the persistent room remains. Previous rewards stay intact. The cancellation result has a return-to-lobby button.

**Reset controls (host, lobby only):** **صفّر نقاط السهرة** resets everyone's session leaderboard to zero after confirmation, keeping players and match history. Historical reward records remain intact; future wins count from zero. **إزالة كل المستخدمين** removes every identity, including the host, after a separate confirmation. Connected phones return to the join screen, old reconnection credentials are revoked, and the same laptop host code can claim a fresh host. Finish or cancel an active match before using either control. These buttons do not reset data until the host confirms them.

**Pause/reconnection:** keep the same browser and URL. A 256-bit reconnection credential is stored locally; the server stores its SHA-256 hash. A second active tab cannot use the same identity. A temporary interruption reconnects automatically. A disconnected judge pauses the match until a host resumes or transfers the judge role. Restarting the server starts an empty room. Untimed discussion/ballot phases wait for absent players; the host can pause, wait for reconnect or cancel rather than silently cast votes for them. Timed drawing/quiz phases have server-controlled timeouts.

If the host loses their phone/browser, a connected player can expand **المضيف مش متصل؟ استرجع إدارة السهرة** and enter the laptop's code. This works only when the existing host is offline. The host can normally transfer privileges without using the code.

## Original sources and offline content

The source provided for Thirty is named `tahaddi_althalatheen_auction_open_2026_27-1.html`. All three supplied HTML files remain runnable standalone references. They were code-formatted during development; their extracted banks are verified equal to the initial import. Initial byte hashes remain in `data/source-import-baseline.json`; current hashes/counts are in `data/import-manifest.json`. No source categories, questions, answers or mechanics were intentionally removed.

- `data/thirty-original.json`: full evaluated Q/A/HARD banks, difficulty indices, career sequences, stages, defaults and original final auction filters. All **357 direct-answer questions** are also structured in `quiz-imported.json` with stable IDs and import metadata. Entries excluded by the source's final auction filter remain archived in A, and the game uses the same active indices as the source.
- `data/bara-original.json`: all 671 words across 10 categories, plus the source's legacy arrays.
- `data/quiz-curated.json`: **72** specifically authored MCQs across all nine required categories. Compatible source facts are marked with import provenance. Distractors are authored per question; each item has four distinct choices and exactly one designated truth.
- `data/bluff.json`: **40** offline factual questions. Selected facts have checked primary-reference metadata; the entire bank is not presented as independently fact-checked.
- `data/coins.json`: **100** numeric questions. Each five-round block covers Lebanon and the world, sports, entertainment, games, and everyday life in random order. Calculation notes appear only after betting closes.
- `data/drawing-prompts.json`: **120** hand-written Lebanese Arabic scenes.
- `data/artist-words.json`: **160** drawable words and short phrases. Edit both drawing banks directly. The generator leaves them untouched.
- `data/taboo.json`: **80** targets with five explicit prohibited words each.

Fastest Finger, Fastest Correct, Bluff and Coins default to **سهرة خفيفة — بلا علوم**. The two quizzes mix 30 selected questions with 12 food and game questions from `data/quiz-party.json`. Bluff uses 40 questions from `data/bluff-party.json`. Coins uses entries marked easy. Select **كلّ الأسئلة** to include the original pools, including all nine quiz categories and the imported Finger questions. The server shuffles choices and avoids repeats within each match.

To add content, edit the corresponding JSON and restart the server. Keep IDs unique, answers unambiguous and the four-option invariant intact. `node scripts/create-banks.mjs` regenerates the authored banks and overwrites manual changes to those generated files. `npm run extract` rechecks the source import and refuses a differing extracted bank, protecting the migration baseline. Do not run import scripts on untrusted HTML: they evaluate the supplied local source in a restricted VM for data extraction, not as a security boundary.

Original imported facts—including season-specific 2026 entries—are preserved **as supplied**, not certified as accurate by this project. Thirty's judge can replace disputed questions without scoring. For an unresolvable disputed new-game question, cancel the match before rewards commit. Primary links in bank metadata are development references, never runtime dependencies.

## Windows Firewall and Wi-Fi troubleshooting

- Set the trusted home Wi-Fi network profile to **Private** in Windows Settings. If Windows asks about Node.js, allow **Private networks only**, leave Public unchecked. Do not forward port 5050 on your router.
- Alternatively, an administrator can add a narrow rule in PowerShell:

  ```powershell
  New-NetFirewallRule -DisplayName "Sahra LAN 5050" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 5050 -Profile Private -RemoteAddress LocalSubnet
  ```

  This rule is documented, not applied automatically. Do not disable the firewall. To remove only this rule later: `Remove-NetFirewallRule -DisplayName "Sahra LAN 5050"`.
- Ensure laptop and phones share the same local network/subnet. Guest Wi-Fi often blocks device-to-device communication. Turn off **AP/client isolation** on a trusted network or use a laptop/mobile hotspot that allows clients to communicate.
- A VPN may block local traffic or add another private adapter. Disconnect it or permit LAN traffic, then use the Wi-Fi address printed by the server. Use the identical address after reconnecting: browser storage is origin-specific.
- If a player sees the duplicate-identity error, close the other tab, wait for its disconnect, then reload. Do not clear browser data unless abandoning that identity. A host can remove an abandoned name while in the lobby.
- If port 5050 is in use, stop the other server. To change it in Command Prompt: `set PORT=5051` then `npm.cmd start`. Use the new printed address on every phone.
- Audio starts muted. Tap the speaker button to enable synthesized local effects. Browsers require a touch/click before playback. Reduced-motion settings and the operating system preference are respected.

## Development and tests

```text
npm.cmd run build          # strict TypeScript check + production Vite build
npm.cmd test               # state machines, persistence and real Socket.IO clients
npm.cmd run test:browser   # Chrome, four isolated phone contexts, UI and drawing
npm.cmd run check          # build + server/state-machine tests
npm.cmd start             # serve dist and Socket.IO from the same local server
```

The browser configuration uses installed Google Chrome on Windows. Set `CHROME_PATH` if it is installed elsewhere. It launches an isolated in-memory test room on **127.0.0.1:5057**, not the real session database. Screenshots go in `output/playwright/`. Chrome is not required for players to run the application; their existing browsers are sufficient.

Tests cover source imports, MCQ invariants, all 19 games, permissions, hidden projections, server timing boundaries, buzzer races, duplicate submissions/requests, duplicate lies, own-stroke undo and ownership, live canvas sync, voting ties, team scoring, cancellation, atomic rewards, identity reconnection, paused restart recovery, responsive RTL layouts, local-only asset requests and the display switch. See `TESTING.md` for the final recorded outcome and boundaries.

Source structure: `server/room.ts` owns identities and match lifecycle; `server/store.ts` owns SQLite transactions; `server/games/` contains one state machine per game; `client/games/` contains the corresponding phone views; `shared/catalog.ts` declares participant limits; `data/` holds content independently of engines.

## Limits and explicit adaptations

- Tests use simulated sockets and desktop Chrome with phone viewports. **No physical multi-phone/Wi-Fi test was performed.** Safari/iOS power-saving and actual router behavior need a real gathering test.
- LAN HTTP is intentional. Use a trusted private network. Network latency affects buzz/quiz arrival; the server is authoritative but perfect latency fairness is not claimed. Phones should keep the game in the foreground.
- Every normal launch uses an in-memory SQLite database. Stopping the server clears players, scores, matches and history, including on unexpected shutdown. The laptop host code stays the same. Old database files are ignored.
- Drawing Telephone has no objective score in the request. Its winner ceremony therefore uses a visible group/host selection. There is no automatic invented ranking.
- Taboo's unspecified penalties use correct +1, skip 0 and violation −1. Team assignment alternates the selected roster; the opponent can officiate actions. Verbal honesty, prohibited words and the no-writing rule require social enforcement; the server cannot hear speech or interpret drawings.
- Fake Artist accepts normalized exact-word guesses; it does not use an online semantic matcher. Repeated drawing-vote ties remain explicit revotes. Limits: one stroke in classic or 60 strokes per turn in free mode, 1,200 points per stroke, 30,000 points per shared drawing. Telephone submissions are capped at 2,500 points/40 strokes to stay below socket payload limits.
- Bara uses one authenticated phone ballot per remaining player instead of a shared +/- counter; its elimination count, four-choice guesses and points match the source. Round scores determine the match winner; tied highest scores need host adjudication. The original browser-local word editor is replaced by maintainable JSON banks, rather than exposing destructive editing of the imported library.
- Mafia retains the source's **judge-counted public votes** and judge-recorded night choices; phones do not privately collect Mafia votes. Roles remain private except intentional public elimination/reveal and mayor disclosure.
- Thirty's judge explicitly confirms the final result before rewards commit, allowing the original undo behavior until that point. A rematch is started through the persistent lobby; scores reset while recent-question history stays. Original replay reuses the same category/difficulty; the lobby allows configuring a fresh match. The engine rejects an exhausted within-match pool instead of repeating a question.
- Thirty supports 1v1 or 2v2 with an independent judge.
- All runtime package licenses are open source. GSAP guidance was reviewed, but the package's non-open-source standard license conflicted with this requirement, so final animations use native Web Animations/CSS. Fonts use SIL OFL, icons ISC, and the core packages use permissive open-source licenses.


