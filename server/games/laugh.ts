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

const VOTE_MS = 20_000;
const RESULT_MS = 4_500;
const ANSWER_MAX = 120;

type Answer = { id: string; author: string; text: string };

export class Laugh extends Game {
  id = "laugh" as const;

  start() {
    const cfg = this.c.settings;
    const rounds = Number(cfg.rounds);
    const seconds = Number(cfg.seconds);
    requireThat(
      Number.isInteger(rounds) && rounds >= 1 && rounds <= 20,
      "عدد جولات ضحّكني لازم يكون بين ١ و٢٠",
    );
    requireThat(
      Number.isInteger(seconds) && seconds >= 10 && seconds <= 120,
      "وقت كتابة الجواب لازم يكون بين ١٠ و١٢٠ ثانية",
    );
    requireThat(
      this.c.participants.length >= 3,
      "ضحّكني بدها ٣ لاعبين على الأقل",
    );
    this.s.round = 0;
    this.s.rounds = rounds;
    this.s.writeSeconds = seconds;
    this.s.used = [];
    this.s.tied = undefined;
    for (const p of this.c.participants) this.s.scores[p] = 0;
    this.startRound();
  }

  startRound() {
    this.s.round++;
    let available = laughBank.filter(
      (q) => !this.s.used.includes(contentKey(q)),
    );
    if (!available.length) {
      this.s.used = [];
      available = laughBank;
    }
    this.s.q = this.c.pick("laugh", available);
    this.s.used.push(contentKey(this.s.q));
    this.s.submissions = {};
    this.s.answers = [];
    this.s.pairings = [];
    this.s.pairIndex = 0;
    this.s.matchup = null;
    this.s.matchupResult = null;
    this.s.votes = {};
    this.s.roundWinners = [];
    this.s.champion = null;
    this.s.championId = null;
    this.s.roundPoints = null;
    this.s.phase = "laughWrite";
    this.s.deadline = this.c.now() + this.s.writeSeconds * 1000;
  }

  makePairings(ids: string[]): string[][] {
    const pairs: string[][] = [];
    for (let i = 0; i < ids.length; i += 2) {
      if (i + 1 < ids.length) pairs.push([ids[i], ids[i + 1]]);
      else pairs.push([ids[i]]);
    }
    return pairs;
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

  startTournament() {
    const entries = shuffle(
      Object.entries<string>(this.s.submissions).map(([author, text]) => ({
        author,
        text,
      })),
    );
    this.s.answers = entries.map((e, i) => ({
      ...e,
      id: "a" + i,
    }));
    this.s.matchup = null;
    this.s.matchupResult = null;
    this.s.votes = {};
    this.s.pairings = [];
    this.s.pairIndex = 0;
    this.s.roundWinners = [];
    this.s.champion = null;
    this.s.championId = null;
    if (entries.length === 0) {
      this.s.roundPoints = 0;
      this.s.phase = "laughRoundReveal";
      this.s.deadline = null;
      return;
    }
    if (entries.length === 1) {
      this.finishRound(this.s.answers[0].id);
      return;
    }
    this.s.slot = this.s.answers.map((a: Answer) => a.id);
    this.s.pairings = this.makePairings(this.s.slot);
    this.advanceBracket();
  }

  advanceBracket() {
    const s = this.s;
    if (s.matchupResult) {
      s.roundWinners.push(s.matchupResult.winner);
      s.matchupResult = null;
      s.matchup = null;
      s.votes = {};
      s.pairIndex++;
    }
    while (s.pairIndex < s.pairings.length) {
      const pair = s.pairings[s.pairIndex];
      if (pair.length === 1) {
        s.roundWinners.push(pair[0]);
        s.pairIndex++;
        continue;
      }
      s.matchup = { a: pair[0], b: pair[1] };
      s.votes = {};
      s.matchupResult = null;
      s.phase = "laughVote";
      s.deadline = this.c.now() + VOTE_MS;
      return;
    }
    if (s.roundWinners.length === 1) {
      this.finishRound(s.roundWinners[0]);
      return;
    }
    s.slot = s.roundWinners;
    s.roundWinners = [];
    s.pairings = this.makePairings(s.slot);
    s.pairIndex = 0;
    this.advanceBracket();
  }

  finishRound(championId: string) {
    const champion = this.answer(championId) || null;
    this.s.champion = champion;
    this.s.championId = championId;
    this.s.roundPoints = champion ? 1 : 0;
    if (champion)
      this.s.scores[champion.author] =
        (this.s.scores[champion.author] || 0) + 1;
    this.s.phase = "laughRoundReveal";
    this.s.deadline = null;
    this.s.matchup = null;
    this.s.matchupResult = null;
    this.s.votes = {};
  }

  resolveMatchup() {
    const s = this.s;
    const m = s.matchup;
    if (!m) return;
    const eligible = this.eligibleVoters(m);
    const counts: Record<string, number> = { [m.a]: 0, [m.b]: 0 };
    for (const voter of eligible) {
      const choice = s.votes[voter];
      if (typeof choice === "string" && choice in counts) counts[choice]++;
    }
    let winner: string;
    let tieBreak = false;
    if (counts[m.a] === counts[m.b]) {
      tieBreak = true;
      winner = randomInt(2) === 0 ? m.a : m.b;
    } else {
      winner = counts[m.a] > counts[m.b] ? m.a : m.b;
    }
    const text = (id: string) => this.answer(id)?.text || "";
    s.matchupResult = {
      a: m.a,
      b: m.b,
      textA: text(m.a),
      textB: text(m.b),
      counts,
      winner,
      winnerText: text(winner),
      tie: counts[m.a] === counts[m.b],
      tieBreak,
      votesCast: eligible.filter((p: string) => s.votes[p] !== undefined).length,
      eligible: eligible.length,
    };
    s.phase = "laughVoteResult";
    s.deadline = this.c.now() + RESULT_MS;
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
      requireThat(this.c.now() < s.deadline, "خلص وقت الكتابة");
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
      if (
        Object.keys(s.submissions).length === this.c.participants.length
      ) {
        this.startTournament();
      }
      return;
    }
    if (s.phase === "laughVote") {
      requireThat(a.type === "vote", "صوّت لجواب واحد");
      this.participant(id);
      requireThat(this.c.now() < s.deadline, "خلص وقت التصويت");
      const m = s.matchup;
      requireThat(m, "ما في مبارزة هلّق");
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
      if (eligible.every((p: string) => s.votes[p] !== undefined)) {
        this.resolveMatchup();
      }
      return;
    }
    throw new PlayerError("اللعبة مش جاهزة");
  }

  timeout() {
    if (this.s.phase === "laughWrite") this.startTournament();
    else if (this.s.phase === "laughVote") this.resolveMatchup();
    else if (this.s.phase === "laughVoteResult") this.advanceBracket();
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
      ...(s.phase === "laughWrite" ||
      s.phase === "laughVote" ||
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
    if (s.phase === "laughVote") {
      const m = s.matchup;
      const eligible = m ? this.eligibleVoters(m) : [];
      return {
        ...base,
        matchup: m
          ? {
              a: { id: m.a, text: this.answer(m.a)?.text || "" },
              b: { id: m.b, text: this.answer(m.b)?.text || "" },
            }
          : null,
        matchNumber: s.pairIndex + 1,
        matchTotal: s.pairings.length,
        canVote:
          participant &&
          eligible.includes(id as string) &&
          s.votes[id as string] === undefined,
        voted: participant && s.votes[id as string] !== undefined,
        votesReceived: Object.keys(s.votes || {}).length,
        votesTotal: eligible.length,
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
        roundPoints: s.roundPoints || 0,
      };
    }
    if (s.phase === "tie") {
      return { ...base, tied: s.tied };
    }
    return base;
  }
}
