# Development setup

## Essentials for a fresh checkout

Use Git and [Node.js](https://nodejs.org/) 24+ with bundled npm. Windows is the verified environment. Install [Git](https://git-scm.com/downloads) and Node from their official distributions if missing. The original machine reported Git 2.56.0.windows.4, Node 26.13.0 and npm 11.20.0. These are observed versions, not exact pins. No separate database service is required.

From the project root, check for uncommitted work before switching branches. Use `dev` for all development and fixes. Preserve `main` permanently at the original LAN release `v0.1.0`. The future `production` branch will be created from an approved `dev` commit for Render Auto-Deploy only when deployment is authorized. See [CLOUD.md](CLOUD.md).

```sh
git status -sb
git switch dev
npm ci
npm run build
npm start
```

Use `npm.cmd` on Windows if needed. The Windows equivalents are `setup.bat` for installation/build and `start.bat` for serving. The launcher builds only if the bundle is absent. Rebuild after frontend changes. `start.ps1` is optional. Keep the terminal running. See [LOCAL-PLAY.md](LOCAL-PLAY.md) for joining, host controls, firewall and Wi-Fi troubleshooting.

- `npm run dev` runs the TypeScript server via tsx on port 5050. It does not watch files or start Vite. Restart for server edits using an isolated test session.
- For optional UI hot reload, run `npx --no-install vite` in a second terminal. [vite.config.ts](vite.config.ts) proxies API and socket traffic. Check host/origin guards if the proxy fails. The verified phone path uses the built frontend on the server.
- `npm run build` runs strict TypeScript checking then Vite into `dist/`. `npm start` serves that build with the same tsx backend. Keep development dependencies installed for tsx. LAN is the default. Phase 3A/3B cloud lifecycle, authentication and invitation configuration is documented in [CLOUD.md](CLOUD.md). No production branch or deployment is configured.

## Project-local packages

[package.json](package.json) defines scripts and [package-lock.json](package-lock.json) pins dependency resolution. Use `npm ci` on a clean checkout with network access. It replaces node_modules. Avoid unrelated lockfile changes. Check installed versions with `npm ls --depth=0`.

| Purpose | Packages observed at handover |
|---|---|
| Server and transport | Express 5, Socket.IO server/client 4.8, Zod 4, qrcode 1.5, built-in node:sqlite |
| Interface | React and React DOM 19, Lucide React, Fontsource Noto Sans Arabic, Tailwind CSS 4 |
| Build and editing | TypeScript 5.9, tsx 4, Vite 6, React and Tailwind Vite plugins, type definitions, Prettier 3 |
| Tests | Node test runner, Socket.IO client and @playwright/test 1.65 |

No global TypeScript, Vite, Playwright CLI, Phaser or GSAP installation is needed. Earlier GSAP guidance was reviewed. The shipped UI uses CSS, native Web Animations and Web Audio.

## Verification

- `npm test` runs the TypeScript tests in `tests/*.test.ts` using tsx and Node. `npm run check` builds first.
- `npm run benchmark -- --label before --players 6,10,20 --runs 3 --out output/benchmarks/before.json` runs the isolated Quick-game benchmark harness ([scripts/benchmark.ts](scripts/benchmark.ts) and [scripts/benchmark-server.ts](scripts/benchmark-server.ts)). Performance runs are uninstrumented by default. Use a separate `--instrument-sql` run only to audit SQL counts; never mix it with performance numbers. Compare saved reports with `npm run benchmark -- --compare output/benchmarks/before.json output/benchmarks/after.json`; comparisons reject mismatched schemas, modes, schedules or conditions. Reports record accepted, rejected, timed-out and transport-error commands separately. Use isolated temporary/in-memory runs only; never attach it to an active party. Defaults replicate the documented normal and burst schedules; override `--runs`, rounds or timing for a quick or extended smoke run.
- Install [Google Chrome](https://www.google.com/chrome/) separately for browser tests. [playwright.config.ts](playwright.config.ts) expects installed Chrome on Windows or an executable specified via `CHROME_PATH`. A downloaded Playwright browser alone does not override that setting.
- Run `npm run check` then `npm run test:browser`. Playwright starts [an isolated server](tests/browser-server.ts) on loopback ports 5057 (LAN HTTP) and 5058 (cloud HTTPS). Leave both free. The harness needs OpenSSL on PATH or bundled with Git for Windows. It generates an ephemeral certificate in memory. Only local cloud test contexts accept it. One headless worker uses a 390 × 844 default viewport and isolated browser contexts. These are simulations.
- Optional `node --import tsx scripts/smoke.ts` checks the production bundle, QR endpoint and private-file isolation on LAN port 5050. Run only on trusted Wi-Fi with the port free. It starts its own server.
- For content maintainers, `npm run extract` regenerates imported data. Review changes against [LOCAL-PLAY.md](LOCAL-PLAY.md). Python 3 is optional for the offline career rebuild described in [CAREER.md](CAREER.md). Python 3.14.5 was present. Required external CSV inputs and caches are outside Git. Do not run generators during ordinary setup.

## Agent migration inventory

The following describes the previous environment. Availability does not establish use on every task.

| Tool or integration | Evidence and transfer |
|---|---|
| Windows PowerShell, Git, Git Credential Manager and ripgrep | Used for repository work, searches and publication. Git for Windows provides Git tooling. [ripgrep](https://github.com/BurntSushi/ripgrep) is optional. Git authentication stays local. |
| VS Code with OpenAI Codex | Prior development harness. Extension `openai.chatgpt` was installed. Optional reinstall with `code --install-extension openai.chatgpt` for VS Code only. Codex CLI 0.180.0-alpha.5.1 was also present. Its original installation method is unverified. The audio extension was present with no confirmed project use. |
| GitHub connector, GitHub REST and Git | Account and repository checks, repository creation and pushes. A Git remote and authorized Git credentials suffice for ordinary branch work. GitHub CLI was not found on PATH. |
| Browser, search and image inspection | Playwright tests used the npm package and installed Chrome. The prior assistant also used built-in web search and local image viewing. No separate Playwright MCP server is evidenced. |
| Local skill packs | The ignored .agents/skills directory contained frontend-app-builder, game-playtest, game-studio, game-ui-frontend, phaser-2d-game, playwright, security-best-practices, sprite-pipeline and web-game-foundations. Exact upstream revisions, installation commands and invocation history are unverified. No pack is required to run the project. |

Earlier agent environments also exposed user-level design, animation and review skills. Requested names alone do not prove use. No complete historical MCP configuration, skill manifest or installation log is tracked. Do not copy credential stores, assistant caches, local profiles or unrelated tool bundles into Git.

Optional sources include [Python](https://www.python.org/downloads/) for data work, [VS Code](https://code.visualstudio.com/) for editing and [Git Credential Manager](https://github.com/git-ecosystem/git-credential-manager) for Git authentication. The previous Codex session used its GitHub connector for account and repository checks, shell access for local work and a temporary Node/Socket.IO load driver. No external benchmark package, MCP server or editor extension is required for the documented commands.

## T3 Code

Open the checkout on dev. Select the intended Codex or OpenCode provider and authenticate through the local harness. DeepSeek V4.1 Flash is the requested OpenCode model. Its availability, T3 integration, model identifiers and installation steps were not verified here. Neither T3 nor OpenCode was found by its short CLI name on the original PATH. Check the chosen environment before relying on native instruction discovery.

Have either agent read [AGENTS.md](AGENTS.md) and [PROGRESS.md](PROGRESS.md) explicitly. Use one writer per checkout and check Git status when switching. No assistant history, provider login, tool permissions or ignored assets travel with a clone. No AI provider is used by the game itself.
