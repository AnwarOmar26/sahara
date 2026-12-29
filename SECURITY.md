# Local threat boundary

This application is for a trusted home LAN, with HTTP and a single persistent room. No router port forwarding or public reverse proxy is supported. The private-IP check is a boundary check, not proof that a person is trusted. Someone who can observe or control the network can attack unencrypted traffic. No TLS/security guarantees beyond that setting are claimed.

Server controls include private IPv4/loopback checks for HTTP and Socket.IO, Host and same-origin validation, cryptographically random IDs and credentials, hashed stored reconnection credentials, host bootstrap/recovery code, active-identity exclusion, permission/turn/phase/deadline validation, stale-match keys, duplicate request IDs, text cleanup, request/payload limits, drawing-point validation and ownership, read-only anonymous display projections, a self-only script policy and security headers. No client can send arbitrary score deltas except the explicitly authorized Thirty judge's source-preserved score-correction control.

Each game builds its permitted view explicitly. Server state, roles and unrevealed answers are never serialized wholesale into client events. Previous judges may remember information they were legitimately allowed to see; transferring a role cannot erase human memory.

Each socket has its own view baseline. A refresh always uses the server-side identity. Protocol negotiation never grants additional visibility. Role and identity changes replace or explicitly remove fields that are no longer authorized. Live Artist points follow the same visibility rule as game views, including sender echo and joined spectators. Anonymous sockets receive strokes only while display access is enabled. No strokes are sent during recovery.

SQLite uses prepared statements. Completed/cancelled records, reward inserts and the persistent room snapshot are committed together. The unique reward key and conditional running-to-finished update prevent duplicate session points. A restarted active match is restored paused. Back up runtime files while the server is stopped.

Do not share `runtime/host-code.txt`, `runtime/session.sqlite`, browser identity storage, or the runtime folder with other people. None is served by the static server. Built frontend files and the QR endpoint contain no bootstrap or reconnection secret.

Installed official security skill guidance was applied to React and Express. Browser verification confirms offline assets and secret projection behavior; tests cannot prove the absence of every vulnerability. Dependencies are locked and `npm audit` reported zero known vulnerabilities at installation. Import scripts evaluate trusted original files for extraction and must not be used on arbitrary downloaded HTML.

