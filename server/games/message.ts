import { Game, PlayerError, clean, norm, requireThat, type Action } from "./base.ts";
import { messageBank } from "../banks.ts";
import { contentKey } from "../content.ts";

export class Message extends Game {
  id = "message" as const;

  start() {
    const cfg = this.c.settings;
    const rounds = Number(cfg.rounds);
    const seconds = Number(cfg.seconds);
    requireThat(
      Number.isInteger(rounds) &&
        rounds >= 2 &&
        rounds <= 20 &&
        rounds % 2 === 0,
      "عدد جولات الرسالة السرّية لازم يكون زوجي بين ٢ و٢٠",
    );
    requireThat(
      Number.isInteger(seconds) && seconds >= 10 && seconds <= 120,
      "وقت الرسالة السرّية لازم يكون بين ١٠ و١٢٠ ثانية",
    );
    requireThat(
      this.c.participants.length >= 4 && this.c.participants.length % 2 === 0,
      "الرسالة السرّية بدها ٤ لاعبين على الأقل وعدد زوجي",
    );
    this.s.teams = [
      this.c.participants.filter((_: string, i: number) => i % 2 === 0),
      this.c.participants.filter((_: string, i: number) => i % 2 === 1),
    ];
    this.s.teamScores = [0, 0];
    this.s.round = 0;
    this.s.rounds = rounds;
    this.s.seconds = seconds;
    this.s.used = [];
    this.s.cardSeq = 0;
    this.s.winnerTeam = null;
    this.s.tied = undefined;
    for (const p of this.c.participants) this.s.scores[p] = 0;
    this.startRound();
  }

  drawKeyword() {
    let available = messageBank.filter(
      (item) => !this.s.used.includes(contentKey(item)),
    );
    if (!available.length) {
      this.s.used = [];
      available = messageBank;
    }
    const card = this.c.pick("message", available);
    this.s.used.push(contentKey(card));
    this.s.keyword = card.word;
    this.s.cardSeq++;
  }

  startRound() {
    this.s.round++;
    const active = (this.s.round - 1) % 2;
    const team = this.s.teams[active];
    const occurrence = Math.floor((this.s.round - 1) / 2);
    this.s.activeTeam = active;
    this.s.sender = team[occurrence % team.length];
    this.drawKeyword();
    this.s.clue = null;
    this.s.guesses = {};
    this.s.solvedBy = null;
    this.s.solvedRole = null;
    this.s.roundWinner = null;
    this.s.roundPoints = null;
    this.s.phase = "msgClue";
    this.s.deadline = this.c.now() + this.s.seconds * 1000;
  }

  endRoundNoSolve() {
    this.s.clue = this.s.clue ?? null;
    this.s.solvedBy = null;
    this.s.solvedRole = null;
    this.s.roundWinner = null;
    this.s.roundPoints = 0;
    this.s.phase = "msgReveal";
    this.s.deadline = null;
  }

  resolveSolve(solverId: string) {
    const s = this.s;
    const solverTeam = s.teams[0].includes(solverId) ? 0 : 1;
    const active = s.activeTeam;
    const roundWinner = solverTeam === active ? "active" : "interceptor";
    const points = roundWinner === "active" ? 2 : 3;
    const winTeam = roundWinner === "active" ? active : 1 - active;
    s.solvedBy = solverId;
    s.solvedRole = roundWinner;
    s.roundWinner = roundWinner;
    s.roundPoints = points;
    s.teamScores[winTeam] += points;
    for (const p of this.c.participants) {
      const team = s.teams[0].includes(p) ? 0 : 1;
      s.scores[p] = s.teamScores[team];
    }
    s.phase = "msgReveal";
    s.deadline = null;
  }

  nextRound() {
    if (this.s.round >= this.s.rounds) {
      if (this.s.teamScores[0] === this.s.teamScores[1]) {
        this.s.phase = "msgTie";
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
    this.startRound();
  }

  action(id: string, a: Action) {
    const s = this.s;
    if (s.phase === "msgTie") {
      requireThat(a.type === "overtime", "وقت الجولة الإضافية");
      this.host(id);
      s.rounds += 2;
      this.startRound();
      return;
    }
    if (s.phase === "msgReveal") {
      requireThat(a.type === "next", "استنّوا الكشف");
      this.host(id);
      this.nextRound();
      return;
    }
    if (s.phase === "msgClue") {
      requireThat(a.type === "clue", "المرسل بس بيكتب التلميح");
      this.participant(id);
      requireThat(this.c.now() < s.deadline, "خلص وقت التلميح");
      requireThat(id === s.sender, "المرسل بس بيكتب التلميح");
      const clue = clean(a.text, 40);
      requireThat(clue.length >= 2, "اكتب تلميح قصير");
      requireThat(
        clue.split(/\s+/).filter(Boolean).length <= 2,
        "التلميح كلمة أو كلمتين بس",
      );
      const nk = norm(s.keyword);
      const nc = norm(clue);
      requireThat(
        nc !== nk && !nc.includes(nk) && !nk.includes(nc),
        "التلميح ما بيقدر يحتوي الكلمة السرّية",
      );
      s.clue = clue;
      s.guesses = {};
      s.phase = "msgGuess";
      s.deadline = this.c.now() + s.seconds * 1000;
      return;
    }
    if (s.phase === "msgGuess") {
      requireThat(a.type === "guess", "خمّن الكلمة السرّية");
      this.participant(id);
      requireThat(this.c.now() < s.deadline, "خلص وقت التخمين");
      requireThat(s.clue !== null, "ما في تلميح");
      requireThat(id !== s.sender, "المرسل ما بيخمّن");
      requireThat(s.guesses[id] === undefined, "عندك محاولة وحدة بس");
      const guess = clean(a.text, 40);
      requireThat(guess.length > 0, "اكتب تخمينك");
      s.guesses[id] = guess;
      if (norm(guess) === norm(s.keyword)) {
        this.resolveSolve(id);
        return;
      }
      if (
        this.c.participants.every(
          (p: string) => p === s.sender || s.guesses[p] !== undefined,
        )
      ) {
        this.endRoundNoSolve();
      }
      return;
    }
    throw new PlayerError("اللعبة مش جاهزة");
  }

  timeout() {
    if (this.s.phase === "msgClue" || this.s.phase === "msgGuess") {
      this.endRoundNoSolve();
    }
  }

  view(id: string | null) {
    const s = this.s;
    const participant =
      !!id && this.c.participants.includes(id);
    const team = participant
      ? s.teams[0].includes(id)
        ? 0
        : 1
      : -1;
    const active = s.activeTeam;
    const isSender = !!id && id === s.sender;
    const role = !participant
      ? "spectator"
      : isSender
        ? "sender"
        : team === active
          ? "receiver"
          : "interceptor";
    const inClue = s.phase === "msgClue";
    const inGuess = s.phase === "msgGuess";
    const base: any = {
      phase: s.phase,
      scores: s.scores,
      round: s.round,
      rounds: s.rounds,
      teamScores: s.teamScores,
      teams: s.teams,
      activeTeam: active,
      sender: s.sender,
      role,
      ...(inClue || inGuess ? { deadline: s.deadline } : {}),
    };
    if (inClue) {
      return {
        ...base,
        canClue: role === "sender",
        ...(isSender ? { keyword: s.keyword } : {}),
      };
    }
    if (inGuess) {
      return {
        ...base,
        clue: s.clue,
        canGuess:
          (role === "receiver" || role === "interceptor") &&
          s.guesses[id as string] === undefined,
        guessed: participant && s.guesses[id as string] !== undefined,
        guessesReceived: Object.keys(s.guesses || {}).length,
        guessersTotal: this.c.participants.length - 1,
        ...(isSender ? { keyword: s.keyword } : {}),
      };
    }
    if (s.phase === "msgReveal") {
      return {
        ...base,
        clue: s.clue,
        keyword: s.keyword,
        roundWinner: s.roundWinner,
        roundPoints: s.roundPoints,
        solvedBy: s.solvedBy,
        solvedRole: s.solvedRole,
        guesses: this.c.participants
          .filter((p: string) => s.guesses[p] !== undefined)
          .map((p: string) => ({
            player: p,
            text: s.guesses[p],
            correct: norm(s.guesses[p]) === norm(s.keyword),
          })),
      };
    }
    if (s.phase === "msgTie") {
      return { ...base, tie: true };
    }
    if (s.phase === "finished") {
      return { ...base, winnerTeam: s.winnerTeam };
    }
    return base;
  }
}
