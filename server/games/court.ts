import { Game, PlayerError, requireThat, type Action } from "./base.ts";
import { courtBank } from "../banks.ts";
import { contentKey } from "../content.ts";

export const COURT_DEFAULT_TIMINGS = {
  prosecutionSeconds: 30,
  defenseSeconds: 30,
  defendantSeconds: 20,
  voteSeconds: 15,
} as const;

const SPEAKER_PHASES: Record<string, "prosecutor" | "defense" | "defendant"> = {
  courtProsecution: "prosecutor",
  courtDefense: "defense",
  courtDefendant: "defendant",
};

export class Court extends Game {
  id = "court" as const;

  start() {
    const cfg = this.c.settings;
    const rounds = Number(cfg.rounds);
    const prosecutionSeconds = Number(
      cfg.courtProsecutionSeconds ?? COURT_DEFAULT_TIMINGS.prosecutionSeconds,
    );
    const defenseSeconds = Number(
      cfg.courtDefenseSeconds ?? COURT_DEFAULT_TIMINGS.defenseSeconds,
    );
    const defendantSeconds = Number(
      cfg.courtDefendantSeconds ?? COURT_DEFAULT_TIMINGS.defendantSeconds,
    );
    const voteSeconds = Number(
      cfg.courtVoteSeconds ?? COURT_DEFAULT_TIMINGS.voteSeconds,
    );
    requireThat(
      Number.isInteger(rounds) && rounds >= 1 && rounds <= 20,
      "عدد جلسات المحكمة لازم يكون بين ١ و٢٠",
    );
    requireThat(
      Number.isInteger(prosecutionSeconds) &&
        prosecutionSeconds >= 10 &&
        prosecutionSeconds <= 120,
      "وقت كلمة الادعاء لازم يكون بين ١٠ و١٢٠ ثانية",
    );
    requireThat(
      Number.isInteger(defenseSeconds) &&
        defenseSeconds >= 10 &&
        defenseSeconds <= 120,
      "وقت كلمة الدفاع لازم يكون بين ١٠ و١٢٠ ثانية",
    );
    requireThat(
      Number.isInteger(defendantSeconds) &&
        defendantSeconds >= 10 &&
        defendantSeconds <= 120,
      "وقت كلمة المتهم لازم يكون بين ١٠ و١٢٠ ثانية",
    );
    requireThat(
      Number.isInteger(voteSeconds) &&
        voteSeconds >= 5 &&
        voteSeconds <= 120,
      "وقت تصويت المحكمة لازم يكون بين ٥ و١٢٠ ثانية",
    );
    requireThat(
      this.c.participants.length >= 5,
      "المحكمة بدها ٥ لاعبين على الأقل",
    );
    this.s.round = 0;
    this.s.rounds = rounds;
    this.s.prosecutionMs = prosecutionSeconds * 1000;
    this.s.defenseMs = defenseSeconds * 1000;
    this.s.defendantMs = defendantSeconds * 1000;
    this.s.voteMs = voteSeconds * 1000;
    this.s.used = [];
    this.s.tied = undefined;
    this.s.step = 0;
    this.s.interaction = 0;
    for (const p of this.c.participants) this.s.scores[p] = 0;
    this.startRound();
  }

  touch() {
    this.s.interaction++;
    this.s.step++;
  }

  startRound() {
    const s = this.s;
    s.round++;
    let available = courtBank.filter(
      (item) => !s.used.includes(contentKey(item)),
    );
    if (!available.length) {
      s.used = [];
      available = courtBank;
    }
    s.case = this.c.pick("court", available);
    s.used.push(contentKey(s.case));
    const list = this.c.participants;
    const n = list.length;
    const shift = (s.round - 1) % n;
    const prosecutor = list[shift % n];
    const defense = list[(shift + 1) % n];
    const defendant = list[(shift + 2) % n];
    s.roles = { prosecutor, defense, defendant };
    s.jury = list.filter(
      (p: string) =>
        p !== prosecutor && p !== defense && p !== defendant,
    );
    s.votes = {};
    s.verdict = null;
    s.counts = null;
    s.tie = null;
    s.roundPoints = {};
    s.phase = "courtProsecution";
    s.deadline = this.c.now() + s.prosecutionMs;
    this.touch();
  }

  speakerRole() {
    return SPEAKER_PHASES[this.s.phase] || null;
  }

  speaker() {
    const r = this.speakerRole();
    return r ? this.s.roles[r] : null;
  }

  surpriseEvidence() {
    const list = this.s.case?.evidence || [];
    return list.length ? list[list.length - 1] : null;
  }

  initialEvidence() {
    const list = this.s.case?.evidence || [];
    return list.length > 1 ? list.slice(0, -1) : list;
  }

  surpriseRevealed() {
    return [
      "courtDefendant",
      "courtVote",
      "courtVerdict",
      "tie",
      "finished",
    ].includes(this.s.phase);
  }

  startVote() {
    const s = this.s;
    s.phase = "courtVote";
    s.votes = {};
    s.deadline = this.c.now() + s.voteMs;
    this.touch();
  }

  advanceSpeech() {
    const s = this.s;
    if (s.phase === "courtProsecution") {
      s.phase = "courtDefense";
      s.deadline = this.c.now() + s.defenseMs;
    } else if (s.phase === "courtDefense") {
      s.phase = "courtDefendant";
      s.deadline = this.c.now() + s.defendantMs;
    } else if (s.phase === "courtDefendant") {
      this.startVote();
      return;
    }
    this.touch();
  }

  connectedJury() {
    return this.s.jury.filter((p: string) => this.c.connected(p));
  }

  allConnectedJuryVoted() {
    const connected = this.connectedJury();
    return (
      connected.length > 0 &&
      connected.every((p: string) => this.s.votes[p] !== undefined)
    );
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
    } else {
      award(s.roles.defense, 2);
      award(s.roles.defendant, 1);
    }
    s.roundPoints = roundPoints;
    s.votes = {};
    s.phase = "courtVerdict";
    s.deadline = null;
    this.touch();
  }

  nextRound() {
    if (this.s.round >= this.s.rounds) {
      this.highest();
      if (this.s.phase !== "tie") {
        this.s.phase = "finished";
        this.s.deadline = null;
        this.touch();
      }
      return;
    }
    this.startRound();
  }

  expireIfDue() {
    const s = this.s;
    if (
      s.deadline !== null &&
      this.c.now() >= s.deadline &&
      (SPEAKER_PHASES[s.phase] || s.phase === "courtVote")
    ) {
      s.deadline = null;
      this.timeout();
      return true;
    }
    return false;
  }

  action(id: string, a: Action) {
    if (this.resolveTie(id, a)) return;
    const s = this.s;
    if (this.expireIfDue()) {
      throw new PlayerError("خلص وقت هالمرحلة");
    }
    if (s.phase === "courtVerdict") {
      requireThat(a.type === "next", "استنّوا الحكم");
      this.host(id);
      this.nextRound();
      return;
    }
    if (s.phase === "tie" || s.phase === "finished") {
      throw new PlayerError("اللعبة خلصت");
    }
    const speakerRole = this.speakerRole();
    if (speakerRole) {
      requireThat(a.type === "finishSpeech", "هالحركة مش متاحة");
      this.participant(id);
      requireThat(
        id === s.roles[speakerRole],
        "المتكلّم الحالي بس بيقدر يخلّص كلمته",
      );
      this.advanceSpeech();
      return;
    }
    if (s.phase === "courtVote") {
      requireThat(a.type === "vote", "هيئة المحكمة بس بتصوّت");
      this.participant(id);
      requireThat(this.c.connected(id), "لازم تكون متصل لتصوّت");
      requireThat(s.jury.includes(id), "هيئة المحكمة بس بتصوّت");
      requireThat(s.votes[id] === undefined, "صوّتّ من قبل");
      requireThat(
        a.verdict === "guilty" || a.verdict === "innocent",
        "اختار مجرم أو بريء",
      );
      s.votes[id] = a.verdict;
      if (this.allConnectedJuryVoted()) this.resolveVerdict();
      return;
    }
    throw new PlayerError("اللعبة مش جاهزة");
  }

  timeout() {
    const s = this.s;
    if (SPEAKER_PHASES[s.phase]) this.advanceSpeech();
    else if (s.phase === "courtVote") this.resolveVerdict();
  }

  tick() {
    const s = this.s;
    if (s.phase === "courtVote" && this.allConnectedJuryVoted()) {
      this.resolveVerdict();
      return true;
    }
    if (
      s.deadline !== null &&
      this.c.now() >= s.deadline &&
      (SPEAKER_PHASES[s.phase] || s.phase === "courtVote")
    ) {
      s.deadline = null;
      this.timeout();
      return true;
    }
    return false;
  }

  view(id: string | null) {
    const s = this.s;
    const participant =
      !!id && this.c.participants.includes(id);
    const role = !participant
      ? "spectator"
      : id === s.roles.prosecutor
        ? "prosecutor"
        : id === s.roles.defense
          ? "defense"
          : id === s.roles.defendant
            ? "defendant"
            : "juror";
    const speaker = this.speaker();
    const surpriseRevealed = this.surpriseRevealed();
    const evidence = surpriseRevealed
      ? [...s.case.evidence]
      : this.initialEvidence();
    const timedPhase =
      Boolean(SPEAKER_PHASES[s.phase]) || s.phase === "courtVote";
    const base: any = {
      phase: s.phase,
      scores: s.scores,
      round: s.round,
      rounds: s.rounds,
      case: s.case
        ? {
            title: s.case.title,
            charge: s.case.charge,
            evidence,
          }
        : undefined,
      surpriseRevealed,
      roles: { ...s.roles },
      jury: [...s.jury],
      role,
      speaker,
      canFinishSpeech:
        !!speakerRole(s.phase) && !!id && id === speaker,
      ...(timedPhase ? { deadline: s.deadline } : {}),
    };
    if (s.phase === "courtVote") {
      const voted =
        role === "juror" &&
        !!id &&
        s.votes[id as string] !== undefined;
      const connected = this.connectedJury();
      return {
        ...base,
        isJuror: role === "juror",
        canVote:
          role === "juror" &&
          !!id &&
          this.c.connected(id) &&
          !voted,
        voted,
        votesReceived: Object.keys(s.votes || {}).length,
        juryTotal: s.jury.length,
        connectedJury: connected.length,
      };
    }
    if (s.phase === "courtVerdict") {
      return {
        ...base,
        verdict: s.verdict,
        counts: { ...s.counts },
        tie: s.tie,
        roundPoints: { ...s.roundPoints },
      };
    }
    if (s.phase === "tie") {
      return { ...base, tied: s.tied };
    }
    return base;
  }
}

function speakerRole(phase: string) {
  return SPEAKER_PHASES[phase] || null;
}
