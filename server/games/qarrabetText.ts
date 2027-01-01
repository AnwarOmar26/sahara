/**
 * Arabic normalization used by the Qarrabet lexicon and match engine.
 * Ported unchanged from the tested standalone Qarrabet prototype. Canonical
 * keys keep distinguishing letters (كرة/كره, آلة/إله, على/علي); bounded
 * spelling variants are tried only as ordered fallbacks by the lexicon.
 */
const DIACRITICS_RE = /[\u0640\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const INVISIBLE_RE = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const ARABIC_ONLY_RE = /^[\u0621-\u063A\u0641-\u064A\u0671-\u06D3]+$/;

const KEYBOARD_FOLD: Record<string, string> = {
  "ی": "ي",
  "ک": "ك",
};

export const MIN_GUESS_LENGTH = 2;
export const MAX_GUESS_LENGTH = 32;

export function normalizeArabic(input: string): string {
  const out = input
    .normalize("NFKC")
    .replace(INVISIBLE_RE, "")
    .replace(DIACRITICS_RE, "")
    .trim()
    .toLowerCase();
  let folded = "";
  for (const ch of out) folded += KEYBOARD_FOLD[ch] ?? ch;
  return folded.replace(/\s+/g, " ");
}

export function isSingleArabicWord(normalized: string): boolean {
  return ARABIC_ONLY_RE.test(normalized);
}

const ALEF_ALTS: Record<string, string[]> = {
  "ا": ["أ", "إ", "آ"],
  "أ": ["ا", "إ", "آ"],
  "إ": ["ا", "أ", "آ"],
  "آ": ["ا", "أ", "إ"],
  "ٱ": ["ا"],
};
const HAMZA_ALTS: Record<string, string[]> = { "ؤ": ["و"], "ئ": ["ي"] };

function alternativesAt(norm: string, i: number): string[] {
  const ch = norm[i];
  const last = i === norm.length - 1;
  const alts: string[] = [];
  if (i === 0 && ALEF_ALTS[ch]) alts.push(...ALEF_ALTS[ch]);
  if (last && ch === "ه") alts.push("ة");
  if (last && ch === "ة") alts.push("ه");
  if (last && ch === "ي") alts.push("ى");
  if (last && ch === "ى") alts.push("ي");
  if (HAMZA_ALTS[ch]) alts.push(...HAMZA_ALTS[ch]);
  return alts;
}

/**
 * Bounded spelling variants, cheapest first, preferred alternative first.
 * The exact key is never included; the lexicon checks it first.
 */
export function variantCandidates(norm: string, maxCost = 4, limit = 128): string[] {
  const options: string[][] = [];
  for (let i = 0; i < norm.length; i++)
    options.push([norm[i], ...alternativesAt(norm, i)]);
  if (options.every((option) => option.length === 1)) return [];

  const results: { cost: number; ranks: number[]; word: string }[] = [];
  const chars: string[] = [];
  const ranks: number[] = [];

  const walk = (i: number, cost: number): void => {
    if (cost > maxCost || results.length >= limit * 4) return;
    if (i === norm.length) {
      if (cost > 0) results.push({ cost, ranks: [...ranks], word: chars.join("") });
      return;
    }
    chars.push(norm[i]);
    walk(i + 1, cost);
    chars.pop();
    for (let rank = 1; rank < options[i].length; rank++) {
      if (cost + 1 > maxCost) break;
      chars.push(options[i][rank]);
      ranks.push(rank);
      walk(i + 1, cost + 1);
      ranks.pop();
      chars.pop();
    }
  };
  walk(0, 0);

  results.sort((a, b) => {
    if (a.cost !== b.cost) return a.cost - b.cost;
    const n = Math.min(a.ranks.length, b.ranks.length);
    for (let k = 0; k < n; k++)
      if (a.ranks[k] !== b.ranks[k]) return a.ranks[k] - b.ranks[k];
    if (a.ranks.length !== b.ranks.length) return a.ranks.length - b.ranks.length;
    return a.word < b.word ? -1 : a.word > b.word ? 1 : 0;
  });
  return results.slice(0, limit).map((result) => result.word);
}
