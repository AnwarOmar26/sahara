/** Shared normalization used for duplicate detection and session selection history. */
export const USED_HISTORY_LIMIT = 1500;

const ARABIC_MARKS = /[\u064B-\u065F\u0670\u0640]/g;
const NON_WORD = /[^\p{L}\p{N}+×÷=−*\/%<>-]+/gu;

export function contentText(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    const item = value as Record<string, unknown>;
    const field =
      item.question ??
      item.text ??
      item.word ??
      item.prompt ??
      item.id ??
      item.name;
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
    .replace(/(?<!\p{L})[أإٱ]/gu, "ا")
    // Keep short words such as على distinct from names such as علي.
    .replace(/(?<=\p{L}{3})ى/gu, "ي")
    .replace(/ة/g, "ه")
    .replace(NON_WORD, " ")
    .trim();
  // Bounded cache keeps repeated content selection cheap across actions.
  if (keyCache.size >= 5000) keyCache.clear();
  keyCache.set(text, normalized);
  return normalized;
}

/** Exhaustion renews only this eligible pool. Other categories retain their history. */
export function drawContent<T>(
  items: T[],
  seen: string[],
  index: (size: number) => number,
) {
  const used = new Set(seen);
  const fresh = items.filter((item) => !used.has(contentKey(item)));
  let pool = fresh;
  let history = seen;
  if (!fresh.length) {
    const eligible = new Set(items.map(contentKey));
    history = seen.filter((k) => !eligible.has(k));
    pool =
      eligible.size > 1
        ? items.filter((item) => contentKey(item) !== seen.at(-1))
        : items;
  }
  const selected = pool[index(pool.length)];
  return {
    selected,
    exhausted: !fresh.length,
    history: [...history, contentKey(selected)].slice(-USED_HISTORY_LIMIT),
  };
}
