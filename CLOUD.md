# Cloud hosting foundation — Phase 3A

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

In cloud mode, `POST /api/session` with JSON `{ "accessCode": "…" }` creates the sole session while the manager is `closed`. The route uses a small in-memory per-IP attempt limit and returns `401` for an invalid code, `409` while a session is `active` or `closing`, and `201` after creation. A successful response has `Cache-Control: no-store` and contains:

- `roomCode`: temporary public joining identifier, not an authorization credential;
- `url` and `qr`: the public HTTPS invitation with that Room Code;
- `hostCode`: a newly random per-session bootstrap credential for the creator;
- `expiresAt`: the absolute expiration timestamp.

The shared Access Code authorizes **creation only while closed**. It cannot replace, inspect or claim an existing session, and it is never used as the host credential. The creator response and invitation are not yet a complete joining flow; Phase 3B must authenticate the creator as host, authorize Room Code joins and host transfer, and protect browser credential storage before gameplay is enabled.

## Lifecycle and cleanup

`server/session.ts` owns `closed`, `active` and `closing` states. Creation is synchronous through resource construction and installation, so concurrent callers cannot construct two sessions. `closing` rejects new creation until asynchronous resource cleanup finishes. A close is idempotent while in progress.

A periodic sweep closes a session at its absolute TTL even when players are connected. The abandoned-session timeout applies only when there are no connected sockets; connections, disconnections, joins, commands and resyncs update activity. Process shutdown and normal replacement use the same cleanup path. Restarting a cloud process always starts `closed`, with no restored players or scores.

`server/index.ts` owns the transport-facing session resources. It binds room callbacks and sockets to the specific session that created them, preventing stale events from affecting a replacement. LAN startup still creates its room immediately. Cloud startup does not create a room until an authorized request arrives.

## Not included

Phase 3A does not deploy Sahara, create Render configuration, enable cloud gameplay, implement Room Code authentication, bind a browser identity to the creator, add cloud UI, implement Android hosting or change game rules/content/design. Existing LAN host recovery and gameplay recovery remain unchanged. Render Free memory/CPU behavior and real public-network behavior remain unmeasured.
