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
- [Independent factual checks](FACT-CHECKS.md) cover the 21 flagged source facts, selected follow-ups, and Career evidence. The [base comparison](career-audit.csv) is a record of matches and gaps before live overrides. Expansion metadata describes the original offline authoring process. Only the cited facts have external support.
- The base snapshot cutoff remains 2025. The server loads 89 additional 2026 milestones, corrects three senior debuts and suppresses an administrative return. The latest club clue need not be a current employer.

## Duplicate and correction log

- Finger now admits 254 of 357 imported rows, or 796 total with the full quiz pool. The exclusion list in server/banks.ts retains one version of repeated football results and Clash clues across banks. Thirty uses indices within each difficulty to avoid renumbering the export. Effective knowledge counts are 101 easy, 165 medium and 177 hard.
- Initially removed from the live imported pool (source JSON preserved): `original-football-h-33` (exact duplicate of `original-football-q-1`) and `original-football-q-61` (exact duplicate of `original-football-h-6`).
- Removed at runtime from Thirty football careers while preserving the original HTML export: duplicate Neymar, Higuaín, Di María and Ibrahimović clues (69 → 65 effective).
- Removed duplicate normalized artist additions (2) and duplicate Bara extension words while merging; source blocks remain intact.
- Existing Clash Royale live corrections and the dated 2025 Furnace auction wording in `server/banks.ts` are preserved.

## Overnight new-game banks (2027-01-01)

| File | Content | Effective count | Source metadata |
| --- | --- | --- | --- |
| `data/spectrum-bank.json` | Wave opposing spectrum pairs | **160** pairs | `editorial-offline`; original Lebanese Arabic pair concepts; subjective party content, not externally fact-checked |
| `data/laugh-prompts.json` | Laugh open-ended comedy prompts | **260** prompts | `editorial-offline`; original light party prompts; subjective humor, not externally verified |
| `data/court-cases.json` | Court case titles, charges and evidence | **155** cases / **315** evidence lines | `editorial-offline`; every case has ≥2 coherent related evidence lines, unique title/charge/evidence; fictional party cases, no real persons or factual claims |
| `data/message-keywords.json` | Secret Message private keywords (4 per team, 8 per match) | **916** words/phrases | `editorial-offline`; independently reviewed familiar Arabic words/phrases; normalized-unique under stronger obvious-variant normalization (alef/ya/ta-marbuta/hamza/repeated-letter collapse); two odd/ambiguous entries (`إخطبوطية`, `سوس`) replaced with everyday `فأر`, `تونة`; no unnecessary replacements |
| `data/missions.json` | Secret Mission social missions | **220** missions | `editorial-offline`; original safe party social tasks, trust-based completion |
| `server/games/hotpotatoChallenges.ts` | Procedural interactive Hot Potato puzzles | **15** mechanics × **3** difficulties; 13 unrelated-word categories × 8 words, 6 colour cues, 8 shape cues | Original procedural Arabic generators with seeded-RNG support; public puzzle data is separated from server answer keys, with exported public solvers/validators; type order drawn through `Context.pick` |

- Validation (`scripts/validate-content.mjs`): 0 errors / 0 warnings. Checks: Wave ≥150 unique unordered pairs and Arabic sides; Laugh ≥250 unique normalized prompts; Court ≥150 unique cases with ≥2 unique Arabic evidence lines each; Message 900+ normalized-unique Arabic-only keywords with stronger obvious-variant uniqueness and length 2–20; Mission ≥200 unique normalized Arabic missions; Hotpotato 15 distinct interactive types with Arabic prompts/titles across all 3 difficulties (540 validated generator samples), no answer-key leakage, public solver accepted and incomplete answer rejected, procedural variation in all 15 types.
- Deterministic repetition simulations (`scripts/content-simulation.ts`): Wave 20×8 = 160 draws → 160 unique, 0 immediate repeats; Laugh 25×10 = 250 draws → 250 unique, 0 immediate; Court 20×8 = 160 draws from 155 → 155 unique, 5 repeats only after exhaustion, 0 immediate, min gap 100; Message 92×10 = 920 draws from 916 → 916 unique, 4 repeats only after exhaustion, 0 immediate, min gap 48; Message team keyword sets 116×8 = 928 draws from 916 → 916 unique, 12 repeats only after exhaustion, 0 immediate, min gap 68 (engine additionally guarantees all 8 keywords per match distinct); Mission 22×10 = 220 draws → 220 unique, 0 immediate; Hotpotato 8×15 = 120 draws from 15 types → 0 immediate repeats, renewal works; Hotpotato interactive generators 15 types × 3 difficulties × 100 = **4,500 samples**, **3,837 unique public puzzles**, public solver accepted 4,500/4,500, all valid wrong samples rejected, all incomplete samples rejected.
- Content provenance and generation tests: `tests/hotpotato.test.ts` runs **4,050 deterministic seeded generator samples** (15 types × 3 difficulties × 90) checking public solvability, correct/wrong/incomplete validation, difficulty scaling, uniqueness/clarity constraints and privacy stripping; the larger validation/simulation counts above are separate deterministic runs.
- No new game content was verified against external sources because these banks are subjective party prompts/keywords/missions and fictional cases. Existing factual banks/career provenance remains as documented above.

## Repetition and performance references

- Shared normalization and selection history live in [server/content.ts](../server/content.ts) and `Room.context().pick` in [server/room.ts](../server/room.ts); snapshots keep `used` history up to 1,500 normalized keys, well above every current pool size.
- History renews the eligible keys on exhaustion and excludes the previous draw when there is a choice. Other categories keep their history. Word boundaries, several arithmetic operators and medial hamza are significant. Pre-change snapshots still contain old normalized keys, so an old question may recur across a version upgrade.
- Deterministic simulation results: [scripts/content-simulation.ts](../scripts/content-simulation.ts) → `output/content-expansion/simulation.json`.
- Before/after data size, startup, memory and selection timings: `output/content-expansion/metrics-before.json` and `metrics-after.json` (generated with `scripts/content-metrics.ts`).
- Lightweight validation command: `npm run validate:content` (`scripts/validate-content.mjs`). It is development-only; runtime actions do not run validation.
