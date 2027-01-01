import { Game, requireThat, shuffle, type Action } from "./base.ts";
import { curated, imported, partyQuiz } from "../banks.ts";
import { contentKey } from "../content.ts";
export function speedPoints(elapsed: number, duration: number) {
  return elapsed < 0 || elapsed >= duration
    ? 0
    : 1000 - 200 * Math.min(4, Math.floor(elapsed / (duration / 5)));
}
export class Quiz extends Game {
  id: "finger" | "quick" = "quick";
  bank() {
    if (this.c.settings.partyQuestions) return partyQuiz;
    const full = [
      ...curated,
      ...partyQuiz
        .filter((q) => q.id.startsWith("party-"))
        .map((q) => ({ ...q, category: "general" })),
    ];
    return this.id === "quick" ? full : [...full, ...imported];
  }
  start() {
    this.s.round = 0;
    this.s.used = [];
    this.s.categories = shuffle([
      ...new Set<string>(this.bank().map((q: any) => q.category)),
    ]);
    this.next();
  }
  next() {
    if (this.s.round >= Number(this.c.settings.rounds)) return this.highest();
    this.s.round++;
    const bank = this.bank();
    const category =
      this.s.categories[(this.s.round - 1) % this.s.categories.length];
    const available = bank.filter(
      (q: any) =>
        q.category === category &&
        !this.s.used.includes(contentKey(q.question)),
    );
    requireThat(available.length, "خلصت أسئلة هالفئة بهالمباراة");
    this.s.q = structuredClone(this.c.pick("quiz", available));
    if (this.s.q.options) this.s.q.options = shuffle(this.s.q.options);
    this.s.used.push(contentKey(this.s.q.question));
    this.s.answers = {};
    this.s.blocked = [];
    this.s.buzz = null;
    this.s.phase = "question";
    this.timer(Number(this.c.settings.seconds));
  }
  reveal() {
    this.s.phase = "reveal";
    this.s.deadline = null;
  }
  action(id: string, a: Action) {
    if (this.resolveTie(id, a)) return;
    if (a.type === "next") {
      this.controller(id);
      requireThat(this.s.phase === "reveal");
      this.next();
      return;
    }
    if (a.type === "judge") {
      this.judge(id);
      requireThat(this.id === "finger" && this.s.phase === "answer");
      requireThat(typeof a.correct === "boolean");
      if (a.correct) {
        this.score(this.s.buzz, 100);
        this.reveal();
      } else this.wrong();
      return;
    }
    this.participant(id);
    requireThat(this.s.deadline && this.c.now() < this.s.deadline);
    if (a.type === "buzz") {
      requireThat(
        this.id === "finger" &&
          this.s.phase === "question" &&
          !this.s.blocked.includes(id),
      );
      this.s.buzz = id;
      this.s.phase = "answer";
      this.timer(Number(this.c.settings.seconds));
      return;
    }
    requireThat(
      this.id === "quick" &&
        a.type === "answer" &&
        this.s.phase === "question" &&
        this.s.answers[id] === undefined,
    );
    requireThat(Number.isInteger(a.option) && a.option >= 0 && a.option < 4);
    this.s.answers[id] = a.option;
    if (this.s.q.options[a.option] === this.s.q.answer)
      this.score(
        id,
        speedPoints(
          this.c.now() - this.s.openedAt,
          Number(this.c.settings.seconds) * 1000,
        ),
      );
    if (Object.keys(this.s.answers).length === this.c.participants.length)
      this.reveal();
  }
  wrong() {
    this.s.blocked.push(this.s.buzz);
    this.s.buzz = null;
    if (this.s.blocked.length >= this.c.participants.length) this.reveal();
    else {
      this.s.phase = "question";
      this.timer(Number(this.c.settings.seconds));
    }
  }
  timeout() {
    if (this.s.phase === "answer") this.wrong();
    else this.reveal();
  }
  view(id: string | null) {
    const judge = id !== null && id === this.c.judge;
    const showQuestion = this.id === "quick" || judge;
    return {
      ...this.publicBase(),
      question: showQuestion ? this.s.q.question : undefined,
      category: showQuestion ? this.s.q.category : undefined,
      options: this.id === "quick" ? this.s.q.options : undefined,
      buzz: this.s.buzz,
      blocked: this.s.blocked,
      submitted: id ? this.s.answers[id] !== undefined : false,
      answered: Object.keys(this.s.answers).length,
      answer: this.s.phase === "reveal" || judge ? this.s.q.answer : undefined,
    };
  }
}
