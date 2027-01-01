# Sahara (سهرة)

**Active development · 19 mini-games · Lebanese Arabic · Local multiplayer**

Sahara turns a group of phones into a party game. One laptop runs the session. Friends scan a QR code, choose a name and play from their browsers. The host can switch from a drawing game to a football quiz without asking everyone to join again.

Each server runs **one room on a trusted local network**. The laptop can stay off the table while players host, judge and play from their phones. A TV or projector can show the public view.

## In play

<img src="docs/career-buzzer.png" alt="Two teams guessing a footballer from a club and year, with a countdown and a large Arabic buzzer" width="285">

In **مين اللاعب؟**, clubs appear one at a time. A player can spend points on a hint or buzz in early for a chance at a higher score.

## Games

| Game | How to play |
| --- | --- |
| أسرع إصبع · Fastest Finger | Listen to the judge read a question and buzz in to answer aloud. |
| ارسم الكارثة · Drawing Telephone | Alternate between drawing and guessing, then watch each chain unfold. |
| الجواب الكذّاب · Bluffing Trivia | Submit a convincing lie and try to spot the real answer. |
| ممنوع تقولها · Forbidden Words | Help teammates guess a word without using its forbidden clues. |
| المزيف · Fake Artist | Take turns on a shared canvas and find the artist who never saw the word. |
| برا السالفة · Out of the Loop | Question the group and vote on who is bluffing about the secret topic. |
| مافيا · Mafia | Play hidden roles through judge-led nights, discussions and public votes. |
| تحدّي الثلاثين · Challenge of Thirty | Compete across four rounds with auctions, buzzers and a separate judge. |
| أسرع جواب · Fastest Correct Answer | Choose one of four answers before time runs out. Faster correct answers earn more. |
| حطّ مصرياتك · Place Your Coins | Estimate a number and wager virtual coins on the closest answer. |
| مين اللاعب؟ · Guess the Footballer | Identify a player from dated career clues, individually or in teams. |
| غمزة · Wink | One hidden killer winks; victims report after five seconds and all living players share the same bounded accusation/self-report rules and disconnect recovery. |
| مرّقها! · Hot Potato | Solve one of 15 interactive puzzles to auto-pass the hidden-fuse bomb; wrong answers briefly lock you, fair server-chosen recipients, 1–3 lives. |
| عَ نفس الموجة · On the Same Wave | Guide your team to a hidden number from 1 to 10 between two words; guesses score 4/3/2/1/0 by distance. |
| ضحّكني · Make Me Laugh | Write anonymous funny answers, then vote in head-to-head knockout duels with rewards for correct votes and matchup wins. |
| المحكمة · The Court | Prosecution, defense, defendant and jury argue timed phases with surprise evidence; the jury's aggregate verdict is guilty or innocent. |
| الرسالة السرّية · Secret Message | Two balanced teams keep four numbered private keywords each; a rotating sender encodes a secret 3-number sequence in three clues while teammates guess it and rivals try to intercept. First transmissions are protected; two interceptions or two failed transmissions decide victory after a complete paired round. |
| المهمّة السرّية · Secret Mission | Everyone receives a private timed social mission; claim completion and let the group confirm or challenge it to earn points. |
| قرّبت! · Qarrabet | Guess Arabic words close in meaning to a hidden secret. Five-minute server-timed rounds; individual private histories, balanced teams with shared histories and hidden opponents, or co-op shared history. Calibrated proximity, true rank, top-percent, closest guesses and top-five reveal at the end. |

Each game has its own scoring rules. Every winner earns one session point when a match finishes, including each member of a winning team. Cancelled matches award no points.

## قرّبت! data and attribution

Qarrabet's 20,030-word Arabic dictionary and 300 secret words are unchanged from the standalone prototype and loaded lazily once per server process. The derived runtime vectors come from **FastText Arabic Common Crawl (`cc.ar.300`)** under **CC BY-SA 3.0**; the curated secret list is **CC BY 4.0**. See [data/qarrabet/NOTICE.md](data/qarrabet/NOTICE.md), [docs/QARRABET.md](docs/QARRABET.md) and the bundled notices at `/licenses/qarrabet-data.txt`, `/licenses/CC-BY-SA-3.0.txt` and `/licenses/CC-BY-4.0.txt`. No external requests, paid APIs or runtime model inference are used.

## Run locally

Install [Node.js](https://nodejs.org/) 24 or newer. On Windows, run `setup.bat` once and then `start.bat` for each session. Alternatively, run these commands from the project directory.

```sh
npm ci
npm run build
npm start
```

Dependency installation requires internet access. The built game runs offline over Wi-Fi.

1. Keep the terminal open and connect all phones to the laptop’s Wi-Fi network.
2. Open the LAN address printed by the server on the host phone. The default port is **5050**.
3. Select **أنا مضيف السهرة** and enter the private code from `runtime/host-code.txt` on the laptop.
4. Open **جيب باقي الرفقة** to share the QR code. Players only need a display name.
5. Select a game, participants and a judge where required. Press **بلّش اللعبة**.
6. Optionally open `/display` at the same address for a shared screen.

Keep the same browser and address to reconnect. A normal server restart clears the session, including players and scores. For Windows Firewall settings, Wi-Fi isolation and game rules, see the [local play guide](LOCAL-PLAY.md).

## Architecture

| Layer | Implementation |
| --- | --- |
| Interface | React 19, TypeScript, Vite and Tailwind CSS with right-to-left layouts and touch controls |
| Transport | Express 5 serves the production build and Socket.IO on the same port |
| Session | `server/room.ts` manages identities, permissions, match transitions and reconnects |
| Game logic | `server/games/` validates actions, resolves timers and generates player-specific views |
| Data | Local JSON banks and Node’s built-in SQLite, in memory by default |

The server determines buzzer order and scoring. Each client receives a view tailored to its role. The shared drawing game streams stroke coordinates as players draw. SQLite transactions commit session rewards when a match finishes.

## Development

- `npm run check` builds the client and runs server and game tests.
- `npm run test:browser` runs Playwright tests with Chrome and simulated phone screens.
- `npm run validate:content` validates every content bank and the Qarrabet lexicon/calibration probes.
- `npm run benchmark:qarrabet` runs the 6/10/20-player quick scenarios and the real five-minute 20-player match (see [BENCHMARKS.md](BENCHMARKS.md)).
- [Testing notes](TESTING.md) · [Security notes](SECURITY.md) · [Career data and attribution](CAREER.md) · [Qarrabet integration notes](docs/QARRABET.md)
