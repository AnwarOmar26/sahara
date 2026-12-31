# Cloud hosting foundation — Phase 3A

## Release workflow

Permanently preserve `main` at `v0.1.0` for the original LAN game. Develop and verify every change on `dev`. Once deployment is approved, create `production` from the approved `dev` commit and connect Render Auto-Deploy only to `production`. Future updates to that branch will publish stable online releases. No production branch or deployment is configured in Phase 3A.

## Current boundary

Sahara now has explicit `lan` and `cloud` modes. **LAN remains the default and retains the existing trusted-Wi-Fi behavior.** Cloud mode is a lifecycle foundation, not a playable deployment: all cloud Socket.IO gameplay connections are rejected until Phase 3B adds creator, player and reconnection authentication. Do not bypass that guard.

There is still exactly one session per process. There are no accounts, external services, file-backed cloud databases or multiple rooms. Each creation constructs a fresh `Room`, a fresh in-memory `Store`, a random host credential and a separate temporary Room Code. Closing destroys the room identities and credential hashes, socket synchronization baselines, request histories, timers and SQLite connection before another session can be created.

## Environment

Configuration is parsed and validated once by `server/config.ts`; invalid cloud configuration throws before the HTTP server starts.

| Variable                          |    LAN default | Cloud behavior                                                                                                                                |
| --------------------------------- | -------------: | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `SAHARA_MODE`                     |          `lan` | Must be `cloud` to enable cloud lifecycle behavior.                                                                                           |
| `PORT`                            |         `5050` | Uses Render's assigned port; must be an integer from 1 to 65535.                                                                              |
| `SAHARA_PUBLIC_ORIGIN`            |          unset | Required canonical HTTPS origin, without a path/query. `RENDER_EXTERNAL_URL` is a fallback.                                                   |
| `SAHARA_ACCESS_CODE_HASH`         |          unset | Required 64-character SHA-256 hex digest; an optional `sha256:` prefix is accepted. Plaintext Access Codes are not accepted as configuration. |
| `SAHARA_TRUST_PROXY`              |          unset | Optional `render` only. Also requires cloud mode and Render's own `RENDER=true`; enables Express one-hop proxy parsing for per-client limits. |
| `SAHARA_SESSION_TTL_MINUTES`      | `0` (disabled) | Default `720`; required to be positive in cloud mode. Absolute maximum session lifetime.                                                      |
| `SAHARA_SESSION_IDLE_MINUTES`     | `0` (disabled) | Default `60`; required to be positive in cloud mode. Closes only sessions with no connected sockets after inactivity.                         |
| `SAHARA_CLEANUP_INTERVAL_SECONDS` |           `30` | Cleanup sweep frequency, from 1 to 3600 seconds.                                                                                              |

[.env.example](.env.example) contains placeholders only and is **not loaded automatically**. Set actual values through the local process environment or the hosting provider's secret environment settings. Never commit the plaintext Access Code, its production hash, a host credential or browser credentials.

To generate a strong shared Access Code and its hash locally:

```sh
node -e "const c=require('node:crypto');const code=c.randomBytes(24).toString('base64url');console.log('Access Code:',code);console.log('SHA-256:',c.createHash('sha256').update(code).digest('hex'))"
```

Share the generated Access Code only through a trusted private channel. Configure only its hash on the server. The example command prints a real secret locally; do not paste its output into Git, logs, tickets or documentation.

## Lifecycle API

`GET /health` returns only:

```json
{ "status": "ok" }
```

It does not reveal the operating mode, session state, codes, players or configuration.

In cloud mode, `POST /api/session` with JSON `{ "accessCode": "…" }` creates the sole session while the manager is `closed`. This sensitive operation requires an exact `Origin` matching the public HTTPS origin; health, static assets and read-only `/api/info` remain public behind Host validation. The route returns `401` for an invalid code, `403` for a missing/wrong Origin, `409` while a session is `active` or `closing`, and `201` after creation. A successful response has `Cache-Control: no-store` and contains:

- `roomCode`: temporary public joining identifier, not an authorization credential;
- `url` and `qr`: the public HTTPS invitation with that Room Code;
- `hostCode`: a newly random per-session bootstrap credential for the creator;
- `expiresAt`: the absolute expiration timestamp.

The shared Access Code authorizes **creation only while closed**. It cannot replace, inspect or claim an existing session, and it is never used as the host credential. Cloud session factories always generate a fresh 192-bit random host credential; the LAN `hostCode` test/development override is never honored in cloud mode.

Each authorized request records the manager's generation before awaiting QR generation. A failed QR or a detected disconnect leaves the slot free. Every successful installation advances the generation. A delayed request returns `409` if another session was installed in the meantime, even if it has already closed.

If writing the creator response throws, emits an error or closes before HTTP `finish`, cleanup discards only the session created by that request. After `finish`, a normal connection close leaves the session active. This boundary confirms handoff to the server's transport. It cannot prove the browser received the credentials. The abandoned-session timeout remains the fallback for loss after handoff.

Authentication uses fixed-window budgets of 10 attempts per client IP and 100 attempts globally per minute. At most 1,000 client entries are retained; expired entries are pruned and the oldest entry is evicted if the cap is reached. Successful authentication clears only that client's per-IP counter, not the global budget. Forwarded headers are ignored by default. On Render, setting `SAHARA_TRUST_PROXY=render` with the platform's own `RENDER=true` enables Express's one-hop proxy handling; the application never parses `X-Forwarded-For` directly.

The creator response and invitation are not yet a complete joining flow; Phase 3B must authenticate the creator as host, authorize Room Code joins and host transfer, and protect browser credential storage before gameplay is enabled.

## Lifecycle and cleanup

`server/session.ts` owns `closed`, `active` and `closing` states. Creation is synchronous through resource construction and installation, so concurrent callers cannot construct two sessions. `closing` rejects new creation until asynchronous resource cleanup finishes. A close is idempotent while in progress. Disposal is also idempotent but terminal: it stops future sweeps and permanently rejects new creation on that manager.

A periodic sweep closes a session at its absolute TTL even when players are connected. In addition, every `active`/`state` access checks the TTL synchronously: an expired session immediately enters `closing`, denies joins, commands, views, timers and activity updates, and cannot be replaced until cleanup finishes. Cleanup is tied to the expected session identity so stale asynchronous work cannot close a replacement. The abandoned-session timeout applies only when there are no connected sockets; connections, disconnections, joins, commands and resyncs update activity only for an unexpired active session. Process shutdown and normal replacement use the same cleanup path. Restarting a cloud process always starts `closed`, with no restored players or scores.

`server/index.ts` owns the transport-facing session resources. It binds room callbacks and sockets to the specific session that created them, preventing stale events from affecting a replacement. LAN startup still creates its room immediately. Cloud startup does not create a room until an authorized request arrives.

## Not included

Phase 3A does not deploy Sahara, create Render configuration, enable cloud gameplay, implement Room Code authentication, bind a browser identity to the creator, add cloud UI, implement Android hosting or change game rules/content/design. Existing LAN host recovery and gameplay recovery remain unchanged. Render Free memory/CPU behavior and real public-network behavior remain unmeasured.
