# Verification — 14 November 2026

Environment: Windows, Node.js 26.13.0, TypeScript strict checking, production Vite build, installed Google Chrome. All testing stayed local.

| Check | Result |
|---|---|
| `npm.cmd run build` | Pass: strict TypeScript check and production bundle |
| `npm.cmd test` | **40 passed, 0 failed** |
| `npm.cmd run test:browser` | **5 passed, 0 failed** |
| `node --import tsx scripts/smoke.ts` | Pass: production frontend and assets served through `192.168.10.79:5050`; private runtime files inaccessible; clean shutdown |
| `npm.cmd run extract` | Pass: 357 imported questions; 671 Bara words; extracted banks equal the original import |
| `npm.cmd audit --offline --cache .npm-cache` | 0 known vulnerabilities in the cached audit result |

The engine/platform tests exercise all nine state machines, source hashes and counts, question-option invariants, all five speed boundaries, early/late/duplicate answers, first-arrival buzz locking, judge permissions, mixed categories, anonymous duplicate lies and coauthor points, drawing ownership, repeated undo and turn timeouts, fake survival/identification/steal and voting ties, private telephone chains and timed placeholders, Taboo teams/private cards, Bara sequential elimination and spy guesses, Mafia first night/doctor/sniper/mayor/succession, and Thirty auctions/steals/compensation/golden answers/undo/team membership.

Persistence tests check host recovery, credential reconnects, one active identity, host transfer, participant/judge separation, cancellation, stale match/phase requests, full serialized-payload secret isolation (including synchronization keys), exactly-one-point session rewards, duplicate finish prevention, SQL-trigger-induced reward failure rollback, real SQLite close/reopen, restored paused games, and judge-disconnect timer pause. A real local Socket.IO test connects four clients, races buzzes, resends a judge request ID, completes the match and reconnects an identity.

The four serial browser tests use isolated phone contexts and exercise:

1. Four joins, host-only configuration, a complete simultaneous quiz through the winner ceremony, +1 session reward, page-reload reconnection, cancel-confirmation dismissal and acceptance, and retention of earlier points.
2. Pointer drawing on the active phone, identical rendered canvases on four phones, streamed synchronization, own-stroke undo, and early turn completion.
3. Screenshots/no horizontal overflow at **390, 768, 1024 and 1440 pixels**, QR visibility, read-only display, display off/on, RTL, and a display load with all nonlocal HTTP requests blocked.
4. Starting each remaining game using visible controls with a fifth judge context; checking private judge answers, private Taboo words, telephone drawing UI, bluff submission, Bara ballots, Mafia public-vote controls and Thirty's separate answer panel.

Final screenshots are in `output/playwright/lobby-{width}.png`. Browser console/page errors were collected and asserted empty. External requests are not needed by the built application; no cloud or AI service is contacted at runtime.

These checks do **not** constitute physical multi-phone testing, real Wi-Fi/router testing, Safari/iOS testing, a full independent fact audit, exhaustive game-tree exploration, load testing at the maximum 40 identities, or proof of perfect latency fairness. Browser game-start checks complement the detailed engine tests; they do not claim a complete browser-played match for every game. The server has no public deployment.

## Reset controls

Reset-controls update: three additional platform tests verify host/lobby/confirmation restrictions, preserved historical rewards, reset baselines surviving restoration, new wins counting from one, transactional rollback, removal of every identity including the host, revoked credentials, and a fresh host claim. An additional browser test checks cancelling and confirming score reset, zero scores on all five connected phones, removing everyone, clearing browser identity storage, and rejoining as host on the same live socket. Production build passes.
