import { randomInt } from "node:crypto";
import { Game, PlayerError, requireThat, type Action } from "./base.ts";
import { buildHotpotatoChallenge } from "./hotpotatoChallenges.ts";

const HOLD_MS = 4_000;
const BOOM_MS = 4_500;
const SPEEDS: Record<string, [number, number]> = {
  calm: [30_000, 55_000],
  normal: [18_000, 38_000],
  fast: [8_000, 18_000],
};
const speedLabels: Record<string, string> = {
  calm: "هادية",
  normal: "عادية",
  fast: "نارية",
};

type Boom = {
  player: string;
  round: number;
  eliminated: boolean;
  livesLeft: number;
  at: number;
};

export class HotPotato extends Game {
  id = "hotpotato" as const;

  start() {
    const cfg = this.c.settings;
    const lives = Number(cfg.hotpotatoLives);
    const speed = String(cfg.hotpotatoSpeed);
    requireThat(
      Number.isInteger(lives) && lives >= 1 && lives <= 5,
      "عدد القلوب مش صحيح",
    );
    requireThat(
      Object.prototype.hasOwnProperty.call(SPEEDS, speed),
      "سرعة القنبلة مش صحيحة",
    );
    requireThat(
      this.c.participants.length >= 3,
      "مرّقها بدها ٣ لاعبين على الأقل",
    );
    this.s.phase = "play";
    this.s.lives = Object.fromEntries(
      this.c.participants.map((id: string) => [id, lives]),
    );
    this.s.livesSetting = lives;
    this.s.speed = speed;
    this.s.round = 1;
    this.s.turn = 0;
    this.s.holder = this.c.pick("hotpotato:holder", this.c.participants);
    this.s.history = [];
    this.s.lastBoom = null;
    this.s.winner = null;
    this.s.turn++;
    this.newChallenge();
    this.s.passAt = this.c.now() + HOLD_MS;
    this.s.deadline = this.c.now() + this.fuse();
  }

  fuse() {
    const [min, max] = SPEEDS[this.s.speed] || SPEEDS.normal;
    return min + randomInt(max - min + 1);
  }

  alive() {
    return this.c.participants.filter(
      (id: string) => (this.s.lives[id] || 0) > 0,
    );
  }

  newChallenge() {
    this.s.challenge = buildHotpotatoChallenge(this.c.pick);
    this.s.challengeSeq = (this.s.challengeSeq || 0) + 1;
  }

  connectedAlive() {
    return this.alive().filter((id: string) => this.c.connected(id));
  }

  passTo(target: string, automatic = false) {
    const now = this.c.now();
    if (!automatic) {
      requireThat(
        this.s.phase === "play",
        "القنبلة مش بوقت التمرير هلّق",
      );
      requireThat(now < this.s.deadline, "القنبلة انفجرت!");
      requireThat(now >= this.s.passAt, "استنّى شوي قبل ما تمرّرها");
    }
    requireThat(
      this.alive().includes(target),
      "اختر لاعب لسا باللعبة",
    );
    requireThat(this.c.connected(target), "هاللاعب فاصل هلّق");
    this.s.holder = target;
    this.s.turn++;
    this.newChallenge();
    this.s.passAt = this.c.now() + HOLD_MS;
  }

  explode() {
    const now = this.c.now();
    const holder = this.s.holder;
    const left = Math.max(0, (this.s.lives[holder] || 0) - 1);
    this.s.lives[holder] = left;
    const boom: Boom = {
      player: holder,
      round: this.s.round,
      eliminated: left === 0,
      livesLeft: left,
      at: now,
    };
    this.s.history.push(boom);
    this.s.history = this.s.history.slice(-12);
    this.s.lastBoom = boom;
    this.s.passAt = null;
    const remaining = this.alive();
    if (remaining.length <= 1) {
      this.s.winner = remaining[0] || null;
      this.s.deadline = null;
      this.s.phase = "reveal";
      for (const id of this.c.participants) this.s.scores[id] = 0;
      if (this.s.winner) this.s.scores[this.s.winner] = 1;
      return;
    }
    this.s.phase = "boom";
    this.s.deadline = now + BOOM_MS;
  }

  nextRound() {
    const previous = this.s.lastBoom?.player || this.s.holder;
    const list = this.c.participants;
    const startIndex = Math.max(0, list.indexOf(previous));
    let holder = previous;
    for (let step = 1; step <= list.length; step++) {
      const candidate = list[(startIndex + step) % list.length];
      if ((this.s.lives[candidate] || 0) > 0) {
        holder = candidate;
        break;
      }
    }
    this.s.round++;
    this.s.turn++;
    this.s.holder = holder;
    this.s.phase = "play";
    this.newChallenge();
    this.s.passAt = this.c.now() + HOLD_MS;
    this.s.deadline = this.c.now() + this.fuse();
  }

  action(id: string, a: Action) {
    const s = this.s;
    if (s.phase === "reveal") {
      requireThat(a.type === "finish", "الجولة خلصت");
      this.controller(id);
      this.finish(s.winner ? [s.winner] : []);
      return;
    }
    if (a.type === "finish")
      throw new PlayerError("ما بتقدر تخلص الجولة هلّق");
    if (s.phase === "boom") {
      requireThat(a.type === "next", "استنّى الانفجار يخلص");
      this.host(id);
      this.nextRound();
      return;
    }
    requireThat(s.phase === "play", "اللعبة مش باللعب");
    if (a.type !== "pass") throw new PlayerError("هالحركة مش متاحة");
    this.participant(id);
    requireThat(id === s.holder, "القنبلة مش عندك");
    requireThat(this.alive().includes(id), "إنت خارج اللعبة");
    requireThat(
      typeof a.target === "string" &&
        a.target !== id &&
        this.alive().includes(a.target),
      "اختر لاعب تاني لسا باللعبة",
    );
    requireThat(
      this.connectedAlive().includes(a.target),
      "اختر لاعب متصل",
    );
    requireThat(this.c.now() >= s.passAt, "استنّى شوي قبل ما تمرّرها");
    requireThat(this.c.now() < s.deadline, "القنبلة انفجرت!");
    this.passTo(a.target);
  }

  timeout() {
    if (this.s.phase === "play") this.explode();
    else if (this.s.phase === "boom") this.nextRound();
  }

  tick() {
    if (this.s.deadline && this.c.now() >= this.s.deadline) {
      this.s.deadline = null;
      this.timeout();
      return true;
    }
    if (
      this.s.phase === "play" &&
      this.s.passAt !== null &&
      this.c.now() >= this.s.passAt &&
      this.s.deadline &&
      this.c.now() < this.s.deadline &&
      !this.c.connected(this.s.holder)
    ) {
      const list = this.c.participants;
      const holder = this.s.holder;
      const startIndex = Math.max(0, list.indexOf(holder));
      let target: string | null = null;
      for (let step = 1; step <= list.length; step++) {
        const candidate = list[(startIndex + step) % list.length];
        if (
          candidate !== holder &&
          (this.s.lives[candidate] || 0) > 0 &&
          this.c.connected(candidate)
        ) {
          target = candidate;
          break;
        }
      }
      if (target) {
        this.passTo(target, true);
        return true;
      }
    }
    return false;
  }

  view(id: string | null) {
    const s = this.s;
    const alive = this.alive();
    const isHolder = !!id && id === s.holder;
    const aliveHere = !!id && alive.includes(id);
    const inPlay = s.phase === "play";
    const displayBoom = s.phase === "boom" || s.phase === "reveal";
    return {
      phase: s.phase,
      scores: s.scores,
      ...(s.phase === "boom" ? { deadline: s.deadline } : {}),
      lives: s.lives,
      livesSetting: s.livesSetting,
      speedLabel: speedLabels[s.speed] || s.speed,
      alive,
      eliminated: this.c.participants.filter(
        (p: string) => (s.lives[p] || 0) <= 0,
      ),
      round: s.round,
      turn: s.turn,
      holder: s.holder,
      challenge: s.challenge,
      challengeSeq: s.challengeSeq,
      isHolder,
      aliveHere,
      passAt: inPlay ? s.passAt : undefined,
      readyToPass: inPlay
        ? isHolder &&
          aliveHere &&
          this.c.now() >= s.passAt &&
          (s.deadline === null || this.c.now() < s.deadline)
        : false,
      targets:
        inPlay && isHolder && aliveHere
          ? this.connectedAlive().filter((p: string) => p !== id)
          : undefined,
      history: s.history,
      lastBoom: displayBoom ? s.lastBoom : undefined,
      winner: s.phase === "reveal" ? s.winner : undefined,
    };
  }
}
