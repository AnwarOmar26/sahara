#!/usr/bin/env python3
"""Stage D compact hybrid evaluation: reduced/INT8 transformer + INT8 FastText.

Uses the hybrid weight selected on dev by evaluate_hybrid.py (default 0.5) and
reports quality/storage for native/MRL-truncated and INT8 variants.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from evaluate_embeddings import DATA, load_npz, load_pairs, evaluate_pairs, evaluate_editorial, r4  # type: ignore
from evaluate_quantization import quantize_int8  # type: ignore


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--transformer", required=True)
    ap.add_argument("--baseline", required=True)
    ap.add_argument("--label", required=True)
    ap.add_argument("--weight", type=float, default=0.5)
    ap.add_argument("--dims", default="128,256,384,native")
    ap.add_argument("--vocab-file", default="eval-vocabulary-8000.json")
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    tvec, native = load_npz(Path(args.transformer))
    bvec, bdim = load_npz(Path(args.baseline))
    vocab = json.loads((DATA / args.vocab_file).read_text(encoding="utf-8"))["words"]
    assoc = load_pairs("qarrabet-association-50.json")
    human = load_pairs("arabic-word-similarity-70.json")
    cov = {
        "assoc": {int(p["id"]) for p in assoc if p["word1"] in bvec and p["word2"] in bvec},
        "human": {int(p["id"]) for p in human if p["word1"] in bvec and p["word2"] in bvec},
    }
    dims = sorted({native if x.strip() == "native" else int(x) for x in args.dims.split(",") if 0 < (native if x.strip() == "native" else int(x)) <= native})
    w = args.weight
    rows = []
    for dim in dims:
        def reduce(vectors: dict[str, np.ndarray]) -> dict[str, np.ndarray]:
            if dim == native:
                return vectors
            out = {}
            for k, v in vectors.items():
                x = np.asarray(v[:dim], dtype=np.float32)
                n = float(np.linalg.norm(x))
                out[k] = (x / n).astype(np.float32) if n > 0 else x
            return out
        reduced_f32 = reduce(tvec)
        reduced_q = quantize_int8(reduced_f32)
        for precision, tv in [("float32", reduced_f32), ("int8_per_row_scale", reduced_q)]:
            keys = set(tv) & set(bvec)
            sw, sb = float(np.sqrt(w)), float(np.sqrt(1.0 - w))
            combined = {k: np.concatenate([tv[k] * sw, bvec[k] * sb]).astype(np.float32) for k in keys}
            assoc_eval = evaluate_pairs(assoc, combined, cov["assoc"])
            human_eval = evaluate_pairs(human, combined, cov["human"])
            ed = evaluate_editorial(combined, vocab)
            dev, held = ed["dev"], ed["heldout"]
            rows.append({
                "dim": dim,
                "precision": precision,
                "hybrid_weight_transformer": w,
                "bytes_per_word_if_both_stored_int8": (dim + 4) + (bdim + 4) if precision == "int8_per_row_scale" else None,
                "assoc50_spearman_cov": assoc_eval.get("spearman"),
                "assoc50_pearson_cov": assoc_eval.get("pearson"),
                "human70_spearman_cov": human_eval.get("spearman"),
                "human70_pearson_cov": human_eval.get("pearson"),
                "editorial_dev_spearman": dev.get("spearman"),
                "editorial_dev_curated_ndcg4": dev.get("curated_ndcg_at_4"),
                "editorial_dev_curated_mrr": dev.get("curated_mrr_positive"),
                "editorial_dev_vocab_recall10": dev.get("vocab_recall_at_10"),
                "editorial_dev_unrelated_top50_rate": dev.get("vocab_unrelated_top50_rate"),
                "editorial_heldout_spearman": held.get("spearman"),
                "editorial_heldout_curated_ndcg4": held.get("curated_ndcg_at_4"),
                "editorial_heldout_curated_mrr": held.get("curated_mrr_positive"),
                "editorial_heldout_vocab_recall10": held.get("vocab_recall_at_10"),
                "editorial_heldout_unrelated_top50_rate": held.get("vocab_unrelated_top50_rate"),
            })
    report = {
        "label": args.label,
        "transformer": args.transformer,
        "baseline": args.baseline,
        "hybrid_weight_transformer": w,
        "note": "Hybrid cosine = w*transformer + (1-w)*FastText on L2-normalized vectors; FastText baseline is already INT8. MRL prefix truncation follows the transformer's Matryoshka training; INT8 is symmetric per-vector with float32 scale.",
        "rows": rows,
    }
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    for r in rows:
        print(r["dim"], r["precision"], "assoc", r["assoc50_spearman_cov"], "human", r["human70_spearman_cov"], "dev_ndcg", r["editorial_dev_curated_ndcg4"], "dev_recall10", r["editorial_dev_vocab_recall10"], "held_ndcg", r["editorial_heldout_curated_ndcg4"], "bytes", r["bytes_per_word_if_both_stored_int8"])


if __name__ == "__main__":
    main()
