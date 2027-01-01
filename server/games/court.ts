import { Game, PlayerError, requireThat, type Action } from "./base.ts";
import { courtBank } from "../banks.ts";
import { contentKey } from "../content.ts";

const VOTE_MS = 25_000;

export class Court extends Game {
  id = "court" as const;

  start() {
    const cfg = this.c.settings;
    const rounds = Number(cfg.rounds);
    const seconds = Number(cfg.seconds);
    requireThat(
      Number.isInteger(rounds) && rounds >= 1 && rounds <= 20,
      "عدد جلسات المحكمة لازم يكون بين ١ و٢٠",
    );
    requireThat(
      Number.isInteger(seconds) && seconds >= 10 && seconds <= 120,
      "وقت المرافعة لازم يكون بين ١٠ و١٢٠ ثانية",
    );
    requireThat(
      this.c.participants.length >= 5,
      "المحكمة بدها ٥ لاعبين على الأقل",
    );
    this.s.round = 0;
    this.s.rounds = rounds;
    this.s.argumentSeconds = seconds;
    this.s.used = [];
    this.s.tied = undefined;
    for (const p of this.c.participants) this.s.scores[p] = 0;
    this.startRound();
  }

  startRound() {
    this.s.round++;
    let available = courtBank.filter(
      (item) => !this.s.used.includes(contentKey(item)),
    );
    if (!available.length) {
      this.s.used = [];
      available = courtBank;
    }
    this.s.case = this.c.pick("court", available);
    this.s.used.push(contentKey(this.s.case));
    const list = this.c.participants;
    const n = list.length;
    const shift = (this.s.round - 1) % n;
    const judge = list[(shift + 0) % n];
    const prosecutor = list[(shift + 1) % n];
    const defense = list[(shift + 2) % n];
    const defendant = list[(shift + 3) % n];
    this.s.roles = { judge, prosecutor, defense, defendant };
    this.s.jury = list.filter(
      (p: string) =>
        p !== judge && p !== prosecutor && p !== defense && p !== defendant,
    );
    this.s.votes = {};
    this.s.votesRevealed = null;
    this.s.verdict = null;
    this.s.counts = null;
    this.s.tie = null;
    this.s.roundPoints = {};
    this.s.phase = "courtOpen";
    this.s.deadline = this.c.now() + this.s.argumentSeconds * 1000;
  }

  openVote() {
    this.s.phase = "courtVote";
    this.s.votes = {};
    this.s.deadline = this.c.now() + VOTE_MS;
  }

  resolveVerdict() {
    const s = this.s;
    if (s.phase !== "courtVote") return;
    const counts: Record<"guilty" | "innocent", number> = {
      guilty: 0,
      innocent: 0,
    };
    for (const juror of s.jury) {
      const vote = s.votes[juror];
      if (vote === "guilty") counts.guilty++;
      else if (vote === "innocent") counts.innocent++;
    }
    const tie = counts.guilty === counts.innocent;
    const verdict = counts.guilty > counts.innocent ? "guilty" : "innocent";
    s.verdict = verdict;
    s.counts = counts;
    s.tie = tie;
    const roundPoints: Record<string, number> = {};
    for (const p of this.c.participants) roundPoints[p] = 0;
    const award = (pid: string, n: number) => {
      if (roundPoints[pid] === undefined) return;
      roundPoints[pid] += n;
      s.scores[pid] = (s.scores[pid] || 0) + n;
    };
    if (verdict === "guilty") {
      award(s.roles.prosecutor, 2);
      for (const juror of s.jury)
        if (s.votes[juror] === "guilty") award(juror, 1);
    } else {
      award(s.roles.defense, 2);
      award(s.roles.defendant, 1);
      for (const juror of s.jury)
        if (s.votes[juror] === "innocent") award(juror, 1);
    }
    s.roundPoints = roundPoints;
    s.votesRevealed = { ...s.votes };
    s.phase = "courtVerdict";
    s.deadline = null;
  }

  nextRound() {
    if (this.s.round >= this.s.rounds) {
      this.highest();
      return;
    }
    this.startRound();
  }

  action(id: string, a: Action) {
    if (this.resolveTie(id, a)) return;
    const s = this.s;
    if (s.phase === "courtVerdict") {
      requireThat(a.type === "next", "استنّوا الحكم");
      this.host(id);
      this.nextRound();
      return;
    }
    if (s.phase === "tie") {
      throw new PlayerError("التعادل لازم المضيف يحسمه");
    }
    if (s.phase === "courtOpen") {
      requireThat(a.type === "openVote", "القاضي بس بيفتح التصويت");
      this.participant(id);
      requireThat(id === s.roles.judge, "القاضي بس بيفتح التصويت");
      requireThat(this.c.now() < s.deadline, "خلص وقت المرافعة");
      this.openVote();
      return;
    }
    if (s.phase === "courtVote") {
      requireThat(a.type === "vote", "هيئة المحكمة بس بتصوّت");
      this.participant(id);
      requireThat(this.c.now() < s.deadline, "خلص وقت التصويت");
      requireThat(s.jury.includes(id), "هيئة المحكمة بس بتصوّت");
      requireThat(s.votes[id] === undefined, "صوّتّ من قبل");
      requireThat(
        a.verdict === "guilty" || a.verdict === "innocent",
        "اختار مجرم أو بريء",
      );
      s.votes[id] = a.verdict;
      if (s.jury.every((j: string) => s.votes[j] !== undefined)) {
        this.resolveVerdict();
      }
      return;
    }
    throw new PlayerError("اللعبة مش جاهزة");
  }

  timeout() {
    if (this.s.phase === "courtOpen") this.openVote();
    else if (this.s.phase === "courtVote") this.resolveVerdict();
  }

  view(id: string | null) {
    const s = this.s;
    const participant = !!id && this.c.participants.includes(id);
    const role = !participant
      ? "spectator"
      : id === s.roles.judge
        ? "judge"
        : id === s.roles.prosecutor
          ? "prosecutor"
          : id === s.roles.defense
            ? "defense"
            : id === s.roles.defendant
              ? "defendant"
              : "juror";
    const base: any = {
      phase: s.phase,
      scores: s.scores,
      round: s.round,
      rounds: s.rounds,
      ...(s.case
        ? {
            case: {
              title: s.case.title,
              charge: s.case.charge,
              evidence: [...s.case.evidence],
            },
          }
        : {}),
      roles: { ...s.roles },
      jury: [...s.jury],
      role,
      ...(s.phase === "courtOpen" || s.phase === "courtVote"
        ? { deadline: s.deadline }
        : {}),
    };
    if (s.phase === "courtOpen") {
      return { ...base, canOpenVote: role === "judge" };
    }
    if (s.phase === "courtVote") {
      const voted = role === "juror" && s.votes[id as string] !== undefined;
      return {
        ...base,
        isJuror: role === "juror",
        canVote: role === "juror" && !voted,
        voted,
        ...(voted ? { myVote: s.votes[id as string] } : {}),
        votesReceived: Object.keys(s.votes || {}).length,
        juryTotal: s.jury.length,
      };
    }
    if (s.phase === "courtVerdict") {
      return {
        ...base,
        verdict: s.verdict,
        counts: { ...s.counts },
        tie: s.tie,
        votes: { ...s.votesRevealed },
        roundPoints: { ...s.roundPoints },
      };
    }
    if (s.phase === "tie") {
      return { ...base, tied: s.tied };
    }
    return base;
  }
}
