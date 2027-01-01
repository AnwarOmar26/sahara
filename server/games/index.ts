import { Quiz } from "./quiz.ts";
import { Career } from "./career.ts";
import { Coins } from "./coins.ts";
import { Bluff } from "./bluff.ts";
import { Telephone } from "./telephone.ts";
import { Taboo } from "./taboo.ts";
import { Artist } from "./artist.ts";
import { Bara } from "./bara.ts";
import { Mafia } from "./mafia.ts";
import { Thirty } from "./thirty.ts";
import { Wink } from "./wink.ts";
import { HotPotato } from "./hotpotato.ts";
import { Wave } from "./wave.ts";
import { Laugh } from "./laugh.ts";
import { Court } from "./court.ts";
import { Message } from "./message.ts";
import { Mission } from "./mission.ts";
import { Qarrabet } from "./qarrabet.ts";
import type { Context, Game } from "./base.ts";
import type { GameId } from "../../shared/catalog.ts";
export function makeGame(id: GameId, c: Context): Game {
  if (id === "quick" || id === "finger") {
    const g = new Quiz(c);
    g.id = id;
    return g;
  }
  const types = {
    career: Career,
    coins: Coins,
    bluff: Bluff,
    telephone: Telephone,
    taboo: Taboo,
    artist: Artist,
    bara: Bara,
    mafia: Mafia,
    thirty: Thirty,
    wink: Wink,
    hotpotato: HotPotato,
    wave: Wave,
    laugh: Laugh,
    court: Court,
    message: Message,
    mission: Mission,
    qarrabet: Qarrabet,
  };
  return new types[id](c);
}
