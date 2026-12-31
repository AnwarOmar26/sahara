# Sahara project context

## Product decisions

Friends join once on shared Wi-Fi in the default LAN mode, use their own phones and keep a session leaderboard across games. The laptop can remain server-only. The interface is Lebanese Arabic, RTL and mobile-first. A read-only display is optional. Local fonts, data, QR generation and synthesized effects allow offline play after installation. One process owns one room in both operating modes. Phase 3A provides the private cloud lifecycle and Phase 3B adds authenticated creation, invitations, reconnection, host failover and online gameplay for the future Render Free release. See [CLOUD.md](CLOUD.md).

## Where behavior lives

- [server/config.ts](server/config.ts) validates LAN/cloud environment, Render port/public origin, verified proxy trust, Access Code hash and lifecycle limits. [server/session.ts](server/session.ts) owns the single closed/active/closing lifecycle, strict expiration and terminal disposal. [server/auth-attempts.ts](server/auth-attempts.ts) bounds per-client and global authentication attempts. [server/index.ts](server/index.ts) creates Express and Socket.IO, constructs isolated per-session stores/rooms, authenticates cloud players/displays before views, manages invitations and host failover, serves the Vite build and QR information, applies mode/network/event guards, acknowledges commands and publishes updates. [server/invitations.ts](server/invitations.ts) owns invitation hashing, expiry and invitation URLs.
- [server/room.ts](server/room.ts) owns identities, connections, host, judge, selection, settings, question history, pause, timers, match lifecycle and the in-memory session points cache. [server/store.ts](server/store.ts) uses synchronous Node SQLite and remains authoritative for committed points and rewards.
- [server/games/base.ts](server/games/base.ts) defines context, timers, permissions, scores and tie helpers. [server/games/index.ts](server/games/index.ts) constructs engines. [shared/catalog.ts](shared/catalog.ts) defines IDs, limits, settings and defaults.
- [server/banks.ts](server/banks.ts) loads local JSON from `data/`. Three original HTML games at the root provide source rules and content for Bara, Mafia and Thirty. `scripts/` contains import, content generation and smoke tools. Review generated diffs carefully. [LOCAL-PLAY.md](LOCAL-PLAY.md) covers provenance and adaptations.
- [client/App.tsx](client/App.tsx) owns React room state, joining, reconnect, display, controls and view dispatch. [client/Lobby.tsx](client/Lobby.tsx) handles setup. [client/net.ts](client/net.ts) wraps requests. Shared UI lives in `client/common.tsx`, `client/Canvas.tsx` and `client/style.css`.
- `tests/` covers engine rules, platform permissions, sockets and browser flows. `docs/` contains portfolio imagery. Build output, runtime data and local tooling are ignored.

## Game map

Server modules below are relative to `server/games/`, views to `client/games/`. The two quizzes share an engine. IDs are used in settings, tests and saved matches.

| ID and game | Engine / view | Rules to preserve |
|---|---|---|
| finger · أسرع إصبع | quiz.ts / QuizView.tsx | Judge alone reads the question. First server buzz locks answering. A wrong answer blocks that player for the question. Correct earns 100. Reveal the answer publicly. |
| quick · أسرع جواب | quiz.ts / QuizView.tsx | Four choices, one locked answer. Five equal time bands pay 1000/800/600/400/200. Wrong, late or missing earns zero. Highest total wins. |
| telephone · ارسم الكارثة | telephone.ts / DrawingViews.tsx | Parallel private chains alternate drawing and guessing. Missing turns become placeholders. Reveal sequentially and let the host select winners. |
| bluff · الجواب الكذّاب | bluff.ts / SocialViews.tsx | Anonymous lies, merged duplicates, no self-votes. Truth pays 100 and each fooled voter pays each coauthor 50. Highest score wins. |
| taboo · ممنوع تقولها | taboo.ts / SocialViews.tsx | Speaker and opposing monitors see the card. Teammates guess. Timed alternating teams score +1/0/−1 for correct/skip/violation. Ties add two turns. |
| artist · المزيف | artist.ts / DrawingViews.tsx | One fake lacks the word. Classic ends on stroke release or timeout. Free mode permits own-turn undo. Revote ties. An uncaught fake or correct 15-second guess wins, otherwise real artists win. Correct votes +2, winning fake +3. |
| bara · برا السالفة | bara.ts / SocialViews.tsx | Remaining players vote out one person per spy with tied revotes. Spies earn one for survival and one for a correct four-choice guess. Others earn one if all spies caught. Highest score wins. |
| mafia · مافيا | mafia.ts / JudgeViews.tsx | Intro night, judge-controlled kills, doctor save, one vigilante shot, godfather succession, public ballots and one triple mayor vote. Repeat or skip ties. Mafia win at parity or better, town at zero mafia. Entire winning faction scores. |
| thirty · تحدّي الثلاثين | thirty.ts / JudgeViews.tsx | 1v1 or 2v2 plus judge. Knowledge, auction, buzzer and compensation rounds with category/difficulty banks, steals and golden tiebreak. Judge can correct or undo before confirmation. |
| coins · حطّ مصرياتك | coins.ts / CoinsView.tsx | Start with 1000 virtual coins. Closest estimates earn 100. Bet up to 500 at even odds or pass. Skip wagering with fewer than two distinct estimates. Highest balance wins. |
| career · مين اللاعب؟ | career.ts / CareerView.tsx | Dated clubs appear individually. Type, buzz or wager individually or in teams. Earlier answers pay more. Hints cost 50. Wrong or timed-out buzz costs 50. Judge can replace a repeat within the round. See [CAREER.md](CAREER.md). |

The quiz engines mix categories automatically. The lighter party pool is the default for Quick, Finger, Bluff and Coins. Check both pools when correcting data. Trace original imports through `scripts/import-originals.mjs`, authored content through `scripts/create-banks.mjs` and career data through `scripts/career-bank.py`. Check for manual corrections before regenerating any bank.

## Synchronization and trust

1. A browser joins with a name or reconnects using its stored credential. The server assigns identity and stores a credential hash. One active socket per identity. The host claims control with a local code, configures participants and assigns a separate judge when required. Host status alone never grants judge secrets.
2. Socket.IO can upgrade from polling to WebSocket. Commands carry a request ID, match ID and phase key. The server bounds payloads and request rate, remembers recent successful IDs per socket, and validates identity, action and game state. The phase key rejects stale turns but is not a general update sequence.
3. Server receipt controls buzz order and speed scoring. A 100 ms server tick advances expired timers. Clients render deadlines using server time. Preserve immediate locks, judge decisions and deadline validation. Judge disconnect pauses the match. Reconnect or assign a replacement before resuming.
4. Most successful actions persist a snapshot and trigger a personalized view for each connection. Game `view(id)` methods filter roles, answers, hands and votes before transport. Never send raw engine state. The client reconstructs the complete view before passing it to React. Fake Artist uses authorized stroke events merged by match and stroke ID. Undo and other drawing transitions still rely on snapshots.
5. Internal scores select winners according to game rules. Use game-specific revotes, tiebreaks or host decisions. SQLite finalization checks running status and commits the snapshot and unique +1 reward per winning player atomically. Confirmed cancellation returns to the lobby with no rewards. Session reset changes score baselines separately from removing identities. The room's points cache loads committed values on restore, sets active players to zero after a committed reset without re-reading SQLite, drops removed players, clears on all-user removal, and increments winners only after successful atomic finalization; failed, cancelled or duplicate transactions leave the cache unchanged.
6. On failed finalization, rebuild the game from SQLite only if the transaction has ended and the snapshot matches the running match. A failed restore or an exception from the server interval during play puts the room in recovery. The server discards the live engine, hides match, game, action key, result and history, and blocks gameplay and snapshot writes. Existing identities can reconnect and the existing host-code takeover rules still apply. Only the host can issue `recover`. A valid reload leaves the game paused, with time remaining at failure. Explicit `resume` restarts the clock. An already expired timer can then finish once. See [tests/recovery.test.ts](tests/recovery.test.ts).

Normal launch uses in-memory SQLite by design so each gathering starts clean. Reconnect works within that process. An explicit file-backed store can recover an active game paused in LAN mode; cloud mode always rejects file-backed stores and starts closed after restart. The snapshot schema assumes one room. Session replacement clears identities, credentials, socket streams, timers and SQLite before constructing fresh resources. The retired `mini` recovery path cancels old matches and is not a current game.

### View synchronization contract

[shared/sync.ts](shared/sync.ts) compares only authorized JSON views. One stream owns one detached baseline and a monotonic connection-local revision. Room fields and direct game fields use explicit set and remove operations. Nested values and arrays are replaced whole when copied, while unchanged nested values are shared by the baseline. Null is data, while omitted or undefined properties disappear. Time alone produces no update. Every real update carries server time. The receiver applies a complete revision atomically, ignores old revisions and clears its view on a gap until a fresh full snapshot arrives. This transport revision is independent of request IDs, action keys and SQLite recovery.

Socket.IO clients advertise `auth.sync = 1`. A full `state(view, revision)` replaces the view on connect, identity/host/judge/display changes, match boundaries, recovery transitions and explicit refresh. Otherwise `patch({base, revision, serverTime, room?, game?})` advances one revision for that recipient. A skipped recipient keeps its revision. Older clients, Artist and Telephone receive snapshots only; unchanged snapshot-only views are skipped, while forced refreshes and boundary changes still send full snapshots. Live Artist chunks keep their existing event path and use the normalized points accepted by the server; each authorized recipient's baseline is invalidated so the next publish restores a complete snapshot after local stroke updates. One broadcast shares detached copies of values common to multiple recipients, never across broadcasts.

[client/net.ts](client/net.ts) blocks commands while awaiting a baseline. It requests `resync` immediately on a gap and retries every two seconds until a full view or disconnect. Cleanup clears its timer and detaches only its own `state`, `patch` and `disconnect` listeners. The server permits one refresh per socket per second and derives the recipient from the connection. Disconnect discards the old stream. No network refresh writes SQLite, retries an action or resumes a paused room. See [protocol tests](tests/sync.test.ts) and [socket tests](tests/sync-network.test.ts).

## Boundaries and technical debt

- Maximum 40 registered identities, at most 24 active participants depending on game. LAN HTTP assumes trusted Wi-Fi. Cloud Phase 3B authenticates players or read-only displays before any room view; host invitation state is projected only to the current host. See [SECURITY.md](SECURITY.md) and [CLOUD.md](CLOUD.md).
- Repeated synchronous queries, snapshot persistence and personalized view construction still cost CPU. See [BENCHMARKS.md](BENCHMARKS.md). Live Quick scores can reveal correctness early.
- Imported facts and career milestones need human review. Preserve source baselines and distinguish individual from league totals. Several views and action payloads use loose types. Some game-specific logic remains in the shared room and app shell.

## Change recipes

**Add or change a game.** Trace its ID through catalog, factory, room settings validation, lobby, App view mapping and tests. Implement start, actions, timeout and filtered views with the base context. Cover deadlines, ties, disconnected participants, secrets, duplicate commands and final rewards. Check whether new turn identifiers belong in the room key. Test with multiple browser contexts.

**Remove a game.** Confirm scope first. Reverse registration and UI wiring, check imports, fixtures, documentation and optional saved matches. Preserve shared engines and historical content used elsewhere. Define recovery for a removed active ID before deleting its constructor.

**Redesign independently.** Keep network payloads, action names, timer inputs and permissions stable. Change React components and CSS using [DESIGN.md](DESIGN.md). Preserve touch targets, RTL, visible timers, mute, reduced motion and private/display layouts. Test real gameplay at phone sizes. New gameplay data requires a server contract review.

**Deferred multi-room work.** `SingleSessionManager` deliberately supports only one active session; it is not a multi-room router. Any future multi-room design would need to isolate room codes, credentials, stores, history, timers and socket recipients, including strokes. Scope browser storage and QR links by room and test cross-room isolation and cleanup. Multiple rooms remain unapproved.
