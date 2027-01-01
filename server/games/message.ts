import { Game, PlayerError, clean, norm, requireThat, type Action } from "./base.ts";
import { messageBank } from "../banks.ts";

export const MESSAGE_REVEAL_MS = 4_500;
export const MESSAGE_FINAL_MS = 10_000;
export const MESSAGE_READY_MS = 30_000;

type Keyword = { number: number; id: string; word: string };
type HistoryEntry = {
  id: string;
  number: number;
  round: number;
  slot: number;
  activeTeam: number;
  sender: string | null;
  protected: boolean;
  clues: string[] | null;
  actualSequence: number[];
  activeGuess: number[] | null;
  interceptGuess: number[] | null;
  activeGuessBy: string | null;
  interceptGuessBy: string | null;
  activeSuccess: boolean;
  intercepted: boolean;
  failedTransmission: boolean;
};
type MatchOutcome = {
  teams: number[];
  reason:
    | "threshold"
    | "threshold_tiebreak"
    | "shared_threshold"
    | "max_rounds_tiebreak"
    | "shared_max_rounds_tie";
};

const SEQUENCE_CODES: string[] = (() => {
  const codes: string[] = [];
  for (let a = 1; a <= 4; a++)
    for (let b = 1; b <= 4; b++)
      if (b !== a)
        for (let c = 1; c <= 4; c++)
          if (c !== a && c !== b) codes.push(`${a}${b}${c}`);
  return codes;
})();

export function messageKeywordKey(value: string): string {
  return norm(value)
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/(.)\1+/gu, "$1");
}

const NUMBER_WORD_KEYS = [
  "واحد",
  "واحدة",
  "اثنين",
  "اثنان",
  "تنين",
  "تنتين",
  "اثنتين",
  "اثنتان",
  "ثلاثة",
  "ثلاث",
  "تلاتة",
  "تلات",
  "أربعة",
  "أربع",
  "اربعة",
  "اربع",
].map(messageKeywordKey);

function parseSequenceCode(code: unknown): number[] {
  requireThat(
    typeof code === "string" && /^[1-4]{3}$/.test(code),
    "تسلسل غير صالح",
  );
  const sequence = code.split("").map(Number);
  requireThat(
    new Set(sequence).size === 3,
    "تسلسل غير صالح",
  );
  return sequence;
}

function validSequence(value: unknown): number[] | null {
  if (!Array.isArray(value) || value.length !== 3) return null;
  if (
    value.some(
      (item) =>
        typeof item !== "number" ||
        !Number.isInteger(item) ||
        item < 1 ||
        item > 4,
    )
  )
    return null;
  if (new Set(value).size !== 3) return null;
  return [...value];
}

function sameSequence(a: number[], b: number[]) {
  return (
    a.length === b.length && a.every((value, index) => value === b[index])
  );
}

function cloneKeywords(items: Keyword[]): Keyword[] {
  return items.map((item) => ({
    number: item.number,
    id: item.id,
    word: item.word,
  }));
}

function cloneEntry(entry: HistoryEntry): HistoryEntry {
  return {
    ...entry,
    clues: entry.clues ? [...entry.clues] : null,
    actualSequence: [...entry.actualSequence],
    activeGuess: entry.activeGuess ? [...entry.activeGuess] : null,
    interceptGuess: entry.interceptGuess ? [...entry.interceptGuess] : null,
  };
}

function validateClues(
  raw: unknown,
  keywords: Keyword[],
): string[] {
  requireThat(
    Array.isArray(raw) && raw.length === 3,
    "لازم تكتب ثلاث تلاخيص بالضبط",
  );
  const keywordKeys = keywords.map((keyword) =>
    messageKeywordKey(keyword.word),
  );
  const keywordTokenKeys = keywords.flatMap((keyword) =>
    keyword.word
      .split(/\s+/)
      .map(messageKeywordKey)
      .filter((key) => key.length >= 2),
  );
  return raw.map((value) => {
    requireThat(typeof value === "string", "كل تلميح لازم يكون نص");
    const text = value.trim();
    requireThat(
      text.length >= 2 && text.length <= 60,
      "كل تلميح لازم يكون بين حرفين و٦٠ حرف",
    );
    const clue = clean(text, 60);
    requireThat(clue === text, "في حروف مش مسموحة بالتلميح");
    requireThat(/\p{L}/u.test(clue), "التلميح لازم يحوي كلمات");
    requireThat(
      !/[0-9٠-٩]/.test(clue),
      "التلميح ما بيقدر يحتوي أرقام",
    );
    const clueKey = messageKeywordKey(clue);
    requireThat(clueKey.length >= 2, "التلميح قصير كتير");
    for (const numberKey of NUMBER_WORD_KEYS)
      requireThat(
        !clueKey.includes(numberKey),
        "التلميح ما بيقدر يحتوي أرقام أو أسماء أرقام",
      );
    for (const keywordKey of keywordKeys)
      requireThat(
        !clueKey.includes(keywordKey) &&
          !keywordKey.includes(clueKey),
        "التلميح ما بيقدر يحتوي كلمة سرّية أو جزء منها",
      );
    for (const tokenKey of keywordTokenKeys)
      requireThat(
        !clueKey.includes(tokenKey),
        "التلميح ما بيقدر يحتوي كلمة سرّية أو جزء منها",
      );
    return clue;
  });
}

export class Message extends Game {
  id = "message" as const;

  start() {
    const cfg = this.c.settings;
    const rounds = Number(cfg.rounds);
    const seconds = Number(cfg.seconds);
    requireThat(
      Number.isInteger(rounds) && rounds >= 1 && rounds <= 20,
      "عدد الجولات لازم يكون من ١ لـ٢٠",
    );
    requireThat(
      Number.isInteger(seconds) && seconds >= 10 && seconds <= 120,
      "وقت التلاخيص والتخمين لازم يكون بين ١٠ و١٢٠ ثانية",
    );
    requireThat(
      this.c.participants.length >= 4 &&
        this.c.participants.length <= 20,
      "الرسالة السرّية بتتلعب من ٤ لـ٢٠ لاعب",
    );
    const now = this.c.now();
    this.s.teams = [
      this.c.participants.filter((_: string, index: number) => index % 2 === 0),
      this.c.participants.filter((_: string, index: number) => index % 2 === 1),
    ];
    this.s.rounds = rounds;
    this.s.seconds = seconds;
    this.s.round = 0;
    this.s.slot = 0;
    this.s.transmissionSeq = 0;
    this.s.transmissionId = null;
    this.s.stage = "ready";
    this.s.interaction = 0;
    this.s.step = 0;
    this.s.phase = "msgReady";
    this.s.deadline = now + MESSAGE_READY_MS;
    this.s.ready = [];
    this.s.activeTeam = 0;
    this.s.protectedTransmission = false;
    this.s.sender = null;
    this.s.sentCounts = Object.fromEntries(
      this.c.participants.map((id: string) => [id, 0]),
    );
    this.s.scores = Object.fromEntries(
      this.c.participants.map((id: string) => [id, 0]),
    );
    this.s.usedKeywords = [];
    this.s.teamKeywords = [
      this.drawTeamKeywords(),
      this.drawTeamKeywords(),
    ];
    this.s.sequence = null;
    this.s.clues = null;
    this.s.activeGuess = null;
    this.s.interceptGuess = null;
    this.s.activeGuessBy = null;
    this.s.interceptGuessBy = null;
    this.s.reveal = null;
    this.s.history = [];
    this.s.interceptions = [0, 0];
    this.s.failedTransmissions = [0, 0];
    this.s.successfulTransmissions = [0, 0];
    this.s.transmissionsSent = [0, 0];
    this.s.matchOutcome = null;
    this.s.winnerTeams = null;
    this.s.winners = null;
    this.s.finished = false;
    this.s.round = 1;
    this.s.slot = 0;
    this.touch();
  }

  touch() {
    this.s.interaction++;
    this.s.step++;
  }

  teamOf(id: string) {
    if (this.s.teams[0].includes(id)) return 0;
    if (this.s.teams[1].includes(id)) return 1;
    return -1;
  }

  drawTeamKeywords(): Keyword[] {
    const keywords: Keyword[] = [];
    for (let number = 1; number <= 4; number++) {
      const available = messageBank.filter(
        (item: any) =>
          !this.s.usedKeywords.includes(messageKeywordKey(item.word)),
      );
      requireThat(
        available.length > 0,
        "ما في كلمات سرّية كفاية لهالمباراة",
      );
      const card = this.c.pick("message", available) as {
        id: string;
        word: string;
      };
      const key = messageKeywordKey(card.word);
      requireThat(
        !this.s.usedKeywords.includes(key),
        "تكرار بكلمات السرّ",
      );
      this.s.usedKeywords.push(key);
      keywords.push({ number, id: card.id, word: card.word });
    }
    return keywords;
  }

  drawSequence(): number[] {
    const code = this.c.pick("message:sequence", SEQUENCE_CODES);
    return parseSequenceCode(code);
  }

  assignSender(team: number, exclude: string | null = null): string | null {
    const members = this.s.teams[team].filter(
      (id: string) => id !== exclude && this.c.connected(id),
    );
    if (!members.length) return null;
    const min = Math.min(
      ...members.map((id: string) => this.s.sentCounts[id] || 0),
    );
    const chosen = members.find(
      (id: string) => (this.s.sentCounts[id] || 0) === min,
    )!;
    this.s.sentCounts[chosen] = (this.s.sentCounts[chosen] || 0) + 1;
    return chosen;
  }

  ensureSender() {
    const s = this.s;
    if (s.phase !== "msgClue") return false;
    const old = s.sender;
    if (old && this.c.connected(old)) return false;
    if (old) {
      s.sentCounts[old] = Math.max(0, (s.sentCounts[old] || 0) - 1);
    }
    const replacement = this.assignSender(s.activeTeam, old);
    if (replacement) {
      s.sender = replacement;
      this.touch();
      return true;
    }
    if (old !== null) {
      s.sender = null;
      this.touch();
      return true;
    }
    return false;
  }

  startTransmission(now: number) {
    const s = this.s;
    s.transmissionSeq++;
    s.transmissionId = "t" + s.transmissionSeq;
    s.stage = s.transmissionId;
    const firstTeam = (s.round - 1) % 2 === 0 ? 0 : 1;
    s.activeTeam = s.slot === 0 ? firstTeam : 1 - firstTeam;
    s.transmissionsSent[s.activeTeam]++;
    s.protectedTransmission = s.transmissionsSent[s.activeTeam] === 1;
    s.sequence = this.drawSequence();
    s.clues = null;
    s.activeGuess = null;
    s.interceptGuess = null;
    s.activeGuessBy = null;
    s.interceptGuessBy = null;
    s.reveal = null;
    s.matchOutcome = null;
    s.sender = this.assignSender(s.activeTeam);
    s.phase = "msgClue";
    s.deadline = now + s.seconds * 1000;
    this.touch();
  }

  evaluateMatchOutcome(): MatchOutcome | null {
    const s = this.s;
    const q0 =
      s.interceptions[0] >= 2 || s.failedTransmissions[1] >= 2;
    const q1 =
      s.interceptions[1] >= 2 || s.failedTransmissions[0] >= 2;
    const atMax = s.round >= s.rounds;
    if (!q0 && !q1 && !atMax) return null;
    if (q0 && !q1) return { teams: [0], reason: "threshold" };
    if (q1 && !q0) return { teams: [1], reason: "threshold" };
    const rank = (team: number) => [
      s.interceptions[team],
      s.failedTransmissions[1 - team],
      s.successfulTransmissions[team],
      -s.failedTransmissions[team],
    ];
    const r0 = rank(0);
    const r1 = rank(1);
    let cmp = 0;
    for (let i = 0; i < r0.length; i++) {
      if (r0[i] !== r1[i]) {
        cmp = r0[i] > r1[i] ? 1 : -1;
        break;
      }
    }
    const bothQualify = q0 && q1;
    if (cmp > 0)
      return {
        teams: [0],
        reason: bothQualify ? "threshold_tiebreak" : "max_rounds_tiebreak",
      };
    if (cmp < 0)
      return {
        teams: [1],
        reason: bothQualify ? "threshold_tiebreak" : "max_rounds_tiebreak",
      };
    return {
      teams: [0, 1],
      reason: bothQualify ? "shared_threshold" : "shared_max_rounds_tie",
    };
  }

  afterReveal(now: number) {
    const s = this.s;
    s.matchOutcome = s.slot === 1 ? this.evaluateMatchOutcome() : null;
    s.phase = "msgReveal";
    s.deadline = now + MESSAGE_REVEAL_MS;
    this.touch();
  }

  resolveMissingClues(now: number) {
    const s = this.s;
    const actual = [...(s.sequence || [])];
    const entry: HistoryEntry = {
      id: s.transmissionId,
      number: s.transmissionSeq,
      round: s.round,
      slot: s.slot,
      activeTeam: s.activeTeam,
      sender: s.sender,
      protected: s.protectedTransmission,
      clues: null,
      actualSequence: actual,
      activeGuess: null,
      interceptGuess: null,
      activeGuessBy: null,
      interceptGuessBy: null,
      activeSuccess: false,
      intercepted: false,
      failedTransmission: true,
    };
    s.failedTransmissions[s.activeTeam]++;
    s.reveal = entry;
    s.history.push(entry);
    s.sequence = null;
    s.clues = null;
    s.activeGuess = null;
    s.interceptGuess = null;
    s.activeGuessBy = null;
    s.interceptGuessBy = null;
    this.afterReveal(now);
  }

  resolveGuessPhase(now: number) {
    const s = this.s;
    const actual = [...(s.sequence || [])];
    const clues = s.clues ? [...s.clues] : null;
    const activeGuess = s.activeGuess ? [...s.activeGuess] : null;
    const interceptGuess =
      !s.protectedTransmission && s.interceptGuess
        ? [...s.interceptGuess]
        : null;
    const activeSuccess =
      !!activeGuess && sameSequence(activeGuess, actual);
    const intercepted =
      !s.protectedTransmission &&
      !!interceptGuess &&
      sameSequence(interceptGuess, actual);
    if (activeSuccess) s.successfulTransmissions[s.activeTeam]++;
    else s.failedTransmissions[s.activeTeam]++;
    if (intercepted) s.interceptions[1 - s.activeTeam]++;
    const entry: HistoryEntry = {
      id: s.transmissionId,
      number: s.transmissionSeq,
      round: s.round,
      slot: s.slot,
      activeTeam: s.activeTeam,
      sender: s.sender,
      protected: s.protectedTransmission,
      clues,
      actualSequence: actual,
      activeGuess,
      interceptGuess,
      activeGuessBy: s.activeGuessBy,
      interceptGuessBy: s.interceptGuessBy,
      activeSuccess,
      intercepted,
      failedTransmission: !activeSuccess,
    };
    s.reveal = entry;
    s.history.push(entry);
    s.sequence = null;
    s.clues = null;
    s.activeGuess = null;
    s.interceptGuess = null;
    s.activeGuessBy = null;
    s.interceptGuessBy = null;
    this.afterReveal(now);
  }

  enterFinished(now: number) {
    const s = this.s;
    const outcome = s.matchOutcome!;
    s.winnerTeams = [...outcome.teams];
    s.winners = this.c.participants.filter((id: string) =>
      s.winnerTeams.includes(this.teamOf(id)),
    );
    s.scores = Object.fromEntries(
      this.c.participants.map((id: string) => [
        id,
        s.winnerTeams.includes(this.teamOf(id)) ? 1 : 0,
      ]),
    );
    s.phase = "msgFinished";
    s.deadline = now + MESSAGE_FINAL_MS;
    s.finished = false;
    s.reveal = null;
    s.sequence = null;
    s.clues = null;
    s.activeGuess = null;
    s.interceptGuess = null;
    s.activeGuessBy = null;
    s.interceptGuessBy = null;
    s.sender = null;
    s.stage = "finished";
    this.touch();
  }

  advanceReveal(now: number) {
    const s = this.s;
    if (s.matchOutcome) {
      this.enterFinished(now);
      return;
    }
    if (s.slot === 0) {
      s.slot = 1;
      this.startTransmission(now);
      return;
    }
    s.round++;
    s.slot = 0;
    if (s.round > s.rounds) {
      s.matchOutcome = this.evaluateMatchOutcome() || {
        teams: [0, 1],
        reason: "shared_max_rounds_tie",
      };
      this.enterFinished(now);
      return;
    }
    this.startTransmission(now);
  }

  finalizeFinished() {
    const s = this.s;
    if (s.finished) return false;
    s.finished = true;
    s.deadline = null;
    this.touch();
    this.finish([...(s.winners || [])]);
    return true;
  }

  syncTimers(now: number) {
    const s = this.s;
    if (s.deadline === null || now < s.deadline) return false;
    if (s.phase === "msgReady") {
      s.deadline = null;
      this.startTransmission(now);
      return true;
    }
    if (s.phase === "msgClue") {
      s.deadline = null;
      this.resolveMissingClues(now);
      return true;
    }
    if (s.phase === "msgGuess") {
      s.deadline = null;
      this.resolveGuessPhase(now);
      return true;
    }
    if (s.phase === "msgReveal") {
      s.deadline = null;
      this.advanceReveal(now);
      return true;
    }
    if (s.phase === "msgFinished" && !s.finished) {
      s.deadline = null;
      this.finalizeFinished();
      return true;
    }
    return false;
  }

  timeout() {
    this.syncTimers(this.c.now());
  }

  tick() {
    const now = this.c.now();
    if (this.syncTimers(now)) return true;
    if (this.s.phase === "msgClue" && this.ensureSender()) return true;
    return false;
  }

  action(id: string, a: Action) {
    const now = this.c.now();
    this.syncTimers(now);
    const s = this.s;
    if (
      a.transmissionId !== undefined &&
      a.transmissionId !== s.transmissionId
    )
      throw new PlayerError("انتهت هاي الرسالة. جرّب الجديدة");
    if (
      a.interactionId !== undefined &&
      a.interactionId !== "i" + s.interaction &&
      a.interactionId !== s.interaction
    )
      throw new PlayerError("هالدور تغيّر. جرّب كمان مرة");
    if (s.phase === "msgReady") {
      if (a.type === "skipReady") {
        this.host(id);
        this.startTransmission(now);
        return;
      }
      requireThat(a.type === "ready", "أكّد جاهزيتك أول");
      this.participant(id);
      requireThat(this.c.connected(id), "إنت مو متصل");
      requireThat(!s.ready.includes(id), "إنت جاهز من قبل");
      s.ready.push(id);
      if (
        this.c.participants.every((player: string) =>
          s.ready.includes(player),
        )
      ) {
        this.startTransmission(now);
      }
      return;
    }
    if (s.phase === "msgFinished") {
      requireThat(!s.finished, "المباراة خلصت");
      requireThat(a.type === "finish", "النتيجة جاهزة");
      this.host(id);
      this.finalizeFinished();
      return;
    }
    if (s.phase === "msgReveal") {
      requireThat(a.type === "next", "استنّى كشف الرسالة");
      this.host(id);
      this.advanceReveal(now);
      return;
    }
    if (s.phase === "msgClue") {
      requireThat(a.type === "clue", "المرسل لازم يكتب التلاخيص");
      this.participant(id);
      requireThat(this.c.connected(id), "مش متصل");
      this.ensureSender();
      requireThat(
        s.sender !== null && id === s.sender,
        "المرسل بس بيقدر يكتب التلاخيص",
      );
      const clues = validateClues(
        a.clues,
        s.teamKeywords[s.activeTeam],
      );
      s.clues = clues;
      s.phase = "msgGuess";
      s.deadline = now + s.seconds * 1000;
      s.activeGuess = null;
      s.interceptGuess = null;
      s.activeGuessBy = null;
      s.interceptGuessBy = null;
      this.touch();
      return;
    }
    if (s.phase === "msgGuess") {
      this.participant(id);
      requireThat(this.c.connected(id), "مش متصل");
      const team = this.teamOf(id);
      if (a.type === "guess") {
        requireThat(team === s.activeTeam, "هالتخمين لفريق البثّ بس");
        requireThat(
          id !== s.sender,
          "المرسل بيعرف التسلسل — رفقتك بيخمّنوا",
        );
        requireThat(s.activeGuess === null, "الفريق ثبّت تخمينه");
        const sequence = validSequence(a.sequence);
        requireThat(
          sequence,
          "اختار ٣ أرقام مختلفة من ١ لـ٤",
        );
        s.activeGuess = sequence;
        s.activeGuessBy = id;
        if (s.protectedTransmission || s.interceptGuess !== null) {
          s.deadline = null;
          this.resolveGuessPhase(now);
        }
        return;
      }
      if (a.type === "intercept") {
        requireThat(
          !s.protectedTransmission,
          "أول رسالة من كل فريق محمية من الاعتراض",
        );
        requireThat(
          team !== s.activeTeam,
          "فريق البثّ ما بيعترض على حاله",
        );
        requireThat(s.interceptGuess === null, "فريق الاعتراض ثبّت تخمينه");
        const sequence = validSequence(a.sequence);
        requireThat(
          sequence,
          "اختار ٣ أرقام مختلفة من ١ لـ٤",
        );
        s.interceptGuess = sequence;
        s.interceptGuessBy = id;
        if (s.activeGuess !== null) {
          s.deadline = null;
          this.resolveGuessPhase(now);
        }
        return;
      }
      throw new PlayerError("هالحركة مش متاحة هلق");
    }
    throw new PlayerError("هالمرحلة مش صحيحة");
  }

  view(id: string | null) {
    const s = this.s;
    const participant = !!id && this.c.participants.includes(id);
    const team = participant ? this.teamOf(id as string) : -1;
    const isSender = !!id && s.sender === id;
    const role = !participant
      ? "spectator"
      : isSender
        ? "sender"
        : team === s.activeTeam
          ? "teammate"
          : "interceptor";
    const base: any = {
      phase: s.phase,
      scores: { ...s.scores },
      round: s.round,
      rounds: s.rounds,
      slot: s.slot,
      transmissionNumber: s.transmissionSeq,
      transmissionId: s.transmissionId,
      interactionId: "i" + s.interaction,
      deadline: s.deadline,
      teams: s.teams.map((members: string[]) => [...members]),
      activeTeam: s.activeTeam,
      protectedTransmission: s.protectedTransmission,
      sender: s.sender,
      myTeam: team,
      role,
      interceptions: [...s.interceptions],
      failedTransmissions: [...s.failedTransmissions],
      successfulTransmissions: [...s.successfulTransmissions],
      history: s.history.map(cloneEntry),
    };
    if (s.phase === "msgFinished") {
      return {
        ...base,
        teamKeywords: [
          cloneKeywords(s.teamKeywords[0]),
          cloneKeywords(s.teamKeywords[1]),
        ],
        winnerTeams: [...(s.winnerTeams || [])],
        winners: [...(s.winners || [])],
        outcomeReason: s.matchOutcome?.reason,
      };
    }
    if (team >= 0)
      base.myTeamKeywords = cloneKeywords(s.teamKeywords[team]);
    if (s.phase === "msgReady") {
      return {
        ...base,
        ready: !!id && s.ready.includes(id),
        readyCount: s.ready.length,
        readyTotal: this.c.participants.length,
        canReady:
          participant &&
          !!id &&
          this.c.connected(id as string) &&
          !s.ready.includes(id as string),
        canSkipReady: !!id && id === this.c.host(),
      };
    }
    if (s.phase === "msgClue") {
      return {
        ...base,
        canClue:
          role === "sender" &&
          !!id &&
          this.c.connected(id as string),
        ...(isSender && s.sequence
          ? { sequence: [...s.sequence] }
          : {}),
      };
    }
    if (s.phase === "msgGuess") {
      return {
        ...base,
        clues: s.clues ? [...s.clues] : [],
        canGuess:
          team === s.activeTeam &&
          !!id &&
          id !== s.sender &&
          this.c.connected(id as string) &&
          s.activeGuess === null,
        canIntercept:
          team >= 0 &&
          team !== s.activeTeam &&
          !!id &&
          this.c.connected(id as string) &&
          !s.protectedTransmission &&
          s.interceptGuess === null,
        activeGuessSubmitted: s.activeGuess !== null,
        interceptGuessSubmitted: s.interceptGuess !== null,
        youSubmitted:
          !!id &&
          (s.activeGuessBy === id || s.interceptGuessBy === id),
        ...(isSender && s.sequence
          ? { sequence: [...s.sequence] }
          : {}),
      };
    }
    if (s.phase === "msgReveal") {
      return {
        ...base,
        reveal: s.reveal ? cloneEntry(s.reveal) : null,
      };
    }
    return base;
  }
}
