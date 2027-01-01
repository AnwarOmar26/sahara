# Sahara content reference and expansion audit (2027-01-01)

This file records the provenance and verification limits of the content banks. It is intentionally explicit: most newly authored questions are **editorial-offline** and have not been individually checked against a live external source. Do not describe them as externally verified unless that check actually happens.

## Preserved sources

- `data/quiz-imported.json`, `data/quiz-curated.json`, `data/quiz-party.json`, `data/bluff.json`, `data/bluff-party.json`, `data/coins.json`, `data/taboo.json`, `data/drawing-prompts.json`, `data/artist-words.json`, `data/bara-original.json` and `data/thirty-original.json` remain in the repository.
- The three original HTML games (`tahaddi_althalatheen_auction_open_2026_27-1.html`, `bara_elsalfe_scores.html`, `mafia_public_voting_updated.html`) and their `data/import-manifest.json` hashes are untouched.
- Existing source URLs in `data/bluff.json` (MBL octopus references, NASA Venus/Uranus facts, GS1 barcode history) with their original checked date `2026-11-11` are retained. These were pre-existing checks, not new verification claims for the 2027 expansion.
- Football career source: local CC0 [dcaribou/transfermarkt-datasets](https://github.com/dcaribou/transfermarkt-datasets) CSV snapshot already present under ignored `output/career/` (players, clubs, appearances, transfers), with milestones dated through **2025-12-31**. The first 500 curated players, Arabic names and manual routes were kept verbatim; 300 additional players were generated from the same snapshot by [scripts/career-bank.py](../scripts/career-bank.py).

## Newly authored expansion files

| File | Content | Effective count | Source metadata |
| --- | --- | --- | --- |
| `data/quiz-party-expansion.json` | Party Quick/Finger MCQs | 365 additions → **407** party pool | `editorial-offline`, stable general knowledge; not individually externally verified |
| `data/bluff-party-expansion.json` | Party Bluff prompts | 210 additions → **250** party pool | `editorial-offline`; host resolves disputed answers |
| `data/coins-expansion.json` | Numerical estimates | 293 additions → **393** total (210 party-easy) | `editorial-offline`; stable dates/measurements and everyday calculations |
| `data/taboo-expansion.json` | Taboo cards | 320 additions → **400** total | `editorial-offline`; five forbidden words per card |
| `data/drawing-prompts-expansion.json` | Telephone scenarios | 321 additions → **441** total | `editorial-offline` creative prompts |
| `data/artist-words-expansion.json` | Fake Artist words | 310 additions → **470** total | `editorial-offline` drawable words |
| `data/bara-expansion.json` | Bara topics/words | +7 categories → **17** topics, **1,076** words | original 10 topics / 671 words preserved; 3 original topics extended |
| `data/thirty-expansion.json` | Thirty knowledge, auction and football-career pools | +121 knowledge, +21 auction, +7 career clues | original `thirty-original.json` preserved; merged in `server/games/thirty.ts`; 69 → 65 original career clues after runtime dedupe |

### Verification coverage

- Structural validation (`npm run validate:content`) checks unique IDs and normalized prompts, four distinct quiz options with exactly one answer, valid categories/difficulties, numeric coin answers, five unique Taboo forbidden words excluding the answer, independent unique drawing banks, chronological career clubs, Arabic names, and Bara word uniqueness.
- Manual editorial sample: **120 records** across all 13 content types/pools (`output/content-expansion/editorial-sample.json`): 12 party quiz, 6 imported quiz, 10 party Bluff, 6 full Bluff, 10 Coins, 8 Taboo, 10 Telephone, 10 Artist, 12 Bara category samples, 9 Thirty knowledge, 9 Thirty auction, 6 Thirty careers and 12 career cards. Spot checks looked for invalid options, cryptic wording, duplicate answers, chronology and Arabic naturalness. No structural defects were found in the sample; several new career transliterations (for example rough automatic spellings) and a handful of source-derived future-year items remain flagged for human editorial polish.
- **Not externally verified:** all 365 new quiz MCQs, 210 new Bluff questions, 293 new Coins estimates, 320 new Taboo cards' fifth broad forbidden term where programmatically added, 310 new Artist words, 321 new drawing prompts, new Thirty items, and the 300 new career entries' Arabic transliterations. The new expansion records intentionally avoid fabricated citation URLs.
- **Withheld / flagged historical source records:** 21 questions in the existing imported/Thirty source mention 2026 events or 2026/27 outcomes (for example World Cup 2026 results, 2026 Ballon d'Or and late-2026 Clash Royale updates). They are preserved in the historical source files but should be externally re-verified or updated before being treated as confirmed current facts. Attempted live web search during this pass returned HTTP 403, so no verification date is claimed for them.
- **Career latest-transfer limit:** the bundled career snapshot ends at 2025-12-31. No 2026 or 2027 transfer rumours were added. Confirm the newest confirmed transfers, clubs and retirements against official league/club announcements before the next content release.

## Duplicate and correction log

- Removed from the live imported pool (source JSON preserved): `original-football-h-33` (exact duplicate of `original-football-q-1`) and `original-football-q-61` (exact duplicate of `original-football-h-6`).
- Removed at runtime from Thirty football careers while preserving the original HTML export: duplicate Neymar, Higuaín, Di María and Ibrahimović clues (69 → 65 effective).
- Removed duplicate normalized artist additions (2) and duplicate Bara extension words while merging; source blocks remain intact.
- Existing Clash Royale live corrections and the dated 2025 Furnace auction wording in `server/banks.ts` are preserved.

## Repetition and performance references

- Shared normalization and selection history live in [server/content.ts](../server/content.ts) and `Room.context().pick` in [server/room.ts](../server/room.ts); snapshots keep `used` history up to 1,500 normalized keys, well above every current pool size.
- Deterministic simulation results: [scripts/content-simulation.ts](../scripts/content-simulation.ts) → `output/content-expansion/simulation.json`.
- Before/after data size, startup, memory and selection timings: `output/content-expansion/metrics-before.json` and `metrics-after.json` (generated with `scripts/content-metrics.ts`).
- Lightweight validation command: `npm run validate:content` (`scripts/validate-content.mjs`). It is development-only; runtime actions do not run validation.
