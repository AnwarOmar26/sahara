#!/usr/bin/env python3
"""Evaluate proximity calibration curves on dev and held-out sets.

Calibration must be chosen using dev (editorial dev + association-50) only.
Held-out (editorial heldout + human-70) is reported for confirmation, not tuning.
Exact/rank #1 is always 100%; rank and top-percent remain authoritative.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any, Callable

import numpy as np

from evaluate_embeddings import load_npz, load_pairs, spearman, pearson, r4, mean

ROOT = Path(__file__).resolve().parents[3]
DATA = ROOT / "research" / "qarrabet-v2" / "data"


def round_half_up(x: np.ndarray) -> np.ndarray:
    return np.floor(x + 0.5)


def q_from_rank(rank: np.ndarray, n: int) -> np.ndarray:
    return np.clip((rank.astype(np.float64) - 2.0) / max(1, n - 2), 0.0, 1.0)


def z_old_from_raw(raw: np.ndarray, mu: np.ndarray, sigma: np.ndarray, center: float = 2.4, scale: float = 0.9) -> np.ndarray:
    z = (raw - mu) / np.maximum(sigma, 1e-8)
    value = 100.0 / (1.0 + np.exp(-(z - center) / scale))
    return np.clip(value, 0.0, 99.0)


def make_calibrations() -> dict[str, Callable[..., np.ndarray]]:
    def rank_pow(exp: float):
        def fn(rank: np.ndarray, raw: np.ndarray, mu: np.ndarray, sigma: np.ndarray, n: int) -> np.ndarray:
            v = 99.0 * np.power(1.0 - q_from_rank(rank, n), exp)
            return np.where(rank <= 1, 100.0, np.clip(round_half_up(np.clip(v, 0, 99)), 0, 99))
        return fn

    def z(center: float, scale: float):
        def fn(rank: np.ndarray, raw: np.ndarray, mu: np.ndarray, sigma: np.ndarray, n: int) -> np.ndarray:
            v = z_old_from_raw(raw, mu, sigma, center, scale)
            return np.where(rank <= 1, 100.0, np.clip(round_half_up(v), 0, 99))
        return fn

    def hybrid_min(exp: float = 6.0, center: float = 2.4, scale: float = 0.9):
        def fn(rank: np.ndarray, raw: np.ndarray, mu: np.ndarray, sigma: np.ndarray, n: int) -> np.ndarray:
            r = 99.0 * np.power(1.0 - q_from_rank(rank, n), exp)
            zold = z_old_from_raw(raw, mu, sigma, center, scale)
            v = np.minimum(r, zold)
            return np.where(rank <= 1, 100.0, np.clip(round_half_up(np.clip(v, 0, 99)), 0, 99))
        return fn

    def hybrid_geo(exp: float = 6.0, center: float = 2.4, scale: float = 0.9):
        def fn(rank: np.ndarray, raw: np.ndarray, mu: np.ndarray, sigma: np.ndarray, n: int) -> np.ndarray:
            r = 99.0 * np.power(1.0 - q_from_rank(rank, n), exp)
            zold = z_old_from_raw(raw, mu, sigma, center, scale)
            v = np.sqrt(np.maximum(0.0, r * zold))
            return np.where(rank <= 1, 100.0, np.clip(round_half_up(np.clip(v, 0, 99)), 0, 99))
        return fn

    def hybrid_min_rank8(rank: np.ndarray, raw: np.ndarray, mu: np.ndarray, sigma: np.ndarray, n: int) -> np.ndarray:
        r = 99.0 * np.power(1.0 - q_from_rank(rank, n), 8.0)
        zold = z_old_from_raw(raw, mu, sigma)
        v = np.minimum(r, zold)
        return np.where(rank <= 1, 100.0, np.clip(round_half_up(np.clip(v, 0, 99)), 0, 99))

    def hybrid_min_z3(rank: np.ndarray, raw: np.ndarray, mu: np.ndarray, sigma: np.ndarray, n: int) -> np.ndarray:
        r = 99.0 * np.power(1.0 - q_from_rank(rank, n), 6.0)
        zold = z_old_from_raw(raw, mu, sigma, 3.0, 0.9)
        v = np.minimum(r, zold)
        return np.where(rank <= 1, 100.0, np.clip(round_half_up(np.clip(v, 0, 99)), 0, 99))

    return {
        "rank6_current": rank_pow(6.0),
        "rank10": rank_pow(10.0),
        "rank8": rank_pow(8.0),
        "rank4": rank_pow(4.0),
        "linear_percentile": rank_pow(1.0),
        "z_old": z(2.4, 0.9),
        "z_soft_2.8_0.9": z(2.8, 0.9),
        "hybrid_min": hybrid_min(6.0, 2.4, 0.9),
        "hybrid_geo": hybrid_geo(6.0, 2.4, 0.9),
        "hybrid_min_rank8": hybrid_min_rank8,
        "hybrid_min_z3": hybrid_min_z3,
    }


class CalibrationContext:
    def __init__(self, vectors: dict[str, np.ndarray], vocab: list[str]):
        self.vectors = vectors
        self.vocab = [w for w in vocab if w in vectors]
        self.matrix = np.stack([vectors[w] for w in self.vocab]).astype(np.float32) if self.vocab else np.zeros((0, 0), np.float32)
        self.lookup = {w: i for i, w in enumerate(self.vocab)}
        self.n = len(self.vocab)
        self.cache: dict[str, dict[str, Any]] = {}

    def base_for(self, word: str) -> dict[str, Any] | None:
        if word in self.cache:
            return self.cache[word]
        vec = self.vectors.get(word)
        if vec is None or self.matrix.size == 0:
            return None
        scores = self.matrix @ vec
        own = self.lookup.get(word)
        if own is not None:
            scores = scores.copy()
            scores[own] = -np.inf
        mask = np.isfinite(scores)
        valid = scores[mask]
        mu = float(valid.mean())
        sigma = float(valid.std())
        order = np.argsort(-scores)
        # rank lookup for vocabulary words; OOV target rank by score comparison.
        rank_by_idx = np.empty(self.n, dtype=np.int64)
        rank_by_idx[order] = np.arange(1, self.n + 1)
        # If secret not in vocab and self word absent, valid includes all; if secret in vocab removed, valid length n-1
        base = {"vec": vec, "scores": scores, "mu": mu, "sigma": sigma, "rank_by_idx": rank_by_idx, "secret_index": own}
        self.cache[word] = base
        return base

    def pair_raw_rank(self, word1: str, word2: str) -> tuple[float, float, dict[str, Any]] | None:
        base = self.base_for(word1)
        if base is None:
            return None
        v2 = self.vectors.get(word2)
        if v2 is None:
            return None
        raw = float(np.dot(base["vec"], v2))
        idx = self.lookup.get(word2)
        if idx is not None:
            rank = float(base["rank_by_idx"][idx])
        else:
            # OOV target: 1 + number of vocab scores strictly greater (shared-rank style).
            rank = float(1 + int(np.sum(base["scores"] > raw)))
        return raw, rank, base


def calibration_metrics(rows: list[dict[str, Any]], name: str, ctx: CalibrationContext, fn: Callable[..., np.ndarray]) -> dict[str, Any]:
    if not rows:
        return {"n": 0}
    raw = np.asarray([r["raw"] for r in rows], dtype=np.float64)
    rank = np.asarray([r["rank"] for r in rows], dtype=np.float64)
    mu = np.asarray([r["mu"] for r in rows], dtype=np.float64)
    sigma = np.asarray([r["sigma"] for r in rows], dtype=np.float64)
    ratings = np.asarray([r["rating"] for r in rows], dtype=np.float64)
    cal = fn(rank, raw, mu, sigma, ctx.n).astype(np.float64)
    high = cal[ratings >= 3.0]
    low = cal[ratings <= 1.0]
    zero = cal[ratings == 0.0]
    weak = cal[(ratings > 0.0) & (ratings <= 1.0)]
    out = {
        "n": len(rows),
        "spearman": r4(spearman(ratings, cal)),
        "pearson": r4(pearson(ratings, cal)),
        "mean": r4(float(cal.mean())),
        "high_positive_mean": r4(float(high.mean())) if len(high) else None,
        "weak_mean": r4(float(weak.mean())) if len(weak) else None,
        "zero_mean": r4(float(zero.mean())) if len(zero) else None,
        "low_mean": r4(float(low.mean())) if len(low) else None,
        "strong_minus_zero": r4(float(high.mean() - zero.mean())) if len(high) and len(zero) else None,
        "high_positive_ge55": r4(float((high >= 55).mean())) if len(high) else None,
        "high_positive_ge75": r4(float((high >= 75).mean())) if len(high) else None,
        "weak_ge55": r4(float((weak >= 55).mean())) if len(weak) else None,
        "zero_ge55": r4(float((zero >= 55).mean())) if len(zero) else None,
        "low_ge55": r4(float((low >= 55).mean())) if len(low) else None,
        "low_ge65": r4(float((low >= 65).mean())) if len(low) else None,
        "zero_ge75": r4(float((zero >= 75).mean())) if len(zero) else None,
    }
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--embeddings", required=True)
    ap.add_argument("--label", required=True)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    vectors, dim = load_npz(Path(args.embeddings))
    vocab = json.loads((DATA / "eval-vocabulary-8000.json").read_text(encoding="utf-8"))["words"]
    ctx = CalibrationContext(vectors, vocab)
    editor = json.loads((DATA / "editorial-gameplay-105.json").read_text(encoding="utf-8"))
    scale = editor["scale"]
    calcs = make_calibrations()

    def editorial_rows(split: str) -> list[dict[str, Any]]:
        rows = []
        for i, entry in enumerate(editor["entries"]):
            if split == "dev" and i % 2 != 0:
                continue
            if split == "heldout" and i % 2 != 1:
                continue
            secret = entry["secret"]
            for word, label in entry["relations"]:
                data = ctx.pair_raw_rank(secret, word)
                if data is None:
                    continue
                raw, rank, base = data
                rows.append({
                    "secret": secret, "word": word, "label": label,
                    "rating": float(scale[label]), "raw": raw, "rank": rank,
                    "mu": base["mu"], "sigma": base["sigma"],
                })
        return rows

    def pair_rows(pairs: list[dict[str, Any]]) -> list[dict[str, Any]]:
        rows = []
        for p in pairs:
            data = ctx.pair_raw_rank(p["word1"], p["word2"])
            if data is None:
                continue
            raw, rank, base = data
            rows.append({
                "word1": p["word1"], "word2": p["word2"], "rating": p["rating"],
                "raw": raw, "rank": rank, "mu": base["mu"], "sigma": base["sigma"],
            })
        return rows

    assoc_rows = pair_rows(load_pairs("qarrabet-association-50.json"))
    human_rows = pair_rows(load_pairs("arabic-word-similarity-70.json"))
    datasets = {
        "editorial-dev": editorial_rows("dev"),
        "editorial-heldout": editorial_rows("heldout"),
        "assoc-50-dev": assoc_rows,
        "human-70-heldout": human_rows,
    }
    report: dict[str, Any] = {
        "label": args.label,
        "dim": dim,
        "vocab_embedded_for_calibration": ctx.n,
        "note": "Calibration selection uses dev sets only. Held-out sets are not for tuning. All mappings are monotonic in raw similarity/rank; exact rank #1 stays 100%.",
        "datasets": {name: {"rows": len(rows)} for name, rows in datasets.items()},
        "calibrations": {},
    }
    for name, fn in calcs.items():
        per = {}
        for ds_name, rows in datasets.items():
            per[ds_name] = calibration_metrics(rows, name, ctx, fn)
        report["calibrations"][name] = per

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    compact = {
        name: {
            "dev_pos": per["editorial-dev"].get("high_positive_mean"),
            "dev_weak55": per["editorial-dev"].get("weak_ge55"),
            "dev_zero55": per["editorial-dev"].get("zero_ge55"),
            "dev_weak_mean": per["editorial-dev"].get("weak_mean"),
            "held_pos": per["editorial-heldout"].get("high_positive_mean"),
            "held_weak55": per["editorial-heldout"].get("weak_ge55"),
            "held_zero55": per["editorial-heldout"].get("zero_ge55"),
            "assoc_spearman": per["assoc-50-dev"].get("spearman"),
            "human_spearman": per["human-70-heldout"].get("spearman"),
        }
        for name, per in report["calibrations"].items()
    }
    print(json.dumps({"label": args.label, "calibrations": compact}, ensure_ascii=False))


if __name__ == "__main__":
    main()
