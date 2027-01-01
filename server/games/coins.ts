import { Game, requireThat, shuffle, type Action } from "./base.ts";
import { coinBank } from "../banks.ts";
import { contentKey } from "../content.ts";

export class Coins extends Game {
  id = "coins" as const;
  start() {
    for (const p of this.c.participants) this.s.scores[p] = 1000;
    this.s.used = [];
    this.next();
  }
  next() {
    const s = this.s;
    const available = coinBank.filter(
      (q) =>
        (!this.c.settings.partyQuestions || q.easy) &&
        !s.used.includes(contentKey(q.question)),
    );
    if (!s.categories?.length)
      s.categories = shuffle([...new Set(available.map((q) => q.category))]);
    const category = s.categories.pop();
    s.card = this.c.pick(
      "coins",
      available.filter((q) => q.category === category),
    );
    s.used.push(contentKey(s.card.question));
    Object.assign(s, {
      round: s.used.length,
      phase: "estimate",
      guesses: {},
      bets: {},
      options: [],
      closest: [],
      changes: {},
    });
    this.timer(Number(this.c.settings.seconds));
  }
  action(id: string, a: Action) {
    const s = this.s;
    if (this.resolveTie(id, a)) return;
    if (s.phase === "reveal" && a.type === "next") {
      this.host(id);
      if (s.round >= Number(this.c.settings.rounds)) this.highest();
      else this.next();
      return;
    }
    this.participant(id);
    requireThat(this.c.now() < s.deadline && a.type === s.phase);
    if (s.phase === "estimate") {
      requireThat(
        !(id in s.guesses) &&
          Number.isInteger(a.value) &&
          a.value >= 0 &&
          a.value <= 999999999999,
      );
      s.guesses[id] = a.value;
      if (Object.keys(s.guesses).length === this.c.participants.length)
        this.timeout();
    } else {
      requireThat(
        s.phase === "wager" && !s.bets[id] && s.options.includes(a.value),
      );
      requireThat(
        Number.isInteger(a.amount) &&
          a.amount >= 0 &&
          a.amount <= Math.min(500, s.scores[id]),
      );
      s.bets[id] = { value: a.value, amount: a.amount };
      if (this.c.participants.every((p) => s.bets[p] || !s.scores[p]))
        this.timeout();
    }
  }
  timeout() {
    const s = this.s;
    s.deadline = null;
    if (s.phase === "estimate") {
      s.options = [...new Set(Object.values<number>(s.guesses))].sort(
        (a, b) => a - b,
      );
      if (
        s.options.length > 1 &&
        this.c.participants.some((p) => s.scores[p] > 0)
      ) {
        s.phase = "wager";
        this.timer(Number(this.c.settings.seconds));
        return;
      }
    }
    s.phase = "reveal";
    const distance = (v: number) => Math.abs(v - s.card.answer);
    const best = Math.min(...s.options.map(distance));
    s.closest = s.options.filter((v: number) => distance(v) === best);
    for (const p of this.c.participants) {
      const b = s.bets[p];
      const bonus = s.closest.includes(s.guesses[p]) ? 100 : 0;
      s.changes[p] =
        bonus + (b ? (s.closest.includes(b.value) ? b.amount : -b.amount) : 0);
      this.score(p, s.changes[p]);
    }
  }
  view(id: string | null) {
    const s = this.s;
    return {
      ...this.publicBase(),
      question: s.card.question,
      options: s.options,
      mine: id ? s.guesses[id] : undefined,
      bet: id ? s.bets[id] : undefined,
      ...(s.phase === "reveal"
        ? {
            answer: s.card.answer,
            explanation: s.card.explanation,
            calculation: s.card.calculation,
            closest: s.closest,
            changes: s.changes,
            guesses: s.guesses,
            bets: s.bets,
          }
        : {}),
    };
  }
}
