# مين اللاعب؟

Choose 2–24 players. For team play select an even number of at least four. The lobby alternates participants between the two teams. In buzzer mode choose a separate connected judge.

The server selects 1–40 distinct players. The default is ten rounds from the easiest pool. The four difficulty tiers are approximate, based on the original game's stars, recorded appearances, market value and international experience. Mixed mode draws from all 800 players.

Each step reveals one club and its recorded year, every five seconds by default. The host can reverse the order. The final club stays open for at least ten seconds unless the judge advances early without awarding points. The judge cannot skip an active buzzer answer. Early correct answers are worth 500, 400, 300 or 200 points. The fifth and subsequent clubs and the last club on any route are worth 100 points. After an early result, remaining clubs appear one at a time every 700 ms until the route ends or the controller advances.

- **Writing** — The first correct answer received wins. Each player or team gets one attempt per reveal. Use the English name, surname, Arabic display name or a supported nickname. Accents, spaces and common Arabic spelling variants are normalized. Alternate transliterations can still differ. Use a judge if you prefer verbal answers.
- **Buzzer** — The first valid press freezes the clue clock for up to ten seconds. The judge sees the answer and marks the response. A wrong answer or answer timeout deducts 50 game points from that player or team and blocks that side until the next clue. Scores can go negative. Letting a clue expire without buzzing costs nothing. Other sides get the remaining time. When everyone misses, the next clue opens.
- **Repeat player** — While clues are open and nobody is answering, the judge can replace the footballer at the same difficulty. This restarts the same round, refunds its penalties and hints, and excludes the discarded name for this match. The game reserves enough names to finish all remaining rounds.
- **Wager** — Each side starts with 1,000 virtual coins. Lock one guess per round with 1–500 coins up to the current balance. Correct answers earn the stake times the displayed multiplier (5 down to 1). Wrong answers lose the stake. Passing costs nothing. Results stay private until all solvent sides commit or time expires.

The four optional hints cost 50 points each immediately. Teammates share hints, attempts and score. The host resolves tied results. Official completion awards one session point to every member of the winning side. Cancellation awards none.

## Data

The bundled server-only bank is `data/careers.json`. It now contains 800 players (the original 500 curated entries preserved, plus 300 generated from the same local Transfermarkt snapshot) with selected club milestones through December 2025, including some loan spells and early or reserve teams. The newer 300 Arabic display names use a deterministic transliteration and still merit editorial review. A year marks a recorded appearance, move or selected milestone. Gaps, omitted short spells and repeated clubs are possible. These are clues, not complete contract histories. Display badges use original letter designs. See [docs/CONTENT-REFERENCE.md](docs/CONTENT-REFERENCE.md) for verification limits.

The source is the [dcaribou Transfermarkt dataset](https://github.com/dcaribou/transfermarkt-datasets) (CC0) with local Arabic aliases and selected manual corrections. The existing Thirty bank helps identify familiar names. Its original records are unchanged. The application never downloads data at runtime.

Optional offline developer rebuild with Python 3 requires the matching players, clubs, appearances and transfers CSV gzip files in `output/career`. Run `python scripts/career-bank.py`; it preserves existing `data/careers.json` entries and `scripts/career-names.json` aliases and appends up to 800 players. The appearance cache and Arabic name map are snapshot-specific. For a new snapshot regenerate the cache in a fresh directory, review names/careers and verify transfers after 2025-12-31 before replacing the bundled bank.
