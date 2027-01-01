#!/usr/bin/env python3
"""Reusable Qarrabet V2 semantic evaluation pipeline.

Usage:
  python evaluate_embeddings.py --embeddings PATH.npz --label NAME --out results/NAME.json

Input NPZ must contain: texts (unicode array), vectors (float32 [n,d]).
Evaluates labelled pair sets, editorial retrieval/curated ranking, category and
ambiguous slices, and representative nearest-neighbour examples. Held-out human
70 and editorial heldout are reported separately and must not be used for tuning.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import re
import unicodedata
from pathlib import Path
from typing import Any

import numpy as np

ROOT = Path(__file__).resolve().parents[3]
DATA = ROOT / "research" / "qarrabet-v2" / "data"
RESULTS = ROOT / "research" / "qarrabet-v2" / "results"
DEFAULT_WORK = Path(os.environ.get("QARRABET_V2_WORK", ROOT / "output" / "qarrabet-v2"))
DEFAULT_BASELINE = DEFAULT_WORK / "embeddings" / "fasttext_cc_int8.npz"

EXAMPLE_SECRETS = [
    "كتاب", "طبيب", "بحر", "مدرسة", "كرة", "سيارة", "شمس", "قمر",
    "قلب", "عين", "سوق", "بيت", "مطر", "حب", "حاسوب", "مكتبة",
]


def rankdata(values: np.ndarray) -> np.ndarray:
    order = np.argsort(values, kind="mergesort")
    ranks = np.empty(len(values), dtype=np.float64)
    sorted_vals = values[order]
    i = 0
    while i < len(values):
        j = i + 1
        while j < len(values) and sorted_vals[j] == sorted_vals[i]:
            j += 1
        avg = (i + j - 1) / 2.0 + 1.0
        ranks[order[i:j]] = avg
        i = j
    return ranks


def pearson(x: list[float] | np.ndarray, y: list[float] | np.ndarray) -> float | None:
    x = np.asarray(x, dtype=np.float64)
    y = np.asarray(y, dtype=np.float64)
    if len(x) < 3 or np.std(x) == 0 or np.std(y) == 0:
        return None
    return float(np.corrcoef(x, y)[0, 1])


def spearman(x: list[float] | np.ndarray, y: list[float] | np.ndarray) -> float | None:
    x = np.asarray(x, dtype=np.float64)
    y = np.asarray(y, dtype=np.float64)
    if len(x) < 3:
        return None
    return pearson(rankdata(x), rankdata(y))


def r4(value: float | None) -> float | None:
    return None if value is None else round(float(value), 4)


def mean(values: list[float]) -> float | None:
    return sum(values) / len(values) if values else None


def auc(pos: list[float], neg: list[float]) -> float | None:
    if not pos or not neg:
        return None
    wins = 0.0
    for p in pos:
        for n in neg:
            wins += 1.0 if p > n else 0.5 if p == n else 0.0
    return wins / (len(pos) * len(neg))


def ndcg_at_k(relevances: list[float], k: int) -> float:
    dcg = 0.0
    for i, rel in enumerate(relevances[:k]):
        dcg += (2**rel - 1) / math.log2(i + 2)
    ideal = sorted(relevances, reverse=True)[:k]
    idcg = sum((2**rel - 1) / math.log2(i + 2) for i, rel in enumerate(ideal))
    return dcg / idcg if idcg > 0 else 0.0


def load_npz(path: Path) -> tuple[dict[str, np.ndarray], int]:
    with np.load(path, allow_pickle=True) as z:
        texts = [str(x) for x in z["texts"]]
        vectors = np.asarray(z["vectors"], dtype=np.float32)
        dim = int(vectors.shape[1]) if vectors.ndim == 2 else 0
    norms = np.linalg.norm(vectors, axis=1, keepdims=True) if len(vectors) else np.ones((0, 1), np.float32)
    norms[norms == 0] = 1.0
    vectors = vectors / norms
    return {text: vectors[i] for i, text in enumerate(texts)}, dim


def softmax_free_rank(sorted_scores: np.ndarray, target_index: int, target_score: float) -> int:
    # Rank = 1 + number of strictly greater scores (ties get shared lower rank).
    return int(np.sum(sorted_scores > target_score) + 1)


def load_pairs(name: str) -> list[dict[str, Any]]:
    data = json.loads((DATA / name).read_text(encoding="utf-8"))
    out = []
    for p in data["pairs"]:
        if "word1" in p and "rating" in p:
            out.append({"id": p["id"], "word1": p["word1"], "word2": p["word2"], "rating": float(p["rating"])})
        else:
            out.append({"id": p["id"], "word1": p["word1_ar"], "word2": p["word2_ar"], "rating": float(p["human_rating"])})
    return out


def evaluate_pairs(pairs: list[dict[str, Any]], vectors: dict[str, np.ndarray], covered_ids: set[int] | None = None) -> dict[str, Any]:
    rows, missing = [], []
    for p in pairs:
        if covered_ids is not None and int(p["id"]) not in covered_ids:
            continue
        v1, v2 = vectors.get(p["word1"]), vectors.get(p["word2"])
        if v1 is None or v2 is None:
            missing.append({"id": p["id"], "word1": p["word1"], "word2": p["word2"]})
            continue
        rows.append({**p, "cosine": float(np.dot(v1, v2))})
    if not rows:
        return {"n_total": len(pairs), "n_covered": 0, "coverage": 0.0}
    ratings = np.asarray([r["rating"] for r in rows], dtype=np.float64)
    cos = np.asarray([r["cosine"] for r in rows], dtype=np.float64)
    strong = cos[ratings >= 3.0]
    zero = cos[ratings == 0.0]
    weak = cos[(ratings > 0.0) & (ratings <= 1.0)]
    out: dict[str, Any] = {
        "n_total": len(pairs),
        "n_covered": len(rows),
        "coverage": round(len(rows) / max(1, len(pairs)), 4),
        "spearman": r4(spearman(ratings, cos)),
        "pearson": r4(pearson(ratings, cos)),
        "mean_cosine": r4(float(cos.mean())),
        "mean_strong_ge3": r4(float(strong.mean())) if len(strong) else None,
        "mean_zero": r4(float(zero.mean())) if len(zero) else None,
        "mean_weak_0_to_1": r4(float(weak.mean())) if len(weak) else None,
        "strong_minus_zero": r4(float(strong.mean() - zero.mean())) if len(strong) and len(zero) else None,
        "strong_minus_weak": r4(float(strong.mean() - weak.mean())) if len(strong) and len(weak) else None,
        "auc_strong_vs_zero": r4(auc(list(strong), list(zero))),
        "auc_strong_vs_weak": r4(auc(list(strong), list(weak))),
    }
    if missing:
        out["missing_count"] = len(missing)
        out["missing_sample"] = missing[:8]
    return out


def evaluate_editorial(vectors: dict[str, np.ndarray], vocab: list[str]) -> dict[str, Any]:
    editor = json.loads((DATA / "editorial-gameplay-105.json").read_text(encoding="utf-8"))
    entries = editor["entries"]
    scale = editor["scale"]
    vocab_vectors = []
    vocab_lookup: dict[str, int] = {}
    for i, w in enumerate(vocab):
        vec = vectors.get(w)
        if vec is None:
            continue
        vocab_lookup[w] = len(vocab_vectors)
        vocab_vectors.append(vec)
    # Need aligned vocab list for lookup; vocab is required to be embedded.
    if len(vocab_vectors) != len(vocab):
        # Fallback: build compact matrix of available vocab words.
        vocab_words = [w for w in vocab if w in vectors]
        vocab_lookup = {w: i for i, w in enumerate(vocab_words)}
    else:
        vocab_words = vocab
    V = np.stack(vocab_vectors).astype(np.float32) if vocab_vectors else np.zeros((0, 0), np.float32)

    result: dict[str, Any] = {"vocab_embedded": len(vocab_words)}

    def split_entries(split: str) -> list[tuple[int, dict[str, Any]]]:
        return [
            (i, e)
            for i, e in enumerate(entries)
            if (split == "dev" and i % 2 == 0)
            or (split == "heldout" and i % 2 == 1)
            or split == "all"
        ]

    def entry_metrics(selected: list[tuple[int, dict[str, Any]]], compute_vocab: bool = True) -> dict[str, Any]:
        rows = []
        curated_p2, curated_ndcg, curated_mrr, curated_strong_rank, curated_unrelated_rank = [], [], [], [], []
        vocab_recall10, vocab_recall50, vocab_recall100 = [], [], []
        vocab_mrr, vocab_weak_top50, vocab_unrelated_top50 = [], [], []
        vocab_unrelated_rank_pct, vocab_weak_rank_pct = [], []
        label_cos: dict[str, list[float]] = {k: [] for k in scale}
        cat_cos: dict[str, dict[str, list[float]]] = {}
        cat_ndcg: dict[str, list[float]] = {}
        for _, entry in selected:
            secret = entry["secret"]
            sv = vectors.get(secret)
            if sv is None:
                continue
            rels = entry["relations"]
            cos_list = []
            for word, label in rels:
                wv = vectors.get(word)
                if wv is None:
                    cos_list.append(None)
                    continue
                c = float(np.dot(sv, wv))
                label_cos[label].append(c)
                cat_cos.setdefault(entry["category"], {}).setdefault(label, []).append(c)
                rows.append({"secret": secret, "word": word, "label": label, "rating": float(scale[label]), "cosine": c})
                cos_list.append((word, label, c))
            valid = [x for x in cos_list if x is not None]
            if len(valid) == len(rels):
                ordered = sorted(valid, key=lambda x: -x[2])
                scores = [scale[label] for _, label, _ in ordered]
                positives = [w for w, label, _ in valid if scale[label] >= 3]
                rank_strong = next((idx + 1 for idx, (_, label, _) in enumerate(ordered) if label in ("strong", "synonym")), None)
                rank_unrelated = next((idx + 1 for idx, (_, label, _) in enumerate(ordered) if label == "unrelated"), None)
                curated_p2.append(sum(1 for _, label, _ in ordered[:2] if scale[label] >= 3) / 2.0)
                curated_ndcg.append(ndcg_at_k(scores, 4))
                rank_first_pos = next((idx + 1 for idx, (_, label, _) in enumerate(ordered) if scale[label] >= 3), None)
                curated_mrr.append(1.0 / rank_first_pos if rank_first_pos else 0.0)
                curated_strong_rank.append(rank_strong or 5)
                curated_unrelated_rank.append(rank_unrelated or 5)
                cat_ndcg.setdefault(entry["category"], []).append(curated_ndcg[-1])
            if compute_vocab and V.size:
                scores_vocab = V @ sv
                if secret in vocab_lookup:
                    scores_vocab[vocab_lookup[secret]] = -np.inf
                ranked_idx = np.argsort(-scores_vocab)
                positive_words = {w for w, label in rels if scale[label] >= 3}
                pos_indices = {vocab_lookup[w] for w in positive_words if w in vocab_lookup}
                pos_ranks = []
                for idx in pos_indices:
                    pos_ranks.append(int(np.where(ranked_idx == idx)[0][0]) + 1)
                if pos_ranks:
                    vocab_recall10.append(len([r for r in pos_ranks if r <= 10]) / len(pos_indices))
                    vocab_recall50.append(len([r for r in pos_ranks if r <= 50]) / len(pos_indices))
                    vocab_recall100.append(len([r for r in pos_ranks if r <= 100]) / len(pos_indices))
                    vocab_mrr.append(1.0 / min(pos_ranks))
                for word, label in rels:
                    idx = vocab_lookup.get(word)
                    if idx is None:
                        continue
                    rank = int(np.where(ranked_idx == idx)[0][0]) + 1
                    pct = rank / len(vocab_words)
                    if label == "unrelated":
                        vocab_unrelated_top50.append(1.0 if rank <= 50 else 0.0)
                        vocab_unrelated_rank_pct.append(pct)
                    if label == "weak":
                        vocab_weak_top50.append(1.0 if rank <= 50 else 0.0)
                        vocab_weak_rank_pct.append(pct)
        ratings = np.asarray([r["rating"] for r in rows], dtype=np.float64)
        cos = np.asarray([r["cosine"] for r in rows], dtype=np.float64)
        strong_cos = label_cos.get("synonym", []) + label_cos.get("strong", [])
        neg_cos = label_cos.get("weak", []) + label_cos.get("unrelated", [])
        return {
            "secrets": len(selected),
            "pairs": len(rows),
            "spearman": r4(spearman(ratings, cos)),
            "pearson": r4(pearson(ratings, cos)),
            "label_mean_cosine": {k: r4(mean(v)) for k, v in label_cos.items()},
            "high_positive_mean": r4(mean(strong_cos)),
            "conceptual_mean": r4(mean(label_cos.get("conceptual", []))),
            "weak_mean": r4(mean(label_cos.get("weak", []))),
            "unrelated_mean": r4(mean(label_cos.get("unrelated", []))),
            "high_positive_minus_unrelated": r4((mean(strong_cos) or 0) - (mean(label_cos.get("unrelated", [])) or 0)) if strong_cos and label_cos.get("unrelated") else None,
            "auc_high_vs_weak": r4(auc(strong_cos, label_cos.get("weak", []))),
            "auc_high_vs_unrelated": r4(auc(strong_cos, label_cos.get("unrelated", []))),
            "curated_precision_at_2": r4(mean(curated_p2)),
            "curated_ndcg_at_4": r4(mean(curated_ndcg)),
            "curated_mrr_positive": r4(mean(curated_mrr)),
            "curated_mean_strong_rank": r4(mean(curated_strong_rank)),
            "curated_mean_unrelated_rank": r4(mean(curated_unrelated_rank)),
            "vocab_recall_at_10": r4(mean(vocab_recall10)),
            "vocab_recall_at_50": r4(mean(vocab_recall50)),
            "vocab_recall_at_100": r4(mean(vocab_recall100)),
            "vocab_mrr_positive": r4(mean(vocab_mrr)),
            "vocab_weak_top50_rate": r4(mean(vocab_weak_top50)),
            "vocab_unrelated_top50_rate": r4(mean(vocab_unrelated_top50)),
            "vocab_weak_mean_rank_pct": r4(mean(vocab_weak_rank_pct)),
            "vocab_unrelated_mean_rank_pct": r4(mean(vocab_unrelated_rank_pct)),
            "category_mean_curated_ndcg": {k: r4(mean(v)) for k, v in sorted(cat_ndcg.items())},
            "category_cosine": {
                k: {label: r4(mean(vals)) for label, vals in sorted(d.items())}
                for k, d in sorted(cat_cos.items())
            },
        }

    result["dev"] = entry_metrics(split_entries("dev"))
    result["heldout"] = entry_metrics(split_entries("heldout"))
    result["all"] = entry_metrics(split_entries("all"))
    ambiguous = [(i, e) for i, e in enumerate(entries) if e.get("ambiguous")]
    non_ambiguous = [(i, e) for i, e in enumerate(entries) if not e.get("ambiguous")]
    result["ambiguous"] = entry_metrics(ambiguous, compute_vocab=False)
    result["non_ambiguous"] = entry_metrics(non_ambiguous, compute_vocab=False)

    # Representative nearest neighbours + curated unrelated/weak ranks.
    neighbours = {}
    weak_unrelated_examples = []
    if V.size:
        for secret in EXAMPLE_SECRETS:
            sv = vectors.get(secret)
            if sv is None:
                continue
            scores = V @ sv
            if secret in vocab_lookup:
                scores[vocab_lookup[secret]] = -np.inf
            top_idx = np.argsort(-scores)[:10]
            neighbours[secret] = [
                {"word": vocab_words[int(idx)], "cosine": round(float(scores[int(idx)]), 4)}
                for idx in top_idx
                if np.isfinite(scores[int(idx)])
            ]
        # Misleading examples: editorial weak/unrelated words in the top 100 of vocab.
        for entry in entries:
            secret = entry["secret"]
            sv = vectors.get(secret)
            if sv is None or secret not in vocab_lookup:
                continue
            scores = V @ sv
            scores[vocab_lookup[secret]] = -np.inf
            ranked_idx = np.argsort(-scores)
            rank_map = {int(idx): pos + 1 for pos, idx in enumerate(ranked_idx[:200])}
            for word, label in entry["relations"]:
                if label in ("weak", "unrelated") and word in vocab_lookup:
                    rank = rank_map.get(vocab_lookup[word])
                    if rank is not None and rank <= 100:
                        weak_unrelated_examples.append({
                            "secret": secret, "word": word, "label": label,
                            "rank_in_vocab": rank,
                            "cosine": round(float(np.dot(sv, vectors[word])), 4),
                        })
    weak_unrelated_examples.sort(key=lambda x: x["rank_in_vocab"])
    result["nearest_neighbours"] = neighbours
    result["weak_unrelated_in_top100"] = weak_unrelated_examples[:30]
    # Separate dev/heldout curated and vocab metrics are enough; all above.
    return result


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--embeddings", required=True)
    ap.add_argument("--label", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--baseline-embeddings", default=str(DEFAULT_BASELINE))
    ap.add_argument("--vocab-file", default="eval-vocabulary-8000.json")
    args = ap.parse_args()

    vectors, dim = load_npz(Path(args.embeddings))
    vocab = json.loads((DATA / args.vocab_file).read_text(encoding="utf-8"))["words"]
    human = load_pairs("arabic-word-similarity-70.json")
    assoc = load_pairs("qarrabet-association-50.json")
    baseline_cov: dict[str, set[int]] = {}
    bpath = Path(args.baseline_embeddings)
    if bpath.exists():
        bvec, _ = load_npz(bpath)
        for name, pairs in [("human-70", human), ("assoc-50", assoc)]:
            baseline_cov[name] = {
                int(p["id"]) for p in pairs if p["word1"] in bvec and p["word2"] in bvec
            }
    else:
        baseline_cov = {"human-70": set(), "assoc-50": set()}

    report: dict[str, Any] = {
        "label": args.label,
        "embeddings": str(Path(args.embeddings).resolve()),
        "dim": dim,
        "texts_embedded": len(vectors),
        "vocab_embedded": sum(1 for w in vocab if w in vectors),
        "pairs": {
            "assoc-50-dev": {
                "all_available": evaluate_pairs(assoc, vectors),
                "baseline_covered": evaluate_pairs(assoc, vectors, baseline_cov["assoc-50"]),
            },
            "human-70-heldout": {
                "all_available": evaluate_pairs(human, vectors),
                "baseline_covered": evaluate_pairs(human, vectors, baseline_cov["human-70"]),
            },
        },
        "editorial": evaluate_editorial(vectors, vocab),
    }
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    ed = report["editorial"]
    print(json.dumps({
        "label": args.label, "dim": dim, "vocab_embedded": report["vocab_embedded"],
        "assoc_covered": report["pairs"]["assoc-50-dev"]["baseline_covered"].get("spearman"),
        "human_covered": report["pairs"]["human-70-heldout"]["baseline_covered"].get("spearman"),
        "editorial_dev_ndcg": ed["dev"].get("curated_ndcg_at_4"),
        "editorial_heldout_ndcg": ed["heldout"].get("curated_ndcg_at_4"),
        "editorial_dev_spearman": ed["dev"].get("spearman"),
        "editorial_heldout_spearman": ed["heldout"].get("spearman"),
        "vocab_recall10_dev": ed["dev"].get("vocab_recall_at_10"),
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
