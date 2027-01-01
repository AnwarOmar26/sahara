import { randomInt } from "node:crypto";
import {
  Game,
  PlayerError,
  clean,
  norm,
  requireThat,
  shuffle,
  type Action,
} from "./base.ts";
import { laughBank } from "../banks.ts";
import { contentKey } from "../content.ts";

const RESULT_MS = 4_500;
const ANSWER_MAX = 120;
const VOTE_REWARD = 1;
const WIN_REWARD = 2;

type Answer = { id: string; author: string; text: string };

export class Laugh extends Game {
  id = "laugh" as const;

  start() {
    const cfg = this.c.settings;
    const rounds = Number(cfg.rounds);
    const seconds = Number(cfg.seconds);
    const voteSeconds = Number(cfg.laughVoteSeconds);
    requireThat(
      Number.isInteger(rounds) && rounds >= 1 && rounds <= 20,
      "عدد جولات ضحّكني لازم يكون بين ١ و٢٠",
    );
    requireThat(
      Number.isInteger(seconds) && seconds >= 10 && seconds <= 120,
      "وقت كتابة الجواب لازم يكون بين ١٠ و١٢٠ ثانية",
    );
    requireThat(
      Number.isInteger(voteSeconds) &&
        voteSeconds >= 5 &&
        voteSeconds <= 120,
      "وقت التصويت لازم يكون بين ٥ و١٢٠ ثانية",
    );
    requireThat(
      this.c.participants.length >= 3,
      "ضحّكني بدها ٣ لاعبين على الأقل",
    );
    this.s.round = 0;
    this.s.rounds = rounds;
    this.s.writeSeconds = seconds;
    this.s.voteSeconds = voteSeconds;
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
    let available = laughBank.filter(
      (q) => !s.used.includes(contentKey(q)),
    );
    if (!available.length) {
      s.used = [];
      available = laughBank;
    }
    s.q = this.c.pick("laugh", available);
    s.used.push(contentKey(s.q));
    s.submissions = {};
    s.answers = [];
    s.pairings = [];
    s.pairIndex = 0;
    s.matchup = null;
    s.matchupResult = null;
    s.votes = {};
    s.roundWinners = [];
    s.pendingPoints = {};
    s.roundPoints = {};
    s.byeCounts = {};
    s.byeAwards = [];
    s.normalTie = null;
    s.voteStage = null;
    s.matchupId = 0;
    s.champion = null;
    s.championId = null;
    s.phase = "laughWrite";
    s.deadline = this.c.now() + s.writeSeconds * 1000;
    this.touch();
  }

  answer(id: string) {
    return this.s.answers.find((a: Answer) => a.id === id) as
      | Answer
      | undefined;
  }

  eligibleVoters(m: { a: string; b: string }) {
    const a = this.answer(m.a);
    const b = this.answer(m.b);
    return this.c.participants.filter(
      (p: string) => p !== a?.author && p !== b?.author,
    );
  }

  connectedEligibleVoters(m: { a: string; b: string }) {
    return this.eligibleVoters(m).filter((p: string) =>
      this.c.connected(p),
    );
  }

  allConnectedEligibleVoted() {
    const m = this.s.matchup;
    if (!m) return false;
    const connected = this.connectedEligibleVoters(m);
    return (
      connected.length > 0 &&
      connected.every((p: string) => this.s.votes[p] !== undefined)
    );
  }

  addPending(id: string, points: number) {
    if (!id || points <= 0) return;
    this.s.pendingPoints[id] = (this.s.pendingPoints[id] || 0) + points;
  }

  awardBye(answerId: string) {
    const answer = this.answer(answerId);
    if (!answer) return;
    this.addPending(answer.author, WIN_REWARD);
    this.s.byeAwards.push({
      answerId,
      author: answer.author,
      points: WIN_REWARD,
    });
  }

  startTournament() {
    const s = this.s;
    const entries = shuffle(
      Object.entries<string>(s.submissions).map(([author, text]) => ({
        author,
        text,
      })),
    );
    s.answers = entries.map((e, i) => ({ ...e, id: "a" + i }));
    s.matchup = null;
    s.matchupResult = null;
    s.votes = {};
    s.pairings = [];
    s.pairIndex = 0;
    s.roundWinners = [];
    s.champion = null;
    s.championId = null;
    s.pendingPoints = {};
    s.roundPoints = {};
    s.byeCounts = Object.fromEntries(
      s.answers.map((a: Answer) => [a.id, 0]),
    );
    s.byeAwards = [];
    s.matchupId = 0;
    s.normalTie = null;
    s.voteStage = null;
    if (entries.length === 0) {
      s.phase = "laughRoundReveal";
      s.deadline = null;
      this.touch();
      return;
    }
    if (entries.length === 1) {
      const only = s.answers[0].id;
      s.byeCounts[only] = 1;
      this.awardBye(only);
      this.finishRound(only);
      return;
    }
    this.buildLevel(s.answers.map((a: Answer) => a.id));
  }

  buildLevel(candidates: string[]) {
    const s = this.s;
    s.pairings = [];
    s.pairIndex = 0;
    s.matchup = null;
    s.matchupResult = null;
    s.votes = {};
    s.normalTie = null;
    if (candidates.length <= 1) {
      if (candidates.length === 1) this.finishRound(candidates[0]);
      return;
    }
    let pool = shuffle([...candidates]);
    if (pool.length % 2 === 1) {
      const minByes = Math.min(
        ...pool.map((id) => s.byeCounts[id] || 0),
      );
      const eligible = pool.filter(
        (id) => (s.byeCounts[id] || 0) === minByes,
      );
      const byeId = eligible[0];
      s.byeCounts[byeId] = (s.byeCounts[byeId] || 0) + 1;
      s.roundWinners.push(byeId);
      this.awardBye(byeId);
      pool = pool.filter((id) => id !== byeId);
    }
    for (let i = 0; i < pool.length; i += 2) {
      s.pairings.push([pool[i], pool[i + 1]]);
    }
    if (!s.pairings.length) {
      const champion = s.roundWinners[0];
      if (champion) this.finishRound(champion);
      return;
    }
    this.startMatchup();
  }

  startMatchup() {
    const s = this.s;
    const pair = s.pairings[s.pairIndex];
    s.matchup = { a: pair[0], b: pair[1] };
    s.matchupId = (s.matchupId || 0) + 1;
    s.voteStage = "normal";
    s.votes = {};
    s.normalTie = null;
    s.matchupResult = null;
    s.phase = "laughVote";
    s.deadline = this.c.now() + s.voteSeconds * 1000;
    this.touch();
  }

  startRunoff(normalTie: { [key: string]: number }) {
    const s = this.s;
    s.voteStage = "runoff";
    s.votes = {};
    s.normalTie = { ...normalTie };
    s.phase = "laughVoteRunoff";
    s.deadline = this.c.now() + s.voteSeconds * 1000;
    this.touch();
  }

  finalizeMatchup(
    winner: string,
    counts: Record<string, number>,
    opts: {
      runoff: boolean;
      tie: boolean;
      tieBreak?: boolean;
      noVote?: boolean;
      normalTie?: Record<string, number> | null;
      voteRewardVoters: string[];
    },
  ) {
    const s = this.s;
    const m = s.matchup;
    if (!m) return;
    const text = (id: string) => this.answer(id)?.text || "";
    const author = this.answer(winner)?.author;
    let authorPoints = 0;
    if (!opts.noVote && author) {
      authorPoints = WIN_REWARD;
      this.addPending(author, WIN_REWARD);
    }
    for (const voter of opts.voteRewardVoters) {
      this.addPending(voter, VOTE_REWARD);
    }
    const eligible = this.eligibleVoters(m);
    const connected = this.connectedEligibleVoters(m);
    const votesCast = eligible.filter(
      (p: string) => s.votes[p] !== undefined,
    ).length;
    s.matchupResult = {
      matchupId: s.matchupId,
      a: m.a,
      b: m.b,
      textA: text(m.a),
      textB: text(m.b),
      counts,
      winner,
      winnerText: text(winner),
      tie: opts.tie,
      tieBreak: Boolean(opts.tieBreak),
      runoff: opts.runoff,
      noVote: Boolean(opts.noVote),
      normalTie: opts.normalTie || null,
      votesCast,
      eligible: eligible.length,
      connectedEligible: connected.length,
      voteRewards: [...opts.voteRewardVoters],
      voteRewardPoints: VOTE_REWARD,
      winRewardPoints: authorPoints,
    };
    s.phase = "laughVoteResult";
    s.deadline = this.c.now() + RESULT_MS;
    this.touch();
  }

  resolveNormalVote() {
    const s = this.s;
    const m = s.matchup;
    if (!m) return;
    const eligible = this.eligibleVoters(m);
    const counts: Record<string, number> = { [m.a]: 0, [m.b]: 0 };
    for (const voter of eligible) {
      const choice = s.votes[voter];
      if (typeof choice === "string" && choice in counts) counts[choice]++;
    }
    if (counts[m.a] === counts[m.b]) {
      this.startRunoff(counts);
      return;
    }
    const winner = counts[m.a] > counts[m.b] ? m.a : m.b;
    const voteRewardVoters = eligible.filter(
      (p: string) => s.votes[p] === winner,
    );
    this.finalizeMatchup(winner, counts, {
      runoff: false,
      tie: false,
      normalTie: null,
      voteRewardVoters: voteRewardVoters,
    });
  }

  resolveRunoffVote(voter: string, target: string) {
    const s = this.s;
    const m = s.matchup;
    if (!m) return;
    const counts: Record<string, number> = { [m.a]: 0, [m.b]: 0 };
    counts[target] = 1;
    this.finalizeMatchup(target, counts, {
      runoff: true,
      tie: false,
      normalTie: s.normalTie,
      voteRewardVoters: [voter],
    });
  }

  resolveNoVoteRunoff() {
    const s = this.s;
    const m = s.matchup;
    if (!m) return;
    const winner = randomInt(2) === 0 ? m.a : m.b;
    const counts: Record<string, number> = { [m.a]: 0, [m.b]: 0 };
    this.finalizeMatchup(winner, counts, {
      runoff: true,
      tie: true,
      tieBreak: true,
      noVote: true,
      normalTie: s.normalTie,
      voteRewardVoters: [],
    });
  }

  advanceBracket() {
    const s = this.s;
    if (s.matchupResult) {
      s.roundWinners.push(s.matchupResult.winner);
      s.matchup = null;
      s.matchupResult = null;
      s.votes = {};
      s.normalTie = null;
      s.pairIndex++;
    }
    if (s.pairIndex < s.pairings.length) {
      this.startMatchup();
      return;
    }
    const candidates = [...s.roundWinners];
    s.roundWinners = [];
    if (candidates.length === 1) {
      this.finishRound(candidates[0]);
      return;
    }
    if (!candidates.length) {
      s.phase = "laughRoundReveal";
      s.deadline = null;
      this.touch();
      return;
    }
    this.buildLevel(candidates);
  }

  finishRound(championId: string) {
    const s = this.s;
    if (s.phase === "laughRoundReveal") return;
    for (const [pid, points] of Object.entries<number>(
      s.pendingPoints || {},
    )) {
      s.scores[pid] = (s.scores[pid] || 0) + points;
    }
    s.roundPoints = Object.fromEntries(
      this.c.participants.map((p: string) => [
        p,
        Number(s.pendingPoints?.[p] || 0),
      ]),
    );
    s.pendingPoints = {};
    s.champion = this.answer(championId) || null;
    s.championId = championId;
    s.phase = "laughRoundReveal";
    s.deadline = null;
    s.matchup = null;
    s.matchupResult = null;
    s.votes = {};
    s.pairings = [];
    s.pairIndex = 0;
    s.roundWinners = [];
    s.normalTie = null;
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
      [
        "laughWrite",
        "laughVote",
        "laughVoteRunoff",
        "laughVoteResult",
      ].includes(s.phase)
    ) {
      s.deadline = null;
      this.timeout();
      return true;
    }
    return false;
  }

  timeout() {
    const s = this.s;
    if (s.phase === "laughWrite") this.startTournament();
    else if (s.phase === "laughVote") this.resolveNormalVote();
    else if (s.phase === "laughVoteRunoff") this.resolveNoVoteRunoff();
    else if (s.phase === "laughVoteResult") this.advanceBracket();
  }

  tick() {
    const s = this.s;
    if (s.phase === "laughVote" && this.allConnectedEligibleVoted()) {
      this.resolveNormalVote();
      return true;
    }
    if (
      s.deadline !== null &&
      this.c.now() >= s.deadline &&
      [
        "laughWrite",
        "laughVote",
        "laughVoteRunoff",
        "laughVoteResult",
      ].includes(s.phase)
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
    if (s.phase === "laughVoteResult") {
      requireThat(a.type === "next", "استنّى نتيجة المبارزة");
      this.host(id);
      this.advanceBracket();
      return;
    }
    if (s.phase === "laughRoundReveal") {
      requireThat(a.type === "next", "شوف نتيجة الجولة أول");
      this.host(id);
      this.nextRound();
      return;
    }
    if (s.phase === "tie") {
      throw new PlayerError("التعادل لازم المضيف يحسمه");
    }
    if (s.phase === "laughWrite") {
      requireThat(a.type === "answer", "اكتب جوابك أول");
      this.participant(id);
      requireThat(
        s.submissions[id] === undefined,
        "بعثت جوابك من قبل",
      );
      const text = clean(a.text, ANSWER_MAX);
      requireThat(text.length > 0, "اكتب جواب مضحك أول");
      requireThat(
        !Object.values<string>(s.submissions).some(
          (t) => norm(t) === norm(text),
        ),
        "في جواب متل هيدا، غيّر الصياغة شوي",
      );
      s.submissions[id] = text;
      this.touch();
      if (
        Object.keys(s.submissions).length === this.c.participants.length
      ) {
        this.startTournament();
      }
      return;
    }
    if (s.phase === "laughVote" || s.phase === "laughVoteRunoff") {
      requireThat(a.type === "vote", "صوّت لجواب واحد");
      this.participant(id);
      requireThat(this.c.connected(id), "لازم تكون متصل لتصوّت");
      const m = s.matchup;
      requireThat(m, "ما في مبارزة هلّق");
      if (a.matchupId !== undefined) {
        requireThat(
          a.matchupId === s.matchupId,
          "تغيّرت المبارزة. جرّب مرة تانية",
        );
      }
      requireThat(
        a.target === m.a || a.target === m.b,
        "اختار جواب من المبارزة",
      );
      const eligible = this.eligibleVoters(m);
      requireThat(
        eligible.includes(id),
        "ما بتصوّت بهالمبارزة — إنت من أصحاب الجوابين",
      );
      requireThat(s.votes[id] === undefined, "صوّتّ من قبل");
      s.votes[id] = a.target;
      this.touch();
      if (s.phase === "laughVoteRunoff") {
        this.resolveRunoffVote(id, a.target);
        return;
      }
      if (this.allConnectedEligibleVoted()) {
        this.resolveNormalVote();
      }
      return;
    }
    throw new PlayerError("اللعبة مش جاهزة");
  }

  view(id: string | null) {
    const s = this.s;
    const participant =
      !!id && this.c.participants.includes(id);
    const base: any = {
      phase: s.phase,
      scores: s.scores,
      round: s.round,
      rounds: s.rounds,
      prompt: s.q?.prompt,
      rewards: { vote: VOTE_REWARD, win: WIN_REWARD },
      ...(s.phase === "laughWrite" ||
      s.phase === "laughVote" ||
      s.phase === "laughVoteRunoff" ||
      s.phase === "laughVoteResult"
        ? { deadline: s.deadline }
        : {}),
    };
    if (s.phase === "laughWrite") {
      return {
        ...base,
        submitted: participant && s.submissions[id as string] !== undefined,
        received: Object.keys(s.submissions || {}).length,
        total: this.c.participants.length,
      };
    }
    const inVote =
      s.phase === "laughVote" || s.phase === "laughVoteRunoff";
    if (inVote) {
      const m = s.matchup;
      const eligible = m ? this.eligibleVoters(m) : [];
      const connected = m ? this.connectedEligibleVoters(m) : [];
      const voted =
        participant &&
        s.votes[id as string] !== undefined;
      const canVote =
        participant &&
        !!id &&
        this.c.connected(id) &&
        eligible.includes(id) &&
        !voted;
      return {
        ...base,
        matchup: m
          ? {
              a: { id: m.a, text: this.answer(m.a)?.text || "" },
              b: { id: m.b, text: this.answer(m.b)?.text || "" },
            }
          : null,
        matchupId: s.matchupId,
        voteStage: s.voteStage,
        normalTie: s.voteStage === "runoff" ? s.normalTie : undefined,
        matchNumber: s.pairIndex + 1,
        matchTotal: s.pairings.length,
        canVote,
        voted,
        votesReceived: Object.keys(s.votes || {}).length,
        votesTotal: connected.length,
        eligibleTotal: eligible.length,
        connectedEligible: connected.length,
      };
    }
    if (s.phase === "laughVoteResult") {
      return {
        ...base,
        result: s.matchupResult,
        matchNumber: s.pairIndex + 1,
        matchTotal: s.pairings.length,
      };
    }
    if (s.phase === "laughRoundReveal") {
      return {
        ...base,
        champion: s.champion
          ? {
              id: s.champion.id,
              author: s.champion.author,
              text: s.champion.text,
            }
          : null,
        championId: s.championId || null,
        answers: (s.answers || []).map((a: Answer) => ({
          id: a.id,
          author: a.author,
          text: a.text,
        })),
        roundPoints: { ...s.roundPoints },
        byeAwards: [...(s.byeAwards || [])],
      };
    }
    if (s.phase === "tie") {
      return { ...base, tied: s.tied };
    }
    return base;
  }
}
