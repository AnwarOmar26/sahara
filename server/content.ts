/** Shared normalization used for duplicate detection and session selection history. */
export const USED_HISTORY_LIMIT = 1500;

const ARABIC_MARKS = /[\u064B-\u065F\u0670\u0640]/g;
const NON_WORD = /[^\p{L}\p{N}]+/gu;

export function contentText(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    const item = value as Record<string, unknown>;
    const field =
      item.question ?? item.text ?? item.word ?? item.prompt ?? item.id ?? item.name;
    if (typeof field === "string" && field.trim()) return field;
    if (typeof item.name === "string" && item.name.trim()) return item.name;
  }
  return value == null ? "" : String(value);
}

const keyCache = new Map<string, string>();

export function contentKey(value: unknown): string {
  const text = contentText(value);
  if (!text) return "";
  const cached = keyCache.get(text);
  if (cached !== undefined) return cached;
  const normalized = text
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(ARABIC_MARKS, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(NON_WORD, "");
  // Bounded cache keeps repeated content selection cheap across actions.
  if (keyCache.size >= 5000) keyCache.clear();
  keyCache.set(text, normalized);
  return normalized;
}
