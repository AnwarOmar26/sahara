import { Game, clean, norm, requireThat, type Action } from "./base.ts";
import { careers, type CareerCard } from "../banks.ts";
import {
  CAREER_LEVELS,
  CAREER_LEVEL_VALUES,
  CAREER_MIXED_CASUAL_WEIGHTS,
} from "../../shared/catalog.ts";

const isCompetitiveMixed = (level: unknown) =>
  level === "mixedCompetitive" || level === "mixed-competitive";
const isMixedLevel = (level: unknown) =>
  level === "mixed" || isCompetitiveMixed(level);

const simplify = (s: string) =>
  norm(s)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("ø", "o")
    .replaceAll("ı", "i")
    .replaceAll("ł", "l")
    .replaceAll("ى", "ي");
const nicknames: Record<string, string[]> = {
  "Lionel Messi": ["ليو ميسي", "ليونيل ميسي", "ليو مسي", "مسي", "Leo Messi"],
  "Cristiano Ronaldo": [
    "كريستيانو",
    "كريستيانو رونالدو",
    "رونالدو البرتغالي",
    "CR7",
    "Cristiano",
  ],
  "Kylian Mbappé": ["كيليان مبابي", "امبابي", "مبابى"],
  Neymar: ["نيمار جونيور", "Neymar Jr"],
  "Mohamed Salah": ["محمد صلاح", "مو صلاح", "Mo Salah", "Mohammed Salah"],
  "Zlatan Ibrahimović": ["زلاتان", "ابراهيموفيتش", "Zlatan", "Ibra"],
  "Kevin De Bruyne": ["كيفن دي بروين", "دي بروينه", "De Bruyne", "KDB"],
  "Robert Lewandowski": [
    "ليفا",
    "ليڤاندوفسكي",
    "ليڤاندوڤسكي",
    "ليفاندوسكي",
    "Lewa",
  ],
  "Jude Bellingham": ["بيلينجهام", "بيلنغهام", "بيلنجهام"],
  "Erling Haaland": ["هالند", "هالان", "هالاند", "ايرلينغ هالاند"],
  "Antoine Griezmann": ["جريزمان", "غريزمان", "غريزمن"],
  "N'Golo Kanté": ["كانتيه"],
  "Virgil van Dijk": ["فان دايك", "Van Dijk"],
  "Paul Pogba": ["بوجبا"],
  "Luis Suárez": ["سوارز", "لويس سواريز"],
  "Ángel Di María": ["Di Maria", "انخيل دي ماريا"],
  "Robin van Persie": ["فان بيرسي", "Van Persie"],
  "Sergio Ramos": ["سيرجيو راموس", "سيرخيو راموس"],
  "Mesut Özil": ["اوزيل", "مسعود اوزيل"],
};
export function matchesPlayer(card: CareerCard, text: string) {
  const guess = simplify(text);
  return (
    !!guess &&
    [
      card.name,
      card.ar,
      card.name.split(" ").at(-1)!,
      ...(nicknames[card.name] || []),
    ].some((n) => simplify(n) === guess)
  );
}
export class Career extends Game {
  id = "career" as const;
  get mode() {
    return this.c.settings.careerMode;
  }
  start() {
    const cfg = this.c.settings;
    requireThat(
      ["type", "buzz", "bet"].includes(String(this.mode)) &&
        ((CAREER_LEVEL_VALUES as readonly string[]).includes(
          String(cfg.careerLevel),
        ) ||
          isCompetitiveMixed(cfg.careerLevel)),
    );
    requireThat(
      ["careerTeams", "careerReverse"].every(
        (k) => typeof cfg[k] === "boolean",
      ),
    );
    requireThat(
      Number.isInteger(cfg.careerInterval) &&
        Number(cfg.careerInterval) >= 3 &&
        Number(cfg.careerInterval) <= 30,
    );
    requireThat(
      this.mode !== "buzz" ||
        (!!this.c.judge && !this.c.participants.includes(this.c.judge)),
    );
    requireThat(
      !cfg.careerTeams ||
        (this.c.participants.length % 2 === 0 &&
          this.c.participants.length >= 4),
      "اختار فريقين متساويين، أقل شي ٤ لاعبين",
    );
    this.s.groups = cfg.careerTeams
      ? [0, 1].map((n) => this.c.participants.filter((_, i) => i % 2 === n))
      : this.c.participants.map((p) => [p]);
    if (this.mode === "bet")
      for (const p of this.c.participants) this.s.scores[p] = 1000;
    this.s.used = [];
    this.next();
  }
  group(id: string): string[] {
    return this.s.groups.find((t: string[]) => t.includes(id));
  }
  available() {
    const level = this.c.settings.careerLevel;
    return careers.filter(
      (p) =>
        !this.s.used.includes(p.id) && (isMixedLevel(level) || p.level === level),
    );
  }
  pickCard(available: CareerCard[]) {
    if (this.c.settings.careerLevel !== "mixed")
      return this.c.pick("career", available);
    return this.c.pickWeighted(
      "career",
      CAREER_LEVELS.map((level) => ({
        weight: CAREER_MIXED_CASUAL_WEIGHTS[level],
        items: available.filter((p) => p.level === level),
      })),
    );
  }
  canReplace() {
    const s = this.s;
    return (
      this.mode === "buzz" &&
      s.phase === "question" &&
      !!s.roundScores &&
      this.available().length > Number(this.c.settings.rounds) - s.round
    );
  }
  next(replace = false) {
    const s = this.s,
      cfg = this.c.settings;
    if (!replace && s.round >= Number(cfg.rounds)) {
      const top = Math.max(...Object.values<number>(s.scores));
      const tied = s.groups.filter(([p]: string[]) => s.scores[p] === top);
      if (tied.length === 1) return this.finish(tied[0]);
      s.tied = tied.map(([p]: string[]) => p);
      s.phase = "tie";
      return;
    }
    const card = this.pickCard(this.available());
    if (replace) s.scores = { ...s.roundScores };
    else s.roundScores = { ...s.scores };
    s.used.push(card.id);
    const clubs = cfg.careerReverse ? [...card.clubs].reverse() : card.clubs;
    Object.assign(s, {
      card,
      clubs,
      round: replace ? s.round : (s.round ?? 0) + 1,
      cardSeq: s.used.length,
      step: 1,
      steps: clubs.length,
      hints: {},
      bets: {},
      winner: null,
      award: 0,
    });
    this.open();
  }
  open() {
    Object.assign(this.s, { phase: "question", blocked: [], buzz: null });
    this.timer(
      this.s.step === this.s.steps
        ? Math.max(10, Number(this.c.settings.careerInterval))
        : Number(this.c.settings.careerInterval),
    );
  }
  points() {
    const { step, steps } = this.s;
    return step === steps ? 100 : Math.max(100, 600 - 100 * step);
  }
  reveal() {
    const s = this.s;
    s.phase = "reveal";
    s.deadline = null;
    // An early solution still shows the remaining milestones one at a time.
    if (s.step < s.steps) this.timer(0.7);
    s.buzz = null;
    for (const bet of Object.values<any>(s.bets))
      for (const member of this.group(bet.id)) this.score(member, bet.delta);
  }
  advance() {
    if (this.s.step === this.s.steps) this.reveal();
    else {
      this.s.step++;
      this.open();
    }
  }
  wrong(id: string) {
    const s = this.s;
    const members = this.group(id);
    if (this.mode === "buzz") {
      for (const member of members) this.score(member, -50);
    }
    s.blocked.push(...members);
    s.buzz = null;
    if (s.blocked.length === this.c.participants.length) return this.advance();
    if (this.mode === "buzz") {
      s.phase = "question";
      s.deadline = this.c.now() + s.remaining;
    }
  }
  win(id: string) {
    this.s.winner = id;
    this.s.award = this.points();
    for (const p of this.group(id)) this.score(p, this.s.award);
    this.reveal();
  }
  timeout() {
    if (this.s.phase === "reveal" && this.s.step < this.s.steps) {
      this.s.step++;
      if (this.s.step < this.s.steps) this.timer(0.7);
    } else if (this.s.phase === "answer") this.wrong(this.s.buzz);
    else if (this.s.phase === "question") this.advance();
  }
  action(id: string, a: Action) {
    const s = this.s;
    if (s.phase === "tie" && a.type === "decide") {
      this.host(id);
      requireThat(s.tied.includes(a.target));
      this.finish(this.group(a.target));
      return;
    }
    if (a.type === "replacePlayer") {
      this.judge(id);
      requireThat(this.canReplace() && this.c.now() < s.deadline);
      this.next(true);
      return;
    }
    if (a.type === "next") {
      if (s.phase === "reveal") this.controller(id);
      else {
        this.judge(id);
        requireThat(
          this.mode === "buzz" && s.phase === "question" && s.step === s.steps,
        );
      }
      s.deadline = null;
      this.next();
      return;
    }
    requireThat(s.phase === "answer" || s.phase === "question");
    requireThat(this.c.now() < s.deadline);
    if (s.phase === "answer") {
      this.judge(id);
      requireThat(a.type === "judge" && typeof a.correct === "boolean");
      if (a.correct) this.win(s.buzz);
      else this.wrong(s.buzz);
      return;
    }
    this.participant(id);
    const members = this.group(id),
      leader = members[0];
    requireThat(
      s.phase === "question" && !s.blocked.includes(id) && !s.bets[leader],
    );
    if (a.type === "hint") {
      const hints: string[] = s.hints[leader] || [];
      requireThat(
        ["country", "born", "position", "initial"].includes(a.hint) &&
          !hints.includes(a.hint),
      );
      requireThat(this.mode !== "bet" || s.scores[leader] > 50);
      s.hints[leader] = [...hints, a.hint];
      for (const p of members) this.score(p, -50);
      return;
    }
    if (this.mode === "buzz") {
      requireThat(a.type === "buzz");
      s.remaining = s.deadline - this.c.now();
      s.buzz = id;
      s.phase = "answer";
      this.timer(10);
      return;
    }
    const guess = clean(a.text, 90);
    requireThat(a.type === "guess" && /\p{L}/u.test(guess), "اكتب اسم اللاعب");
    const correct = matchesPlayer(s.card, guess);
    if (this.mode === "bet") {
      const stake = a.amount;
      requireThat(
        Number.isInteger(stake) &&
          stake >= 1 &&
          stake <= Math.min(500, s.scores[id]),
      );
      s.bets[leader] = {
        id,
        guess,
        stake,
        delta: correct ? (stake * this.points()) / 100 : -stake,
      };
      if (s.groups.every(([p]: string[]) => s.bets[p] || !s.scores[p]))
        this.reveal();
    } else if (correct) this.win(id);
    else this.wrong(id);
  }
  view(id: string | null) {
    const s = this.s,
      shown = s.phase === "reveal" || s.phase === "tie";
    const leader = id ? this.group(id)?.[0] : undefined;
    const hints: Record<string, string | number> = {};
    if (leader)
      for (const k of s.hints[leader] || [])
        hints[k] = k === "initial" ? s.card.name[0] : s.card[k];
    return {
      ...this.publicBase(),
      canReplace: !!id && id === this.c.judge && this.canReplace(),
      deadline: shown ? null : s.deadline,
      step: s.step,
      steps: s.steps,
      points: this.points(),
      groups: s.groups,
      clubs: s.clubs.slice(0, s.step),
      hints,
      blocked: !!id && s.blocked.includes(id),
      locked: !!leader && !!s.bets[leader],
      buzz: s.buzz,
      answer:
        shown || (this.mode === "buzz" && id === this.c.judge)
          ? {
              name: s.card.name,
              ar: s.card.ar,
              country: s.card.country,
              born: s.card.born,
            }
          : undefined,
      winner: s.winner,
      award: s.award,
      bets: shown ? Object.values(s.bets) : undefined,
    };
  }
}
