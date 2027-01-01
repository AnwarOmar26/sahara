import { Game, PlayerError, requireThat, type Action } from "./base.ts";
import { missionBank } from "../banks.ts";
import { contentKey } from "../content.ts";

export class Mission extends Game {
  id = "mission" as const;

  start() {
    const cfg = this.c.settings;
    const rounds = Number(cfg.rounds);
    const seconds = Number(cfg.seconds);
    requireThat(
      Number.isInteger(rounds) && rounds >= 1 && rounds <= 20,
      "عدد جولات المهمّة السرّية لازم يكون بين ١ و٢٠",
    );
    requireThat(
      Number.isInteger(seconds) && seconds >= 10 && seconds <= 600,
      "وقت المهمّة لازم يكون بين ١٠ و٦٠٠ ثانية",
    );
    requireThat(
      this.c.participants.length >= 4,
      "المهمّة السرّية بدها ٤ لاعبين على الأقل",
    );
    this.s.round = 0;
    this.s.rounds = rounds;
    this.s.duration = seconds;
    this.s.used = [];
    this.s.tied = undefined;
    for (const p of this.c.participants) this.s.scores[p] = 0;
    this.startRound();
  }

  startRound() {
    const s = this.s;
    s.round++;
    s.missions = {};
    s.completed = [];
    s.roundPoints = {};
    for (const p of this.c.participants) {
      let available = missionBank.filter(
        (item) => !s.used.includes(contentKey(item)),
      );
      if (!available.length) {
        s.used = [];
        available = missionBank;
      }
      const item = this.c.pick("mission", available);
      s.used.push(contentKey(item));
      s.missions[p] = { id: item.id, text: item.text };
    }
    s.phase = "missionPlay";
    s.deadline = this.c.now() + s.duration * 1000;
  }

  finishRound() {
    if (this.s.phase !== "missionPlay") return;
    const roundPoints: Record<string, number> = {};
    for (const p of this.c.participants) {
      const done = this.s.completed.includes(p);
      roundPoints[p] = done ? 1 : 0;
      if (done) this.s.scores[p] = (this.s.scores[p] || 0) + 1;
    }
    this.s.roundPoints = roundPoints;
    this.s.phase = "missionReveal";
    this.s.deadline = null;
  }

  nextRound() {
    if (this.s.round >= this.s.rounds) {
      this.highest();
      if (this.s.phase !== "tie") {
        this.s.phase = "finished";
        this.s.deadline = null;
      }
      return;
    }
    this.startRound();
  }

  action(id: string, a: Action) {
    if (this.resolveTie(id, a)) return;
    const s = this.s;
    if (s.phase === "missionReveal") {
      requireThat(a.type === "next", "شوف المهمّات أول");
      this.host(id);
      this.nextRound();
      return;
    }
    if (s.phase === "tie") {
      throw new PlayerError("التعادل لازم المضيف يحسمه");
    }
    if (s.phase === "missionPlay") {
      requireThat(a.type === "complete", "هالحركة مش متاحة");
      this.participant(id);
      requireThat(this.c.now() < s.deadline, "خلص وقت المهمّة");
      requireThat(!s.completed.includes(id), "سجّلت إنجازك من قبل");
      s.completed.push(id);
      if (s.completed.length === this.c.participants.length) {
        this.finishRound();
      }
      return;
    }
    throw new PlayerError("اللعبة مش جاهزة");
  }

  timeout() {
    if (this.s.phase === "missionPlay") this.finishRound();
  }

  view(id: string | null) {
    const s = this.s;
    const participant =
      !!id && this.c.participants.includes(id);
    const inPlay = s.phase === "missionPlay";
    const reveal = s.phase === "missionReveal";
    const base: any = {
      phase: s.phase,
      scores: s.scores,
      round: s.round,
      rounds: s.rounds,
      ...(inPlay ? { deadline: s.deadline } : {}),
    };
    if (inPlay) {
      const mine = participant ? s.missions[id as string] : undefined;
      return {
        ...base,
        ...(mine ? { mission: { text: mine.text } } : {}),
        completed: participant && s.completed.includes(id as string),
        completedCount: s.completed.length,
        total: this.c.participants.length,
      };
    }
    if (reveal) {
      return {
        ...base,
        missions: this.c.participants.map((p: string) => ({
          player: p,
          text: s.missions[p].text,
          completed: s.completed.includes(p),
        })),
        completedCount: s.completed.length,
        total: this.c.participants.length,
        roundPoints: { ...s.roundPoints },
      };
    }
    if (s.phase === "tie") {
      return { ...base, tied: s.tied };
    }
    return base;
  }
}
