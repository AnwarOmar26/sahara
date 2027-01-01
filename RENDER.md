# Sahara on Render Free

`production` is connected to Render Auto-Deploy. Update it only from an approved, tested `dev` revision after confirming no active cloud session with the public discovery endpoint (`GET /api/info` returns `sessionActive`). Keep `main` and `v0.1.0` permanently unchanged. The service URL and runtime environment live in Render, not in Git.

## First release

1. After approval, create production from the approved dev commit. Connect one [Node web service](https://render.com/docs/web-services) to production only. Choose Free, one instance, repository root, no disk or database. Use the generated onrender.com hostname. Disable previews. Enable Auto-Deploy only for approved production updates.
2. Set the fields below. Use platform secret settings. Never paste a real code, digest, cookie, invite or session data into Git or logs.
3. Set the health check path to `/health`. Expect HTTP 200 and `{"status":"ok"}`. Render checks the [service hostname](https://render.com/docs/health-checks). Review Host and Origin validation before adding custom domains.

| Setting | Value |
| --- | --- |
| Build | `npm ci --include=dev && npm run build && npm prune --omit=dev` |
| Start | `npm start` |
| NODE_ENV | `production` |
| NODE_VERSION | `26.13.0` (locally tested, [pin explicitly](https://render.com/docs/node-version)) |
| SAHARA_MODE | `cloud` |
| SAHARA_ACCESS_CODE_HASH | `<64 hex characters from SHA-256 of a random shared code>` |
| SAHARA_PUBLIC_ORIGIN | Optional override `https://<service>.onrender.com` with no path. Default uses RENDER_EXTERNAL_URL. |
| SAHARA_TRUST_PROXY | Leave unset initially. Use `render` only after confirming one trusted proxy hop for HTTP client addresses. Socket.IO uses the direct peer. |

Leave [platform variables](https://render.com/docs/environment-variables) RENDER, PORT and RENDER_EXTERNAL_URL under Render control. The service requires explicit cloud mode on Render, listens on 0.0.0.0 and uses the assigned port for HTTP and Socket.IO. Render terminates TLS. Use HTTPS and [WSS](https://render.com/docs/websocket) publicly. See [CLOUD.md](CLOUD.md) for local code generation and expiry settings. Rotate a compromised code by replacing the digest and restarting.

## Live checks before inviting friends

- Verify Free selection, zero spending policy and workspace allowances. [Free compute](https://render.com/docs/compute-plans) provides 0.1 CPU and 512 MB. [Hobby pricing](https://render.com/pricing) lists 5 GB monthly outbound traffic. Confirm actual quotas and payment settings. Where possible, leave payment details absent to avoid overage charges. [Free limits](https://render.com/docs/free) can suspend services or builds.
- Verify health, Arabic UI and cloud mode from an external network. Check HTTPS redirects, cookie flags, polling and WSS upgrade. Check logs for unwanted sensitive data. Test separate player and display links, disabled screens, removal and logout.
- Use phones and a PC. Verify shared Wi-Fi, cellular reconnect, background/resume, owner restoration, scoring and closure. Measure CPU, memory and billed traffic including assets and drawing. Test cold startup and session loss with a disposable party.

## Restarts and rollback

Free services can spin down after 15 minutes without inbound HTTP traffic or WebSocket messages. Cold startup may take about a minute. Sleep, restart, replacement and rollback can erase every match, invitation, credential and score. Health checks do not verify gameplay. Close the party before releases and wait for the old instance to drain before creating a new one.

For a bad release, use [dashboard rollback](https://render.com/docs/rollbacks) to select a known-good online deploy if available. This disables Auto-Deploy. Verify saved environment settings separately, rerun health and admission checks, and reconcile production with the approved fix before re-enabling Auto-Deploy. If no prior online deployment exists, suspend the service and fix on dev. Never point the service at main or dev.
