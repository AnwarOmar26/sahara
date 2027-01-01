import {
  Game,
  clean,
  norm,
  shuffle,
  requireThat,
  type Action,
} from "./base.ts";
import { bluffBank, partyBluff } from "../banks.ts";
import { contentKey } from "../content.ts";
export class Bluff extends Game {
  id = "bluff" as const;
  start() {
    this.s.round = 0;
    this.s.used = [];
    this.next();
  }
  next() {
    if (this.s.round >= Number(this.c.settings.rounds)) return this.highest();
    this.s.round++;
    const bank = this.c.settings.partyQuestions
      ? partyBluff
      : [...bluffBank, ...partyBluff];
    this.s.q = this.c.pick(
      "bluff",
      bank.filter((q: any) => !this.s.used.includes(contentKey(q.question))),
    );
    this.s.used.push(contentKey(this.s.q.question));
    this.s.fakes = {};
    this.s.options = [];
    this.s.votes = {};
    this.s.phase = "write";
    this.timer(Math.max(20, Number(this.c.settings.seconds)));
  }
  voting() {
    const groups = new Map<string, any>();
    groups.set(norm(this.s.q.answer), {
      text: this.s.q.answer,
      owners: [],
      truth: true,
    });
    for (const [id, text] of Object.entries<string>(this.s.fakes)) {
      const key = norm(text);
      const group = groups.get(key);
      if (group) group.owners.push(id);
      else groups.set(key, { text, owners: [id], truth: false });
    }
    this.s.options = shuffle([...groups.values()]).map((g, i) => ({
      ...g,
      id: String(i),
    }));
    this.s.phase = "vote";
    this.timer(Math.max(20, Number(this.c.settings.seconds)));
  }
  reveal() {
    for (const [voter, choice] of Object.entries(this.s.votes)) {
      const option = this.s.options.find((o: any) => o.id === choice);
      if (option.truth) this.score(voter, 100);
      else option.owners.forEach((owner: string) => this.score(owner, 50));
    }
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
    this.participant(id);
    requireThat(this.s.deadline > this.c.now());
    if (a.type === "fake") {
      requireThat(this.s.phase === "write" && this.s.fakes[id] === undefined);
      const text = clean(a.text);
      requireThat(text.length > 0, "اكتب جواب");
      requireThat(
        norm(text) !== norm(this.s.q.answer),
        "هيدا الجواب الصح! جرّب جواب كذّاب",
      );
      this.s.fakes[id] = text;
      if (Object.keys(this.s.fakes).length === this.c.participants.length)
        this.voting();
      return;
    }
    requireThat(
      a.type === "vote" &&
        this.s.phase === "vote" &&
        this.s.votes[id] === undefined,
    );
    const option = this.s.options.find((o: any) => o.id === a.target);
    requireThat(option && !option.owners.includes(id), "ما فيك تصوّت لجوابك");
    this.s.votes[id] = a.target;
    if (Object.keys(this.s.votes).length === this.c.participants.length)
      this.reveal();
  }
  timeout() {
    if (this.s.phase === "write") this.voting();
    else this.reveal();
  }
  view(id: string | null) {
    return {
      ...this.publicBase(),
      question: this.s.q.question,
      submitted: id ? this.s.fakes[id] !== undefined : false,
      voted: id ? this.s.votes[id] !== undefined : false,
      received: Object.keys(
        this.s.phase === "write" ? this.s.fakes : this.s.votes,
      ).length,
      options: (this.s.options || []).map((o: any) =>
        this.s.phase === "reveal"
          ? o
          : { id: o.id, text: o.text, own: id ? o.owners.includes(id) : false },
      ),
      answer: this.s.phase === "reveal" ? this.s.q.answer : undefined,
    };
  }
}
