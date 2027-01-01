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

export type WeightedPool<T> = { weight: number; items: T[] };

/**
 * Weighted selection without replacement across independent groups.
 * A group whose fresh items are exhausted drops out and its weight is
 * redistributed proportionally among the remaining available groups.
 * When every group is exhausted, only keys from the eligible pools are
 * renewed (unrelated history is preserved) and the immediately previous item
 * is skipped when another eligible item exists.
 */
export function drawWeightedContent<T>(
  groups: WeightedPool<T>[],
  seen: string[],
  index: (size: number) => number,
) {
  const usable = groups
    .filter(
      (group) =>
        Number.isFinite(group.weight) &&
        group.weight > 0 &&
        group.items.length > 0,
    )
    .map((group) => ({ weight: group.weight, items: group.items }));
  if (!usable.length) throw new RangeError("No eligible weighted content");

  const used = new Set(seen);
  const eligible = new Set(
    usable.flatMap((group) => group.items.map((item) => contentKey(item))),
  );
  let pools = usable
    .map((group) => ({
      weight: group.weight,
      items: group.items.filter((item) => !used.has(contentKey(item))),
    }))
    .filter((group) => group.items.length > 0);
  let history = seen;
  let exhausted = false;

  if (!pools.length) {
    exhausted = true;
    history = seen.filter((key) => !eligible.has(key));
    const last = seen.at(-1);
    const skipLast = eligible.size > 1 && last !== undefined;
    pools = usable
      .map((group) => ({
        weight: group.weight,
        items: skipLast
          ? group.items.filter((item) => contentKey(item) !== last)
          : group.items,
      }))
      .filter((group) => group.items.length > 0);
    if (!pools.length)
      pools = usable.map((group) => ({
        weight: group.weight,
        items: group.items,
      }));
  }

  const totalWeight = pools.reduce((sum, group) => sum + group.weight, 0);
  let draw = index(totalWeight);
  let selectedPool = pools[pools.length - 1];
  for (const pool of pools) {
    if (draw < pool.weight) {
      selectedPool = pool;
      break;
    }
    draw -= pool.weight;
  }
  const selected = selectedPool.items[index(selectedPool.items.length)];
  return {
    selected,
    exhausted,
    history: [...history, contentKey(selected)].slice(-USED_HISTORY_LIMIT),
  };
}
