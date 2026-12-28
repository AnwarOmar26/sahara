import {
  Game,
  shuffle,
  requireThat,
  norm,
  clean,
  type Action,
} from "./base.ts";
import { artistWords } from "../banks.ts";
import { points, colors, type Stroke } from "./drawing.ts";
export class Artist extends Game {
  id = "artist" as const;
  start() {
    this.s.order = shuffle(this.c.participants);
    this.s.fake = shuffle(this.c.participants)[0];
    this.s.word = this.c.pick("artist", artistWords);
    this.s.strokes = [];
    this.s.turn = 0;
    this.s.phase = "draw";
    this.s.votes = {};
    this.s.candidates = [...this.c.participants];
    this.s.turnStrokes = 0;
    this.timer(Number(this.c.settings.turnSeconds));
  }
  current() {
    return this.s.order[this.s.turn % this.s.order.length];
  }
  next() {
    this.s.turn++;
    this.s.turnStrokes = 0;
    if (
      this.s.turn >=
      this.c.participants.length * Number(this.c.settings.passes)
    ) {
      this.s.phase = "vote";
      this.timer(45);
    } else this.timer(Number(this.c.settings.turnSeconds));
  }
  voteResult() {
    const counts = Object.fromEntries(
      this.s.candidates.map((id: string) => [id, 0]),
    );
    Object.values<string>(this.s.votes).forEach((target) => counts[target]++);
    const max = Math.max(...Object.values<number>(counts));
    const top = Object.keys(counts).filter((id) => counts[id] === max);
    this.s.counts = counts;
    if (top.length !== 1) {
      this.s.candidates = top;
      this.s.votes = {};
      this.s.phase = "revote";
      this.s.deadline = null;
      return;
    }
    this.s.accused = top[0];
    for (const [voter, target] of Object.entries(this.s.votes))
      if (target === this.s.fake) this.score(voter, 2);
    if (this.s.accused !== this.s.fake) {
      this.score(this.s.fake, 3);
      this.s.winners = [this.s.fake];
      this.s.phase = "reveal";
      this.s.deadline = null;
    } else {
      this.s.phase = "guess";
      this.timer(15);
    }
  }
  guessed(correct: boolean) {
    this.s.guessCorrect = correct;
    this.s.winners = correct
      ? [this.s.fake]
      : this.c.participants.filter((id) => id !== this.s.fake);
    if (correct) this.score(this.s.fake, 3);
    this.s.phase = "reveal";
    this.s.deadline = null;
  }
  action(id: string, a: Action) {
    if (a.type === "finish") {
      this.controller(id);
      requireThat(this.s.phase === "reveal");
      this.finish(this.s.winners);
      return;
    }
    if (a.type === "reopen") {
      this.host(id);
      requireThat(this.s.phase === "revote");
      this.s.phase = "vote";
      this.s.votes = {};
      this.timer(45);
      return;
    }
    this.participant(id);
    if (a.type === "stroke" || a.type === "undo" || a.type === "endTurn") {
      requireThat(
        this.s.phase === "draw" &&
          this.current() === id &&
          this.s.deadline > this.c.now(),
      );
      if (a.type === "stroke") {
        requireThat(
          typeof a.strokeId === "string" && /^[\w-]{1,64}$/.test(a.strokeId),
        );
        const ps = points(a.points);
        requireThat(
          this.s.strokes.reduce(
            (total: number, s: Stroke) => total + s.points.length,
            0,
          ) +
            ps.length <=
            30000,
          "وصلت الرسمة حدّها. خلّص دورك ومنكمّل",
        );
        let stroke: Stroke | undefined = this.s.strokes.find(
          (s: Stroke) => s.id === a.strokeId,
        );
        if (!stroke) {
          requireThat(this.c.settings.artistMode === "free" || !this.s.turnStrokes,
            "بالكلاسيكي إلك خط واحد بكل دور");
          requireThat(
            this.s.strokes.filter((s: Stroke) => s.turn === this.s.turn)
              .length < 60,
            "وصلت حد الخطوط",
          );
          stroke = {
            id: a.strokeId,
            owner: id,
            color: colors[this.c.participants.indexOf(id)],
            points: [],
            turn: this.s.turn,
          };
          this.s.strokes.push(stroke);
          this.s.turnStrokes++;
        }
        requireThat(
          stroke.owner === id &&
            stroke.turn === this.s.turn &&
            stroke.points.length + ps.length <= 1200,
        );
        stroke.points.push(...ps);
        return;
      }
      if (a.type === "undo") {
        requireThat(this.c.settings.artistMode === "free");
        const i = this.s.strokes.findLastIndex(
          (s: Stroke) => s.owner === id && s.turn === this.s.turn,
        );
        requireThat(i >= 0);
        this.s.strokes.splice(i, 1);
        return;
      }
      requireThat(this.s.turnStrokes > 0, "ارسم خط واحد قبل ما تخلّص");
      this.next();
      return;
    }
    if (a.type === "vote") {
      requireThat(
        this.s.phase === "vote" &&
          this.s.deadline > this.c.now() &&
          this.s.votes[id] === undefined &&
          a.target !== id &&
          this.s.candidates.includes(a.target),
      );
      this.s.votes[id] = a.target;
      const voters = this.c.participants.filter((p) =>
        this.s.candidates.some((t: string) => t !== p),
      );
      if (voters.every((p) => this.s.votes[p] !== undefined)) this.voteResult();
      return;
    }
    requireThat(
      a.type === "guess" &&
        this.s.phase === "guess" &&
        id === this.s.fake &&
        this.s.deadline > this.c.now(),
    );
    this.s.guess = clean(a.text);
    this.guessed(norm(this.s.guess) === norm(this.s.word));
  }
  timeout() {
    if (this.s.phase === "draw") this.next();
    else if (this.s.phase === "vote") this.voteResult();
    else if (this.s.phase === "guess") this.guessed(false);
  }
  view(id: string | null) {
    const revealed = this.s.phase === "reveal";
    return {
      ...this.publicBase(),
      order: this.s.order,
      current: this.current(),
      turn: this.s.turn,
      passes: this.c.settings.passes,
      strokes: this.s.strokes,
      candidates: this.s.candidates,
      voted: id ? this.s.votes[id] !== undefined : false,
      counts: ["revote", "reveal", "guess"].includes(this.s.phase)
        ? this.s.counts
        : undefined,
      word:
        revealed ||
        (id && this.c.participants.includes(id) && id !== this.s.fake)
          ? this.s.word
          : undefined,
      isFake: id === this.s.fake,
      fake: revealed ? this.s.fake : undefined,
      accused: this.s.accused,
      winners: revealed ? this.s.winners : undefined,
      guess: revealed ? this.s.guess : undefined,
      guessCorrect: revealed ? this.s.guessCorrect : undefined,
      colors: Object.fromEntries(
        this.c.participants.map((p, i) => [p, colors[i]]),
      ),
    };
  }
}
