import { Game, requireThat, type Action } from "./base.ts";
import { original, thirtyExpansion } from "../banks.ts";
export class Thirty extends Game {
  id = "thirty" as const;
  start() {
    requireThat(
      this.c.participants.length % 2 === 0,
      "بدنا فريقين متساويين، لاعبَين أو ٤ لاعبين غير الحكم",
    );
    this.s.teams = [
      this.c.participants.filter((_, i) => i % 2 === 0),
      this.c.participants.filter((_, i) => i % 2 === 1),
    ];
    this.s.stage = 0;
    this.s.index = 0;
    this.s.teamScores = [0, 0];
    this.s.phase = "pick";
    this.s.used = [];
    this.s.history = [];
    this.s.log = [];
    this.s.comebackFirst = 1;
    this.s.steal = false;
    this.s.timerLeft = 5;
  }
  team(id: string) {
    return this.s.teams.findIndex((team: string[]) => team.includes(id));
  }
  current() {
    if (this.s.stage === 0) return this.s.index % 2;
    if (this.s.stage === 3) {
      const normal =
        this.s.index % 2 === 0
          ? this.s.comebackFirst
          : 1 - this.s.comebackFirst;
      return this.s.phase === "comebackSteal" ? 1 - normal : normal;
    }
    return this.s.buzzTeam;
  }
  seconds() {
    return this.s.stage === 0 ? 5 : Number(this.c.settings.seconds);
  }
  draw() {
    const cat = String(this.c.settings.category),
      level = String(this.c.settings.difficulty);
    let pool: any[];
    const extraCareers = (thirtyExpansion.careers?.[level] || []).map(
      (item: any, i: number) => ({
        id: `career-exp-${level}-${i}`,
        text: "احزر اللاعب من مسيرته: " + item.clue,
        answer: item.answer,
      }),
    );
    const extraKnowledge = (
      thirtyExpansion.knowledge?.[cat]?.[level] || []
    ).map((item: any, i: number) => ({
      id: `know-exp-${cat}-${level}-${i}`,
      text: item.question,
      answer: item.answer,
    }));
    if (this.s.stage === 3 && cat === "football")
      pool = [
        ...original.FOOTBALL_CAREERS[level].map(
          ([text, answer]: string[], i: number) => ({
            id: `career-${level}-${i}`,
            text: "احزر اللاعب من مسيرته: " + text,
            answer,
          }),
        ),
        ...extraCareers,
      ];
    else if (this.s.stage === 1)
      pool = [
        ...original.AUCTION_LEVELS[level]
          .filter((i: number) => cat === "football" || i < 6)
          .map((i: number) => ({
            id: `auction-${cat}-${level}-${i}`,
            text: original.A[cat][i][0],
            answer: original.A[cat][i][1],
            openEnded: cat === "football" && !!original.A[cat][i][2],
          })),
        ...(thirtyExpansion.auction?.[cat]?.[level] || []).map(
          (item: any, i: number) => ({
            id: `auction-exp-${cat}-${level}-${i}`,
            text: item.question,
            answer: item.answers,
            openEnded: cat === "football" && item.openEnded !== false,
          }),
        ),
      ];
    else {
      const items = level === "hard" ? original.HARD[cat] : original.Q[cat];
      const indices =
        level === "hard"
          ? items.map((_: any, i: number) => i)
          : (level === "easy" ? original.EASY : original.MEDIUM)[cat];
      pool = [
        ...indices.map((i: number) => ({
          id: `${cat}-${level}-${i}`,
          text: items[i][0],
          answer: items[i][1],
        })),
        ...extraKnowledge,
      ];
    }
    const available = pool.filter((q) => !this.s.used.includes(q.id));
    requireThat(
      available.length,
      "خلصت أسئلة هالمستوى بهالمباراة. فيكن تلغوا وتغيّروا الإعدادات",
    );
    this.s.q = this.c.pick("thirty", available);
    this.s.questionSeq = (this.s.questionSeq || 0) + 1;
    this.s.used.push(this.s.q.id);
    this.s.phase =
      this.s.stage === 1
        ? "auctionBid"
        : [2, 4].includes(this.s.stage)
          ? "buzzerReady"
          : "question";
    this.s.bid = 0;
    this.s.bidTeam = null;
    this.s.bidTurn = 0;
    this.s.buzzTeam = null;
    this.s.steal = false;
    this.s.deadline = null;
    this.s.timerLeft = this.seconds();
    this.s.revealed = false;
  }
  record(team: number | null, delta = 0, golden = false) {
    this.s.history.push(structuredClone({ ...this.s, history: [] }));
    if (this.s.history.length > 100) this.s.history.shift();
    if (team !== null) this.s.teamScores[team] += delta;
    this.s.log.push({ stage: this.s.stage, index: this.s.index, team, delta });
    this.s.deadline = null;
    if (golden) {
      this.pending(team!);
      return;
    }
    this.s.index++;
    if (this.s.stage === 4) {
      this.s.index = 0;
      this.s.phase = "pick";
      return;
    }
    const key = ["know", "auction", "buzzer", "comeback"][this.s.stage];
    if (this.s.index >= Number(this.c.settings[key])) {
      this.s.index = 0;
      this.s.stage++;
      if (this.s.stage === 3)
        this.s.comebackFirst =
          this.s.teamScores[0] < this.s.teamScores[1] ? 0 : 1;
      if (this.s.stage === 4 && this.s.teamScores[0] !== this.s.teamScores[1])
        return this.pending(
          this.s.teamScores[0] > this.s.teamScores[1] ? 0 : 1,
        );
    }
    this.s.q = null;
    this.s.phase = "pick";
  }
  pending(team: number) {
    this.s.winningTeam = team;
    this.s.phase = "result";
    this.s.deadline = null;
    this.c.participants.forEach(
      (p) => (this.s.scores[p] = this.s.teamScores[this.team(p)]),
    );
  }
  wrong() {
    if ([2, 4].includes(this.s.stage)) {
      if (!this.s.steal) {
        this.s.steal = true;
        this.s.buzzTeam = 1 - this.s.buzzTeam;
        this.s.phase = "buzzerJudge";
        this.s.deadline = null;
        this.s.timerLeft = this.seconds();
      } else this.record(null);
    } else if (this.s.stage === 3 && this.s.phase !== "comebackSteal") {
      this.s.phase = "comebackSteal";
      this.s.deadline = null;
      this.s.timerLeft = this.seconds();
    } else this.record(null);
  }
  action(id: string, a: Action) {
    const team = this.team(id);
    if (a.type === "buzz") {
      requireThat(team >= 0 && this.s.phase === "buzzerReady");
      this.s.buzzTeam = team;
      this.s.phase = "buzzerJudge";
      this.s.timerLeft = this.seconds();
      return;
    }
    if (a.type === "bid" || a.type === "pass") {
      requireThat(
        (team === this.s.bidTurn || id === this.c.judge) &&
          this.s.phase === "auctionBid",
      );
      if (a.type === "pass") {
        requireThat(this.s.bidTeam !== null, "لازم عرض واحد عالأقل");
        this.s.phase = "auctionAnswer";
        this.s.timerLeft = this.seconds();
        return;
      }
      requireThat(
        Number.isInteger(a.amount) &&
          a.amount > this.s.bid &&
          a.amount <= 999 &&
          (this.s.q.openEnded || a.amount <= this.s.q.answer.length),
        "العرض لازم يكون أعلى وضمن عدد الإجابات",
      );
      this.s.bid = a.amount;
      this.s.bidTeam = this.s.bidTurn;
      this.s.bidTurn = 1 - this.s.bidTurn;
      return;
    }
    this.judge(id);
    if (a.type === "finish") {
      requireThat(this.s.phase === "result");
      this.finish(this.s.teams[this.s.winningTeam]);
      return;
    }
    if (a.type === "undo") {
      requireThat(this.s.history.length > 0);
      const history = this.s.history;
      const prev = history.pop();
      this.s = { ...prev, history, deadline: null };
      return;
    }
    if (a.type === "editScores") {
      requireThat(
        Array.isArray(a.scores) &&
          a.scores.length === 2 &&
          a.scores.every(
            (n: any) => Number.isInteger(n) && n >= 0 && n <= 99999,
          ),
      );
      this.s.teamScores = a.scores;
      return;
    }
    if (a.type === "draw") {
      requireThat(this.s.phase === "pick");
      this.draw();
      return;
    }
    if (a.type === "skipQuestion") {
      requireThat(this.s.q && this.s.phase !== "result");
      this.draw();
      return;
    }
    if (a.type === "reveal") {
      requireThat(this.s.q);
      this.s.revealed = true;
      return;
    }
    if (a.type === "timer") {
      requireThat(
        this.s.q && this.s.phase !== "auctionBid" && this.s.phase !== "result",
      );
      if (this.s.deadline) {
        this.s.timerLeft = Math.max(0, (this.s.deadline - this.c.now()) / 1000);
        this.s.deadline = null;
      } else this.timer(this.s.timerLeft || this.seconds());
      return;
    }
    if (a.type === "resetTimer") {
      requireThat(this.s.q);
      this.s.deadline = null;
      this.s.timerLeft = this.seconds();
      return;
    }
    if (a.type === "judge") {
      requireThat(
        ["question", "comebackSteal", "buzzerJudge", "auctionAnswer"].includes(
          this.s.phase,
        ) && typeof a.correct === "boolean",
      );
      this.s.deadline = null;
      if (this.s.stage === 1)
        this.record(
          a.correct ? this.s.bidTeam : 1 - this.s.bidTeam,
          a.correct ? 20 : 10,
        );
      else if (a.correct)
        this.record(
          this.current(),
          this.s.stage === 3 ? 20 : 10,
          this.s.stage === 4,
        );
      else this.wrong();
      return;
    }
    throw new Error("قرار غير متاح");
  }
  timeout() {
    this.s.timerLeft = 0; /* Source timers signal expiry; the judge still determines verbal answers. */
  }
  view(id: string | null) {
    const judge = id === this.c.judge,
      hidden = [2, 4].includes(this.s.stage);
    return {
      ...this.publicBase(),
      stage: this.s.stage,
      index: this.s.index,
      teamScores: this.s.teamScores,
      teams: this.s.teams,
      currentTeam: this.current(),
      question: this.s.q && (!hidden || judge) ? this.s.q.text : undefined,
      answer: judge && this.s.revealed ? this.s.q?.answer : undefined,
      openEnded: this.s.q?.openEnded,
      answerCount: this.s.stage === 1 ? this.s.q?.answer.length : undefined,
      bid: this.s.bid,
      bidTeam: this.s.bidTeam,
      bidTurn: this.s.bidTurn,
      buzzTeam: this.s.buzzTeam,
      steal: this.s.steal,
      timerLeft: this.s.timerLeft,
      winningTeam: this.s.winningTeam,
      log: this.s.log,
      canUndo: this.s.history.length > 0,
    };
  }
}
