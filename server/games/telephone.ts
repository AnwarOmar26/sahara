import { Game, clean, requireThat, type Action } from "./base.ts";
import { prompts } from "../banks.ts";
import { points } from "./drawing.ts";
export class Telephone extends Game {
  id = "telephone" as const;
  start() {
    this.s.step = 0;
    this.s.chains = this.c.participants.map((owner) => ({
      owner,
      steps: [{ type: "text", text: this.c.pick("telephone", prompts) }],
    }));
    this.s.submitted = {};
    this.s.phase = "draw";
    this.timer(Number(this.c.settings.drawSeconds));
    this.s.revealChain = 0;
    this.s.revealStep = 0;
  }
  chainFor(id: string) {
    const index = this.c.participants.indexOf(id);
    return this.s.chains[
      (index - this.s.step + this.c.participants.length) %
        this.c.participants.length
    ];
  }
  advance() {
    for (const id of this.c.participants) {
      const chain = this.chainFor(id);
      chain.steps.push(
        this.s.submitted[id] || {
          type: this.s.phase === "draw" ? "drawing" : "text",
          owner: id,
          text: "راح الدور…",
          strokes: [],
          timeout: true,
        },
      );
    }
    this.s.step++;
    this.s.submitted = {};
    if (this.s.step >= this.c.participants.length) {
      this.s.phase = "reveal";
      this.s.deadline = null;
    } else {
      this.s.phase = this.s.step % 2 ? "guess" : "draw";
      this.timer(
        Number(
          this.c.settings[
            this.s.phase === "draw" ? "drawSeconds" : "guessSeconds"
          ],
        ),
      );
    }
  }
  action(id: string, a: Action) {
    if (a.type === "revealNext") {
      this.controller(id);
      requireThat(this.s.phase === "reveal");
      const chain = this.s.chains[this.s.revealChain];
      if (this.s.revealStep < chain.steps.length - 1) this.s.revealStep++;
      else if (this.s.revealChain < this.s.chains.length - 1) {
        this.s.revealChain++;
        this.s.revealStep = 0;
      }
      return;
    }
    if (a.type === "finish") {
      this.host(id);
      requireThat(
        this.s.phase === "reveal" &&
          this.s.revealChain === this.s.chains.length - 1 &&
          this.s.revealStep === this.s.chains[0].steps.length - 1,
      );
      requireThat(
        Array.isArray(a.winners) &&
          a.winners.length > 0 &&
          a.winners.every((p: string) => this.c.participants.includes(p)),
        "اختاروا أصحاب أحلى سلسلة",
      );
      a.winners.forEach((p: string) => this.score(p, 1));
      this.finish(a.winners);
      return;
    }
    this.participant(id);
    requireThat(
      ["draw", "guess"].includes(this.s.phase) &&
        this.s.deadline > this.c.now() &&
        this.s.submitted[id] === undefined &&
        a.type === "submit",
    );
    if (this.s.phase === "guess") {
      const text = clean(a.text);
      requireThat(text.length);
      this.s.submitted[id] = { type: "text", text, owner: id };
    } else {
      requireThat(
        Array.isArray(a.strokes) &&
          a.strokes.length > 0 &&
          a.strokes.length <= 40,
      );
      let total = 0;
      const strokes = a.strokes.map((s: any) => {
        const ps = points(s.points, 1000);
        total += ps.length;
        return { points: ps };
      });
      requireThat(total <= 2500);
      this.s.submitted[id] = { type: "drawing", strokes, owner: id };
    }
    if (Object.keys(this.s.submitted).length === this.c.participants.length)
      this.advance();
  }
  timeout() {
    this.advance();
  }
  view(id: string | null) {
    return {
      ...this.publicBase(),
      step: this.s.step,
      totalSteps: this.c.participants.length,
      received: Object.keys(this.s.submitted).length,
      submitted: id ? this.s.submitted[id] !== undefined : false,
      previous:
        id && this.c.participants.includes(id) && this.s.phase !== "reveal"
          ? this.chainFor(id).steps.at(-1)
          : undefined,
      reveal:
        this.s.phase === "reveal"
          ? {
              owner: this.s.chains[this.s.revealChain].owner,
              steps: this.s.chains[this.s.revealChain].steps.slice(
                0,
                this.s.revealStep + 1,
              ),
              chain: this.s.revealChain + 1,
              total: this.s.chains.length,
              done:
                this.s.revealChain === this.s.chains.length - 1 &&
                this.s.revealStep === this.s.chains[0].steps.length - 1,
            }
          : undefined,
    };
  }
}
