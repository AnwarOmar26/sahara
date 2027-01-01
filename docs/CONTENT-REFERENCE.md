# Sahara content reference and expansion audit (2027-01-01)

This file records the provenance and verification limits of the content banks. It is intentionally explicit: most newly authored questions are **editorial-offline** and have not been individually checked against a live external source. Do not describe them as externally verified unless that check actually happens.

## Preserved sources

- `data/quiz-imported.json`, `data/quiz-curated.json`, `data/quiz-party.json`, `data/bluff.json`, `data/bluff-party.json`, `data/coins.json`, `data/taboo.json`, `data/drawing-prompts.json`, `data/artist-words.json`, `data/bara-original.json` and `data/thirty-original.json` remain in the repository.
- The three original HTML games (`tahaddi_althalatheen_auction_open_2026_27-1.html`, `bara_elsalfe_scores.html`, `mafia_public_voting_updated.html`) and their `data/import-manifest.json` hashes are untouched.
- Existing source URLs in `data/bluff.json` (MBL octopus references, NASA Venus/Uranus facts, GS1 barcode history) with their original checked date `2026-11-11` are retained. These were pre-existing checks, not new verification claims for the 2027 expansion.
- Football career source: local CC0 [dcaribou/transfermarkt-datasets](https://github.com/dcaribou/transfermarkt-datasets) CSV snapshot already present under ignored `output/career/` (players, clubs, appearances, transfers), with milestones dated through **2025-12-31**. The first 500 curated players and manual routes were preserved; 300 additional players were generated from the same snapshot by [scripts/career-bank.py](../scripts/career-bank.py). In the 2027-01-01 editorial pass, 199 of the new 300 Arabic display names were corrected to recognized football spellings, two new cards had reserve/youth club entries removed, and 55 levels were reclassified (42 new cards plus 13 clear outliers in the existing 500). Remaining uncertain names and post-2025 updates are listed in [CONTENT-VERIFICATION.md](../CONTENT-VERIFICATION.md).

## Newly authored expansion files

| File | Content | Effective count | Source metadata |
| --- | --- | --- | --- |
| `data/quiz-party-expansion.json` | Party Quick/Finger MCQs | 365 additions reviewed + **93** added → **458** expansion additions, **500** party pool | `editorial-offline`, stable general knowledge; 48 existing additions corrected; difficulty **300 easy / 150 medium / 50 hard** overall; not individually externally verified |
| `data/bluff-party-expansion.json` | Party Bluff prompts | 210 additions → **250** party pool | `editorial-offline`; 15 wording/fact/clue fixes; host resolves disputed answers |
| `data/coins-expansion.json` | Numerical estimates | 293 additions → **393** total (210 party-easy) | `editorial-offline`; 24 wording, unit, ambiguity and duplicate fixes (including marathon/tennis/enumeration units); stable dates/measurements and everyday calculations |
| `data/taboo-expansion.json` | Taboo cards | 320 additions → **400** total | `editorial-offline`; **all 320 fifth forbidden words rewritten** to meaningful related terms, 16 extra generic first-four terms removed, answer-component/duplicate fixes; validator now rejects generic filler in expansion cards |
| `data/drawing-prompts-expansion.json` | Telephone scenarios | 321 additions → **441** total | `editorial-offline` creative prompts; 6 prompts repaired (typo/noun-only/nonsense entries) |
| `data/artist-words-expansion.json` | Fake Artist words | 310 additions → **470** total | `editorial-offline` drawable words; 9 near-duplicate/abstract words replaced |
| `data/bara-expansion.json` | Bara topics/words | +7 categories → **17** topics, **1,069** words | original 10 topics / 671 words preserved; 3 original topics extended; 398 expansion items after removing alias duplicates, typos and off-theme entries |
| `data/thirty-expansion.json` | Thirty knowledge, auction and football-career pools | +121 knowledge, +21 auction, +7 career clues | original `thirty-original.json` preserved; merged in `server/games/thirty.ts`; 69 → 65 original career clues after runtime dedupe; football-knowledge and Clash-knowledge sets rewritten to avoid duplicates and terminology errors; auction correction lists fixed |

### Verification coverage

- Structural validation (`npm run validate:content`) checks unique IDs and normalized prompts, four distinct quiz options with exactly one answer, valid categories/difficulties, numeric coin answers, five unique Taboo forbidden words excluding the answer and answer components, no generic filler words in expansion Taboo cards, independent unique drawing banks, chronological career clubs, Arabic names, and Bara word uniqueness.
- Full offline editorial review (2027-01-01): all expansion banks were reviewed for spelling/grammar, natural Lebanese phrasing, ambiguity, multiple valid answers, giveaway/obvious distractors, repetitive templates and terminology. The earlier 120-record sample is retained at `output/content-expansion/editorial-sample.json`; the full pass corrected 48 existing quiz additions and added 93 new ones (500 party quiz total), 15 Bluff items, 24 Coins items, 6 Telephone prompts, 9 Artist words, Bara duplicates/off-theme items, 320 Taboo fifth forbidden words (plus 16 extra generic terms), all new Thirty football/Clash knowledge sets and auction lists, 199 new career Arabic names, and 55 career levels. Details and representative examples are in `PROGRESS.md`.
- **Clash Royale `تعويضات` vs `تعويذات`:** live/source banks use the correct `تعويذات`; no `تعويضات` occurs in game data. The wrong spelling existed only in the previous turn's report summary. Related new Clash terminology/classification fixes are documented in [CONTENT-VERIFICATION.md](../CONTENT-VERIFICATION.md).
- **Not externally verified:** all 500 party quiz questions in the live party pool (including the 93 new ones), 210 new Bluff questions, 293 new Coins estimates, 310 new Artist words, 321 new drawing prompts, new Thirty items, the rewritten Taboo terms, and the new career entries' Arabic names/levels. The new expansion records intentionally avoid fabricated citation URLs. **Do not describe them as externally verified.**
- **Verification backlog:** [CONTENT-VERIFICATION.md](../CONTENT-VERIFICATION.md) lists the 21 previously flagged 2026/2026–27 source records (with source IDs, Thirty mirrors and existing answers), additional 2025–2027 source records, newly authored potentially changing facts, suspicious factual answers, uncertain Arabic career names, Clash terminology checks, all career cards ending in 2025, and a next-phase workflow. No live web research was performed in this pass; earlier attempts to search returned HTTP 403, so no verification date is claimed.
- **Career latest-transfer limit:** the bundled career snapshot ends at 2025-12-31. No 2026 or 2027 transfer rumours were added. Confirm the newest confirmed transfers, clubs and retirements against official league/club announcements before the next content release. The new-300 Arabic names were improved from recognizable football usage in 199 cases; 101 unchanged names and the remaining uncertain spellings listed in `CONTENT-VERIFICATION.md` still merit native-source checks.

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
