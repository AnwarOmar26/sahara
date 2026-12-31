# Threat boundaries

## Trusted LAN (default)

The default application mode is for a trusted home LAN, with HTTP and a single persistent room. Do not expose LAN mode through router port forwarding or a public reverse proxy. The private-IP check is a boundary check, not proof that a person is trusted. Someone who can observe or control the network can attack unencrypted traffic. No TLS/security guarantees beyond that setting are claimed.

Server controls include private IPv4/loopback checks for HTTP and Socket.IO, Host and same-origin validation, cryptographically random IDs and credentials, hashed stored reconnection credentials, host bootstrap/recovery code, active-identity exclusion, permission/turn/phase/deadline validation, stale-match keys, duplicate request IDs, text cleanup, request/payload limits, drawing-point validation and ownership, read-only anonymous display projections, a self-only script policy and security headers. No client can send arbitrary score deltas except the explicitly authorized Thirty judge's source-preserved score-correction control.

Each game builds its permitted view explicitly. Server state, roles and unrevealed answers are never serialized wholesale into client events. Previous judges may remember information they were legitimately allowed to see; transferring a role cannot erase human memory.

Each socket has its own view baseline. A refresh always uses the server-side identity. Protocol negotiation never grants additional visibility. Role and identity changes replace or explicitly remove fields that are no longer authorized. Live Artist points follow the same visibility rule as game views, including sender echo and joined spectators. Anonymous sockets receive strokes only while display access is enabled. No strokes are sent during recovery.

SQLite uses prepared statements. Completed/cancelled records, reward inserts and the persistent room snapshot are committed together. The unique reward key and conditional running-to-finished update prevent duplicate session points. A restarted active match is restored paused. Back up runtime files while the server is stopped.

Do not share `runtime/host-code.txt`, `runtime/session.sqlite`, browser identity storage, or the runtime folder with other people. None is served by the static server. Built frontend files and the QR endpoint contain no bootstrap or reconnection secret.

Installed official security skill guidance was applied to React and Express. Browser verification confirms offline assets and secret projection behavior; tests cannot prove the absence of every vulnerability. Dependencies are locked and `npm audit` reported zero known vulnerabilities at installation. Import scripts evaluate trusted original files for extraction and must not be used on arbitrary downloaded HTML.

## Private cloud lifecycle (Phase 3A)

Cloud mode fails before startup unless a canonical HTTPS public origin and a SHA-256 Access Code hash are configured. The shared plaintext Access Code is never accepted as server configuration. It authorizes session creation only while the lifecycle is closed; active/closing sessions return conflict without a host credential. Every new session receives a separate cryptographically random host credential and temporary Room Code. Creation responses are `no-store`; health responses reveal only `status: ok`.

Cloud HTTP requests must use the configured public Host. Health checks, static UI and read-only discovery do not require an Origin; sensitive browser creation requires the exact canonical HTTPS Origin. The LAN private-IP bypass is not reused in cloud mode. All cloud Socket.IO gameplay connections are denied in both the transport guard and connection handler until Phase 3B, even if a caller supplies an Access Code or Room Code. Static UI and non-sensitive discovery may be visible, but they cannot join, command, recover or view a room through Socket.IO.

Cloud sessions always use isolated in-memory SQLite and fresh random host credentials; LAN host-code overrides are ignored. Absolute expiration applies even with connected players and is checked synchronously at lifecycle, transport and activity boundaries, not only during periodic sweeps. Expiration enters `closing` before asynchronous cleanup. Manager disposal is terminal and idempotent. Cleanup revokes room identities and host state, closes sockets, discards per-socket view baselines/request histories and join-attempt state, stops timers and closes SQLite. Identity-checked cleanup cannot alter a replacement. A process restart starts with no session.

After QR generation, creation requires a live connection and the same lifecycle generation. An intervening session invalidates the request even after closure. Failed creator writes before HTTP completion trigger identity-checked cleanup. A late failure cannot close another session.

Authentication attempts use expiring per-client and global fixed-window budgets with a hard entry cap. Forwarded addresses are ignored unless `SAHARA_TRUST_PROXY=render` is explicitly configured and the platform-supplied `RENDER=true` is present. Only Express's one-hop `req.ip` is then used. No raw forwarded-header parsing is trusted.

These controls establish lifecycle boundaries only. Room Code joining, creator-host binding, browser authentication, authenticated host transfer and public-network testing are Phase 3B work. No deployment or Render resource measurement has occurred. See [CLOUD.md](CLOUD.md) for configuration and API details.
