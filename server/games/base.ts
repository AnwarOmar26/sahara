import { randomInt } from "node:crypto";
import type { GameId, Settings } from "../../shared/catalog.ts";
export type Action = { type: string; [key: string]: any };
export type Context = {
  participants: string[];
  judge: string | null;
  host: () => string;
  settings: Settings;
  now: () => number;
  pick: <T>(key: string, items: T[]) => T;
  pickWeighted: <T>(
    key: string,
    groups: { weight: number; items: T[] }[],
  ) => T;
  finish: (winners: string[], scores: Record<string, number>) => void;
  connected: (id: string) => boolean;
};
export const shuffle = <T>(items: T[]): T[] => {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
export const clean = (v: unknown, max = 160) =>
  typeof v === "string"
    ? v
        .replace(/[<>\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, "")
        .trim()
        .slice(0, max)
    : "";
export const norm = (v: string) =>
  v
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/[\u064B-\u065Fـ\s\p{P}]/gu, "");
// Only intentional validation messages may cross the cloud command boundary.
export class PlayerError extends Error {}
export function requireThat(
  ok: unknown,
  message = "هالحركة مش متاحة هلّق",
): asserts ok {
  if (!ok) throw new PlayerError(message);
}
export abstract class Game {
  abstract id: GameId;
  s: any = { phase: "ready", scores: {}, deadline: null };
  constructor(public c: Context) {
    this.s.scores = Object.fromEntries(c.participants.map((id) => [id, 0]));
  }
  abstract start(): void;
  abstract action(id: string, a: Action): void;
  abstract view(id: string | null): any;
  tick() {
    if (this.s.deadline && this.c.now() >= this.s.deadline) {
      this.s.deadline = null;
      this.timeout();
      return true;
    }
    return false;
  }
  timeout() {}
  timer(seconds: number) {
    this.s.openedAt = this.c.now();
    this.s.deadline = this.c.now() + seconds * 1000;
  }
  participant(id: string) {
    requireThat(this.c.participants.includes(id), "إنت متفرّج بهاللعبة");
  }
  judge(id: string) {
    requireThat(id === this.c.judge, "هيدا القرار للحكم");
  }
  host(id: string) {
    requireThat(id === this.c.host(), "هيدا القرار للمضيف");
  }
  controller(id: string) {
    requireThat(
      id === this.c.host() || id === this.c.judge,
      "هيدا القرار للحكم أو المضيف",
    );
  }
  score(id: string, n: number) {
    this.s.scores[id] = (this.s.scores[id] || 0) + n;
  }
  finish(winners: string[]) {
    this.s.deadline = null;
    this.c.finish([...new Set(winners)], this.s.scores);
  }
  highest() {
    const max = Math.max(...Object.values<number>(this.s.scores));
    const winners = this.c.participants.filter(
      (id) => this.s.scores[id] === max,
    );
    if (winners.length === 1) this.finish(winners);
    else {
      this.s.phase = "tie";
      this.s.tied = winners;
      this.s.deadline = null;
    }
  }
  resolveTie(id: string, a: Action) {
    if (this.s.phase !== "tie" || a.type !== "decide") return false;
    this.host(id);
    requireThat(this.s.tied.includes(a.target));
    this.finish([a.target]);
    return true;
  }
  publicBase() {
    return {
      phase: this.s.phase,
      scores: this.s.scores,
      deadline: this.s.deadline,
      round: this.s.round,
      tied: this.s.tied,
    };
  }
  // Optional hooks for games with a non-judge essential role. Reasons must be
  // generic and never reveal a hidden role.
  disconnectPauseReason?(id: string): string | null;
  canResume?(connected: (id: string) => boolean): boolean;
  // Optional hooks for secondary game timers (presentation phases, reaction
  // windows, cooldowns) so Room pause/resume/recovery freezes and restores
  // them alongside the primary s.deadline timer.
  pauseTimers?(): void;
  resumeTimers?(): void;
  recoverTimers?(referenceAt: number): void;
}
