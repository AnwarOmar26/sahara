# Sahara content verification backlog (prepared 2027-01-01)

This is the hand-off backlog for the external factual verification phase. It lists every record that was identified as time-sensitive, potentially changing, suspicious, translation-dependent, or otherwise needing an outside source.

**Status of this pass:** offline editorial review only. No live web research or external citation was performed, and no record below is claimed as externally verified. Existing source records keep their original `verified: false` markers where present. Do not treat an item as confirmed until a researcher checks the cited source/question against official league, club, tournament, publisher or reference material and records the checked date and source URL in a future update.

Exact data files: `data/quiz-imported.json`, `data/thirty-original.json`, `data/quiz-party-expansion.json`, `data/bluff-party-expansion.json`, `data/coins-expansion.json`, `data/artist-words-expansion.json`, `data/drawing-prompts-expansion.json`, `data/taboo-expansion.json`, `data/bara-expansion.json`, `data/thirty-expansion.json`, `data/careers.json`, and the source HTML `tahaddi_althalatheen_auction_open_2026_27-1.html`.

## Clash Royale terminology investigation: تعويضات vs تعويذات

- A search of live game data and source banks (`data/`), `server/`, `client/`, `scripts/` and tests finds **no occurrence of `تعويضات`**; the only occurrence in the repository is this investigation note.
- The live/source files use **`تعويذات`** (spells): `data/thirty-original.json` (`A.clash[0][0]`, line 3021: `سمِّ بطاقات تعويذات (Spells) في كلاش رويال.`), `data/thirty-expansion.json` (`auction.clash.easy[0].question`: `اذكر بطاقات تعويذات في كلاش رويال.`), and `auction.clash.hard[1].question`: `اذكر تعويذات تسبب ضرراً مباشراً في كلاش رويال.`
- The erroneous `تعويضات` wording appeared only in the previous turn's report summary, not in game content. It was corrected in that report's example and the data was left using the correct `تعويذات` term. No data edit was needed for this specific pair.
- Related classification fixes made in `data/thirty-expansion.json`: the new Clash knowledge cards were separated into spells (`تعويذة`) and troop/building cards (`بطاقة`/`مبنى`), duplicated cards/concepts were replaced, and the new auction answer pools now use the Arabic card names already present in the original bank where available. External confirmation of official Arabic Clash Royale card names and 2026 card/update details remains in the backlog below.

## 1. Previously flagged 21 time-sensitive records

These are the 21 distinct 2026/2026–27 fact records in the historical imported/Thirty source that were flagged before this pass. All are preserved in the source files; live pools still contain them unless a source record was already withheld as an exact duplicate. Thirty mirrors live in `data/thirty-original.json` and are included for verification. Exact source paths: `data/quiz-imported.json`, `data/thirty-original.json`, and `tahaddi_althalatheen_auction_open_2026_27-1.html` (the source of the `original-*` entries).

| # | `data/quiz-imported.json` ID(s) | `data/thirty-original.json` mirror | Existing answer | Question / why flagged |
| ---: | --- | --- | --- | --- |
| 1 | `original-football-q-68`, `original-football-h-0` | `Q.football[68]`, `HARD.football[0]` | `Spain` / `إسبانيا (Spain)` | 2026 men's World Cup winner: `من توّج بكأس العالم للرجال سنة 2026؟` / `من فاز بكأس العالم للرجال 2026؟` |
| 2 | `original-football-q-98`, `original-football-h-86` | `HARD.football[86]` (also `Q.football[98]`) | `Arsenal` | 2026 Champions League runner-up / opponent of Paris Saint-Germain in the 2026 final |
| 3 | `original-football-q-121` | `Q.football[121]` | `Argentina` | 2026 World Cup runner-up: `من خسر نهائي كأس العالم للرجال 2026؟` |
| 4 | `original-football-q-153` | `Q.football[153]` | `Paris Saint-Germain` | Team that beat Arsenal in the 2026 Champions League final |
| 5 | `original-football-h-1` | `HARD.football[1]` | `كيليان مبابي — 10 أهداف (Kylian Mbappé — 10 goals)` | 2026 World Cup Golden Boot winner and goal count |
| 6 | `original-football-h-2` | `HARD.football[2]` | `رودري (Rodri)` | 2026 World Cup Golden Ball winner |
| 7 | `original-football-h-3` | `HARD.football[3]` | `أوناي سيمون (Unai Simón)` | 2026 World Cup Golden Glove winner |
| 8 | `original-football-h-4` | `HARD.football[4]` | `باو كوبارسي (Pau Cubarsí)` | 2026 World Cup young player award winner |
| 9 | `original-football-h-5` | `HARD.football[5]` | `هاري كين (Harry Kane)` | 2026 men's Ballon d'Or winner |
| 10 | `original-football-q-61` (withheld duplicate), `original-football-h-6` | `Q.football[61]`, `HARD.football[6]` | `Paris Saint-Germain` / `باريس سان جيرمان (Paris Saint-Germain)` | 2025/26 Champions League winner |
| 11 | `original-football-h-7` | `HARD.football[7]` | `أرسنال (Arsenal)` | 2025/26 Champions League runner-up |
| 12 | `original-football-h-8` | `HARD.football[8]` | `أرسنال (Arsenal)` | 2025/26 Premier League winner |
| 13 | `original-football-h-9` | `HARD.football[9]` | `كوفنتري سيتي وهال سيتي وإيبسويتش تاون (Coventry City, Hull City and Ipswich Town)` | Three clubs promoted to the Premier League for 2026/27 |
| 14 | `original-football-h-10` | `HARD.football[10]` | `22 هدفاً (22 goals)` | Kylian Mbappé's World Cup goal total through end of 2026 |
| 15 | `original-football-h-11` | `HARD.football[11]` | `ليونيل ميسي — 21 هدفاً (Lionel Messi — 21 goals)` | Second-highest World Cup scorer through end of 2026 |
| 16 | `original-clash-h-0` | `HARD.clash[0]` | `عملاق المينيون (Minion Giant)` | Clash Royale rare card added September 2026 (flying, targets buildings) |
| 17 | `original-clash-h-1` | `HARD.clash[1]` | `ساحر الجليد البطل (Hero Ice Wizard)` | Clash Royale hero added September 2026 with ability `Frosty Fella` |
| 18 | `original-clash-h-2` | `HARD.clash[2]` | `الساحر الكهربائي البطل (Hero Electro Wizard)` | Clash Royale hero added October 2026 with ability `Surging Strikes` |
| 19 | `original-clash-h-3` | `HARD.clash[3]` | `العملاق المطوّر (Evolved Giant)` | Evolution added November 2026 that enrages below half health |
| 20 | `original-clash-h-4` | `HARD.clash[4]` | `المرآة المطوّرة (Evolved Mirror)` | November 2026 evolution copying the evolved version of the last played card |
| 21 | `original-clash-h-5` | `HARD.clash[5]` | `الألغاز اليومية (Daily Puzzles)` | November 2026 update's new daily puzzle mode |

### Additional source records from the same 2025–2027 window (verify together)

| Source | Record | Existing answer / question | Concern |
| --- | --- | --- | --- |
| `data/quiz-imported.json` | `original-football-q-122` | Hosts of 2026 World Cup: `United States, Canada and Mexico`; Thirty mirror `Q.football[122]` | Verify host format and 2026 tournament record; retained in source. |
| `data/quiz-imported.json` | `original-football-q-97` | 2025 Champions League runner-up: `Inter Milan`; Thirty `Q.football[97]` | Post-2024 result claim; verify. |
| `data/quiz-imported.json` | `original-football-h-85` | Opponent of Paris Saint-Germain in 2025 Champions League final: `Inter Milan`; Thirty `HARD.football[85]` | 2025 final result; verify. |
| `data/quiz-imported.json` | `original-football-q-108` | 2025 men's Ballon d'Or: `Ousmane Dembélé`; Thirty `Q.football[108]` | 2025 award claim; verify. |
| `data/quiz-imported.json` | `original-football-q-152` | Team that beat Inter Milan in 2025 Champions League final: `Paris Saint-Germain`; Thirty `Q.football[152]` | 2025 final result; verify. |
| `data/thirty-original.json` | `A.football[4]` | `سمِّ أندية من الدوري الإنجليزي الممتاز لموسم 2026–2027.` → 20-club list including promoted Coventry, Hull and Ipswich | Full 2026/27 league composition; high priority. |
| `data/thirty-original.json` | `A.football[5]` | Hosts of men's World Cup through 2026 → 19-country list including United States, Canada and Mexico | Confirm host list and any missing/extra hosts. |
| `data/thirty-original.json` | `A.football[41]` | `سمِّ جميع الأندية المختلفة التي فازت بدوري الأبطال بين 2025 و2026` → `[Paris Saint-Germain]`; `A.football[48]` runners-up → `[Inter Milan, Arsenal]` | Depends on flagged 2025/26 results. |
| `data/thirty-original.json` | `A.football[56]` | World Cup runners-up 2002–2026 → `[Germany, France, Netherlands, Argentina, Croatia]` | Verify list against actual runners-up; Argentina appears once even if it was also the flagged 2026 runner-up. |
| `data/thirty-original.json` | `A.football[61]` | World Cup winners 2002–2026 → `[Brazil, Italy, Spain, Germany, France, Argentina]` | Duplicates 2026 winner in the 2002–2026 range; verify. |
| `data/thirty-original.json` | `A.football[68]` | Champions League finalists 2021–2026 → `[Chelsea, Manchester City, Real Madrid, Liverpool, Inter Milan, Borussia Dortmund, Paris Saint-Germain, Arsenal]` | Depends on flagged 2025/26 finalists. |
| `tahaddi_althalatheen_auction_open_2026_27-1.html` | `OPEN_AUCTION_2026` block and linked auction rounds | 2026–27 season auction prompts and lists | Verify dates, promotion/relegation and roster assumptions against the current season before treating as confirmed. |

## 2. Newly authored records involving potentially changing facts

These are new or edited expansion records whose truth depends on leaders, rankings, records, ownership, competition rules or future events. They are not necessarily wrong; they need a dated external check before release.

| File | Record ID / path | Existing question and answer | Why it needs verification |
| --- | --- | --- | --- |
| `data/quiz-party-expansion.json` | `party-exp-273` | `شو اسم التطبيق الأشهر للفيديوهات القصيرة؟` → `TikTok` | "Most popular" is subjective and can change. |
| `data/quiz-party-expansion.json` | `party-exp-276` | `شو اسم الشركة المالكة لواتساب؟` → `Meta` | Corporate ownership can change. |
| `data/quiz-party-expansion.json` | `party-exp-279` | `شو اسم مؤسس مايكروسوفت؟` → `بيل غيتس` | Microsoft had two co-founders (Bill Gates and Paul Allen); wording is singular. |
| `data/quiz-party-expansion.json` | `party-exp-280` | `شو اسم الرئيس التنفيذي الشهير لشركة تسلا؟` → `إيلون ماسك` | Executive role can change. |
| `data/quiz-party-expansion.json` | `party-exp-283` | `شو اسم أشهر محرك بحث على الإنترنت؟` → `Google` | Subjective/market-share claim. |
| `data/quiz-party-expansion.json` | `party-exp-350` | `من هو الهداف التاريخي للدوري الإنجليزي الممتاز؟` → `آلان شيرر` | All-time record can be broken. |
| `data/quiz-party-expansion.json` | `party-exp-407` | `شو اسم الشركة المالكة لموقع يوتيوب؟` → `Google` | Corporate ownership can change. |
| `data/quiz-party-expansion.json` | `party-exp-436` | `شو اسم الشركة اليابانية المطوّرة لسلسلة Final Fantasy؟` → `Square Enix` | Corporate structure/developer names can change. |
| `data/quiz-party-expansion.json` | `party-exp-441` | `شو اسم النادي الإسباني الأكثر تتويجاً بالدوري الأوروبي؟` → `إشبيلية` | Record can change. |
| `data/quiz-party-expansion.json` | `party-exp-35` | 2017 Lebanese election law using proportional representation → `2017` | Verify the exact law/date and whether "current" wording is avoided in future edits. |
| `data/bluff-party-expansion.json` | `bluff-party-exp-107` | Largest coffee-producing country → `البرازيل` | Annual production ranking can change. |
| `data/bluff-party-expansion.json` | `bluff-party-exp-108` | Largest cocoa-producing country → `ساحل العاج` | Annual production ranking can change. |
| `data/bluff-party-expansion.json` | `bluff-party-exp-109` | Largest rice-producing country → `الصين` | Annual production ranking can change; India is close in some measures. |
| `data/bluff-party-expansion.json` | `bluff-party-exp-110` | Largest olive-producing country → `إسبانيا` | Annual production ranking can change. |
| `data/bluff-party-expansion.json` | `bluff-party-exp-139` | Egyptian player who won African Player of the Year more than once → `محمد صلاح` | Award count can change; wording "more than once" is intended to age safely. |
| `data/bluff-party-expansion.json` | `bluff-party-exp-154` | Planet with most confirmed moons through 2025 → `زحل` | Explicitly dated 2025 record; new moon discoveries can change it. |
| `data/coins-expansion.json` | `coin-exp-29` | Number of Lebanese governorates → `8` | Administrative divisions can change (e.g. debated new governorates). |
| `data/coins-expansion.json` | `coin-exp-30` | NATO members through 2024 → `32` | Explicitly dated; membership can change. |
| `data/coins-expansion.json` | `coin-exp-38` | UNESCO World Heritage sites in Lebanon → `6` | New inscriptions can change the count; verify list and date. |
| `data/coins-expansion.json` | `coin-exp-40` | Arab League member states → `22` | Membership/suspension status can be politically sensitive. |
| `data/coins-expansion.json` | `coin-exp-85` | Teams in the 2026 World Cup → `48` | Confirm tournament format and final participation. |
| `data/coins-expansion.json` | `coin-exp-104` | Substitutions allowed in a modern official match → `5` | Competition rules can change. |
| `data/coins-expansion.json` | `coin-exp-117`, `coin-exp-173` | Oscar ceremonies through 2024/2025 → `96` / `97` | Counting method and future ceremonies; confirm the Academy's numbering. |
| `data/coins-expansion.json` | `coin-exp-142` | Main John Wick films through 2023 → `4` | Dated count; verify whether spin-offs/future sequels change the intended wording. |
| `data/thirty-expansion.json` | `knowledge.football.easy[9]` | Argentine player with most Ballons d'Or → `ليونيل ميسي` | Record can change. |
| `data/thirty-expansion.json` | `knowledge.football.easy[10]` | German club with most Bundesliga titles → `بايرن ميونيخ` | Record can change. |
| `data/thirty-expansion.json` | `knowledge.football.easy[11]` | Arab national team with most AFCON titles → `مصر` | Record can change. |
| `data/thirty-expansion.json` | `knowledge.football.medium[8]` | Belgian player who won English Premier League player award 2019/20 → `كيفن دي بروين` | Verify exact award name (PFA Players' Player of the Year) and wording. |
| `data/thirty-expansion.json` | `knowledge.football.medium[14]` | Coach with most Champions League titles → `كارلو أنشيلوتي` | Record can change. |
| `data/thirty-expansion.json` | `knowledge.football.hard[0]` | First player to score in five different World Cups → `كريستيانو رونالدو` | Record can be matched/surpassed; "first" remains historical but verify wording. |
| `data/thirty-expansion.json` | `knowledge.football.hard[1]` | National team with most AFC Asian Cup titles → `اليابان` | Record can change. |
| `data/thirty-expansion.json` | `knowledge.football.hard[2]` | Club with most Premier League titles → `مانشستر يونايتد` | Record can change. |
| `data/thirty-expansion.json` | `auction.football.easy[0]` | English clubs that won the Premier League list | Add any new champion; verify exact accepted list. |
| `data/thirty-expansion.json` | `auction.football.hard[0]` | Players who played for Barcelona list including `لامين يامال` | Current-player membership can change after 2025. |
| `data/thirty-expansion.json` | `knowledge.clash.*`, `auction.clash.*` | All new Clash knowledge questions and auction lists | Official Arabic card names, abilities, classification (spell vs troop vs building, rarity) and 2026 update contents need live game verification. |

## 3. Suspicious, ambiguous or externally dependent factual answers

| File | Record ID / path | Existing question / answer | Concern to verify |
| --- | --- | --- | --- |
| `data/quiz-imported.json` | `original-clash-h-6` | Source: legendary card that reflects damage → `الراهب (Monk)`; live `server/banks.ts` rewrites wording to a hero with `Pensive Protection` | Verify official ability name and Monk card classification. |
| `data/quiz-imported.json` | `original-clash-q-18` | Source: card carrying a hammer, targeting buildings and jumping the river → `راكبة الكبش (Ram Rider)`; live `server/banks.ts` rewrites to `راكب الخنزير (Hog Rider)` | Verify the live rewrite matches official card behaviour/name. |
| `data/quiz-party-expansion.json` | `party-exp-232` | Actor who played `جودة` in `ضيعة ضايعة` → `باسم ياخور` | Confirm character/cast mapping against reliable series credits. |
| `data/quiz-party-expansion.json` | `party-exp-345` | Egyptian player nicknamed `الملك المصري` → `محمد صلاح` | Nickname use varies; verify or replace with a less nickname-dependent clue. |
| `data/bluff-party-expansion.json` | `bluff-party-exp-184` | First country to recognize the United States → `المغرب` | Common trivia claim but historiographically debated (Dutch Republic/others); verify desired classroom answer. |
| `data/bluff-party-expansion.json` | `bluff-party-exp-194` | First probe to land successfully on Mars → `فايكنغ 1` | Mars 3 touched down earlier but lost contact; wording "successfully" matters. |
| `data/bluff-party-expansion.json` | `bluff-party-exp-5` | Country that invented instant noodles → `اليابان` | Momofuku Ando developed them in Japan (born in Taiwan); verify wording. |
| `data/bluff-party-expansion.json` | `bluff-party-exp-23` | Strongest bite among land animals → `التمساح` | "Land animal" vs reptile/saltwater crocodile wording; verify. |
| `data/bluff-party-expansion.json` | `bluff-party-exp-63` | Country famous for poutine → `كندا` | Quebec origin; acceptable as Canada but confirm expected specificity. |
| `data/bluff-party-expansion.json` | `bluff-party-exp-194`, `bluff-party-exp-204` | Mars landing and early sound-film records | Confirm exact historical wording; `The Jazz Singer` is a part-talkie/synchronized-sound landmark, not the first fully talking feature (wording now says first synchronized dialogue, verify). |
| `data/coins-expansion.json` | `coin-exp-38` | Lebanon UNESCO sites → `6` | Check current UNESCO list/date; new inscriptions can change count. |
| `data/coins-expansion.json` | `coin-exp-40` | Arab League members → `22` | Membership/suspension nuance. |
| `data/coins-expansion.json` | `coin-exp-102` | Official men's basketball weight approx kg → `0.62` | Official weight range differs slightly by competition; confirm approximate target. |
| `data/coins-expansion.json` | `coin-exp-109`, `coin-exp-112` | Real Madrid founded `1902`; Manchester United current name `1902` | Verify founding/renaming conventions and accepted year. |
| `data/coins-expansion.json` | `coin-exp-78` | NCAA men's basketball half length → `20` minutes | Women's NCAA uses quarters; question now specifies men, verify. |
| `data/thirty-expansion.json` | `knowledge.football.easy[7]` | 2019 AFC Asian Cup winner → `قطر` | Verify tournament result. |
| `data/thirty-expansion.json` | `knowledge.football.easy[5]` | 2021 AFCON winner → `السنغال` | Verify tournament year/result. |
| `data/thirty-expansion.json` | `knowledge.football.medium[1]` | Lewandowski 5 goals in 9 minutes in 2015 → `روبرت ليفاندوفسكي` | Verify exact match/season/competition (Bundesliga, Bayern vs Wolfsburg). |
| `data/thirty-expansion.json` | `knowledge.football.medium[7]` | 2018 World Cup young player award → `كيليان مبابي` | Verify official award name (FIFA Young Player Award). |
| `data/thirty-expansion.json` | `knowledge.football.medium[9]` | First Champions League winner under current format 1992/93 → `مارسيليا` | Verify competition naming/format history. |
| `data/thirty-expansion.json` | `knowledge.football.hard[3]` | 2022 World Cup Golden Glove → `إميليانو مارتينيز` | Verify official award name/winner. |
| `data/thirty-expansion.json` | `auction.football.medium[0]` | Spanish clubs that won La Liga list | Verify all listed clubs and accepted spelling; list may not be exhaustive. |
| `data/thirty-expansion.json` | `auction.football.medium[1]` | Players who played for Real Madrid list (now without Messi) | Verify every accepted name; keep list to confirmed players. |
| `data/thirty-expansion.json` | `auction.football.hard[1]` | Coaches who won the Champions League list | Verify every accepted name. |
| `data/thirty-expansion.json` | `auction.clash.easy/medium/hard`, `knowledge.clash.easy/medium/hard` | New Clash card/spell/building lists and names (e.g. `الأرشيرز`, `المينيون`, `عملاق الغوبلن`, `الحطاب`, `روح النار`, `روح الجليد`, `العنقاء`, `الأميرة`, `إكس بو`, `ملك الهياكل العظمية`) | Verify official Arabic localization names, rarities, targeting and abilities; do not publish as externally checked until confirmed. |
| `data/thirty-expansion.json` | `careers.easy/medium/hard` (7 clues) | Luís Suárez, Gareth Bale, Virgil van Dijk, Robert Lewandowski, Luka Modrić, Andrés Iniesta, Iker Casillas routes | Verify recent club/retirement status and exact club route against reliable career records. |

## 4. Uncertain Arabic football names (review after fixing 199 names)

`data/careers.json` (and mirrored `scripts/career-names.json`) had 199 of the 300 new entries corrected this pass; 101 new names were left unchanged. These are the remaining transliterations considered least certain because Arabic sports media uses more than one spelling. Confirm against an authoritative Arabic-language source before renaming; preserving IDs is mandatory.

| ID | English name | Current Arabic `ar` | Note |
| --- | --- | --- | --- |
| `career-256448` | Gianluca Mancini | جيانلوكا مانشيني | Italian `Mancini` can appear as مانشيني/مانسيني. |
| `career-477758` | Aaron Wan-Bissaka | آرون وان-بيساكا | Hyphen/spelling varies (وان بيساكا). |
| `career-188077` | Ryan Christie | ريان كريستي | `Christie` is commonly كريستي not تشريستي (corrected); confirm surname form. |
| `career-327757` | Krzysztof Piątek | كريستوف بيونتيك | Polish ą/ę transliteration varies. |
| `career-251106` | Enes Ünal | إينيس أونال | Turkish Ü spelling varies (أونال/أونال). |
| `career-429983` | Jørgen Strand Larsen | يورغن ستراند لارسن | Norwegian Jørgen can appear يورغن/يورغن. |
| `career-349599` | Pervis Estupiñán | بيرفيس إستوبينيان | Spanish ñ transliteration varies. |
| `career-182618` | Tiemoué Bakayoko | تيمويه باكايوكو | French first-name spelling varies. |
| `career-146227` | Jasper Cillessen | ياسبر سيلسن | Dutch Jasper/Cillessen variants. |
| `career-57071` | Péter Gulácsi | بيتر غولاتشي | Hungarian name variants. |
| `career-502676` | Giorgi Mamardashvili | غيورغي مامارداشفيلي | Georgian გიორგი transliteration varies. |
| `career-420210` | Lutsharel Geertruida | لوتشاريل خيرترويدا | Dutch G/H rendering varies. |
| `career-124419` | Odysseas Vlachodimos | أوديسياس فلاخوديموس | Greek χ rendering varies. |
| `career-106405` | Jeffrey Gouweleeuw | جيفري خاوفليو | Dutch surname less standardized in Arabic. |
| `career-730861` | Milos Kerkez | ميلوش كيركيز | Hungarian pronunciation/transliteration. |
| `career-56976` | Bibars Natcho | بيبراس ناتشو | Bibars/Bibras spelling varies. |
| `career-256267` | Vedat Muriqi | فيدات موريكي | Kosovo Albanian q rendering varies. |
| `career-347900` | Jerdy Schouten | جيردي شوتين | Dutch surname rendering varies. |
| `career-404418` | Dávid Hancko | دافيد هانكو | Slovak c/ch rendering varies. |
| `career-332798` | Roland Sallai | رولاند سالاي | Hungarian s rendering varies. |
| `career-333014` | Sander Berge | ساندير بيرغي | Norwegian Berge rendering varies. |
| `career-295330` | Kelechi Iheanacho | كيليتشي إيهيناتشو | Igbo name transliteration varies. |
| `career-578391` | Rayan Aït-Nouri | ريان آيت نوري | French/Arabic orthography varies. |
| `career-763079` | Abdukodir Khusanov | عبد القادر خوسانوف | Arabic media uses both عبد القادر and أبدوكودير. |
| `career-487474` | Francisco Conceição | فرانسيسكو كونسيساو | Portuguese ç/ão rendering can vary. |
| `career-207834` | Yassine Bounou | ياسين بونو | Often known as Bono; route trimmed to senior clubs. |

Also verify all 199 corrected names' official Arabic spellings during the external pass, especially `career-477758`, `career-188077`, `career-327757`, `career-251106`, `career-429983`, `career-57071`, `career-502676`, `career-106405`, `career-56976`, `career-487474`, and `career-256448`; the changes were made from recognizable football-media conventions without live lookup.

## 5. Other content needing external or editorial sources

- **Clash Royale live source corrections:** `server/banks.ts` applies manual corrections to `original-clash-q-18`, `original-clash-h-6`, `original-clash-h-18`, `original-clash-q-15`, `original-clash-q-11`, plus the dated Furnace auction wording (`original.A.clash[1][0]`). Verify these against official Clash Royale Arabic card/ability names and the August 2025 Furnace update date.
- **All newly authored factual trivia:** 500 combined party quiz items (93 added this pass plus 365 prior additions and 42 base/curated party items), 210 new Bluff prompts, 293 new Coins estimates, 321 new Telephone prompts, 310 new Artist words, Bara expansion categories, and Thirty expansion pools remain `editorial-offline`. The items in sections 1–3 are the highest-risk subset; sample-check the rest against reliable references before claiming verification.
- **Historical source banks:** `data/quiz-imported.json` entries carry `source.verified: false` in the source JSON; `data/thirty-original.json` has no live citation markers. The preserved Bluff source URLs in `data/bluff.json` retain their previous checked date `2026-11-11` and were not re-verified in this pass.
- **Football career data:** all 800 cards in `data/careers.json` come from the local Transfermarkt snapshot through **2025-12-31** (`scripts/career-bank.py`). Verify 2026/2027 transfers, loans, retirements, club names and current national teams. Two new cards had youth/reserve entries removed this pass (`career-173859` Davide Zappacosta removed `Isola Liri Yout`; `career-207834` Yassine Bounou removed `WAC Reserve`, `Atl. Madrileño` and `Atlético Madrid`) and should be checked against their senior career record.
- **Bara/Artist/Telephone terminology:** Egyptian/Levantine dish and cartoon names in `data/bara-expansion.json`, `data/artist-words-expansion.json`, `data/drawing-prompts-expansion.json` are culturally authored offline; native editorial review is recommended before release.
- **Suggested next-phase workflow:** use live official/league/Academy/Supercell sources, update this file with checked dates and URLs, then correct only evidence-backed records while preserving IDs and historical source files. Re-run `npm.cmd run validate:content`, `npm.cmd run check`, `npm.cmd run test:browser`, `scripts/content-simulation.ts`, and `git diff --check` after changes.

## Appendix A. Football cards ending in snapshot year 2025

The tables below enumerate every career card in `data/careers.json` whose last recorded club milestone is 2025. They are the most likely to need post-2025 transfer or retirement updates. The full clue route is stored in `data/careers.json`.

### New 300 cards with latest club entry in 2025

All of these cards use `scripts/career-bank.py` snapshot data ending 2025-12-31; verify 2026/27 transfers, loans and retirements. Full route text is in `data/careers.json`.

| ID | Player | Current Arabic name | Level | Latest clubs (last 3) |
| --- | --- | --- | --- | --- |
| `career-237662` | Breel Embolo | بريل إمبولو | medium | Mönchengladbach (2019) → Monaco (2022) → Stade Rennais (2025) |
| `career-272999` | Miguel Almirón | ميغيل ألميرون | medium | Atlanta (2017) → Newcastle (2019) → Atlanta (2025) |
| `career-274862` | Moses Simon | موسيس سيمون | hard | Levante (2018) → FC Nantes (2019) → Paris FC (2025) |
| `career-122043` | Héctor Herrera | هيكتور هيريرا | medium | Atlético Madrid (2019) → Houston (2022) → Toluca (2025) |
| `career-195736` | Florian Grillitsch | فلوريان غريليتش | hard | Hoffenheim (2023) → Real Valladolid (2025) → Braga (2025) |
| `career-327757` | Krzysztof Piatek | كريستوف بيونتيك | hard | Salernitana (2022) → Istanbul BBSK (2023) → Al-Duhail SC (2025) |
| `career-361914` | Nayef Aguerd | نايف أكرد | medium | Real Sociedad (2024) → West Ham (2025) → Marseille (2025) |
| `career-238752` | Keita Baldé | كايتا بالدي | hard | Spartak Moscow (2022) → Sivasspor (2024) → Monza (2025) |
| `career-196792` | Julian Weigl | يوليان فايغل | hard | Benfica (2020) → Mönchengladbach (2022) → Al-Qadsiah (2025) |
| `career-197838` | Jamie Vardy | جيمي فاردي | medium | Fleetwood (2011) → Leicester (2012) → Cremonese (2025) |
| `career-51152` | Aleksandar Mitrović | ألكسندر ميتروفيتش | medium | Fulham (2018) → Al-Hilal (2023) → Al-Rayyan (2025) |
| `career-182893` | Seko Fofana | سيكو فوفانا | medium | Al-Nassr (2023) → Al-Ettifaq (2024) → Stade Rennais (2025) |
| `career-552955` | Santiago Gimenez | سانتياغو خيمينيز | medium | CD Cruz Azul (2020) → Feyenoord (2022) → AC Milan (2025) |
| `career-272642` | Allan Saint-Maximin | آلان سان-ماكسيمين | medium | Al-Ahli (2023) → Fenerbahçe (2024) → América (2025) |
| `career-503987` | Noni Madueke | نوني مادويكي | medium | PSV (2020) → Chelsea (2023) → Arsenal (2025) |
| `career-388165` | Yoane Wissa | يوان ويسا | medium | FC Lorient (2020) → Brentford (2021) → Newcastle (2025) |
| `career-349599` | Pervis Estupiñán | بيرفيس إستوبينيان | medium | Villarreal (2020) → Brighton (2022) → AC Milan (2025) |
| `career-277137` | Renato Tapia | ريناتو تابيا | medium | Celta de Vigo (2020) → CD Leganés (2024) → Al-Wasl (2025) |
| `career-146227` | Jasper Cillessen | ياسبر سيلسن | medium | NEC Nijmegen (2022) → UD Las Palmas (2024) → NEC Nijmegen (2025) |
| `career-245014` | Enis Bardhi | إينيس باردهي | medium | Trabzonspor (2022) → BB Bodrumspor (2025) → Konyaspor (2025) |
| `career-283196` | Kasper Dolberg | كاسبر دولبيرغ | medium | Hoffenheim (2023) → RSC Anderlecht (2023) → Ajax (2025) |
| `career-45672` | Kevin Trapp | كيفن تراب | medium | Paris Saint-Germain (2015) → Frankfurt (2018) → Paris FC (2025) |
| `career-231289` | Otávio | أوتافيو | medium | FC Porto (2016) → Al-Nassr (2023) → Al-Qadsiah (2025) |
| `career-175446` | Jonny Otto | جوني أوتو | medium | Wolves (2018) → PAOK (2024) → Alavés (2025) |
| `career-122155` | Willian José | ويليان جوزيه | medium | Real Betis (2021) → Spartak Moscow (2024) → EC Bahia (2025) |
| `career-272855` | Paul Onuachu | بول أونواتشو | medium | Trabzonspor (2023) → Southampton (2024) → Trabzonspor (2025) |
| `career-127187` | Abdoulaye Doucouré | عبدولاي دوكوريه | medium | Watford (2016) → Everton (2020) → NEOM SC (2025) |
| `career-125858` | Kerem Demirbay | كيريم ديميرباي | medium | Leverkusen (2019) → Galatasaray (2023) → Eyüpspor (2025) |
| `career-286384` | Eric Bailly | إيريك بايي | medium | Besiktas (2023) → Villarreal (2024) → Real Oviedo (2025) |
| `career-476352` | Renan Lodi | رينان لودي | medium | Nott'm Forest (2022) → Marseille (2023) → Al-Hilal (2025) |
| `career-273152` | Nemanja Maksimovic | نيمانيا ماكسيموفيتش | medium | Getafe (2018) → Panathinaikos (2024) → Shabab Al-Ahli (2025) |
| `career-170934` | Mario Lemina | ماريو ليمينا | medium | Nice (2021) → Wolves (2023) → Galatasaray (2025) |
| `career-182581` | Tonny Vilhena | توني فيلهينا | medium | Panathinaikos (2023) → Alanyaspor (2025) → Panathinaikos (2025) |
| `career-811778` | Álvaro Carreras | ألفارو كاريراس | medium | Granada CF (2023) → Benfica (2024) → Real Madrid (2025) |
| `career-181778` | Emerson | إيمرسون | medium | Lyon (2021) → West Ham (2022) → Marseille (2025) |
| `career-355861` | Arnaut Danjuma | أرناوت دانجوما | medium | Villarreal (2024) → Girona (2024) → Valencia (2025) |
| `career-578391` | Rayan Aït-Nouri | ريان آيت نوري | medium | Angers SCO (2018) → Wolves (2020) → Manchester City (2025) |
| `career-504215` | Giovanni Reyna | جيوفاني رينا | medium | Nott'm Forest (2024) → Borussia Dortmund (2024) → Mönchengladbach (2025) |
| `career-39333` | Caner Erkin | جانر إركين | medium | Istanbul BBSK (2023) → Eyüpspor (2024) → Sakaryaspor (2025) |
| `career-405885` | Giacomo Raspadori | جياكومو راسبادوري | medium | Sassuolo (2018) → Napoli (2022) → Atlético Madrid (2025) |
| `career-243028` | Jan Bednarek | يان بيدناريك | medium | Aston Villa (2022) → Southampton (2023) → FC Porto (2025) |
| `career-74869` | Francis Coquelin | فرانسيس كوكيلين | medium | Valencia (2018) → Villarreal (2020) → FC Nantes (2025) |
| `career-404418` | Dávid Hancko | دافيد هانكو | hard | Fiorentina (2018) → Feyenoord (2022) → Atlético Madrid (2025) |
| `career-282388` | Giovanni Simeone | جيوفاني سيميوني | hard | Hellas Verona (2021) → Napoli (2022) → Torino (2025) |
| `career-358166` | Eldor Shomurodov | إلدور شومورودوف | hard | Cagliari (2023) → Roma (2024) → Istanbul BBSK (2025) |
| `career-157495` | Benjamin Mendy | بنجامين ميندي | hard | FC Lorient (2023) → FC Zürich (2025) → Pogon Szczecin (2025) |
| `career-323704` | Malcom | مالكوم | hard | Barcelona (2018) → Zenit S-Pb (2019) → Al-Hilal (2025) |
| `career-281769` | Mario Hermoso | ماريو هيرموسو | hard | Roma (2024) → Leverkusen (2025) → Roma (2025) |
| `career-182201` | Ally Samatta | ألي ساماتا | hard | Genk (2022) → PAOK (2023) → Le Havre AC (2025) |
| `career-502676` | Giorgi Mamardashvili | غيورغي مامارداشفيلي | hard | FC Locomotive (2020) → Valencia (2021) → Liverpool (2025) |
| `career-730861` | Milos Kerkez | ميلوش كيركيز | hard | AZ Alkmaar (2022) → Bournemouth (2023) → Liverpool (2025) |
| `career-420210` | Lutsharel Geertruida | لوتشاريل خيرترويدا | hard | Feyenoord (2017) → Leipzig (2024) → Sunderland (2025) |
| `career-124419` | Odysseas Vlachodimos | أوديسياس فلاخوديموس | hard | Nott'm Forest (2023) → Newcastle (2024) → Sevilla FC (2025) |
| `career-801734` | Mathys Tel | ماتيس تيل | hard | Stade Rennais (2021) → Bayern Munich (2022) → Tottenham (2025) |
| `career-295183` | Răzvan Marin | رازفان مارين | hard | FC Empoli (2022) → Cagliari (2024) → AEK Athens (2025) |
| `career-91059` | Joshua King | جوشوا كينغ | hard | Fenerbahçe (2022) → Toulouse (2024) → Al-Khaleej (2025) |
| `career-386047` | Axel Disasi | أكسل ديساسي | hard | Monaco (2020) → Chelsea (2023) → Aston Villa (2025) |
| `career-382528` | Kerem Aktürkoğlu | كيريم أكتوركوغلو | hard | Galatasaray (2020) → Benfica (2024) → Fenerbahçe (2025) |
| `career-84435` | Kevin Vogt | كيفن فوغت | hard | Hoffenheim (2020) → Union Berlin (2024) → VfL Bochum (2025) |
| `career-258027` | Renato Sanches | ريناتو سانشيز | hard | Roma (2023) → Benfica (2024) → Panathinaikos (2025) |
| `career-113707` | Rémy Cabella | ريمي كابيلا | hard | Montpellier (2022) → Lille (2022) → Olympiacos (2025) |
| `career-124555` | Cristiano Biraghi | كريستيانو بيراغي | hard | Inter Milan (2019) → Fiorentina (2020) → Torino (2025) |
| `career-232418` | Ondrej Duda | أندريه دودا | hard | 1.FC Köln (2020) → Hellas Verona (2023) → Al-Ettifaq (2025) |
| `career-228433` | Wendell | وينديل | hard | Leverkusen (2014) → FC Porto (2021) → São Paulo (2025) |
| `career-372711` | Amine Harit | أمين حاريت | hard | FC Schalke 04 (2017) → Marseille (2021) → Istanbul BBSK (2025) |
| `career-503749` | Jacob Ramsey | جاكوب رامزي | hard | Doncaster (2020) → Aston Villa (2020) → Newcastle (2025) |
| `career-303259` | Dodi Lukébakio | دودي لوكيباكيو | hard | Hertha BSC (2022) → Sevilla FC (2023) → Benfica (2025) |
| `career-89222` | Yaroslav Rakitskyi | ياروسلاف راكيتسكي | hard | Adana Demirspor (2022) → Shakhtar D. (2023) → Chornomorets (2025) |
| `career-351749` | Kalvin Phillips | كالفن فيليبس | hard | West Ham (2024) → Ipswich (2024) → Manchester City (2025) |
| `career-207834` | Yassine Bounou | ياسين بونو | medium | Girona (2016) → Sevilla FC (2019) → Al-Hilal (2025) |
| `career-143798` | Pavel Kaderabek | بافل كاديرابيك | hard | Sparta Prague (2012) → Hoffenheim (2015) → Sparta Prague (2025) |
| `career-427568` | Aaron Ramsdale | آرون رامسديل | medium | Arsenal (2021) → Southampton (2024) → Newcastle (2025) |
| `career-59032` | Aleksandar Dragovic | ألكسندر دراغوفيتش | expert | Leverkusen (2018) → Red Star (2021) → Austria Vienna (2025) |
| `career-381950` | Alexis Saelemaekers | أليكسيس ساليمايكرس | expert | AC Milan (2024) → Roma (2024) → AC Milan (2025) |
| `career-123682` | Callum Wilson | كالوم ويلسون | hard | Bournemouth (2014) → Newcastle (2020) → West Ham (2025) |
| `career-174694` | Rony Lopes | روني لوبيس | expert | Alanyaspor (2024) → Farense (2025) → Tondela (2025) |
| `career-331560` | Takehiro Tomiyasu | تاكيهيرو تومياسو | hard | Bologna (2019) → Arsenal (2021) → Ajax (2025) |
| `career-880245` | Mateus Fernandes | ماتيوس فرنانديز | expert | Sporting CP (2024) → Southampton (2024) → West Ham (2025) |
| `career-275303` | Hans Hateboer | هانز هاتيبوير | expert | Atalanta BC (2017) → Stade Rennais (2024) → Lyon (2025) |
| `career-295330` | Kelechi Iheanacho | كيليتشي إيهيناتشو | expert | Sevilla FC (2024) → Middlesbrough (2025) → Celtic (2025) |
| `career-292199` | Uğurcan Çakır | أوغورجان تشاكير | expert | 1461 Trabzon (2016) → Trabzonspor (2017) → Galatasaray (2025) |
| `career-262523` | Davide Calabria | دافيدي كالابريا | expert | AC Milan (2015) → Bologna (2025) → Panathinaikos (2025) |
| `career-357117` | Alban Lafont | ألبان لافونت | expert | Fiorentina (2018) → FC Nantes (2019) → Panathinaikos (2025) |
| `career-286415` | Pau López | باو لوبيز | expert | Girona (2024) → Toluca (2025) → Real Betis (2025) |
| `career-188888` | Sheraldo Becker | شيرالدو بيكر | expert | Union Berlin (2019) → Real Sociedad (2024) → CA Osasuna (2025) |
| `career-521964` | Malick Thiaw | مالك تياو | hard | FC Schalke 04 (2020) → AC Milan (2022) → Newcastle (2025) |
| `career-338070` | Konstantinos Tsimikas | كونستانتينوس تسيميكاس | expert | Olympiacos (2018) → Liverpool (2020) → Roma (2025) |
| `career-892160` | Luka Vuskovic | لوكا فوشكوفيتش | expert | KVC Westerlo (2024) → Tottenham (2025) → Hamburger SV (2025) |
| `career-157501` | M'Baye Niang | إمباي نيانغ | expert | Wydad AC (2024) → Sampdoria (2025) → Genclerbirligi (2025) |
| `career-148367` | Christian Nørgaard | كريستيان نورغارد | expert | Fiorentina (2018) → Brentford (2021) → Arsenal (2025) |
| `career-365108` | Dan Ndoye | دان ندوي | expert | Nice (2020) → Bologna (2023) → Nott'm Forest (2025) |
| `career-292818` | Jonathan Bamba | جوناثان بامبا | expert | Lille (2018) → Celta de Vigo (2023) → Chicago (2025) |
| `career-371851` | Jaka Bijol | ياكا بيول | expert | CSKA Moscow (2018) → Udinese (2022) → Leeds (2025) |
| `career-240692` | Reinildo Mandava | رينيلدو ماندافا | expert | Lille (2019) → Atlético Madrid (2022) → Sunderland (2025) |
| `career-139396` | Bruma | بروما | expert | Fenerbahçe (2022) → Braga (2023) → Benfica (2025) |
| `career-823231` | Dango Ouattara | دانغو واتارا | expert | FC Lorient (2021) → Bournemouth (2023) → Brentford (2025) |
| `career-66100` | Oriol Romeu | أوريول روميو | expert | Barcelona (2023) → Girona (2024) → Southampton (2025) |
| `career-225873` | Karol Linetty | كارول لينيتي | expert | Sampdoria (2016) → Torino (2020) → Kocaelispor (2025) |
| `career-763079` | Abdukodir Khusanov | عبد القادر خوسانوف | expert | Energetik-BGU (2022) → Lens (2023) → Manchester City (2025) |
| `career-353948` | Lucas Tousart | لوكاس توسارت | expert | Hertha BSC (2020) → Union Berlin (2023) → Stade Brestois (2025) |

Count: **100** new cards with latest recorded club year 2025.

### Original 500 cards with latest club entry in 2025

These original cards were preserved from the earlier snapshot; their final club/year may also need post-2025 updates. Full routes are in `data/careers.json`.

| ID | Player | Current Arabic name | Level | Latest club |
| --- | --- | --- | --- | --- |
| `career-68290` | Neymar | نيمار | easy | Santos (2025) |
| `career-88755` | Kevin De Bruyne | دي بروين | easy | Napoli (2025) |
| `career-91845` | Heung-min Son | سون | easy | LAFC (2025) |
| `career-27992` | Luka Modrić | مودريتش | easy | AC Milan (2025) |
| `career-122153` | Paul Pogba | بوغبا | easy | Monaco (2025) |
| `career-45320` | Ángel Di María | دي ماريا | easy | Rosario Central (2025) |
| `career-25557` | Sergio Ramos | راموس | easy | Monterrey (2025) |
| `career-69633` | Christian Eriksen | إريكسن | easy | Wolfsburg (2025) |
| `career-349066` | Alexander Isak | إيزاك | easy | Liverpool (2025) |
| `career-40433` | Alexis Sánchez | سانشيز | easy | Sevilla FC (2025) |
| `career-502670` | Khvicha Kvaratskhelia | كفاراتسخيليا | easy | Paris Saint-Germain (2025) |
| `career-192565` | Leroy Sané | ساني | easy | Galatasaray (2025) |
| `career-401173` | Jadon Sancho | سانشو | easy | Aston Villa (2025) |
| `career-58864` | Pierre-Emerick Aubameyang | أوباميانغ | easy | Marseille (2025) |
| `career-258923` | Marcus Rashford | راشفورد | medium | Barcelona (2025) |
| `career-111455` | Granit Xhaka | تشاكا | medium | Sunderland (2025) |
| `career-128223` | Álvaro Morata | موراتا | medium | Como (2025) |
| `career-93128` | Kalidou Koulibaly | كوليبالي | medium | Al-Hilal (2025) |
| `career-148928` | Saúl Ñíguez | ساؤول | medium | Flamengo (2025) |
| `career-296622` | Marco Asensio | أسينسيو | medium | Fenerbahçe (2025) |
| `career-88103` | James Rodríguez | خاميس رودريغيز | medium | León (2025) |
| `career-170527` | Timo Werner | فيرنر | medium | Leipzig (2025) |
| `career-266302` | Sergej Milinković-Savić | ميلينكوفيتش سافيتش | medium | Al-Hilal (2025) |
| `career-462250` | João Félix | فيليكس | medium | Al-Nassr (2025) |
| `career-28396` | Edin Dzeko | دجيكو | medium | Fiorentina (2025) |
| `career-238223` | Ederson | إيدرسون | medium | Fenerbahçe (2025) |
| `career-203460` | Jack Grealish | غريليش | medium | Everton (2025) |
| `career-315858` | Gianluigi Donnarumma | دوناروما | medium | Manchester City (2025) |
| `career-176553` | Aymeric Laporte | لابورت | medium | Athletic (2025) |
| `career-480692` | Luis Díaz | لويس دياز | medium | Bayern Munich (2025) |
| `career-95424` | Kyle Walker | ووكر | medium | Burnley (2025) |
| `career-53622` | İlkay Gündoğan | غوندوغان | medium | Galatasaray (2025) |
| `career-93720` | Alexandre Lacazette | لاكازيت | medium | NEOM SC (2025) |
| `career-102017` | Jorginho | جورجينيو | medium | Flamengo (2025) |
| `career-182712` | João Cancelo | كانسيلو | medium | Al-Hilal (2025) |
| `career-35047` | Axel Witsel | فيتسل | medium | Girona (2025) |
| `career-204069` | Milan Škriniar | سكرينيار | medium | Fenerbahçe (2025) |
| `career-105521` | Ciro Immobile | إيموبيلي | medium | Bologna (2025) |
| `career-82442` | Olivier Giroud | جيرو | medium | Lille (2025) |
| `career-52769` | Willian | ويليان | medium | Grêmio (2025) |
| `career-182913` | Adrien Rabiot | رابيو | medium | AC Milan (2025) |
| `career-36139` | Dušan Tadić | تاديتش | medium | Al-Wahda (2025) |
| `career-243714` | Kingsley Coman | كومان | medium | Al-Nassr (2025) |
| `career-91970` | Juan Cuadrado | كوادرادو | medium | AC Pisa (2025) |
| `career-29241` | Thiago Silva | تياغو سيلفا | medium | Fluminense (2025) |
| `career-61651` | Jordan Henderson | هندرسون | medium | Brentford (2025) |
| `career-344381` | Christopher Nkunku | نكونكو | medium | AC Milan (2025) |
| `career-44058` | Wojciech Szczesny | تشيزني | medium | Barcelona (2025) |
| `career-57500` | César Azpilicueta | أزبيليكويتا | medium | Sevilla FC (2025) |
| `career-182877` | Anthony Martial | مارسيال | medium | Monterrey (2025) |
| `career-74683` | Nemanja Matić | ماتيتش | medium | Sassuolo (2025) |
| `career-274839` | Wilfred Ndidi | نديدي | medium | Besiktas (2025) |
| `career-205562` | Thomas Lemar | ليمار | medium | Girona (2025) |
| `career-533738` | Jonathan David | جوناثان ديفيد | medium | Juventus (2025) |
| `career-161011` | Filip Kostić | كوستيتش | medium | Juventus (2025) |
| `career-217111` | Hakim Ziyech | زياش | medium | Wydad AC (2025) |
| `career-230784` | Thomas Partey | بارتي | hard | Villarreal (2025) |
| `career-487969` | Randal Kolo Muani | كولو مواني | hard | Tottenham (2025) |
| `career-339808` | Theo Hernández | ثيو هيرنانديز | hard | Al-Hilal (2025) |
| `career-255901` | Rodrigo De Paul | دي بول | hard | Atlético Madrid (2025) |
| `career-517894` | Matheus Cunha | كونيا | hard | Manchester United (2025) |
| `career-58088` | Fernando Muslera | موسليرا | hard | Estudiantes LP (2025) |
| `career-196357` | Jonathan Tah | تاه | hard | Bayern Munich (2025) |
| `career-41384` | Marko Arnautovic | أرناوتوفيتش | hard | Red Star (2025) |
| `career-257455` | João Palhinha | بالينيا | hard | Tottenham (2025) |
| `career-266807` | Ángel Correa | أنخيل كوريا | hard | Tigres UANL (2025) |
| `career-460939` | Tijjani Reijnders | رايندرز | hard | Manchester City (2025) |
| `career-126422` | Allan | آلان | hard | Botafogo (2025) |
| `career-445939` | Omar Marmoush | مرموش | hard | Manchester City (2025) |
| `career-145988` | Wilfried Zaha | زاها | hard | Charlotte (2025) |
| `career-709726` | Hugo Ekitiké | إيكيتيكي | hard | Liverpool (2025) |
| `career-447661` | Douglas Luiz | دوغلاس لويز | hard | Nott'm Forest (2025) |
| `career-284730` | Manuel Akanji | أكانجي | hard | Inter Milan (2025) |
| `career-175722` | Eric Dier | داير | hard | Monaco (2025) |
| `career-413039` | Bryan Mbeumo | مبيومو | hard | Manchester United (2025) |
| `career-74230` | Pablo Sarabia | سارابيا | hard | Al-Arabi SC (2025) |
| `career-48015` | Lukas Hradecky | هراديكي | hard | Monaco (2025) |
| `career-353366` | Benjamin Pavard | بافار | hard | Marseille (2025) |
| `career-566931` | Xavi Simons | تشافي سيمونز | hard | Tottenham (2025) |
| `career-189441` | Lucas Ocampos | أوكامبوس | hard | Monterrey (2025) |
| `career-234509` | André Onana | أونانا | hard | Trabzonspor (2025) |
| `career-602105` | Antony | أنتوني | hard | Real Betis (2025) |
| `career-198008` | André Silva | أندريه سيلفا | hard | Elche CF (2025) |
| `career-179184` | Michy Batshuayi | باتشواي | hard | Frankfurt (2025) |
| `career-166237` | Leandro Paredes | باريديس | hard | Boca Juniors (2025) |
| `career-184892` | Florian Thauvin | توفان | hard | Lens (2025) |
| `career-546543` | Darwin Núñez | نونيز | hard | Al-Hilal (2025) |
| `career-149729` | João Mário | جواو ماريو | hard | AEK Athens (2025) |
| `career-167727` | Andrea Belotti | بيلوتي | hard | Cagliari (2025) |
| `career-231572` | Nélson Semedo | سيميدو | hard | Fenerbahçe (2025) |
| `career-100131` | William Carvalho | ويليام كارفاليو | hard | Pachuca (2025) |
| `career-368887` | Loïs Openda | أوبيندا | hard | Juventus (2025) |
| `career-466810` | Ansu Fati | فاتي | hard | Monaco (2025) |
| `career-181579` | James Ward-Prowse | وارد براوس | hard | West Ham (2025) |
| `career-181375` | Sébastien Haller | هالر | hard | FC Utrecht (2025) |
| `career-387626` | Leon Bailey | بايلي | hard | Roma (2025) |
| `career-257462` | Luka Jović | يوفيتش | hard | AEK Athens (2025) |
| `career-44068` | Juan Mata | ماتا | hard | Melb. Victory (2025) |
| `career-325443` | Viktor Gyökeres | غيوكيريس | hard | Arsenal (2025) |
| `career-157635` | Yussuf Poulsen | بولسن | hard | Hamburger SV (2025) |
| `career-626724` | João Pedro | جواو بيدرو | hard | Chelsea (2025) |
| `career-225161` | Rúben Neves | نيفيز | hard | Al-Hilal (2025) |
| `career-326029` | Donyell Malen | مالين | hard | Aston Villa (2025) |
| `career-184573` | Victor Lindelöf | ليندلوف | hard | Aston Villa (2025) |
| `career-627442` | Benjamin Sesko | سيسكو | hard | Manchester United (2025) |
| `career-316889` | Hirving Lozano | لوزانو | hard | San Diego (2025) |
| `career-362842` | Arthur Melo | آرثر ميلو | hard | Grêmio (2025) |
| `career-192279` | Kepa Arrizabalaga | كيبا | hard | Arsenal (2025) |
| `career-225122` | Gonçalo Guedes | غيديش | hard | Real Sociedad (2025) |
| `career-158863` | Iñigo Martínez | إينيغو مارتينيز | hard | Al-Nassr (2025) |
| `career-479999` | Eberechi Eze | إيزي | expert | Arsenal (2025) |
| `career-164771` | Jordan Veretout | فيريتو | expert | Al-Arabi SC (2025) |
| `career-197300` | Federico Bernardeschi | بيرنارديسكي | expert | Bologna (2025) |
| `career-79422` | Keylor Navas | نافاس | expert | UNAM Pumas (2025) |
| `career-543499` | Mohammed Kudus | قدوس | expert | Tottenham (2025) |
| `career-64339` | Pizzi | بيتزي | expert | Estoril (2025) |
| `career-82009` | Kevin Volland | فولاند | expert | 1860 Munich (2025) |
| `career-329145` | Diego Carlos | دييغو كارلوس | expert | Como (2025) |
| `career-372246` | Carlos Soler | سولير | expert | Real Sociedad (2025) |
| `career-610442` | Rasmus Højlund | هويلوند | hard | Napoli (2025) |
| `career-15452` | Raúl Albiol | ألبيول | expert | AC Pisa (2025) |
| `career-659089` | Ilya Zabarnyi | زابارني | expert | Paris Saint-Germain (2025) |
| `career-203853` | Oleksandr Zinchenko | زينتشينكو | expert | Nott'm Forest (2025) |
| `career-300716` | Kieran Tierney | تيرني | expert | Celtic (2025) |
| `career-72522` | Luuk de Jong | لوك دي يونغ | expert | FC Porto (2025) |
| `career-287579` | Sofyan Amrabat | أمرابط | expert | Real Betis (2025) |
| `career-331726` | Tammy Abraham | أبراهام | hard | Besiktas (2025) |
| `career-401356` | Edson Álvarez | إدسون ألفاريز | expert | Fenerbahçe (2025) |
| `career-203348` | Chancel Mbemba | مبيمبا | expert | Lille (2025) |
| `career-14086` | Ashley Young | أشلي يونغ | expert | Ipswich (2025) |
| `career-659813` | Piero Hincapié | هينكابي | expert | Arsenal (2025) |
| `career-80197` | Salomón Rondón | روندون | expert | Pachuca (2025) |
| `career-86792` | Xherdan Shaqiri | شاكيري | hard | FC Basel (2025) |
| `career-484547` | Jeremie Frimpong | فريمبونغ | expert | Liverpool (2025) |
| `career-392085` | Nicolò Zaniolo | زانيولو | expert | Udinese (2025) |
| `career-221316` | Lucas Vázquez | فاسكيز | expert | Leverkusen (2025) |
| `career-455661` | Nick Woltemade | فولتماده | expert | Newcastle (2025) |
| `career-167329` | Alassane Pléa | بليا | expert | PSV (2025) |
| `career-15799` | Santi Cazorla | كازورلا | expert | Real Oviedo (2025) |
| `career-131996` | Bertrand Traoré | برتراند تراوري | expert | Sunderland (2025) |
| `career-168157` | Leander Dendoncker | ديندونكر | expert | Real Oviedo (2025) |
| `career-306024` | Dominic Calvert-Lewin | كالفرت لوين | expert | Leeds (2025) |
| `career-255755` | Alex Telles | تيليس | expert | Botafogo (2025) |
| `career-213268` | Alireza Jahanbakhsh | جهانبخش | expert | FCV Dender EH (2025) |
| `career-174915` | Islam Slimani | سليماني | expert | CFR Cluj (2025) |
| `career-316125` | Ben Chilwell | تشيلويل | expert | R. Strasbourg (2025) |
| `career-400489` | Eljif Elmas | إلماس | expert | Napoli (2025) |
| `career-583189` | Anthony Elanga | إيلانغا | expert | Newcastle (2025) |
| `career-454567` | Orkun Kökçü | كوكجو | expert | Besiktas (2025) |
| `career-418659` | Amine Gouiri | غويري | expert | Marseille (2025) |
| `career-120205` | Michael Gregoritsch | غريغوريتش | expert | Bröndby IF (2025) |
| `career-358504` | Ritsu Doan | دوان | expert | Frankfurt (2025) |
| `career-341647` | Cengiz Ünder | أوندر | expert | Besiktas (2025) |
| `career-548111` | Álex Baena | باينا | expert | Atlético Madrid (2025) |
| `career-401922` | Samuel Chukwueze | تشوكويزي | expert | Fulham (2025) |
| `career-351816` | Ismaël Bennacer | بن ناصر | expert | Dinamo Zagreb (2025) |
| `career-648046` | Evan Ferguson | فيرغسون | expert | Roma (2025) |
| `career-324690` | Jonathan Ikoné | إيكوني | expert | Paris FC (2025) |
| `career-486031` | Nico González | نيكو غونزاليس | expert | Atlético Madrid (2025) |
| `career-307058` | Mehdi Taremi | طارمي | expert | Olympiacos (2025) |
| `career-776890` | Nicolas Jackson | جاكسون | expert | Bayern Munich (2025) |
| `career-890290` | Dean Huijsen | هويسن | expert | Real Madrid (2025) |

Count: **162** original cards with latest recorded club year 2025. In total **262** cards end in 2025; all other cards should still be checked for later retirements or moves.
