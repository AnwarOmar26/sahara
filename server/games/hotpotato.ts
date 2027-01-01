import { randomInt } from "node:crypto";
import { Game, PlayerError, requireThat, type Action } from "./base.ts";
import {
  HOTPOTATO_DIFFICULTIES,
  generateHotpotatoChallenge,
  hotpotatoTypes,
  validateHotpotatoAnswer,
  type HotpotatoDifficulty,
  type HotpotatoGenerated,
} from "./hotpotatoChallenges.ts";

export const HOTPOTATO_SPEEDS: Record<string, [number, number]> = {
  calm: [30_000, 55_000],
  normal: [18_000, 38_000],
  fast: [8_000, 18_000],
};
export const WRONG_COOLDOWN_MS = 2_500;
export const BOOM_MS = 4_500;
export const HANDOFF_HUMAN_MS = 1_500;
export const HANDOFF_NETWORK_MS = 500;
export const HANDOFF_REACTION_MS = 1_800;
export const MEMORY_ITEM_RECALL_MS = 350;

export function minimumHotpotatoHandoffBudget(
  challenge: Pick<
    HotpotatoGenerated,
    "type" | "initialStage" | "showMs" | "waitMs" | "answerData" | "publicData"
  >,
): number {
  const length = Number(
    (challenge.answerData as any)?.length ??
      (challenge.publicData as any)?.length ??
      0,
  );
  if (
    challenge.initialStage === "show" ||
    challenge.type === "colorMemory" ||
    challenge.type === "buttonSequence"
  ) {
    const showMs =
      Number(challenge.showMs ?? 0) || Math.max(0, length) * 400;
    return (
      showMs +
      Math.max(0, length) * MEMORY_ITEM_RECALL_MS +
      HANDOFF_HUMAN_MS +
      HANDOFF_NETWORK_MS
    );
  }
  if (
    challenge.initialStage === "waiting" ||
    challenge.type === "reaction"
  ) {
    const waitMs = Number(challenge.waitMs ?? 0) || 1_000;
    return waitMs + HANDOFF_REACTION_MS + HANDOFF_NETWORK_MS;
  }
  return HANDOFF_HUMAN_MS + HANDOFF_NETWORK_MS;
}

const speedLabels: Record<string, string> = {
  calm: "هادية",
  normal: "عادية",
  fast: "نارية",
};
const difficultyLabels: Record<string, string> = {
  easy: "سهل",
  normal: "عادي",
  hard: "صعب",
};

type Boom = {
  player: string;
  round: number;
  eliminated: boolean;
  livesLeft: number;
  at: number;
  reason: "fuse" | "near_expiry";
  challengeType: string;
  challengeTitle: string;
  correctLabel: string;
};

export class HotPotato extends Game {
  id = "hotpotato" as const;

  start() {
    const cfg = this.c.settings;
    const lives = Number(cfg.hotpotatoLives);
    const difficulty = String(cfg.hotpotatoDifficulty ?? "normal");
    const speed = String(cfg.hotpotatoSpeed);
    requireThat(
      Number.isInteger(lives) && lives >= 1 && lives <= 3,
      "عدد القلوب لازم يكون من ١ لـ٣",
    );
    requireThat(
      (HOTPOTATO_DIFFICULTIES as readonly string[]).includes(difficulty),
      "صعوبة مرّقها مش صحيحة",
    );
    requireThat(
      Object.prototype.hasOwnProperty.call(HOTPOTATO_SPEEDS, speed),
      "سرعة القنبلة مش صحيحة",
    );
    requireThat(
      this.c.participants.length >= 3 && this.c.participants.length <= 20,
      "مرّقها بتلعب من ٣ لـ٢٠ لاعب",
    );
    const now = this.c.now();
    this.s.phase = "play";
    this.s.scores = Object.fromEntries(
      this.c.participants.map((id: string) => [id, 0]),
    );
    this.s.lives = Object.fromEntries(
      this.c.participants.map((id: string) => [id, lives]),
    );
    this.s.livesSetting = lives;
    this.s.difficulty = difficulty;
    this.s.speed = speed;
    this.s.round = 1;
    this.s.turn = 1;
    this.s.interaction = 0;
    this.s.step = 0;
    this.s.challengeSeq = 0;
    this.s.challengeId = null;
    this.s.autoPassBlockedChallengeId = null;
    this.s.challengeType = null;
    this.s.challenge = null;
    this.s.answerData = null;
    this.s.answerKey = null;
    this.s.solutionLabel = null;
    this.s.stage = null;
    this.s.stageUntil = null;
    this.s.stageRemaining = null;
    this.s.reactionWindowMs = null;
    this.s.feedback = null;
    this.s.received = Object.fromEntries(
      this.c.participants.map((id: string) => [id, 0]),
    );
    this.s.history = [];
    this.s.lastBoom = null;
    this.s.lastPass = null;
    this.s.winner = null;
    this.s.finished = false;
    const connected = this.c.participants.filter((id: string) =>
      this.c.connected(id),
    );
    const startPool = connected.length ? connected : this.c.participants;
    const holder = this.c.pick("hotpotato:start", startPool);
    this.s.holder = holder;
    this.s.received[holder] = 1;
    this.s.deadline = now + this.fuse();
    this.newChallenge(now);
  }

  fuse() {
    const [min, max] = HOTPOTATO_SPEEDS[this.s.speed] || HOTPOTATO_SPEEDS.normal;
    return min + randomInt(max - min + 1);
  }

  touch() {
    this.s.interaction++;
    this.s.step++;
  }

  alive() {
    return this.c.participants.filter(
      (id: string) => (this.s.lives[id] || 0) > 0,
    );
  }

  connectedAlive() {
    return this.alive().filter((id: string) => this.c.connected(id));
  }

  selectFair(pool: string[], key: string) {
    const min = Math.min(
      ...pool.map((id: string) => this.s.received[id] || 0),
    );
    const candidates = pool.filter(
      (id: string) => (this.s.received[id] || 0) === min,
    );
    return this.c.pick(key, candidates);
  }

  pickFairHolder(excluded: string[] = [], key = "hotpotato:next") {
    const alive = this.alive();
    const connectedAlive = alive.filter((id: string) =>
      this.c.connected(id),
    );
    let pool = connectedAlive.filter((id: string) => !excluded.includes(id));
    if (!pool.length)
      pool = alive.filter((id: string) => !excluded.includes(id));
    if (!pool.length) pool = connectedAlive.length ? connectedAlive : alive;
    if (!pool.length) return null;
    return this.selectFair(pool, key);
  }

  generateChallenge(): HotpotatoGenerated {
    const type = this.c.pick("hotpotato:type", hotpotatoTypes) as {
      id: string;
    };
    return generateHotpotatoChallenge(type.id, this.s.difficulty);
  }

  adoptChallenge(now: number, generated: HotpotatoGenerated) {
    this.s.challengeSeq++;
    this.s.challengeId = "c" + this.s.challengeSeq;
    this.s.autoPassBlockedChallengeId = null;
    this.s.challengeType = generated.type;
    this.s.answerKey = generated.answerKey;
    this.s.solutionLabel = generated.solutionLabel;
    this.s.answerData = {
      type: generated.type,
      title: generated.title,
      ...generated.answerData,
    };
    this.s.feedback = null;
    this.s.stageRemaining = null;
    this.s.reactionWindowMs = generated.reactionWindowMs ?? null;
    if (generated.initialStage === "show") {
      this.s.stage = "show";
      this.s.stageUntil = now + (generated.showMs ?? 0);
      this.s.challenge = {
        type: generated.type,
        title: generated.title,
        ...generated.publicData,
      };
    } else if (generated.initialStage === "waiting") {
      this.s.stage = "waiting";
      this.s.stageUntil = now + (generated.waitMs ?? 1_000);
      this.s.challenge = {
        type: generated.type,
        title: generated.title,
        ...generated.publicData,
      };
    } else {
      this.s.stage = "answer";
      this.s.stageUntil = null;
      this.s.challenge = { ...this.s.answerData };
    }
    this.touch();
  }

  newChallenge(now: number) {
    this.adoptChallenge(now, this.generateChallenge());
  }

  applyWrong(now: number, timeout: boolean) {
    const s = this.s;
    if (s.phase !== "play") return;
    s.challenge = s.answerData ? { ...s.answerData } : s.challenge;
    s.stage = "cooldown";
    s.stageUntil = now + WRONG_COOLDOWN_MS;
    s.stageRemaining = null;
    s.feedback = {
      challengeId: s.challengeId,
      result: timeout ? "timeout" : "wrong",
      correctLabel: s.solutionLabel,
    };
    this.touch();
  }

  connectedRecipients(from: string) {
    return this.alive().filter(
      (id: string) => id !== from && this.c.connected(id),
    );
  }

  applyPass(
    now: number,
    from: string,
    to: string,
    auto: boolean,
    generated: HotpotatoGenerated,
  ) {
    const s = this.s;
    s.received[to] = (s.received[to] || 0) + 1;
    s.holder = to;
    s.turn++;
    s.lastPass = { from, to, auto };
    this.adoptChallenge(now, generated);
  }

  explode(now: number, reason: "fuse" | "near_expiry") {
    const s = this.s;
    if (s.phase !== "play") return;
    const holder = s.holder;
    const left = Math.max(0, (s.lives[holder] || 0) - 1);
    s.lives[holder] = left;
    const boom: Boom = {
      player: holder,
      round: s.round,
      eliminated: left === 0,
      livesLeft: left,
      at: now,
      reason,
      challengeType: s.challengeType,
      challengeTitle: s.challenge?.title || "",
      correctLabel: s.solutionLabel || "",
    };
    s.history.push(boom);
    s.history = s.history.slice(-12);
    s.lastBoom = boom;
    s.stage = null;
    s.stageUntil = null;
    s.stageRemaining = null;
    s.feedback = null;
    s.lastPass = null;
    s.challenge = null;
    s.challengeId = null;
    s.autoPassBlockedChallengeId = null;
    s.challengeType = null;
    s.answerData = null;
    s.answerKey = null;
    s.solutionLabel = null;
    s.reactionWindowMs = null;
    const remaining = this.alive();
    if (remaining.length <= 1) {
      s.winner = remaining[0] || null;
      s.deadline = null;
      s.phase = "reveal";
      s.scores = Object.fromEntries(
        this.c.participants.map((id: string) => [id, 0]),
      );
      if (s.winner) s.scores[s.winner] = 1;
    } else {
      s.phase = "boom";
      s.deadline = now + BOOM_MS;
    }
    this.touch();
  }

  nextRound(now: number) {
    const s = this.s;
    if (s.phase !== "boom") return;
    const previous = s.lastBoom?.player || s.holder;
    const holder = this.pickFairHolder([previous], "hotpotato:next");
    if (!holder) return;
    s.round++;
    s.received[holder] = (s.received[holder] || 0) + 1;
    s.holder = holder;
    s.turn++;
    s.phase = "play";
    s.winner = null;
    s.lastPass = null;
    s.feedback = null;
    s.stage = null;
    s.stageUntil = null;
    s.stageRemaining = null;
    s.deadline = now + this.fuse();
    this.newChallenge(now);
  }

  syncTimers(now: number) {
    const s = this.s;
    if (
      s.phase === "play" &&
      s.deadline !== null &&
      now >= s.deadline
    ) {
      s.deadline = null;
      this.explode(now, "fuse");
      return true;
    }
    if (
      s.phase === "boom" &&
      s.deadline !== null &&
      now >= s.deadline
    ) {
      s.deadline = null;
      this.nextRound(now);
      return true;
    }
    if (s.phase === "play" && s.stageUntil !== null && now >= s.stageUntil) {
      if (s.stage === "show") {
        s.stage = "answer";
        s.stageUntil = null;
        s.challenge = s.answerData ? { ...s.answerData } : s.challenge;
        s.feedback = null;
        this.touch();
        return true;
      }
      if (s.stage === "waiting") {
        s.stage = "go";
        s.stageUntil = now + Math.max(0, Number(s.reactionWindowMs) || 2_000);
        this.touch();
        return true;
      }
      if (s.stage === "go") {
        s.stageUntil = null;
        this.applyWrong(now, true);
        return true;
      }
      if (s.stage === "cooldown") {
        s.stageUntil = null;
        this.newChallenge(now);
        return true;
      }
    }
    return false;
  }

  action(id: string, a: Action) {
    const now = this.c.now();
    const s = this.s;
    // Enforce every server timer inside command handlers too, not only in tick.
    this.syncTimers(now);
    if (s.phase === "reveal") {
      requireThat(a.type === "finish", "المباراة خلصت");
      this.controller(id);
      requireThat(!s.finished, "المباراة خلصت");
      s.finished = true;
      this.touch();
      this.finish(s.winner ? [s.winner] : []);
      return;
    }
    if (s.phase === "boom") {
      requireThat(a.type === "next", "استنّى القنبلة الجاية");
      this.host(id);
      this.nextRound(now);
      return;
    }
    requireThat(s.phase === "play", "اللعبة واقفة أو خلصت");
    requireThat(a.type === "answer", "ما في تمرير يدوي — حلّ التحدّي!");
    this.participant(id);
    requireThat(id === s.holder, "القنبلة مش عندك");
    requireThat(this.alive().includes(id), "انتهت لعبتك");
    requireThat(
      typeof a.challengeId === "string" && a.challengeId === s.challengeId,
      "انتهى هالتحدّي. جرّب الجديد",
    );
    if (s.stage === "show")
      throw new PlayerError("استنّى التسلسل يخلص بعد");
    if (s.stage === "waiting")
      throw new PlayerError("استنّى الإشارة الخضراء!");
    if (s.stage === "cooldown")
      throw new PlayerError("هدّي شوي... القنبلة بعدها عندك");
    requireThat(
      s.stage === "answer" || s.stage === "go",
      "التحدّي مش جاهز",
    );
    const validation = validateHotpotatoAnswer(
      s.challengeType,
      s.challenge,
      s.answerKey,
      a.answer,
    );
    if (validation === "invalid")
      throw new PlayerError("الجواب ناقص أو مش صالح");
    if (validation === "wrong") {
      this.applyWrong(now, false);
      return;
    }
    const remaining = s.deadline === null ? 0 : s.deadline - now;
    const pool = this.connectedRecipients(id);
    // Generate the incoming candidate once before deciding fairness. It is
    // adopted as-is when fair (or kept by the holder when nobody else is
    // connected), never rerolled to find a cheaper puzzle.
    const generated = this.generateChallenge();
    const required = minimumHotpotatoHandoffBudget(generated);
    if (remaining <= required) {
      this.explode(now, "near_expiry");
      return;
    }
    if (pool.length) {
      const target = this.selectFair(pool, "hotpotato:recipient");
      this.applyPass(now, id, target, false, generated);
    } else {
      // Nobody else connected and alive: keep solving on the same fuse rather
      // than handing the bomb to a disconnected or eliminated player.
      s.lastPass = { from: id, to: null, auto: false };
      this.adoptChallenge(now, generated);
    }
  }

  timeout() {
    this.syncTimers(this.c.now());
  }

  tick() {
    const now = this.c.now();
    if (this.syncTimers(now)) return true;
    const s = this.s;
    if (
      s.phase === "play" &&
      !this.c.connected(s.holder) &&
      s.autoPassBlockedChallengeId !== s.challengeId
    ) {
      const from = s.holder;
      const pool = this.connectedRecipients(from);
      if (pool.length) {
        const generated = this.generateChallenge();
        const remaining = s.deadline === null ? 0 : s.deadline - now;
        if (remaining <= minimumHotpotatoHandoffBudget(generated)) {
          // Keep the bomb with the current holder until the original fuse
          // expires; do not generate another candidate on later ticks.
          s.autoPassBlockedChallengeId = s.challengeId;
          return false;
        }
        const target = this.selectFair(pool, "hotpotato:recipient");
        this.applyPass(now, from, target, true, generated);
        return true;
      }
    }
    return false;
  }

  pauseTimers() {
    const s = this.s;
    if (s.stageUntil !== null && s.stageUntil !== undefined) {
      s.stageRemaining = Math.max(0, s.stageUntil - this.c.now());
      s.stageUntil = null;
    }
  }

  resumeTimers() {
    const s = this.s;
    if (s.stageRemaining !== null && s.stageRemaining !== undefined) {
      s.stageUntil = this.c.now() + Math.max(0, s.stageRemaining);
      s.stageRemaining = null;
    }
  }

  recoverTimers(referenceAt: number) {
    const s = this.s;
    if (s.stageUntil !== null && s.stageUntil !== undefined) {
      s.stageRemaining = Math.max(0, s.stageUntil - referenceAt);
      s.stageUntil = null;
    }
  }

  view(id: string | null) {
    const s = this.s;
    const alive = this.alive();
    const isHolder = !!id && id === s.holder;
    const aliveHere = !!id && alive.includes(id);
    const inPlay = s.phase === "play";
    const displayBoom = s.phase === "boom" || s.phase === "reveal";
    const history = (s.history || []).map((entry: Boom) => {
      const { at: _at, ...publicEntry } = entry;
      return publicEntry;
    });
    let lastBoom: any;
    if (displayBoom && s.lastBoom) {
      const { at: _at, ...publicBoom } = s.lastBoom as Boom;
      lastBoom = publicBoom;
    }
    return {
      phase: s.phase,
      scores: s.scores,
      lives: { ...s.lives },
      livesSetting: s.livesSetting,
      difficulty: s.difficulty,
      difficultyLabel: difficultyLabels[s.difficulty] || s.difficulty,
      speed: s.speed,
      speedLabel: speedLabels[s.speed] || s.speed,
      alive,
      eliminated: this.c.participants.filter(
        (player: string) => (s.lives[player] || 0) <= 0,
      ),
      round: s.round,
      turn: s.turn,
      interactionId: "i" + (s.interaction || 0),
      holder: s.holder,
      isHolder,
      aliveHere,
      canAnswer:
        inPlay &&
        isHolder &&
        aliveHere &&
        (s.stage === "answer" || s.stage === "go"),
      history,
      ...(inPlay && s.challenge
        ? {
            challenge:
              s.stage === "show" && !isHolder
                ? (() => {
                    const {
                      sequence: _hiddenSequence,
                      ...neutral
                    } = s.challenge;
                    return {
                      id: s.challengeId,
                      stage: s.stage,
                      ...neutral,
                      sequenceHidden: true,
                      progress: {
                        stage: "show",
                        total: Number(neutral.length) || 0,
                      },
                    };
                  })()
                : { id: s.challengeId, stage: s.stage, ...s.challenge },
            challengeId: s.challengeId,
            stage: s.stage,
          }
        : {}),
      ...(inPlay && s.stage === "cooldown" && s.feedback
        ? { feedback: { ...s.feedback } }
        : {}),
      ...(inPlay && s.lastPass ? { lastPass: { ...s.lastPass } } : {}),
      ...(lastBoom !== undefined ? { lastBoom } : {}),
      ...(s.phase === "reveal" ? { winner: s.winner } : {}),
    };
  }
}
