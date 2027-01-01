import { randomInt } from "node:crypto";
import { Game, PlayerError, requireThat, type Action } from "./base.ts";
import { spectrumBank } from "../banks.ts";
import { contentKey } from "../content.ts";

const CLUE_MS = 45_000;
const ZONES = [
  { radius: 4, points: 3 },
  { radius: 10, points: 2 },
  { radius: 18, points: 1 },
];

export class Wave extends Game {
  id = "wave" as const;

  start() {
    const cfg = this.c.settings;
    const rounds = Number(cfg.rounds);
    const seconds = Number(cfg.seconds);
    requireThat(
      Number.isInteger(rounds) && rounds >= 2 && rounds <= 20 && rounds % 2 === 0,
      "عدد جولات الموجة لازم يكون زوجي بين ٢ و٢٠",
    );
    requireThat(
      Number.isInteger(seconds) && seconds >= 10 && seconds <= 120,
      "وقت التخمين لازم يكون بين ١٠ و١٢٠ ثانية",
    );
    requireThat(
      this.c.participants.length >= 4 && this.c.participants.length % 2 === 0,
      "على نفس الموجة بدها ٤ لاعبين على الأقل وعدد زوجي",
    );
    this.s.teams = [
      this.c.participants.filter((_: string, i: number) => i % 2 === 0),
      this.c.participants.filter((_: string, i: number) => i % 2 === 1),
    ];
    this.s.teamScores = [0, 0];
    this.s.round = 1;
    this.s.rounds = rounds;
    this.s.seconds = seconds;
    this.s.used = [];
    this.s.cardSeq = 0;
    this.s.guess = null;
    this.s.diff = null;
    this.s.roundPoints = null;
    this.s.winnerTeam = null;
    this.s.lastResult = null;
    for (const p of this.c.participants) this.s.scores[p] = 0;
    this.startRound();
  }

  drawCard() {
    let available = spectrumBank.filter(
      (c) => !this.s.used.includes(contentKey(c)),
    );
    if (!available.length) {
      this.s.used = [];
      available = spectrumBank;
    }
    this.s.card = this.c.pick("wave", available);
    this.s.cardSeq++;
    this.s.used.push(contentKey(this.s.card));
  }

  startRound() {
    const active = (this.s.round - 1) % 2;
    const team = this.s.teams[active];
    const occurrence = Math.floor((this.s.round - 1) / 2);
    this.s.activeTeam = active;
    this.s.guide = team[occurrence % team.length];
    this.drawCard();
    this.s.targetCenter = randomInt(20, 81);
    this.s.guess = null;
    this.s.diff = null;
    this.s.roundPoints = null;
    this.s.phase = "waveClue";
    this.s.deadline = this.c.now() + CLUE_MS;
  }

  startGuess() {
    this.s.phase = "waveGuess";
    this.s.deadline = this.c.now() + this.s.seconds * 1000;
  }

  resolveGuess() {
    const center = this.s.targetCenter;
    const guess = this.s.guess;
    let diff: number | null = null;
    let points = 0;
    if (typeof guess === "number") {
      diff = Math.abs(guess - center);
      points =
        ZONES.find((zone) => diff !== null && diff <= zone.radius)?.points || 0;
    }
    this.s.diff = diff;
    this.s.roundPoints = points;
    const active = this.s.activeTeam;
    this.s.teamScores[active] += points;
    for (const p of this.c.participants) {
      const team = this.s.teams[0].includes(p) ? 0 : 1;
      this.s.scores[p] = this.s.teamScores[team];
    }
    this.s.lastResult = {
      round: this.s.round,
      activeTeam: active,
      guide: this.s.guide,
      left: this.s.card.left,
      right: this.s.card.right,
      targetCenter: center,
      guess,
      diff,
      points,
    };
    this.s.phase = "waveReveal";
    this.s.deadline = null;
  }

  nextRound() {
    if (this.s.round >= this.s.rounds) {
      if (this.s.teamScores[0] === this.s.teamScores[1]) {
        this.s.phase = "waveTie";
        this.s.deadline = null;
        return;
      }
      const winnerTeam = this.s.teamScores[0] > this.s.teamScores[1] ? 0 : 1;
      this.s.winnerTeam = winnerTeam;
      this.s.phase = "finished";
      this.s.deadline = null;
      this.finish(this.s.teams[winnerTeam]);
      return;
    }
    this.s.round++;
    this.startRound();
  }

  action(id: string, a: Action) {
    const s = this.s;
    if (s.phase === "waveTie") {
      requireThat(a.type === "overtime", "وقت الجولة الإضافية");
      this.host(id);
      s.rounds += 2;
      s.round++;
      this.startRound();
      return;
    }
    if (s.phase === "waveReveal") {
      requireThat(a.type === "next", "استنّوا الكشف");
      this.host(id);
      this.nextRound();
      return;
    }
    if (s.phase === "waveClue") {
      if (a.type === "clueReady") {
        requireThat(
          id === s.guide || id === this.c.host(),
          "الموجّه أو المضيف بس بيفتحوا وقت التخمين",
        );
        this.startGuess();
        return;
      }
      throw new PlayerError("الموجّه لسا عم يفكّر بالتلميح");
    }
    if (s.phase === "waveGuess") {
      if (a.type !== "guess") throw new PlayerError("هالحركة مش متاحة");
      this.participant(id);
      requireThat(
        s.teams[s.activeTeam].includes(id),
        "فريقك مش عم يخمّن هالجولة",
      );
      requireThat(id !== s.guide, "الموجّه ما بيخمّن، هو بس بيعطي تلميح");
      requireThat(this.c.now() < s.deadline, "خلص وقت التخمين");
      requireThat(
        typeof a.target === "number" &&
          Number.isInteger(a.target) &&
          a.target >= 0 &&
          a.target <= 100,
        "اختار رقم بين ٠ و١٠٠",
      );
      s.guess = a.target;
      this.resolveGuess();
      return;
    }
    throw new PlayerError("اللعبة مش جاهزة");
  }

  timeout() {
    if (this.s.phase === "waveClue") this.startGuess();
    else if (this.s.phase === "waveGuess") {
      this.s.guess = null;
      this.resolveGuess();
    }
  }

  view(id: string | null) {
    const s = this.s;
    const activeTeam = s.activeTeam;
    const participant = !!id && this.c.participants.includes(id);
    const team = participant
      ? s.teams[0].includes(id)
        ? 0
        : 1
      : -1;
    const isGuide = !!id && id === s.guide;
    const reveal = s.phase === "waveReveal";
    const showTarget =
      (isGuide && (s.phase === "waveClue" || s.phase === "waveGuess")) ||
      reveal;
    const role = !participant
      ? "spectator"
      : isGuide
        ? "guide"
        : team === activeTeam
          ? "guesser"
          : "waiting";
    return {
      phase: s.phase,
      scores: s.scores,
      ...(s.phase === "waveClue" || s.phase === "waveGuess"
        ? { deadline: s.deadline }
        : {}),
      round: s.round,
      rounds: s.rounds,
      seconds: s.seconds,
      teamScores: s.teamScores,
      teams: s.teams,
      activeTeam,
      guide: s.guide,
      role,
      isGuide,
      canGuess: s.phase === "waveGuess" && role === "guesser",
      spectrum: { left: s.card.left, right: s.card.right },
      zones: ZONES,
      ...(showTarget ? { targetCenter: s.targetCenter } : {}),
      ...(reveal
        ? { guess: s.guess, diff: s.diff, points: s.roundPoints }
        : {}),
      winnerTeam: s.phase === "finished" ? s.winnerTeam : undefined,
      revealed: reveal,
    };
  }
}
