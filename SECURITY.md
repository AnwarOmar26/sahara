# Threat boundaries

See [CLOUD.md](CLOUD.md) for connection and lifetime limits. These bound normal session growth and admission bursts. They cannot ensure availability during a network flood. Cloud command errors expose explicit player-facing validation messages only. Cloud discovery omits the LAN QR. Match creation and finalization commit snapshots atomically. A failed in-game save hides gameplay until explicit recovery, and a history read failure omits optional history. An unresolved SQLite transaction prevents recovery until storage is safe.

## Trusted LAN (default)

The default application mode is for a trusted home LAN, with HTTP and a single persistent room. Do not expose LAN mode through router port forwarding or a public reverse proxy. The private-IP check is a boundary check, not proof that a person is trusted. Someone who can observe or control the network can attack unencrypted traffic. No TLS/security guarantees beyond that setting are claimed.

Server controls include private IPv4/loopback checks for HTTP and Socket.IO, Host and same-origin validation, cryptographically random IDs and credentials, hashed stored reconnection credentials, host bootstrap/recovery code, active-identity exclusion, permission/turn/phase/deadline validation, stale-match keys, duplicate request IDs, text cleanup, request/payload limits, drawing-point validation and ownership, read-only anonymous display projections, a self-only script policy and security headers. No client can send arbitrary score deltas except the explicitly authorized Thirty judge's source-preserved score-correction control.

Each game builds its permitted view explicitly. Server state, roles and unrevealed answers are never serialized wholesale into client events. Previous judges may remember information they were legitimately allowed to see; transferring a role cannot erase human memory.

Each socket has its own view baseline. A refresh always uses the server-side identity. Protocol negotiation never grants additional visibility. Role and identity changes replace or explicitly remove fields that are no longer authorized. Live Artist points follow the same visibility rule as game views, including sender echo and joined spectators. Anonymous sockets receive strokes only while display access is enabled. No strokes are sent during recovery.

SQLite uses prepared statements. Completed/cancelled records, reward inserts and the persistent room snapshot are committed together. The unique reward key and conditional running-to-finished update prevent duplicate session points. A restarted active match is restored paused. Back up runtime files while the server is stopped.

Do not share `runtime/host-code.txt`, `runtime/session.sqlite`, browser identity storage, or the runtime folder with other people. None is served by the static server. Built frontend files and the QR endpoint contain no bootstrap or reconnection secret.

Installed official security skill guidance was applied to React and Express. Browser verification confirms offline assets and secret projection behavior; tests cannot prove the absence of every vulnerability. Dependencies are locked and `npm audit` reported zero known vulnerabilities at installation. Import scripts evaluate trusted original files for extraction and must not be used on arbitrary downloaded HTML.

## Private cloud lifecycle and authentication (Phases 3A/3B)

Cloud mode fails before startup unless a canonical HTTPS public origin and SHA-256 Access Code hash are configured. The shared Access Code authorizes creation only while closed; it cannot inspect, claim or replace an existing session. Creator and player credentials are independent random 256-bit values per session. Responses containing them are `no-store`; the server stores only SHA-256 hashes, and they are never written to application logs or frontend bundles. The internal host value is not returned to any browser.

Cloud mutations require JSON and the canonical Origin. Socket.IO checks Host and Origin on handshakes, polling and upgrades. Only same-origin polling GETs with matching Fetch Metadata may omit Origin. Player admission requires a valid cookie and matching ID. Discovery can return the authenticated browser's ID.

New players join with a temporary invitation and display name. Displays use an independent random link, ignore player cookies and receive only a waiting flag and server time when disabled. Renewal/revocation/expiry affects new connections only. Invitation state and QR are projected exclusively to the current session owner and are removed at ownership/host boundaries. Invitation codes never grant host or owner privileges. Cloud local-code `claimHost` is disabled; explicit transfer and connected-player failover are server-authoritative.

Cloud sessions separate permanent session ownership (`ownerId`) from current gameplay administration (`hostId`). Automatic failover chooses the first eligible connected, non-removed player in join order, excluding displays, and restores owner control on owner reconnection; privilege changes send fresh full authorized snapshots. Temporary hosts may run gameplay, recover, cancel and replace only a disconnected judge, but ownership transfer, player removal, score reset, invitation access/renewal/revocation, display authorization, history and ending the session are rejected unless the caller is the current owner. Explicit ownership transfer updates both fields together and rolls back on persistence failure; former owners never regain ownership automatically.

Cloud sessions always use isolated in-memory SQLite and fresh internal random host values; LAN host-code overrides are ignored. Absolute expiration is enforced at lifecycle, transport and activity boundaries. Manager disposal is terminal and idempotent. Cleanup revokes room identities, credentials and invitations, closes sockets, discards view baselines/request histories and attempt state, stops timers and closes SQLite. Identity-checked cleanup cannot alter a replacement. End-session confirmation follows the same path and awards no in-progress result.

After QR generation, creation requires a live connection and the same lifecycle generation. Failed creator writes and delayed host termination use identity-checked cleanup. Invitation renewal revalidates the session, originating host socket, permission and invitation generation after asynchronous QR generation.

Only LAN sockets register the legacy join handler. Cloud sockets cannot switch identities in place or invoke bulk identity removal. Successful player removal invalidates the credential and disconnects the socket without an anonymous fallback view. Busy identities and temporary admission failures preserve the saved credential for retry.

Authentication attempts use expiring per-client and global fixed-window budgets with a hard entry cap. Forwarded addresses are ignored unless `SAHARA_TRUST_PROXY=render` is explicitly configured and platform-provided `RENDER=true` is present; only Express's one-hop `req.ip` is then used for HTTP. No raw forwarded-header parsing is trusted. Existing command, drawing, synchronization, privacy, scoring and recovery controls remain server-authoritative.

Cloud credentials use host-only Secure, HttpOnly, SameSite=Strict cookies bounded by session expiry. Removal, logout and closure invalidate them on the server. A script running on the origin can still act as the player. The existing self-only CSP and offline asset policy reduce but cannot eliminate that risk. Physical devices, public proxies, Render resources and real Internet timing remain unverified. No deployment has occurred. See [CLOUD.md](CLOUD.md) for flows and configuration.
