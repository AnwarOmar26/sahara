import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";
import {
  RANK_CURVE_EXPONENT,
  calibratedProximity,
  type Mode,
} from "../../shared/qarrabet.ts";
import { normalizeArabic, variantCandidates } from "./qarrabetText.ts";

export interface SecretEntry {
  word: string;
  index: number;
  category: string;
  categoryLabel: string;
}

export interface LexiconMeta {
  model: { key: string; title: string; license: string; sourceUrl: string; sourceSlice: string };
  vocabulary: { source: string; license: string; acceptedWords: number; targetRange: [number, number] };
  proximity: { mode: "rank"; curveExponent: number };
  buildScript: string;
}

interface LexiconFile {
  format: number;
  dim: number;
  words: string[];
  secrets: SecretEntry[];
  meta: LexiconMeta;
}

export interface ResolvedGuess {
  index: number;
  key: string;
  word: string;
}

/**
 * A cached per-secret ranking. Ranks are true semantic ranks; the proximity
 * value is the approved hybrid_min calibration computed from the true rank and
 * the raw dequantised cosine z-score.
 */
export interface SecretRanking {
  totalWords: number;
  rankOf(guessIndex: number): number;
  proximityFor(guessIndex: number, rank: number): number;
}

export interface MatchProvider {
  resolveGuess(normalized: string): ResolvedGuess | null;
  rankingFor(secretIndex: number): SecretRanking;
  wordAt(index: number): string;
  secretAt(deckIndex: number): SecretEntry;
}

interface RankTable extends SecretRanking {
  ranks: Uint32Array;
  mean: number;
  std: number;
  secretIndex: number;
  scoreAt(guessIndex: number): number;
}

export interface QarrabetLexiconOptions {
  /** Maximum cached secret rankings (LRU). Each entry is roughly 4 bytes per accepted word. */
  rankCacheSize?: number;
}

/**
 * Server-only Qarrabet answer and similarity data. Accepted words, compact
 * vectors, ranks and calibration statistics never leave the server; only the
 * calibrated proximity, true rank and literal top percent are projected.
 *
 * Ranking is computed lazily per secret from the static quantised vectors in a
 * small LRU. Mean/std are accumulated during the same pass and kept in memory
 * with the cached ranking (no extra pass, no file format change).
 */
export class QarrabetLexicon implements MatchProvider {
  readonly words: string[];
  readonly secrets: SecretEntry[];
  readonly meta: LexiconMeta;
  readonly dim: number;
  readonly count: number;
  readonly rankCacheSize: number;
  private readonly keys: string[];
  private readonly keyToIndex = new Map<string, number>();
  private readonly secretByIndex = new Map<number, SecretEntry>();
  private readonly vectors: Int8Array;
  private readonly scales: Float32Array;
  private readonly rankCache = new Map<number, RankTable>();
  private rankCacheHits = 0;
  private rankCacheMisses = 0;
  private rankComputeMs = 0;
  private lastRankComputeMs = 0;

  constructor(dir: string, options: QarrabetLexiconOptions = {}) {
    const file = JSON.parse(
      readFileSync(path.join(dir, "lexicon.json"), "utf8"),
    ) as LexiconFile;
    if (file.format !== 2)
      throw new Error(`Unsupported Qarrabet lexicon format: ${String(file.format)} (expected 2)`);
    if (!Array.isArray(file.words) || file.words.length === 0)
      throw new Error("Qarrabet lexicon has no words");
    if (file.words.length > 0xffffffff)
      throw new Error("Qarrabet lexicon exceeds uint32 rank capacity");
    if (!Number.isInteger(file.dim) || file.dim < 8 || file.dim > 300)
      throw new Error("Invalid Qarrabet vector dimension");
    if (
      file.meta?.proximity?.mode !== "rank" ||
      file.meta.proximity.curveExponent !== RANK_CURVE_EXPONENT
    )
      throw new Error("Qarrabet lexicon does not declare the rank proximity curve");
    this.words = file.words;
    this.secrets = file.secrets;
    this.meta = file.meta;
    this.dim = file.dim;
    this.count = file.words.length;
    this.rankCacheSize = Math.max(1, Math.floor(options.rankCacheSize ?? 64));

    const vectors = readFileSync(path.join(dir, "vectors.bin"));
    const scales = readFileSync(path.join(dir, "scales.bin"));
    if (vectors.byteLength !== this.count * this.dim)
      throw new Error(
        `Qarrabet vectors.bin size mismatch: ${vectors.byteLength} vs ${this.count * this.dim}`,
      );
    if (scales.byteLength !== this.count * 4)
      throw new Error("Qarrabet scales.bin size mismatch");
    this.vectors = new Int8Array(vectors.buffer, vectors.byteOffset, vectors.byteLength);
    this.scales = new Float32Array(
      scales.buffer.slice(scales.byteOffset, scales.byteOffset + scales.byteLength),
    );

    this.keys = new Array(this.count);
    for (let i = 0; i < this.count; i++) {
      const key = normalizeArabic(this.words[i]);
      if (this.keyToIndex.has(key))
        throw new Error(`Duplicate normalized key in Qarrabet lexicon: ${this.words[i]}`);
      this.keys[i] = key;
      this.keyToIndex.set(key, i);
    }
    for (const secret of this.secrets) {
      if (
        !Number.isInteger(secret.index) ||
        secret.index < 0 ||
        secret.index >= this.count
      )
        throw new Error(`Qarrabet secret out of range: ${secret.word}`);
      if (normalizeArabic(secret.word) !== this.keys[secret.index])
        throw new Error(`Qarrabet secret key mismatch: ${secret.word}`);
      if (this.secretByIndex.has(secret.index))
        throw new Error(`Duplicate Qarrabet secret index: ${secret.word}`);
      this.secretByIndex.set(secret.index, secret);
    }
  }

  /**
   * Resolution order: exact canonical key -> strip a leading definite article
   * ("الكتاب" -> "كتاب") -> bounded spelling variants, with and without the
   * article. An exact key always wins, so "كره" stays "hate" and never becomes
   * "كرة".
   */
  resolveGuess(normalized: string): ResolvedGuess | null {
    let index = this.keyToIndex.get(normalized);
    if (index === undefined && normalized.startsWith("ال") && normalized.length > 3) {
      const rest = normalized.slice(2);
      index = this.keyToIndex.get(rest);
      if (index === undefined) {
        for (const candidate of variantCandidates(rest)) {
          index = this.keyToIndex.get(candidate);
          if (index !== undefined) break;
        }
      }
    }
    if (index === undefined) {
      for (const candidate of variantCandidates(normalized)) {
        index = this.keyToIndex.get(candidate);
        if (index !== undefined) break;
      }
    }
    if (index === undefined) return null;
    return { index, key: this.keys[index], word: this.words[index] };
  }

  rankingFor(secretIndex: number): SecretRanking {
    const cached = this.rankCache.get(secretIndex);
    if (cached) {
      this.rankCacheHits += 1;
      this.rankCache.delete(secretIndex);
      this.rankCache.set(secretIndex, cached);
      return cached;
    }
    if (!this.secretByIndex.has(secretIndex))
      throw new Error("Ranking a word that is not a secret");
    this.rankCacheMisses += 1;
    const computeStarted = performance.now();
    const table = this.computeRanking(secretIndex);
    this.lastRankComputeMs = performance.now() - computeStarted;
    this.rankComputeMs += this.lastRankComputeMs;
    this.rankCache.set(secretIndex, table);
    while (this.rankCache.size > this.rankCacheSize) {
      const oldest = this.rankCache.keys().next().value;
      if (oldest === undefined) break;
      this.rankCache.delete(oldest);
    }
    return table;
  }

  secretAt(deckIndex: number): SecretEntry {
    return this.secrets[deckIndex];
  }

  wordAt(index: number): string {
    if (!Number.isInteger(index) || index < 0 || index >= this.count)
      throw new Error(`wordAt index out of range: ${index}`);
    return this.words[index];
  }

  hasSecretIndex(secretIndex: number): boolean {
    return this.secretByIndex.has(secretIndex);
  }

  rawScore(secretIndex: number, guessIndex: number): number {
    if (guessIndex === secretIndex) return 1;
    const { dim, vectors, scales } = this;
    const guessOffset = guessIndex * dim;
    const secretOffset = secretIndex * dim;
    let dot = 0;
    for (let k = 0; k < dim; k++)
      dot += vectors[guessOffset + k] * vectors[secretOffset + k];
    return dot * scales[guessIndex] * scales[secretIndex];
  }

  rankCacheStats(): {
    entries: number;
    maxEntries: number;
    hits: number;
    misses: number;
    bytesPerRanking: number;
    computeMs: number;
    lastComputeMs: number;
  } {
    return {
      entries: this.rankCache.size,
      maxEntries: this.rankCacheSize,
      hits: this.rankCacheHits,
      misses: this.rankCacheMisses,
      bytesPerRanking: this.count * 4,
      computeMs: this.rankComputeMs,
      lastComputeMs: this.lastRankComputeMs,
    };
  }

  clearRankCache(): void {
    this.rankCache.clear();
    this.rankCacheHits = 0;
    this.rankCacheMisses = 0;
    this.rankComputeMs = 0;
    this.lastRankComputeMs = 0;
  }

  private computeRanking(secretIndex: number): RankTable {
    const { count, dim, vectors, scales } = this;
    const secretOffset = secretIndex * dim;
    const secretScale = scales[secretIndex];
    // For a fixed secret, its positive scale is common to every ordering
    // score, so ordering by dot(q_g, q_secret) * scale_g is identical to
    // ordering by the full dequantised dot product.
    const scores = new Float32Array(count);
    const order: number[] = new Array(count - 1);
    let pos = 0;
    let sum = 0;
    let sumSquares = 0;
    for (let i = 0; i < count; i++) {
      if (i === secretIndex) continue;
      const offset = i * dim;
      let dot = 0;
      for (let k = 0; k < dim; k++) dot += vectors[offset + k] * vectors[secretOffset + k];
      scores[i] = dot * scales[i];
      const raw = scores[i] * secretScale;
      sum += raw;
      sumSquares += raw * raw;
      order[pos++] = i;
    }
    const n = count - 1;
    const mean = n > 0 ? sum / n : 0;
    const variance = n > 0 ? Math.max(0, sumSquares / n - mean * mean) : 0;
    let std = Math.sqrt(variance);
    if (std <= 1e-8) std = 1e-8;
    order.sort((a, b) => scores[b] - scores[a] || a - b);
    const ranks = new Uint32Array(count);
    ranks[secretIndex] = 1;
    for (let k = 0; k < order.length; k++) ranks[order[k]] = k + 2;

    const scoreAt = (guessIndex: number): number => {
      if (guessIndex === secretIndex) return 1;
      const offset = guessIndex * dim;
      let dot = 0;
      for (let k = 0; k < dim; k++)
        dot += vectors[offset + k] * vectors[secretOffset + k];
      return dot * scales[guessIndex] * secretScale;
    };

    return {
      totalWords: count,
      ranks,
      mean,
      std,
      secretIndex,
      scoreAt,
      rankOf: (guessIndex: number): number => {
        if (
          !Number.isInteger(guessIndex) ||
          guessIndex < 0 ||
          guessIndex >= count
        )
          throw new Error(`rankOf index out of range: ${guessIndex}`);
        return ranks[guessIndex];
      },
      proximityFor: (guessIndex: number, rank: number): number => {
        if (rank <= 1) return 100;
        return calibratedProximity(rank, count, scoreAt(guessIndex), mean, std);
      },
    };
  }
}

const defaultDataDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../data/qarrabet",
);

let singleton: QarrabetLexicon | null = null;
let loadCount = 0;
let lastLoadMs = 0;

/** Load once per server process, lazily on the first Qarrabet match. */
export function getQarrabetLexicon(): QarrabetLexicon {
  if (!singleton) {
    const started = performance.now();
    singleton = new QarrabetLexicon(defaultDataDir);
    lastLoadMs = performance.now() - started;
    loadCount += 1;
  }
  return singleton;
}

export function qarrabetLexiconStats(): {
  loaded: boolean;
  loadCount: number;
  loadMs: number;
  rankCache: ReturnType<QarrabetLexicon["rankCacheStats"]> | null;
} {
  return {
    loaded: !!singleton,
    loadCount,
    loadMs: lastLoadMs,
    rankCache: singleton ? singleton.rankCacheStats() : null,
  };
}

export function __resetQarrabetLexiconForTests(): void {
  singleton = null;
  loadCount = 0;
  lastLoadMs = 0;
}

export type { Mode };
