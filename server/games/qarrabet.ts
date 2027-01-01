import { Game, PlayerError, requireThat, type Action } from "./base.ts";
import {
  COOLDOWN_MS,
  MAX_PLAYERS,
  MAX_SCOPE_GUESSES,
  MODE_INFO,
  MODES,
  QARRABET_START_ERRORS,
  RANK_CURVE_EXPONENT,
  RATE_LIMIT_CAPACITY,
  RATE_LIMIT_REFILL_PER_MS,
  ROUND_DURATION_MS,
  calibratedProximity,
  isMode,
  maxTeamsFor,
  teamDef,
  teamIdsForCount,
  topPercentFromRank,
  type Mode,
} from "../../shared/qarrabet.ts";
import {
  getQarrabetLexicon,
  type QarrabetLexicon,
  type SecretEntry,
} from "./qarrabetLexicon.ts";
import {
  MAX_GUESS_LENGTH,
  MIN_GUESS_LENGTH,
  isSingleArabicWord,
  normalizeArabic,
} from "./qarrabetText.ts";

export type QPhase = "qPlaying" | "qResults";
export type EndReason = "exact" | "timeout";
export type ContestantKind = "player" | "team" | "group";
export type WinnerKind = ContestantKind | "none";

export interface GuessView {
  id: number;
  order: number;
  authorId: string;
  word: string;
  rank: number;
  topPercent: number;
  proximity: number;
  exact: boolean;
  acceptedAt: number;
}

/**
 * Per-scope live history is bounded (the latest 60 accepted guesses) so view
 * projection, delta patches and persisted snapshots stay bounded during a
 * five-minute round. Duplicate detection retains all accepted word indices;
 * results use the recorded best guess/count rather than the trimmed list.
 */
export const HISTORY_VIEW_LIMIT = 60;

interface ScopeState {
  key: string;
  /** Accepted dictionary indices in this scope; internal, never projected. */
  seen: number[];
  /** Latest accepted guesses, capped at HISTORY_VIEW_LIMIT. */
  recent: GuessView[];
  guessCount: number;
  bestRank: number | null;
  bestAt: number | null;
  bestSeq: number | null;
  best: GuessView | null;
}

interface RuntimeState {
  cooldownUntil: number;
  rateTokens: number;
  rateUpdatedAt: number;
}

export interface ClosestGuessEvidence {
  word: string;
  authorId: string;
  rank: number;
  topPercent: number;
  proximity: number;
  acceptedAt: number;
  timeMs: number;
}

export interface ContestantResult {
  key: string;
  kind: ContestantKind;
  color: string | null;
  memberIds: string[];
  closestGuess: ClosestGuessEvidence | null;
  bestRank: number | null;
  bestProximity: number | null;
  bestTopPercent: number | null;
  bestAt: number | null;
  timeToBestMs: number | null;
  guessCount: number;
  isWinner: boolean;
}

export interface TopClosestWord {
  word: string;
  rank: number;
  topPercent: number;
  proximity: number;
}

export interface RoundWinner {
  kind: WinnerKind;
  key: string | null;
  rank: number | null;
  topPercent: number | null;
  proximity: number | null;
  playerIds: string[];
}

export interface RoundResult {
  roundNumber: number;
  mode: Mode;
  secretWord: string;
  totalWords: number;
  endReason: EndReason;
  startedAt: number;
  endedAt: number;
  durationMs: number;
  winner: RoundWinner;
  contestants: ContestantResult[];
  topClosest: TopClosestWord[];
  totalGuesses: number;
}

export interface StandingView {
  key: string;
  kind: ContestantKind;
  color: string | null;
  memberCount: number;
  connectedCount: number;
  bestRank: number | null;
  bestProximity: number | null;
  isYours: boolean;
}

export interface AcceptedGuessUpdate {
  roundId: string;
  guess: GuessView;
  scopeKey: string;
  removedId: number | null;
  bestImproved: boolean;
  authorId: string;
}

export interface TeamView {
  id: string;
  name: string;
  short: string;
  color: string;
  memberIds: string[];
}

/** Pure comparison used for deterministic timeout tie-breaking. */
export function compareScopeAchievement(
  a: Pick<ScopeState, "bestRank" | "bestAt" | "bestSeq">,
  b: Pick<ScopeState, "bestRank" | "bestAt" | "bestSeq">,
): number {
  if (a.bestRank === null && b.bestRank === null) return 0;
  if (a.bestRank === null) return 1;
  if (b.bestRank === null) return -1;
  if (a.bestRank !== b.bestRank) return a.bestRank - b.bestRank;
  const at = (a.bestAt ?? Number.POSITIVE_INFINITY) - (b.bestAt ?? Number.POSITIVE_INFINITY);
  if (at !== 0) return at;
  return (a.bestSeq ?? Number.POSITIVE_INFINITY) - (b.bestSeq ?? Number.POSITIVE_INFINITY);
}

function emptyScope(key: string): ScopeState {
  return {
    key,
    seen: [],
    recent: [],
    guessCount: 0,
    bestRank: null,
    bestAt: null,
    bestSeq: null,
    best: null,
  };
}

function cloneResult(result: RoundResult): RoundResult {
  return {
    ...result,
    winner: { ...result.winner, playerIds: [...result.winner.playerIds] },
    contestants: result.contestants.map((contestant) => ({
      ...contestant,
      memberIds: [...contestant.memberIds],
      closestGuess: contestant.closestGuess ? { ...contestant.closestGuess } : null,
    })),
    topClosest: result.topClosest.map((item) => ({ ...item })),
  };
}

export class Qarrabet extends Game {
  id = "qarrabet" as const;
  /** Transient accepted-guess hint consumed by the server adapter for live events. */
  private lastAccepted: AcceptedGuessUpdate | null = null;

  takeLastAccepted(): AcceptedGuessUpdate | null {
    const value = this.lastAccepted;
    this.lastAccepted = null;
    return value;
  }

  private get lexicon(): QarrabetLexicon {
    return getQarrabetLexicon();
  }

  start() {
    const cfg = this.c.settings;
    const modeValue = cfg.qarrabetMode ?? "individual";
    requireThat(isMode(modeValue) && MODES.includes(modeValue), QARRABET_START_ERRORS.mode);
    const mode = modeValue as Mode;
    const teamCountValue = Number(cfg.qarrabetTeams ?? 2);
    requireThat(
      Number.isInteger(teamCountValue) && teamCountValue >= 2 && teamCountValue <= 4,
      QARRABET_START_ERRORS.teams,
    );
    const teamCount = teamCountValue;
    const participantCount = this.c.participants.length;
    const info = MODE_INFO[mode];
    requireThat(
      participantCount >= info.minPlayers &&
        participantCount <= Math.min(info.maxPlayers, MAX_PLAYERS),
      QARRABET_START_ERRORS.players,
    );
    if (mode === "teams")
      requireThat(
        teamCount >= 2 &&
          teamCount <= maxTeamsFor(participantCount) &&
          participantCount >= 4,
        QARRABET_START_ERRORS.teams,
      );

    const lexicon = this.lexicon;
    const secretEntry = this.c.pick("qarrabet:secret", lexicon.secrets) as SecretEntry;
    requireThat(
      secretEntry &&
        Number.isInteger(secretEntry.index) &&
        secretEntry.index >= 0 &&
        secretEntry.index < lexicon.count &&
        lexicon.wordAt(secretEntry.index) === secretEntry.word,
      "ما قدرنا نختار كلمة سرّية صالحة",
    );
    const ranking = lexicon.rankingFor(secretEntry.index);
    if (ranking.totalWords !== lexicon.count)
      throw new Error("Qarrabet ranking size mismatch");

    const now = this.c.now();
    const teamIds = teamIdsForCount(teamCount);
    const assignment: Record<string, string | null> = {};
    this.c.participants.forEach((id: string, index: number) => {
      assignment[id] = mode === "teams" ? teamIds[index % teamCount] : null;
    });
    const participants = this.c.participants.map((id: string) => ({
      id,
      teamId: assignment[id],
    }));
    const scopes: Record<string, ScopeState> = {};
    if (mode === "individual") {
      for (const id of this.c.participants) scopes[id] = emptyScope(id);
    } else if (mode === "teams") {
      for (const id of teamIds) scopes[id] = emptyScope(id);
    } else {
      scopes.coop = emptyScope("coop");
    }
    const runtime: Record<string, RuntimeState> = {};
    for (const id of this.c.participants)
      runtime[id] = {
        cooldownUntil: 0,
        rateTokens: RATE_LIMIT_CAPACITY,
        rateUpdatedAt: now,
      };
    const scores: Record<string, number> = {};
    for (const id of this.c.participants) scores[id] = 0;

    this.lastAccepted = null;
    this.s = {
      phase: "qPlaying",
      round: 1,
      step: 0,
      interaction: 0,
      mode,
      teamCount,
      totalWords: lexicon.count,
      secretIndex: secretEntry.index,
      secretWord: secretEntry.word,
      roundId: `q${now.toString(36)}-${secretEntry.index.toString(36)}`,
      startedAt: now,
      deadline: now + ROUND_DURATION_MS,
      endedAt: null,
      endReason: null,
      pausedAt: null,
      assignment,
      participants,
      scopes,
      runtime,
      nextGuessId: 1,
      nextSeq: 1,
      result: null,
      finished: false,
      scores,
    };
  }

  private touch() {
    this.s.interaction++;
    this.s.step++;
  }

  private scopeKeyFor(id: string): string | null {
    if (!this.c.participants.includes(id)) return null;
    if (this.s.mode === "individual") return id;
    if (this.s.mode === "coop") return "coop";
    return this.s.assignment?.[id] ?? null;
  }

  private teamMembers(teamId: string): string[] {
    return this.c.participants.filter(
      (id: string) => this.s.assignment?.[id] === teamId,
    );
  }

  private memberIdsForScope(key: string): string[] {
    if (this.s.mode === "individual") return [key];
    if (this.s.mode === "teams") return this.teamMembers(key);
    return [...this.c.participants];
  }

  private orderedScopes(): ScopeState[] {
    if (this.s.mode === "coop") return this.s.scopes.coop ? [this.s.scopes.coop] : [];
    if (this.s.mode === "teams") {
      return teamIdsForCount(this.s.teamCount)
        .map((id) => this.s.scopes[id])
        .filter((scope: ScopeState | undefined): scope is ScopeState => !!scope);
    }
    return this.c.participants
      .map((id: string) => this.s.scopes[id])
      .filter((scope: ScopeState | undefined): scope is ScopeState => !!scope);
  }

  private kindOfScope(): ContestantKind {
    return this.s.mode === "individual"
      ? "player"
      : this.s.mode === "teams"
        ? "team"
        : "group";
  }

  private colorForScope(key: string): string | null {
    return this.s.mode === "teams" ? (teamDef(key)?.color ?? null) : null;
  }

  private topClosestWords(limit = 5): TopClosestWord[] {
    const ranking = this.lexicon.rankingFor(this.s.secretIndex);
    const total = this.s.totalWords;
    const found: TopClosestWord[] = [];
    for (let i = 0; i < total && found.length < limit; i++) {
      if (i === this.s.secretIndex) continue;
      const rank = ranking.rankOf(i);
      if (rank >= 2 && rank <= limit + 1) {
        found.push({
          word: this.lexicon.wordAt(i),
          rank,
          topPercent: topPercentFromRank(rank, total),
          proximity: ranking.proximityFor(i, rank),
        });
      }
    }
    return found.sort((a, b) => a.rank - b.rank);
  }

  private endRound(reason: EndReason, now: number) {
    if (this.s.phase !== "qPlaying") return;
    const deadlineAt =
      typeof this.s.deadline === "number"
        ? this.s.deadline
        : this.s.startedAt + ROUND_DURATION_MS;
    const endedAt = Math.max(this.s.startedAt, Math.min(now, deadlineAt));
    const scopes = this.orderedScopes();
    const eligible = scopes
      .filter((scope) => scope.bestRank !== null)
      .sort((a, b) => compareScopeAchievement(a, b));
    let winningScope: ScopeState | null = null;
    if (reason === "exact") {
      winningScope =
        scopes.find((scope) => scope.bestRank === 1) ?? eligible[0] ?? null;
    } else if (this.s.mode !== "coop") {
      winningScope = eligible[0] ?? null;
    }
    // Cooperative timeout never produces a collective victory.
    const hasWinner =
      winningScope !== null &&
      (reason === "exact" || this.s.mode !== "coop");
    const winnerKey = hasWinner && winningScope ? winningScope.key : null;

    const contestantsAll: ContestantResult[] = scopes.map((scope) => {
      const bestGuess = scope.best;
      return {
        key: scope.key,
        kind: this.kindOfScope(),
        color: this.colorForScope(scope.key),
        memberIds: this.memberIdsForScope(scope.key),
        closestGuess: bestGuess
          ? {
              word: bestGuess.word,
              authorId: bestGuess.authorId,
              rank: bestGuess.rank,
              topPercent: bestGuess.topPercent,
              proximity: bestGuess.proximity,
              acceptedAt: bestGuess.acceptedAt,
              timeMs: bestGuess.acceptedAt - this.s.startedAt,
            }
          : null,
        bestRank: scope.bestRank,
        bestProximity: bestGuess ? bestGuess.proximity : null,
        bestTopPercent: bestGuess ? bestGuess.topPercent : null,
        bestAt: scope.bestAt,
        timeToBestMs:
          scope.bestAt === null ? null : scope.bestAt - this.s.startedAt,
        guessCount: scope.guessCount,
        isWinner: hasWinner && scope.key === winnerKey,
      };
    });
    const scopeOrder = new Map(scopes.map((scope, index) => [scope.key, index]));
    const eligibleOrder = new Map(eligible.map((scope, index) => [scope.key, index]));
    const contestants = contestantsAll.sort((a, b) => {
      const ra = eligibleOrder.get(a.key);
      const rb = eligibleOrder.get(b.key);
      if (ra !== undefined && rb !== undefined) return ra - rb;
      if (ra !== undefined) return -1;
      if (rb !== undefined) return 1;
      return (scopeOrder.get(a.key) ?? 0) - (scopeOrder.get(b.key) ?? 0);
    });

    const winScope = hasWinner && winningScope ? winningScope : null;
    const winBestGuess = winScope?.best ?? null;
    const winMembers = winScope ? this.memberIdsForScope(winScope.key) : [];
    const winner: RoundWinner = winScope
      ? {
          kind: this.kindOfScope(),
          key: winScope.key,
          rank: winScope.bestRank,
          topPercent: winBestGuess?.topPercent ?? null,
          proximity: winBestGuess?.proximity ?? null,
          playerIds: winMembers,
        }
      : {
          kind: "none",
          key: null,
          rank: null,
          topPercent: null,
          proximity: null,
          playerIds: [],
        };

    const totalGuesses = scopes.reduce(
      (sum, scope) => sum + scope.guessCount,
      0,
    );
    const result: RoundResult = {
      roundNumber: this.s.round,
      mode: this.s.mode,
      secretWord: this.s.secretWord,
      totalWords: this.s.totalWords,
      endReason: reason,
      startedAt: this.s.startedAt,
      endedAt,
      durationMs: endedAt - this.s.startedAt,
      winner,
      contestants,
      topClosest: this.topClosestWords(5),
      totalGuesses,
    };
    this.s.phase = "qResults";
    this.s.deadline = null;
    this.s.endedAt = endedAt;
    this.s.endReason = reason;
    this.s.result = result;
    this.s.pausedAt = null;
    this.lastAccepted = null;
    this.touch();
  }

  private consumeRateToken(rt: RuntimeState, now: number) {
    const elapsed = Math.max(0, now - rt.rateUpdatedAt);
    const tokens = Math.min(
      RATE_LIMIT_CAPACITY,
      rt.rateTokens + elapsed * RATE_LIMIT_REFILL_PER_MS,
    );
    if (tokens < 1) {
      const retryAfterMs = Math.max(
        1,
        Math.ceil((1 - tokens) / RATE_LIMIT_REFILL_PER_MS),
      );
      throw new PlayerError(`هدّي شوي… جرّب بعد ${retryAfterMs} ملّي ثانية`);
    }
    rt.rateTokens = tokens - 1;
    rt.rateUpdatedAt = now;
  }

  action(id: string, a: Action) {
    const now = this.c.now();
    if (
      this.s.phase === "qPlaying" &&
      this.s.deadline !== null &&
      now >= this.s.deadline
    ) {
      this.endRound("timeout", now);
      throw new PlayerError("خلص وقت الجولة");
    }
    if (this.s.phase === "qResults") {
      requireThat(a.type === "finish", "الجولة خلصت — استنّى اعتماد النتيجة");
      this.host(id);
      requireThat(!this.s.finished, "النتيجة معتمدة من قبل");
      this.s.finished = true;
      const winners: string[] =
        this.s.result?.winner?.kind !== "none"
          ? [...(this.s.result?.winner?.playerIds ?? [])]
          : [];
      for (const participant of this.c.participants)
        this.s.scores[participant] = winners.includes(participant) ? 1 : 0;
      this.touch();
      this.finish(winners);
      return;
    }
    requireThat(this.s.phase === "qPlaying", "اللعبة مش جاهزة");
    requireThat(a.type === "guess", "هالحركة مش متاحة");
    this.participant(id);
    requireThat(
      typeof a.roundId === "string" && a.roundId === this.s.roundId,
      "هالجولة تغيّرت. جرّب كمان مرة",
    );
    const scopeKey = this.scopeKeyFor(id);
    const scope = scopeKey ? (this.s.scopes[scopeKey] as ScopeState | undefined) : undefined;
    const rt = this.s.runtime[id] as RuntimeState | undefined;
    requireThat(scope && rt, "إنت مش مشارك بهالجولة");
    this.consumeRateToken(rt, now);

    const rawGuess = typeof a.guess === "string" ? a.guess : "";
    const normalized = normalizeArabic(rawGuess);
    requireThat(normalized.length > 0, "اكتب كلمة أول.");
    requireThat(
      !normalized.includes(" ") && isSingleArabicWord(normalized),
      "كلمة عربية وحدة بس.",
    );
    requireThat(normalized.length >= MIN_GUESS_LENGTH, "الكلمة قصيرة كتير.");
    requireThat(normalized.length <= MAX_GUESS_LENGTH, "الكلمة طويلة كتير.");
    const resolved = this.lexicon.resolveGuess(normalized);
    if (!resolved)
      throw new PlayerError("هالكلمة مش موجودة بقاموس اللعبة. جرّب كلمة تانية.");
    requireThat(
      !scope.seen.includes(resolved.index),
      "هالكلمة انخمّنت من قبل.",
    );
    requireThat(now >= rt.cooldownUntil, "خذ نفس — التخمين الجاي بعد لحظات.");
    requireThat(
      scope.guessCount < MAX_SCOPE_GUESSES,
      "امتلأ سجل التخمين لهالجولة.",
    );

    const exact = resolved.index === this.s.secretIndex;
    let rank = 1;
    let proximity = 100;
    if (!exact) {
      const ranking = this.lexicon.rankingFor(this.s.secretIndex);
      rank = ranking.rankOf(resolved.index);
      if (
        !Number.isInteger(rank) ||
        rank < 2 ||
        rank > this.s.totalWords
      )
        throw new Error(`Invalid rank from Qarrabet lexicon: ${String(rank)}`);
      proximity = ranking.proximityFor(resolved.index, rank);
    }
    const topPercent = topPercentFromRank(rank, this.s.totalWords);
    const guessId = this.s.nextGuessId;
    this.s.nextGuessId += 1;
    const seq = this.s.nextSeq;
    this.s.nextSeq += 1;
    const guess: GuessView = {
      id: guessId,
      order: scope.guessCount + 1,
      authorId: id,
      word: resolved.word,
      rank,
      topPercent,
      proximity,
      exact,
      acceptedAt: now,
    };
    const removedId =
      scope.recent.length >= HISTORY_VIEW_LIMIT ? scope.recent[0].id : null;
    scope.seen.push(resolved.index);
    scope.guessCount += 1;
    scope.recent.push(guess);
    if (scope.recent.length > HISTORY_VIEW_LIMIT)
      scope.recent.splice(0, scope.recent.length - HISTORY_VIEW_LIMIT);
    const bestImproved = scope.bestRank === null || rank < scope.bestRank;
    if (bestImproved) {
      scope.bestRank = rank;
      scope.bestAt = now;
      scope.bestSeq = seq;
      // Keep the best evidence even after the bounded recent window trims it.
      scope.best = { ...guess };
    }
    rt.cooldownUntil = now + COOLDOWN_MS;
    this.lastAccepted = exact
      ? null
      : {
          roundId: this.s.roundId,
          guess: { ...guess },
          scopeKey: scope.key,
          removedId,
          bestImproved,
          authorId: id,
        };
    if (exact) this.endRound("exact", now);
  }

  timeout() {
    if (
      this.s.phase === "qPlaying" &&
      this.s.deadline !== null &&
      this.c.now() >= this.s.deadline
    )
      this.endRound("timeout", this.c.now());
  }

  tick() {
    if (
      this.s.phase === "qPlaying" &&
      this.s.deadline !== null &&
      this.c.now() >= this.s.deadline
    ) {
      this.endRound("timeout", this.c.now());
      return true;
    }
    return false;
  }

  /**
   * Freeze cooldown/rate-limit clocks and elapsed-time timestamps for the
   * duration of a host pause or recovery. Room owns the primary deadline and
   * restores it from the same remaining duration.
   */
  pauseTimers() {
    if (this.s.phase !== "qPlaying") return;
    if (this.s.pausedAt === null || this.s.pausedAt === undefined)
      this.s.pausedAt = this.c.now();
  }

  resumeTimers() {
    const pausedAt = this.s.pausedAt;
    if (pausedAt === null || pausedAt === undefined) return;
    const now = this.c.now();
    const delta = Math.max(0, now - pausedAt);
    this.s.pausedAt = null;
    if (this.s.phase !== "qPlaying") return;
    this.s.startedAt += delta;
    for (const scope of Object.values(this.s.scopes) as ScopeState[]) {
      if (scope.bestAt !== null) scope.bestAt += delta;
      if (scope.best) scope.best.acceptedAt += delta;
      for (const guess of scope.recent) guess.acceptedAt += delta;
    }
    for (const rt of Object.values(this.s.runtime) as RuntimeState[]) {
      if (rt.cooldownUntil > 0) rt.cooldownUntil += delta;
      rt.rateUpdatedAt += delta;
    }
  }

  recoverTimers(referenceAt: number) {
    if (
      this.s.phase === "qPlaying" &&
      (this.s.pausedAt === null || this.s.pausedAt === undefined)
    )
      this.s.pausedAt = referenceAt;
  }

  private scopeSummary(scope: ScopeState) {
    return {
      key: scope.key,
      bestRank: scope.bestRank,
      bestProximity: scope.best ? scope.best.proximity : null,
      bestTopPercent: scope.best ? scope.best.topPercent : null,
      bestAt: scope.bestAt,
      bestGuess: scope.best,
      guessCount: scope.guessCount,
    };
  }

  private standingsFor(yourScopeKey: string | null): StandingView[] {
    return this.orderedScopes().map((scope) => {
      const members = this.memberIdsForScope(scope.key);
      return {
        key: scope.key,
        kind: this.kindOfScope(),
        color: this.colorForScope(scope.key),
        memberCount: members.length,
        connectedCount: members.filter((member) => this.c.connected(member))
          .length,
        bestRank: scope.bestRank,
        bestProximity: scope.best ? scope.best.proximity : null,
        isYours: yourScopeKey === scope.key,
      };
    });
  }

  /**
   * Small authorized incremental update for one viewer. The server adapter emits
   * this as `qarrabet:update` after an accepted non-exact guess, instead of
   * running a full personalized view diff for every recipient. Opponents and
   * non-co-op displays only receive wordless standings when the best result
   * improves; private guess words never enter their payload.
   */
  liveUpdateFor(
    viewerId: string | null,
    update: AcceptedGuessUpdate,
  ): (Record<string, any> & { roundId: string }) | null {
    const s = this.s;
    if (s.phase !== "qPlaying" || s.roundId !== update.roundId) return null;
    const participant =
      !!viewerId && this.c.participants.includes(viewerId as string);
    const yourScopeKey = participant ? this.scopeKeyFor(viewerId as string) : null;
    const historyScopeKey =
      yourScopeKey ?? (s.mode === "coop" ? "coop" : null);
    const canSeeGuess =
      historyScopeKey !== null && historyScopeKey === update.scopeKey;
    if (!canSeeGuess && !update.bestImproved) return null;
    const game: Record<string, any> = {};
    if (update.bestImproved)
      game.standings = this.standingsFor(yourScopeKey);
    if (canSeeGuess) {
      game.guess = update.guess;
      if (update.removedId !== null) game.removedGuessId = update.removedId;
      const historyScope = s.scopes[historyScopeKey] as ScopeState;
      game.historyTotal = historyScope.guessCount;
      if (participant && yourScopeKey) {
        const yourScope = s.scopes[yourScopeKey] as ScopeState;
        game.yourScope = this.scopeSummary(yourScope);
        if (viewerId === update.authorId) {
          const rt = s.runtime[viewerId] as RuntimeState | undefined;
          game.yourCooldownRemainingMs = rt
            ? Math.max(0, rt.cooldownUntil - this.c.now())
            : 0;
        }
      }
      if (s.mode === "coop")
        game.coopBest = (s.scopes.coop as ScopeState).best ?? null;
    }
    return { roundId: update.roundId, ...game };
  }

  view(id: string | null) {
    const s = this.s;
    const participant =
      !!id && this.c.participants.includes(id as string);
    const role = !participant ? (id ? "spectator" : "display") : "player";
    const isHost = !!id && id === this.c.host();
    const yourScopeKey = participant ? this.scopeKeyFor(id as string) : null;
    const teams: TeamView[] =
      s.mode === "teams"
        ? teamIdsForCount(s.teamCount).map((teamId) => {
            const def = teamDef(teamId)!;
            return {
              id: def.id,
              name: def.name,
              short: def.short,
              color: def.color,
              memberIds: this.teamMembers(teamId),
            };
          })
        : [];
    const you = {
      isHost,
      participant,
      role,
      scopeKey: yourScopeKey,
    };

    if (s.phase === "qResults") {
      return {
        phase: "qResults",
        mode: s.mode,
        teamCount: s.teamCount,
        roundId: s.roundId,
        roundNumber: s.round,
        totalWords: s.totalWords,
        deadline: null,
        teams,
        you,
        result: s.result ? cloneResult(s.result as RoundResult) : null,
        canFinish: isHost && !s.finished,
        finished: !!s.finished,
        scores: { ...s.scores },
      };
    }

    const nowReference =
      s.pausedAt !== null && s.pausedAt !== undefined ? s.pausedAt : this.c.now();
    const yourScopeState = yourScopeKey
      ? (s.scopes[yourScopeKey] as ScopeState | undefined)
      : undefined;
    const yourRuntime =
      participant && id ? (s.runtime[id] as RuntimeState | undefined) : undefined;
    const standings = this.standingsFor(yourScopeKey);

    const view: any = {
      phase: "qPlaying",
      mode: s.mode,
      teamCount: s.teamCount,
      round: s.round,
      roundId: s.roundId,
      startedAt: s.startedAt,
      deadline: s.deadline,
      totalWords: s.totalWords,
      teams,
      you,
      standings,
      yourScope:
        participant && yourScopeKey && yourScopeState
          ? this.scopeSummary(yourScopeState)
          : null,
      yourCooldownRemainingMs:
        yourRuntime && yourRuntime.cooldownUntil > 0
          ? Math.max(0, yourRuntime.cooldownUntil - nowReference)
          : 0,
      ...(s.mode === "coop"
        ? {
            coopBest:
              (s.scopes.coop as ScopeState | undefined)?.best ?? null,
          }
        : {}),
    };

    // Delta-friendly live history: the latest accepted guesses (bounded) are
    // individual top-level game fields, so ViewStream patches add/remove only
    // the edge guesses instead of resending an array on every submission. Scope
    // filtering happens here, before projection; spectators/displays only
    // receive shared co-op history and never individual or team guesses.
    const historyScopeKey =
      yourScopeKey ?? (s.mode === "coop" ? "coop" : null);
    const historyScope = historyScopeKey
      ? (s.scopes[historyScopeKey] as ScopeState | undefined)
      : undefined;
    view.historyTotal = historyScope?.guessCount ?? 0;
    for (const guess of historyScope?.recent ?? [])
      view[`g_${guess.id}`] = guess;
    return view;
  }
}

export { RANK_CURVE_EXPONENT, calibratedProximity };
