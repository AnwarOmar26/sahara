/** Shared Qarrabet constants, modes, team definitions and calibrated closeness. */
export const MODES = ["individual", "teams", "coop"] as const;
export type Mode = (typeof MODES)[number];

export const MAX_PLAYERS = 20;
export const ROUND_DURATION_MS = 300_000;
export const COOLDOWN_MS = 2_000;
export const RATE_LIMIT_CAPACITY = 6;
/** One request token regenerated per second; all guess attempts count. */
export const RATE_LIMIT_REFILL_PER_MS = 1 / 1000;
/** Accepted guesses per scope are naturally bounded by the 2 s cooldown and 5 min round. */
export const MAX_SCOPE_GUESSES = 3200;

export interface ModeInfo {
  id: Mode;
  title: string;
  short: string;
  description: string;
  minPlayers: number;
  maxPlayers: number;
}

export const MODE_INFO: Record<Mode, ModeInfo> = {
  individual: {
    id: "individual",
    title: "كل مين لحالو",
    short: "فردي",
    description:
      "كل لاعب يخمّن لحاله. نفس الكلمة السرّية للجميع، وسجلّك خاص فيك. أول واحد يلقاها يفوز، وإلا الأقرب عند انتهاء الوقت.",
    minPlayers: 2,
    maxPlayers: MAX_PLAYERS,
  },
  teams: {
    id: "teams",
    title: "فرق",
    short: "فرق",
    description:
      "فريقين أو أكثر بتوزيع متوازن. الفريق يشوف تخميناته المشتركة، والفرق الثانية تشوف أفضل مرتبة بس. أقرب تخمين للفريق يمثّله.",
    minPlayers: 4,
    maxPlayers: MAX_PLAYERS,
  },
  coop: {
    id: "coop",
    title: "كلنا سوا",
    short: "تعاوني",
    description:
      "كل اللاعبين على فريق واحد. سجل التخمينات مشترك وأسماء أصحابها ظاهرة. أول ما تنكتب الكلمة السرّية يفوز الجميع.",
    minPlayers: 1,
    maxPlayers: MAX_PLAYERS,
  },
};

export function isMode(value: unknown): value is Mode {
  return value === "individual" || value === "teams" || value === "coop";
}

export interface TeamDef {
  id: string;
  index: number;
  name: string;
  short: string;
  color: string;
}

/** Colours from the approved Pocket Party palette; all use deep plum ink for text. */
export const TEAM_DEFS: readonly TeamDef[] = [
  { id: "team-0", index: 0, name: "فريق الذهب", short: "الذهب", color: "#FFCA68" },
  { id: "team-1", index: 1, name: "فريق الفيروز", short: "الفيروز", color: "#7FD2C2" },
  { id: "team-2", index: 2, name: "فريق الورد", short: "الورد", color: "#F1AAC4" },
  { id: "team-3", index: 3, name: "فريق البنفسج", short: "البنفسج", color: "#C3A4E8" },
] as const;

export function teamDef(teamId: string | null | undefined): TeamDef | null {
  if (!teamId) return null;
  return TEAM_DEFS.find((team) => team.id === teamId) ?? null;
}

export function teamIdsForCount(count: number): string[] {
  return TEAM_DEFS.slice(0, count).map((team) => team.id);
}

/** Maximum useful team count: 2..4, with at least two players per team. */
export function maxTeamsFor(playerCount: number): number {
  return Math.min(4, Math.floor(playerCount / 2));
}

export function teamCountOptions(playerCount: number): number[] {
  const max = maxTeamsFor(playerCount);
  return [2, 3, 4].filter((count) => count <= max);
}

export type ClosenessLevel =
  | "exact"
  | "boiling"
  | "hot"
  | "warm"
  | "cool"
  | "cold"
  | "freezing";

export interface ClosenessInfo {
  level: ClosenessLevel;
  label: string;
  hint: string;
}

/**
 * Proximity is a 0-100 integer. 100 is reserved for the exact match; all other
 * guesses are capped at 99. Labels are tied to bands so colour is never the
 * only carrier of meaning.
 */
export function closenessFor(proximity: number, exact: boolean): ClosenessInfo {
  if (exact || proximity >= 100)
    return { level: "exact", label: "بالهدف!", hint: "لقيتها. الكلمة السرّية هي هذه." };
  if (proximity >= 90)
    return { level: "boiling", label: "ملتهب", hint: "الشرارة وصلت. كلمة ثانية وتوصل." };
  if (proximity >= 75)
    return { level: "hot", label: "حار", hint: "قريب جداً. فكّر بمعنى أقرب." };
  if (proximity >= 55)
    return { level: "warm", label: "دافي", hint: "الاتجاه صح. قرّب أكثر." };
  if (proximity >= 35)
    return { level: "cool", label: "بارد شوي", hint: "ما بعد. جرّب مجالاً أقرب." };
  if (proximity >= 15)
    return { level: "cold", label: "بارد", hint: "بعيد. غيّر الزاوية." };
  return { level: "freezing", label: "متجمّد", hint: "لا علاقة تذكر. ابدأ من مجال ثاني." };
}

/**
 * Approved hybrid_min calibration (docs/CALIBRATION-REVIEW.md):
 *   rank6 = 99 * (1 - q)^6, q = (rank - 2) / (N - 2)
 *   z_old = clamp(100 / (1 + exp(-(z - 2.4) / 0.9)), 0, 99), z = (raw - mean) / std
 *   proximity = round_half_up(min(rank6, z_old)), clamped 0..99
 * Exact (rank 1) is always 100. The true rank remains authoritative for
 * winners and tie-breaking; this value only calibrates the displayed percent.
 */
export const RANK_CURVE_EXPONENT = 6;
export const Z_OLD_CENTER = 2.4;
export const Z_OLD_SCALE = 0.9;

function roundHalfUp(value: number): number {
  return Math.floor(value + 0.5);
}

export function calibratedProximity(
  rank: number,
  totalWords: number,
  raw: number,
  mean: number,
  std: number,
): number {
  if (rank <= 1) return 100;
  if (
    !Number.isFinite(rank) ||
    !Number.isFinite(totalWords) ||
    totalWords <= 2 ||
    !Number.isFinite(raw) ||
    !Number.isFinite(mean) ||
    !Number.isFinite(std)
  )
    return 0;
  const boundedRank = Math.min(Math.max(1, rank), totalWords);
  const q = (boundedRank - 2) / (totalWords - 2);
  const rank6 = 99 * Math.pow(1 - q, RANK_CURVE_EXPONENT);
  const safeStd = Math.abs(std) <= 1e-8 ? 1e-8 : std;
  const z = (raw - mean) / safeStd;
  const zOldRaw = 100 / (1 + Math.exp(-(z - Z_OLD_CENTER) / Z_OLD_SCALE));
  const zOld = Math.min(99, Math.max(0, zOldRaw));
  const hybrid = Math.min(rank6, zOld);
  return Math.min(99, Math.max(0, roundHalfUp(hybrid)));
}

/**
 * Literal standing as a top-percent bucket: rank 2 of 20,030 is in the top 1%,
 * rank 10,016 is in the top 50%, and the last word is in the top 100%.
 */
export function topPercentFromRank(rank: number, totalWords: number): number {
  if (!Number.isFinite(rank) || !Number.isFinite(totalWords) || totalWords <= 1) return 1;
  const boundedRank = Math.min(Math.max(1, rank), totalWords);
  return Math.max(1, Math.min(100, Math.ceil(((boundedRank - 1) / (totalWords - 1)) * 100)));
}

/**
 * Merge one authorized incremental Qarrabet live update into a viewed room
 * state. Updates are idempotent, match-scoped, and ignored once the round has
 * left qPlaying (results arrive through the normal full/patch snapshot).
 */
export function applyQarrabetUpdate(room: any, data: any): any {
  if (
    !room?.match ||
    !room.game ||
    room.game.phase !== "qPlaying" ||
    !data ||
    data.matchId !== room.match.id ||
    data.roundId !== room.game.roundId
  )
    return room;
  const game: any = { ...room.game };
  if (data.guess && typeof data.guess.id === "number")
    game[`g_${data.guess.id}`] = data.guess;
  if (typeof data.removedGuessId === "number")
    delete game[`g_${data.removedGuessId}`];
  if (Array.isArray(data.standings)) game.standings = data.standings;
  if (Object.prototype.hasOwnProperty.call(data, "yourScope"))
    game.yourScope = data.yourScope;
  if (Object.prototype.hasOwnProperty.call(data, "coopBest"))
    game.coopBest = data.coopBest;
  if (typeof data.historyTotal === "number")
    game.historyTotal = data.historyTotal;
  if (typeof data.yourCooldownRemainingMs === "number")
    game.yourCooldownRemainingMs = data.yourCooldownRemainingMs;
  return { ...room, game };
}

export const QARRABET_START_ERRORS: Record<string, string> = {
  mode: "اختار وضع اللعب: فردي، فرق، أو تعاوني",
  teams: "عدد الفرق لازم يكون من ٢ لـ٤، وكل فريق فيه لاعب عالأقل",
  players: "عدد اللاعبين مش مناسب لهذا الوضع",
};
