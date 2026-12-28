import { Game, shuffle, requireThat, type Action } from "./base.ts";
import { baraBank } from "../banks.ts";
export class Bara extends Game {
  id = "bara" as const;
  start() {
    const topic = baraBank[Number(this.c.settings.topic)];
    requireThat(topic);
    const count = Number(this.c.settings.spies);
    requireThat(
      count >= 1 && count <= this.c.participants.length - 2,
      "عدد اللي برا السالفة لازم يخلّي لاعبين عالأقل جوّا",
    );
    this.s.topic = topic.name;
    this.s.word = this.c.pick("bara", topic.items);
    this.s.options = shuffle([
      this.s.word,
      ...shuffle(topic.items.filter((w) => w !== this.s.word)).slice(0, 3),
    ]);
    this.s.spies = shuffle(this.c.participants).slice(0, count);
    this.s.out = [];
    this.s.votes = {};
    this.s.guesses = {};
    this.s.phase = "talk";
  }
  eligible() {
    return this.c.participants.filter((p) => !this.s.out.includes(p));
  }
  countVotes() {
    const counts = Object.fromEntries(this.eligible().map((id) => [id, 0]));
    Object.values<string>(this.s.votes).forEach((p) => counts[p]++);
    const max = Math.max(...Object.values<number>(counts));
    const top = Object.keys(counts).filter((p) => counts[p] === max);
    this.s.counts = counts;
    this.s.tied = top.length > 1 ? top : [];
    if (top.length > 1) {
      this.s.phase = "voteTie";
      return;
    }
    this.s.selected = top[0];
    this.s.phase = "voteResult";
  }
  results() {
    const allCaught = this.s.spies.every((p: string) => this.s.out.includes(p));
    for (const p of this.c.participants) {
      this.s.scores[p] = this.s.spies.includes(p)
        ? (this.s.out.includes(p) ? 0 : 1) +
          (this.s.guesses[p] === this.s.word ? 1 : 0)
        : allCaught
          ? 1
          : 0;
    }
    this.s.phase = "reveal";
  }
  action(id: string, a: Action) {
    if (this.resolveTie(id, a)) return;
    if (a.type === "openVote") {
      this.controller(id);
      requireThat(this.s.phase === "talk");
      this.s.phase = "vote";
      return;
    }
    if (a.type === "revote") {
      this.controller(id);
      requireThat(this.s.phase === "voteTie");
      this.s.votes = {};
      this.s.phase = "vote";
      return;
    }
    if (a.type === "next") {
      this.controller(id);
      requireThat(this.s.phase === "voteResult");
      this.s.out.push(this.s.selected);
      this.s.votes = {};
      this.s.selected = null;
      this.s.phase = this.s.out.length < this.s.spies.length ? "vote" : "guess";
      return;
    }
    if (a.type === "finish") {
      this.controller(id);
      requireThat(this.s.phase === "reveal");
      this.highest();
      return;
    }
    this.participant(id);
    if (a.type === "vote") {
      requireThat(
        this.s.phase === "vote" &&
          this.eligible().includes(id) &&
          this.eligible().includes(a.target) &&
          this.s.votes[id] === undefined,
      );
      this.s.votes[id] = a.target;
      if (Object.keys(this.s.votes).length === this.eligible().length)
        this.countVotes();
      return;
    }
    requireThat(
      a.type === "guess" &&
        this.s.phase === "guess" &&
        this.s.spies.includes(id) &&
        this.s.guesses[id] === undefined &&
        Number.isInteger(a.option) &&
        a.option >= 0 &&
        a.option < 4,
    );
    this.s.guesses[id] = this.s.options[a.option];
    if (Object.keys(this.s.guesses).length === this.s.spies.length)
      this.results();
  }
  view(id: string | null) {
    const reveal = this.s.phase === "reveal" || this.s.phase === "tie";
    return {
      ...this.publicBase(),
      topic: this.s.topic,
      isSpy: id ? this.s.spies.includes(id) : undefined,
      word:
        reveal ||
        (id && this.c.participants.includes(id) && !this.s.spies.includes(id))
          ? this.s.word
          : undefined,
      options:
        this.s.phase === "guess" && id && this.s.spies.includes(id)
          ? this.s.options
          : undefined,
      spies: reveal ? this.s.spies : undefined,
      out: this.s.out,
      eligible: this.eligible(),
      voted: id ? this.s.votes[id] !== undefined : false,
      guessed: id ? this.s.guesses[id] !== undefined : false,
      received: Object.keys(this.s.votes).length,
      selected: this.s.phase === "voteResult" ? this.s.selected : undefined,
      caught:
        this.s.phase === "voteResult"
          ? this.s.spies.includes(this.s.selected)
          : undefined,
      counts: ["voteResult", "voteTie"].includes(this.s.phase)
        ? this.s.counts
        : undefined,
      guessResults: reveal
        ? Object.fromEntries(
            this.s.spies.map((p: string) => [
              p,
              this.s.guesses[p] === this.s.word,
            ]),
          )
        : undefined,
    };
  }
}
