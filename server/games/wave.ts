import { randomInt } from "node:crypto";
import { Game, PlayerError, requireThat, type Action } from "./base.ts";
import { spectrumBank } from "../banks.ts";
import { contentKey } from "../content.ts";

const CLUE_MS = 45_000;
const MIN_SCALE = 1;
const MAX_SCALE = 10;
const SCORING = [
  { distance: 0, points: 4 },
  { distance: 1, points: 3 },
  { distance: 2, points: 2 },
  { distance: 3, points: 1 },
];
const REASSIGN_MIN_MS = 20_000;

function pointsForDistance(diff: number) {
  return diff <= 3 ? 4 - diff : 0;
}

export class Wave extends Game {
  id = "wave" as const;

  start() {
    const cfg = this.c.settings;
    const rounds = Number(cfg.rounds);
    const seconds = Number(cfg.seconds);
    requireThat(
      Number.isInteger(rounds) &&
        rounds >= 2 &&
        rounds <= 20 &&
        rounds % 2 === 0,
      "عدد جولات الموجة لازم يكون زوجي بين ٢ و٢٠",
    );
    requireThat(
      Number.isInteger(seconds) && seconds >= 0 && seconds <= 120,
      "وقت التخمين لازم يكون بين ٠ و١٢٠ ثانية",
    );
    requireThat(
      this.c.participants.length >= 4 && this.c.participants.length <= 20,
      "على نفس الموجة بدها من ٤ لـ٢٠ لاعب",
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
    this.s.step = 0;
    this.s.interaction = 0;
    this.s.guess = null;
    this.s.diff = null;
    this.s.roundPoints = null;
    this.s.winnerTeam = null;
    this.s.lastResult = null;
    this.s.guideChanges = 0;
    this.s.clueExtended = false;
    for (const p of this.c.participants) this.s.scores[p] = 0;
    this.startRound();
  }

  touch() {
    this.s.interaction++;
    this.s.step++;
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
    const s = this.s;
    const active = (s.round - 1) % 2;
    const team = s.teams[active];
    const occurrence = Math.floor((s.round - 1) / 2);
    s.activeTeam = active;
    s.guide = team[occurrence % team.length];
    this.drawCard();
    s.targetCenter = randomInt(MIN_SCALE, MAX_SCALE + 1);
    s.guess = null;
    s.diff = null;
    s.roundPoints = null;
    s.phase = "waveClue";
    s.deadline = this.c.now() + CLUE_MS;
    s.clueExtended = false;
    this.touch();
  }

  startGuess() {
    this.s.phase = "waveGuess";
    this.s.deadline =
      this.s.seconds > 0 ? this.c.now() + this.s.seconds * 1000 : null;
    this.s.clueExtended = false;
    this.touch();
  }

  connectedActiveGuessers() {
    const team = this.s.teams[this.s.activeTeam] || [];
    return team.filter(
      (p: string) => p !== this.s.guide && this.c.connected(p),
    );
  }

  reassignGuideIfNeeded() {
    const s = this.s;
    if (s.phase !== "waveClue" || this.c.connected(s.guide)) return false;
    if (!s.guide) return false;
    // Never replace a guide after the clue deadline has already arrived.
    if (s.deadline !== null && this.c.now() >= s.deadline) return false;
    const team = s.teams[s.activeTeam] || [];
    const currentIndex = team.indexOf(s.guide);
    let replacement: string | null = null;
    for (let step = 1; step <= team.length; step++) {
      const candidate = team[(currentIndex + step + team.length) % team.length];
      if (candidate !== s.guide && this.c.connected(candidate)) {
        replacement = candidate;
        break;
      }
    }
    if (!replacement) return false;
    s.guide = replacement;
    s.guideChanges = (s.guideChanges || 0) + 1;
    if (
      !s.clueExtended &&
      s.deadline !== null &&
      s.deadline - this.c.now() < REASSIGN_MIN_MS
    ) {
      s.deadline = this.c.now() + REASSIGN_MIN_MS;
      s.clueExtended = true;
    }
    this.touch();
    return true;
  }

  resolveGuess() {
    const s = this.s;
    const center = s.targetCenter;
    const guess = s.guess;
    let diff: number | null = null;
    let points = 0;
    if (typeof guess === "number") {
      diff = Math.abs(guess - center);
      points = pointsForDistance(diff);
    }
    s.diff = diff;
    s.roundPoints = points;
    const active = s.activeTeam;
    s.teamScores[active] += points;
    for (const p of this.c.participants) {
      const team = s.teams[0].includes(p) ? 0 : 1;
      s.scores[p] = s.teamScores[team];
    }
    s.lastResult = {
      round: s.round,
      activeTeam: active,
      guide: s.guide,
      left: s.card.left,
      right: s.card.right,
      targetCenter: center,
      guess,
      diff,
      points,
    };
    s.phase = "waveReveal";
    s.deadline = null;
    this.touch();
  }

  nextRound() {
    if (this.s.round >= this.s.rounds) {
      if (this.s.teamScores[0] === this.s.teamScores[1]) {
        this.s.phase = "waveTie";
        this.s.deadline = null;
        this.touch();
        return;
      }
      const winnerTeam = this.s.teamScores[0] > this.s.teamScores[1] ? 0 : 1;
      this.s.winnerTeam = winnerTeam;
      this.s.phase = "finished";
      this.s.deadline = null;
      this.touch();
      this.finish(this.s.teams[winnerTeam]);
      return;
    }
    this.s.round++;
    this.startRound();
  }

  expireIfDue() {
    const s = this.s;
    if (
      (s.phase === "waveClue" || s.phase === "waveGuess") &&
      s.deadline !== null &&
      this.c.now() >= s.deadline
    ) {
      s.deadline = null;
      this.timeout();
      return true;
    }
    return false;
  }

  action(id: string, a: Action) {
    const s = this.s;
    if (this.expireIfDue()) {
      throw new PlayerError("خلص وقت هالمرحلة");
    }
    this.reassignGuideIfNeeded();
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
          id === s.guide ||
            (id === this.c.host() && !this.c.connected(s.guide)),
          "الموجّه أو المضيف إذا الموجّه فاصل بس بيفتحوا وقت التخمين",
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
      requireThat(
        id !== s.guide,
        "الموجّه ما بيخمّن، هو بس بيعطي تلميح",
      );
      requireThat(
        typeof a.target === "number" &&
          Number.isInteger(a.target) &&
          a.target >= MIN_SCALE &&
          a.target <= MAX_SCALE,
        "اختار رقم من ١ لـ١٠",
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

  tick() {
    const s = this.s;
    // Expire the phase before considering a disconnected-guide replacement, so
    // a replacement can never revive an already-expired clue phase.
    if (
      (s.phase === "waveClue" || s.phase === "waveGuess") &&
      s.deadline !== null &&
      this.c.now() >= s.deadline
    ) {
      s.deadline = null;
      this.timeout();
      return true;
    }
    let changed = false;
    if (this.reassignGuideIfNeeded()) changed = true;
    if (
      s.phase === "waveGuess" &&
      s.deadline === null &&
      this.connectedActiveGuessers().length === 0
    ) {
      s.guess = null;
      this.resolveGuess();
      return true;
    }
    return changed;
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
    const inClue = s.phase === "waveClue";
    const inGuess = s.phase === "waveGuess";
    const showTarget =
      (isGuide && (inClue || inGuess)) || reveal;
    const role = !participant
      ? "spectator"
      : isGuide
        ? "guide"
        : team === activeTeam
          ? "guesser"
          : "waiting";
    const host = this.c.host();
    const canReady =
      inClue &&
      !!id &&
      (id === s.guide || (id === host && !this.c.connected(s.guide)));
    return {
      phase: s.phase,
      scores: s.scores,
      ...(inClue || inGuess ? { deadline: s.deadline } : {}),
      round: s.round,
      rounds: s.rounds,
      seconds: s.seconds,
      timerEnabled: s.seconds > 0,
      teamScores: s.teamScores,
      teams: s.teams,
      activeTeam,
      guide: s.guide,
      guideConnected: this.c.connected(s.guide),
      role,
      isGuide,
      canReady,
      canGuess: inGuess && role === "guesser",
      scale: { min: MIN_SCALE, max: MAX_SCALE },
      scoring: SCORING,
      spectrum: { left: s.card.left, right: s.card.right },
      ...(showTarget ? { targetCenter: s.targetCenter } : {}),
      ...(reveal
        ? { guess: s.guess, diff: s.diff, points: s.roundPoints }
        : {}),
      winnerTeam: s.phase === "finished" ? s.winnerTeam : undefined,
      revealed: reveal,
    };
  }
}
