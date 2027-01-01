#!/usr/bin/env python3
"""Stage C: weight sweep combining a transformer model with FastText baseline.

Hybrid cosine uses L2-normalised vectors: w * transformer + (1-w) * FastText.
Equivalent vector representation concatenates sqrt(w)*u_t and sqrt(1-w)*u_b.
Weight selection uses dev sets only (editorial-dev + association-50-dev);
heldout sets are reported for confirmation and never used to pick the weight.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from evaluate_embeddings import (  # type: ignore
    DATA,
    load_npz,
    load_pairs,
    evaluate_pairs,
    evaluate_editorial,
    r4,
)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--transformer", required=True)
    ap.add_argument("--baseline", required=True)
    ap.add_argument("--label", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--vocab-file", default="eval-vocabulary-8000.json")
    ap.add_argument("--steps", type=int, default=20)
    args = ap.parse_args()

    tvec, _ = load_npz(Path(args.transformer))
    bvec, _ = load_npz(Path(args.baseline))
    keys = sorted(set(tvec) & set(bvec))
    vocab = json.loads((DATA / args.vocab_file).read_text(encoding="utf-8"))["words"]
    human = load_pairs("arabic-word-similarity-70.json")
    assoc = load_pairs("qarrabet-association-50.json")
    baseline_cov = {
        "human-70": {int(p["id"]) for p in human if p["word1"] in bvec and p["word2"] in bvec},
        "assoc-50": {int(p["id"]) for p in assoc if p["word1"] in bvec and p["word2"] in bvec},
    }
    weights = [round(i / args.steps, 4) for i in range(args.steps + 1)]
    grid = []
    best = None
    for w in weights:
        sw, sb = float(np.sqrt(w)), float(np.sqrt(1.0 - w))
        combined = {
            k: np.concatenate([tvec[k] * sw, bvec[k] * sb]).astype(np.float32)
            for k in keys
        }
        assoc_eval = evaluate_pairs(assoc, combined, baseline_cov["assoc-50"])
        human_eval = evaluate_pairs(human, combined, baseline_cov["human-70"])
        editorial = evaluate_editorial(combined, vocab)
        dev = editorial["dev"]
        held = editorial["heldout"]
        score_parts = [
            dev.get("curated_ndcg_at_4") or 0.0,
            dev.get("vocab_recall_at_10") or 0.0,
            assoc_eval.get("spearman") or 0.0,
        ]
        dev_score = sum(score_parts) / len(score_parts)
        row = {
            "weight_transformer": w,
            "dev_score": r4(dev_score),
            "dev": {
                "editorial_spearman": dev.get("spearman"),
                "editorial_curated_ndcg4": dev.get("curated_ndcg_at_4"),
                "editorial_curated_mrr": dev.get("curated_mrr_positive"),
                "editorial_vocab_recall10": dev.get("vocab_recall_at_10"),
                "editorial_vocab_recall50": dev.get("vocab_recall_at_50"),
                "editorial_unrelated_top50_rate": dev.get("vocab_unrelated_top50_rate"),
                "editorial_weak_top50_rate": dev.get("vocab_weak_top50_rate"),
                "assoc_spearman": assoc_eval.get("spearman"),
                "assoc_strong_minus_zero": assoc_eval.get("strong_minus_zero"),
            },
            "heldout": {
                "editorial_spearman": held.get("spearman"),
                "editorial_curated_ndcg4": held.get("curated_ndcg_at_4"),
                "editorial_curated_mrr": held.get("curated_mrr_positive"),
                "editorial_vocab_recall10": held.get("vocab_recall_at_10"),
                "editorial_vocab_recall50": held.get("vocab_recall_at_50"),
                "editorial_unrelated_top50_rate": held.get("vocab_unrelated_top50_rate"),
                "editorial_weak_top50_rate": held.get("vocab_weak_top50_rate"),
                "human_spearman": human_eval.get("spearman"),
                "human_pearson": human_eval.get("pearson"),
                "human_strong_minus_zero": human_eval.get("strong_minus_zero"),
            },
        }
        grid.append(row)
        if best is None or row["dev_score"] > best["dev_score"]:
            best = row
    assert best is not None
    report = {
        "label": args.label,
        "transformer": args.transformer,
        "baseline": args.baseline,
        "vocab_file": args.vocab_file,
        "weights_definition": "hybrid_cos = w*unit_transformer_cos + (1-w)*unit_fasttext_cos; grid 0..1 inclusive",
        "dev_selection_rule": "maximize mean(editorial-dev curated NDCG@4, editorial-dev vocab Recall@10, association-50-dev baseline-covered Spearman); no heldout used for selection",
        "selected_weight_transformer": best["weight_transformer"],
        "selected_dev": best["dev"],
        "selected_heldout": best["heldout"],
        "grid": grid,
    }
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps({
        "label": args.label,
        "selected_weight_transformer": best["weight_transformer"],
        "selected_dev": best["dev"],
        "selected_heldout": best["heldout"],
        "best_grid_rows": sorted(grid, key=lambda r: -(r["dev_score"] or 0))[:5],
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
