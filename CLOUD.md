# Private cloud hosting and gameplay — Phases 3A/3B

## Release workflow

Permanently preserve `main` at `v0.1.0` for the original LAN game. Develop and verify every change on `dev`. Once deployment is approved, create `production` from the approved `dev` commit and connect Render Auto-Deploy only to `production`. Future updates to that branch will publish stable online releases. **No production branch, Render configuration or deployment exists.**

## Current behavior

Sahara has explicit `lan` and `cloud` modes. **LAN remains the default and retains the existing trusted-Wi-Fi behavior.** Cloud mode supports one private online session with the same eleven games, server-authoritative scoring/recovery and personalized delta synchronization. There are no permanent accounts, external services, file-backed cloud databases or multiple rooms.

A trusted friend can create a session with a display name and the shared Access Code. The creator immediately becomes the permanent session owner and current host/player. Each new session has a fresh `Room`, in-memory `Store`, internal random host value, player credentials and temporary invitation. Closing destroys identities and credential hashes, invitations, socket synchronization baselines, request histories, timers and SQLite before another session can be created.

The mobile Arabic RTL interface provides Create Session and Join Session flows, invitation QR/link/code sharing, invalid/expired/revoked invitation states, reconnecting, closed session, disconnected host and unavailable server states. Existing game screens and visual language are unchanged.

## Environment

Configuration is parsed and validated once by `server/config.ts`; invalid cloud configuration throws before the HTTP server starts.

| Variable                          |    LAN default | Cloud behavior                                                                                                                                     |
| --------------------------------- | -------------: | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SAHARA_MODE`                     |          `lan` | Must be `cloud` for online hosting.                                                                                                                |
| `PORT`                            |         `5050` | Uses Render's assigned port; integer from 1 to 65535.                                                                                              |
| `SAHARA_PUBLIC_ORIGIN`            |          unset | Required canonical HTTPS origin without path/query. `RENDER_EXTERNAL_URL` is a fallback.                                                           |
| `SAHARA_ACCESS_CODE_HASH`         |          unset | Required 64-character SHA-256 hex digest; optional `sha256:` prefix. Plaintext Access Codes are not accepted as configuration.                     |
| `SAHARA_TRUST_PROXY`              |          unset | Optional `render` only; also requires cloud mode and Render's own `RENDER=true`. Enables Express one-hop proxy parsing for HTTP per-client limits. |
| `SAHARA_SESSION_TTL_MINUTES`      | `0` (disabled) | Default `720`; positive in cloud mode. Absolute maximum session lifetime.                                                                          |
| `SAHARA_SESSION_IDLE_MINUTES`     | `0` (disabled) | Default `60`; positive in cloud mode. Closes sessions with no connected sockets after inactivity.                                                  |
| `SAHARA_INVITATION_TTL_MINUTES`   |           `15` | Invitation lifetime for new joins/displays, from 1 to 1440 minutes. Existing authenticated connections are unaffected.                             |
| `SAHARA_CLEANUP_INTERVAL_SECONDS` |           `30` | Cleanup sweep frequency, from 1 to 3600 seconds.                                                                                                   |

[.env.example](.env.example) contains placeholders only and is **not loaded automatically**. Set actual values through the process environment or hosting provider's secret settings. Never commit plaintext Access Codes, production hashes, credentials or browser storage.

Generate a strong shared Access Code and hash locally:

```sh
node -e "const c=require('node:crypto');const code=c.randomBytes(24).toString('base64url');console.log('Access Code:',code);console.log('SHA-256:',c.createHash('sha256').update(code).digest('hex'))"
```

Share the generated Access Code only through a trusted private channel. Configure only its hash on the server. The command prints a real secret locally; do not paste its output into Git, logs, tickets or documentation.

## Creation and browser identity

`POST /api/session` requires the exact configured `Origin` and JSON:

```json
{ "name": "Creator display name", "accessCode": "…" }
```

The route returns `401` for a bad Access Code, `400` for an invalid name, `403` for a missing/wrong Origin, `409` while a session is active/closing or a pending creator is stale, and `201` after creation. A `no-store` success response contains the creator's player `id` and random 256-bit `credential`, initial `roomCode`, invitation `url`/`qr`, and session `expiresAt`. It never returns the internal host value or a reusable shared host credential.

The browser stores that player credential only in origin-specific local storage and sends it in Socket.IO authentication. The server stores only its SHA-256 hash in the room snapshot. Player credentials are random per session and cannot reconnect to a replacement session. They never appear in application logs, invitation URLs or frontend source bundles.

Phase 3A creation safeguards remain authoritative: QR generation precedes installation; generation and connection-liveness checks reject stale creators; an interrupted unfinished response discards only its own session. HTTP completion cannot prove browser receipt, so an undelivered creator can still require the abandoned-session timeout before retrying creation.

## Invitations and Socket.IO authentication

The initial invitation code is an eight-character temporary secret independent of host privileges. `server/invitations.ts` stores its SHA-256 hash, public join/display URLs, QR, expiry and revocation state in session runtime memory.

Cloud Socket.IO clients authenticate in middleware before any room view or drawing event:

- Existing player: `{ credential }` reconnects the same identity, scores and authorized role.
- New player: `{ roomCode, name }` validates the invitation and issues a new player credential through a one-time `cloudIdentity` event. Subsequent reconnects use only that credential.
- Read-only display: `{ roomCode, display: true }` receives the anonymous filtered display projection and cannot join or command.

Cloud sockets never register the LAN `join` handler. A display request with a player credential is rejected. A removed player loses credential access and is disconnected before further broadcasts. A valid invitation can still create a new identity. Cloud hosts must use confirmed `endSession` instead of LAN `removeAllUsers`. Deferred closure targets only the originating session.

The browser retains credentials on `IDENTITY_ACTIVE` (another connection) and `IDENTITY_UNAVAILABLE` (temporary failure). It retries after 500 ms, doubling up to five seconds while the same identity is selected. Invalid or removed credentials return `IDENTITY_INVALID`. A failed admission write rolls back the connection and any newly allocated player.

Missing/invalid/revoked invitations, expired invitations, invalid credentials and closed sessions receive no room state. Host and Origin guards still apply. Headerless initial transport handshakes are allowed because browsers may omit Origin on same-origin polling GETs; any supplied Origin must exactly match, and authentication is still mandatory before views. HTTP creation always requires an exact Origin.

Only the current session owner receives invitation details in their authorized view. The owner can issue `renewInvitation` or `revokeInvitation` commands. Renewal generates a fresh code/QR/expiry and invalidates the previous code. Revocation blocks new joins until renewal. Expiry/revocation/renewal never disconnects existing authenticated players or displays. Invitation QR generation revalidates session identity, ownership and socket generation before installation.

New-join attempts have bounded per-address/global budgets in addition to existing command/request limits. Direct socket addresses fail closed behind an untrusted proxy; no raw forwarded header is trusted. HTTP creation retains the 10/client and 100/global per-minute budgets and verified Render proxy behavior from Phase 3A.

## Ownership, host failover and session management

Each invitation renewal or revocation supersedes earlier pending QR work. Completion also requires the original owner socket and session, with no intervening ownership transfer. QR failure leaves the installed invitation unchanged.

Cloud sessions distinguish permanent ownership (`ownerId`) from current gameplay administration (`hostId`). Both start with the creator. The server authorizes every action: the owner controls ownership and session-level settings, while the current host controls active gameplay.

If the owner disconnects, the server immediately assigns temporary host administration to the first eligible connected player in deterministic join order (skipping removed players, disconnected identities and read-only displays). Repeated temporary-host disconnects pick the next eligible player. If no eligible player is connected, ownership is preserved and `hostId` falls back to the owner. An eligible player reconnecting before the owner receives temporary administration; owner reconnection automatically restores `hostId` to the owner. Judge-disconnect pause and host resume/recovery rules remain unchanged. Ownership changes and host failover send fresh full authorized snapshots.

Temporary hosts can configure/start games, pause/resume, replace a disconnected judge, recover interrupted gameplay, advance games, return to lobby and cancel an active match with confirmation. Temporary hosts cannot transfer ownership, remove players, reset session scores, view/renew/revoke invitations, change display authorization, view session history or end the session; these owner-only operations are rejected by the server.

Explicit cloud `transferHost` is owner-only and permanently transfers both `ownerId` and `hostId`; a failed persistence write rolls back with an Arabic error. Former owners never regain ownership automatically, though they may act as temporary hosts while the new owner is offline with the same temporary restrictions. The shared Access Code cannot claim an existing session, and cloud `claimHost` and `removeAllUsers` are disabled. Invitation credentials never grant host or owner privileges.

The current session owner can issue `endSession` only with explicit confirmation. Closure notifies connected clients, disconnects sockets, revokes all player credentials/invitations and destroys the room/store. Ending during a match awards no result or points. Old credentials and invitations are rejected by a replacement session.

## Lifecycle and cleanup

`server/session.ts` owns `closed`, `active` and `closing` states. Creation is synchronous through resource construction/installation. Closing blocks replacement until cleanup finishes. Disposal is idempotent and terminal.

Absolute TTL is enforced at lifecycle, transport and activity boundaries, with periodic sweeps for unattended cleanup. Abandoned cleanup applies after inactivity with no connected sockets. Cleanup is identity-checked so stale asynchronous work cannot close a replacement. A cloud process restart starts `closed` with no restored players, scores or invitations.

`/health` returns only `{ "status": "ok" }`. `/api/info` exposes only mode, public base URL/QR and whether a session exists; it never exposes players, host identity, credentials or the current invitation.

## Verification and remaining limits

`tests/cloud-auth.test.ts` covers real Socket.IO creation, unauthorized visitors, player/host authorization, quick-game startup, invitation renewal/revocation/expiry, read-only displays, reconnect scoring, host transfer/failover, end-session revocation and replacement isolation. `tests/cloud-owner.test.ts` covers permanent ownership, join-order failover, repeated disconnects, owner restoration, explicit transfer/rollback, former-owner denial, temporary-host allowed/forbidden operations and snapshot/restart ownership. `tests/cloud-browser.spec.ts` runs create/join/quick scoring/reconnect/invitation/display/closure plus a multi-context temporary-host failover, limits, game controls, owner restoration and permanent-transfer scenario across isolated phone browser contexts.

All existing LAN server and browser suites remain required. No physical-phone, public reverse-proxy, Render Free resource or real Internet latency test has occurred. HTTP delivery acknowledgment cannot prove browser receipt as noted above. Phase 3B does not create `production`, deploy, add multiple rooms, add Android hosting, or change game rules/content/design.
