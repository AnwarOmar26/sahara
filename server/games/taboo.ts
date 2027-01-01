import { Game, requireThat, type Action } from "./base.ts";
import { tabooBank } from "../banks.ts";
import { contentKey } from "../content.ts";
export class Taboo extends Game {
  id = "taboo" as const;
  start() {
    this.s.teams = [
      this.c.participants.filter((_, i) => i % 2 === 0),
      this.c.participants.filter((_, i) => i % 2 === 1),
    ];
    this.s.teamScores = [0, 0];
    this.s.turn = 0;
    this.s.used = [];
    this.s.phase = "ready";
    this.s.log = [];
  }
  speaker() {
    const team = this.s.turn % 2;
    return this.s.teams[team][
      Math.floor(this.s.turn / 2) % this.s.teams[team].length
    ];
  }
  card() {
    let available = tabooBank.filter(
      (c) => !this.s.used.includes(contentKey(c.word)),
    );
    if (!available.length) {
      this.s.used = [];
      available = tabooBank;
    }
    this.s.card = this.c.pick("taboo", available);
    this.s.cardSeq = (this.s.cardSeq || 0) + 1;
    this.s.used.push(contentKey(this.s.card.word));
  }
  end() {
    this.s.deadline = null;
    this.s.phase = "between";
    if (this.s.turn + 1 >= Number(this.c.settings.turns)) {
      this.c.participants.forEach(
        (p) =>
          (this.s.scores[p] =
            this.s.teamScores[this.s.teams[0].includes(p) ? 0 : 1]),
      );
      if (this.s.teamScores[0] === this.s.teamScores[1]) {
        this.s.phase = "teamTie";
      } else
        this.finish(
          this.s.teams[this.s.teamScores[0] > this.s.teamScores[1] ? 0 : 1],
        );
    }
  }
  action(id: string, a: Action) {
    if (a.type === "overtime") {
      this.host(id);
      requireThat(this.s.phase === "teamTie");
      this.c.settings.turns = Number(this.c.settings.turns) + 2;
      this.s.phase = "between";
      return;
    }
    if (a.type === "next") {
      requireThat(id === this.speaker() || id === this.c.host());
      requireThat(["ready", "between"].includes(this.s.phase));
      if (this.s.phase === "between") this.s.turn++;
      this.s.phase = "turn";
      this.card();
      this.timer(Number(this.c.settings.seconds));
      return;
    }
    requireThat(this.s.phase === "turn" && this.s.deadline > this.c.now());
    this.participant(id);
    const opposing = this.s.teams[1 - (this.s.turn % 2)].includes(id);
    requireThat(
      id === this.speaker() || opposing,
      "الشرح لصاحب الدور، والمراقبة للفريق التاني",
    );
    requireThat(["correct", "skip", "violation"].includes(a.type));
    const delta = a.type === "correct" ? 1 : a.type === "violation" ? -1 : 0;
    this.s.teamScores[this.s.turn % 2] += delta;
    this.s.log.push({
      word: this.s.card.word,
      result: a.type,
      team: this.s.turn % 2,
    });
    this.card();
  }
  timeout() {
    this.end();
  }
  view(id: string | null) {
    const role = id === this.speaker() ? "speaker"
      : this.s.teams[1 - (this.s.turn % 2)].includes(id) ? "monitor"
      : this.s.teams[this.s.turn % 2].includes(id) ? "guesser"
      : "spectator";
    return {
      ...this.publicBase(),
      role,
      teams: this.s.teams,
      teamScores: this.s.teamScores,
      turn: this.s.turn,
      speaker: this.speaker(),
      card:
        (role === "speaker" || role === "monitor") && this.s.phase === "turn"
          ? this.s.card
          : undefined,
      log: this.s.phase !== "turn" ? this.s.log : undefined,
    };
  }
}
