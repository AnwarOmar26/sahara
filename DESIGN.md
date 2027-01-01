# سهرة — Pocket Party visual system

Sahara is a mobile-first, Arabic RTL party game collection for one trusted room. Its interface uses the Pocket Party system: flat, borderless solid surfaces; compact 3–6px corners; strong Arabic display type; colour-blocked collectible game cards; and original local illustrations. Runtime stays offline with local fonts and local assets only.

## Themes and semantic tokens

Themes are selected by `html[data-theme="dark"]` (Warm Black) and `html[data-theme="light"]` (Warm Cream), with matching `color-scheme`. Components consume semantic `--pp-*` variables from [client/pocket.css](client/pocket.css); screens do not own theme colours.

| Role | Warm Black (dark) | Warm Cream (light) |
| --- | --- | --- |
| Background `--pp-bg` | `#201D20` | `#F5F0E6` |
| Primary text `--pp-text` | `#F5F0E6` | `#201D20` |
| Secondary text `--pp-text-2` | `#C4BBC1` | `#625B61` |
| Muted text `--pp-text-muted` | `#9D9299` | `#665D63` |
| Accent fill `--pp-accent` | `#FFCA68` | `#A65316` |
| Accent/gold text `--pp-accent-text` | `#FFCA68` | `#86410F` |
| Surface `--pp-surface` | `#2A2629` | `#EBE3D7` |
| Raised surface `--pp-surface-2` | `#332E32` | `#E1D6C8` |
| Stronger surface `--pp-surface-3` | `#3D363B` | `#D6C9B8` |
| Input `--pp-input` | `#181518` | `#FBF7F0` |
| Modal `--pp-modal` | `#2A2629` | `#FBF7F0` |
| Secondary button | `#3A3338`, text `#F5F0E6` | `#D9CDBD`, text `#201D20` |
| Score row `--pp-score-bg` | `#363034`, text `#F5F0E6` | `#E1D6C8`, text `#201D20` |
| Option `--pp-option-bg` | `#F5F0E6`, text `#25132E` | `#FBF7F0`, text `#201D20` |
| Timer / urgent | `#FFCA68` / `#F07D72` | `#A65316` / `#B23A2D` |
| Good / warning / danger / info | `#7CC78F` / `#F2B85C` / `#F07D72` / `#8FB7EA` | `#2F7A4D` / `#8B5A12` / `#B23A2D` / `#2E6B98` |
| Focus ring `--pp-focus` | `#FFCA68` | `#A65316` |

- State tokens also cover good/warning/danger/info text and soft backgrounds, selected rows, timer urgency, score points, online status, disabled opacity, overlays and dividers. `--pp-accent-hover`, `--pp-accent-soft` and `--pp-accent-border` derive the interactive/soft accent roles. Light `--pp-accent-text`, links and score points use the darker `#86410F` so small accent text stays at least 4.5:1 on all light surfaces while the foundation accent `#A65316` remains the fill/timer color.
- Functional input, divider and focus boundaries use the semantic tokens above; cards, buttons and panels remain borderless solid fills.
- Active gameplay stays calm: no illustrations compete inside a live turn; art is concentrated in the lobby, entry panels and collectible cards. The drawing canvas keeps fixed paper `#FAF8F2` and border `#C9C2B7` in both themes. Canvas strokes and palette choices are never themed. The Career football pitch likewise stays fixed green while its surrounding controls follow the selected theme (see below).

## Game cards

Each game card keeps one flat solid colour in both themes. Text on cards uses deep plum ink `#25132E`; secondary copy and player counts use 84–86% ink tints to keep small text readable on every card colour.

| Game | Colour | Game | Colour |
| --- | --- | --- | --- |
| Career | `#A6DDB8` mint | Taboo | `#EF8178` coral |
| Coins | `#F6A26F` apricot | Artist | `#F1AAC4` rose |
| Finger | `#F4C94F` sunflower | Bara | `#7FD2C2` turquoise |
| Telephone | `#7EA8E8` periwinkle | Mafia | `#B68BDD` violet |
| Bluff | `#C3A4E8` lilac | Thirty | `#E7C477` sand |
| Quick | `#B7D97D` lime | | |
| Wink — غمزة | `#F3B36A` amber | Hot Potato — مرّقها! | `#FF7D5C` coral orange |
| Wave — عَ نفس الموجة | `#5BB8E8` sky blue | Laugh — ضحّكني | `#F5C84F` sunflower gold |
| Court — المحكمة | `#C3A4E8` lilac | Message — الرسالة السرّية | `#67C9B8` teal |
| Mission — المهمّة السرّية | `#E686B3` rose | Qarrabet — قرّبت! | `#E6B89C` warm apricot |

## Career football field

- `Career — مين اللاعب؟` uses a fixed football-pitch surface in both themes: deep natural green `#1D583E` with flat alternating grass stripes and faint white pitch markings from the original local SVG [public/art/pitch.svg](public/art/pitch.svg) (halfway line, centre circle and spot, penalty boxes/arcs and corner arcs at low opacity). No CSS gradients, remote assets or real club logos are used.
- The pitch header is a compact dark scoreboard strip with the points/reveal value in a gold chip; the stage line uses the shirt icon and gold accent. Generated club crests keep their existing generated abbreviations and hue-based shield colours (deepened for contrast), club names use crisp cream text and years use warm gold.
- A subtle horizontal connector sits behind the badge row to show progression between revealed clubs and the mystery slot; the dashed dark slot with a gold question mark is the placeholder. Clubs wrap like a formation on later reveals, and existing reveal animations play unless reduced motion is requested.
- Pitch colours are fixed for both themes; controls, cards, panels and typography outside the pitch follow Warm Black/Warm Cream. Existing career markup, timing, scoring, hints, progression, generated badges, and control positions/touch targets are unchanged.

## Typography

- **Lalezar** (OFL, weight 400) for display headings, game titles and match headings. It is bundled locally at `client/assets/fonts/lalezar-arabic-400-normal.woff2` with its licence in `client/assets/fonts/Lalezar-OFL.txt`.
- **Noto Sans Arabic** weights 400/600/700 via the existing local `@fontsource` package for body text, labels and controls.
- No remote font requests or network assets.

## Shape, depth and motion

- Radii are 3–6px (`--pp-radius-sm` 3px, `--pp-radius` 4px, `--pp-radius-lg` 6px).
- Cards, panels, inputs, dialogs and buttons are flat solid fills. No decorative borders, 3D extrusion, heavy shadows, gradients, glass effects, neon or clutter. Existing elevation is neutralised (`box-shadow: none`); dividers/topbar rules and functional outlines are retained. The only text shadows are subtle dark shadows on the fixed green Career pitch for legibility.
- Focus-visible uses a 3px `--pp-focus` outline with 4px offset. Hit areas and control dimensions stay owned by the existing layout.
- Motion is limited to existing lightweight CSS colour/press transitions and the winner reveal. `prefers-reduced-motion: reduce` disables transitions, including theme-control transitions (verified 0s).

## Theme switching

- [public/theme-init.js](public/theme-init.js) is loaded from `index.html` in `<head>` before module JS and styles. It is an external CSP-safe script (no inline code): it applies the saved `sahra-theme` value (`light` or `dark`), otherwise the system `prefers-color-scheme`, otherwise dark, before paint. It also sets `color-scheme` and the `theme-color` meta tag (`#201D20` dark, `#F5F0E6` light).
- The React app reads the already-applied `document.documentElement.dataset.theme`, so there is no startup flash. When storage is unavailable (`localStorage` throws), initialization and toggling still fall back safely to the system theme and in-memory state. All app storage access goes through a guarded wrapper.
- The topbar has a compact sun/moon icon button (`.theme-toggle`, 36×36, next to the sound control) with Arabic accessible labels and `aria-pressed` for light mode. It toggles the `data-theme` attribute, `color-scheme`, meta `theme-color` and `sahra-theme`; the choice is local per device and is not synced through the room.
- System preference changes update an automatic theme only when no manual `sahra-theme` value is stored.
- Switching is CSS-only: live game state, connection, scroll position and canvas pixels remain intact, including while scrolled or during Telephone drawing.

## Illustrations

Eleven game illustrations were extracted programmatically from the supplied 4×3 sprite sheet, and the lobby illustration uses the supplied standalone high-resolution artwork. All ship as transparent WebP assets in `public/art/`. Sheet mapping is row-major, left-to-right, independent of RTL:

| Source | File | Use |
| --- | --- | --- |
| Standalone high-resolution lobby art | `lobby.webp` | Lobby hero, cloud entry/reconnect art, LAN join art |
| Row 1, col 2 | `career.webp` | Career game card |
| Row 1, col 3 | `coins.webp` | Coins game card |
| Row 1, col 4 | `finger.webp` | Finger game card |
| Row 2, col 1 | `telephone.webp` | Telephone game card |
| Row 2, col 2 | `bluff.webp` | Bluff game card |
| Row 2, col 3 | `taboo.webp` | Taboo game card |
| Row 2, col 4 | `artist.webp` | Artist game card |
| Row 3, col 1 | `bara.webp` | Bara game card |
| Row 3, col 2 | `mafia.webp` | Mafia game card |
| Row 3, col 3 | `thirty.webp` | Thirty game card |
| Row 3, col 4 | `quick.webp` | Quick game card |
| Original local SVG | `pitch.svg` | Career football pitch background |

- The eleven game assets are 320×320 transparent RGBA WebP, normalized to a maximum content box of 296px (15,704–27,198 bytes each). `lobby.webp` is 1024×1024 transparent RGBA WebP (67,206 bytes, quality 92) normalized to a 947px content box — the same 92.5% fill ratio — from the supplied standalone high-resolution PNG. All twelve total 305,524 bytes. Disconnected parts, colours, aspect ratios and alpha edges are preserved; the lobby hero and card art load these local files directly.
- `pitch.svg` is a small original flat SVG for the Career pitch (stripes and field markings only, no embedded logos/text or remote references). `winner.svg` (1,312 bytes) is the retained Quick results illustration. The earlier prototype SVG hero/game illustrations were replaced; never redraw supplied art, substitute emoji/generic icons or bake Arabic text into image assets.
- Maintenance: [scripts/extract-illustrations.py](scripts/extract-illustrations.py) is a dev-only tool; it is not imported by the app or shipped at runtime. It requires local Python 3 with Pillow, numpy and opencv (`opencv-python-headless` or `opencv-python`) and writes the assets plus an optional review contact sheet. Pass `--lobby-art` with the high-resolution lobby PNG so regeneration keeps the 1024px lobby asset instead of the lower-resolution sheet cell:
  ```sh
  python scripts/extract-illustrations.py <source-sheet.png> public/art \
      --lobby-art <high-res-lobby.png> \
      --contact-sheet output/illustration-extraction/contact-sheet.png
  ```
  Review the generated contact sheet on a checkerboard background before copying the WebPs into a build. The final review copy is `output/final-redesign/illustrations-contact-sheet.png` (ignored).

## Layout and behaviour authority

- Existing layout, navigation, responsive breakpoints, button positions/dimensions, touch targets, card grid/order, RTL, Arabic copy and gameplay controls remain owned by the original app and [client/style.css](client/style.css). [client/pocket.css](client/pocket.css) is loaded after it and applies scoped `.app.pp` visual overrides only.
- Visual coverage is complete across entry (Cloud create/join/invalid/reconnect, LAN join), lobby/guest/host controls, leaderboard, all 11 game screens, judge/host/private panels, pause/recovery, dialogs, toasts and results. No backend, database, rules, networking, auth, session or scoring behaviour was changed for the visual pass.
- Final evidence lives in ignored `output/final-redesign/`: 14 review boards (including dedicated Career mobile/desktop and progression/reveal boards), per-theme screenshots, 360/430/390/1440 checks, extraction contact sheet, geometry comparison, contrast audit and verification logs. Physical phones are verified separately only when explicitly in scope.

## Overnight seven-game addition (2027-01-01)

- Originally added seven local SVG illustrations for `wink`, `hotpotato`, `wave`, `laugh`, `court`, `message` and `mission`; on 2027-01-01 these were replaced by optimized transparent WebP artwork extracted from the approved seven-icon source sheet (the old SVG files were removed, and all 18 lobby cards now use the uniform `/art/<game>.webp` convention). The original eleven illustrations were left untouched. All assets are local, have no embedded text, remote references or runtime dependencies.
- New game views follow the same Pocket Party tokens and flat surface system in `client/pocket.css` (`.wink`, `.hotpotato`, `.wave`, `.laugh`, `.court`, `.message`, `.mission`): Arabic RTL mobile-first layouts, semantic `--pp-*` surfaces/text, accent buttons and local card colours listed above. The LTR spectrum/wave slider and result bars are isolated with `dir="ltr"` while surrounding copy stays RTL. No new fonts, libraries, external requests or images were introduced.
- Visual verification evidence lives in ignored `output/overnight/{wink,hotpotato,wave,laugh,court,message,mission}/`: mobile 360×800, 390×844 and 430×932 screenshots in both Warm Black and Warm Cream themes for each game's primary state, extra state captures at 390×844 in both themes, and desktop `/display` 1440×900 captures in both themes. All seven capture scripts reported zero page errors and zero horizontal overflow; browser suite covers all seven games on phone contexts (8/8 scenarios).
- Correction pass (2027-01-01): five corrected views keep the same semantic `--pp-*` tokens, card colours and both themes. Wave's discrete 1–10 selector uses a 5×2 grid of 46px minimum-height buttons (`aria-pressed`), Laugh vote/result/reveal copy shows vote/win rewards and runoff explanations, Court use separate role chips + aggregate-only verdict bars with surprise-evidence highlighting, Mission adds reveal/hide controls and two 50px review action buttons, and Wink adds bounded accusation counters/id-based commands. No new fonts, images, libraries or remote requests were added.
- Hot Potato Phase B interactive puzzles (2027-01-01): replaced manual passing and verbal prompts with 15 interactive puzzle surfaces in `client/games/HotPotatoView.tsx` and rewritten `.hotpotato*` styles in `client/pocket.css`. Preserves the coral-orange card, local `hotpotato.webp`, flat semantic `--pp-*` surfaces in Warm Black and Warm Cream, Arabic RTL, and active-game calm (bomb art stays in the holder hero). Touch controls use 44–66px targets: numbered/keypad/colour/shape/arrow/word option buttons (50–58px minimum), parity toggles and a 50px submit button, a large reaction button, and clear/undo controls. Colours always carry a distinct glyph + Arabic name; shapes and arrows are distinct local SVGs; maths expressions are isolated LTR. Presentation states animate the colour/keypad sequence and bomb with lightweight CSS only; reaction waiting/go and cooldown use colour + copy + icon states. Reduced-motion (media query and in-app toggle) disables animations; existing mute controls App tone only. No hidden fuse timer is rendered; tension comes from hero shake/outline and holder copy, not countdowns. Feedback shows cooldown correct answers and boom/reveal explanations; player lives, holder badge, waiting/spectator controls (disabled but legible) and display states are styled. No new fonts, images, libraries, remote requests or dependencies were added.
- Pickup verification for Hot Potato Phase B lives in ignored `output/overnight/hotpotato/`: **52 PNGs** covering every one of the 15 interactive puzzles in both Warm Black and Warm Cream at 390×844 (including memory show and answer phases, reaction waiting and go, and a wrong-answer cooldown), arithmetic at 360×800 and 430×932 in both themes, waiting/spectator phone states, boom/reveal in both themes, and `/display` play/reveal at 1440×900 in both themes. Capture reported zero page errors and zero horizontal overflow; all 15 challenge types were played through real browser controls in the phone browser suite.
- Secret Message Phase C (2027-01-01): replaced the old single-keyword race UI with a team communication/interception interface in `client/games/MessageView.tsx` and rewritten `.message*` styles in `client/pocket.css`. Preserves the teal card, local `message.webp`, semantic `--pp-*` surfaces in Warm Black/Warm Cream, Arabic RTL, and flat Pocket Party styling. Team cards show rosters, sender badge, active/winner state, and interception/failure/success counters with icons and colour+text cues. Private keyword board and sender sequence are hidden by default behind large 44px “اظهر / خبّي” buttons and are not rendered in the DOM while hidden; teammate/display keyword visibility remains strictly server-filtered. Three clue fields, numbered 3-slot selector with 1–4 buttons (42–52px targets), locked waiting notes, protected-transmission shield notice, opponent interception screen, reveal panel (actual/submitted sequences + clues + outcome tags), scrollable public clue history, final keyword-board reveal and deterministic results are all responsive at 360–430px. Added an interactive 3-step tutorial modal (`كيف نلعب؟ شرح تفاعلي`): example numbered keywords, example sequence/clues, two interactive sequence selector checks with feedback, and rules/privacy explanation. Hidden private data is revealed only by user action during play; both team boards are revealed at match end. Lightweight CSS only; no new fonts, images, dependencies or remote requests.
- Pickup verification for Secret Message Phase C lives in ignored `output/overnight/message/`: **28 PNGs** covering hidden and revealed private info, clue sender (360×800, 390×844 and 430×932 in both themes), opponent waiting, active-team sequence selector, protected interception, locked guess, open interception, reveal/history, final results with both keyword boards, interactive tutorial, and `/display` guess/final at 1440×900 in both themes. Capture reported zero page errors and zero horizontal overflow; phone browser suite includes a dedicated complete 5-player match.
- Final release-corrections visual notes (2027-01-01): Secret Message opens in a readiness panel before the live clue timer with tutorial/skip access, a ready button and a host readiness-skip control; tutorial header adds an explicit skip action. Hot Potato presentation stages now show only the current holder the colour/keypad sequence while other players and displays get a neutral animated progress block using the same semantic `--pp-*` surfaces and no sequence data in the DOM. Court Lobby exposes four timing fields with 30/30/20/15 defaults; Wink/Lobby copy no longer describes role-specific accusation restrictions. No new fonts, images, libraries, dependencies or remote requests were added.
- Final artwork replacement (2027-01-01): extracted the seven approved illustrations from the supplied transparent two-row source sheet (top row wink, hotpotato, wave, laugh; bottom row court, message, mission; empty bottom-right cell ignored) using a per-cell alpha-bounds crop (threshold 16) that preserved the original RGBA pixels/transparency, then fit each trimmed illustration proportionally to a 296px maximum content box centered on a transparent 320×320 canvas to match the original eleven cards' 12px padding and visual weight. Exported lossy transparent WebP (quality 92, method 6, alpha quality 100) following the existing VP8X/ALPH/VP8 convention: `wink.webp` 17,090 B, `hotpotato.webp` 15,942 B, `wave.webp` 18,624 B, `laugh.webp` 17,822 B, `court.webp` 17,502 B, `message.webp` 17,300 B, `mission.webp` 22,116 B. No sprite sheet was added to the repository and no original illustration was modified. `client/Lobby.tsx` now uses `/art/<id>.webp` for all 18 cards; `HotPotatoView.tsx` and `MissionView.tsx` reference the new `hotpotato.webp`/`mission.webp` assets. Full-lobby verification screenshots in ignored `output/playwright/lobby-all-{dark,light}-{1440,390}.png` show all 18 cards loaded with unchanged colors, typography, card geometry, buttons, spacing and both themes; the browser suite asserts 18 unique 320×320 artwork loads and zero horizontal overflow in both themes at mobile/desktop widths.
- Qarrabet integration (2027-01-01): added the 19th card `قرّبت!` with flat warm-apricot `#E6B89C` and matching 320×320 transparent local illustration `public/art/qarrabet.webp` (15,374 B; thick deep-plum contour, cream/coral/teal/gold flat fills, target + dart + sparkles, no baked text/remote references). `.qarrabet*` styles use only semantic `--pp-*` tokens in Warm Black/Warm Cream, flat surfaces and 3–6px radii; the proximity meter uses five flat semantic zones and level colour/label/bar variables tied to the calibrated percentage (never colour alone). Live playing/results screens were checked at 360/390/430px in both themes with zero horizontal overflow; the browser suite asserts 19 unique 320×320 artwork loads.
