#!/usr/bin/env python3
"""Stage D: dimension reduction and INT8 quantization for finalists only.

mrl:       supported Matryoshka prefix truncation + L2 renormalization.
pca:       unsupervised PCA fit on shared vocabulary for non-MRL finalists.
truncate:  naive prefix truncation diagnostic only (not recommended as MRL).

INT8 uses symmetric per-vector quantization with one float32 scale (q = round(v/s),
clip -127..127, dequant = q*s, then evaluate L2-normalized dequantized vectors).
Quality metrics are reported on editorial dev/heldout + association/human sets.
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
    DEFAULT_BASELINE,
    load_npz,
    load_pairs,
    evaluate_pairs,
    evaluate_editorial,
    r4,
    mean,
)


def quantize_int8(vectors: dict[str, np.ndarray]) -> dict[str, np.ndarray]:
    out = {}
    for key, vec in vectors.items():
        v = np.asarray(vec, dtype=np.float32)
        scale = float(np.max(np.abs(v)) / 127.0) if v.size else 0.0
        if scale <= 0:
            out[key] = v
            continue
        q = np.clip(np.rint(v / scale), -127, 127).astype(np.int8)
        deq = q.astype(np.float32) * np.float32(scale)
        norm = float(np.linalg.norm(deq))
        out[key] = (deq / norm).astype(np.float32) if norm > 0 else deq.astype(np.float32)
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--embeddings", required=True)
    ap.add_argument("--label", required=True)
    ap.add_argument("--mode", choices=["mrl", "pca", "truncate"], required=True)
    ap.add_argument("--dims", default="128,256,384,native")
    ap.add_argument("--vocab-file", default="eval-vocabulary-8000.json")
    ap.add_argument("--baseline-embeddings", default=str(DEFAULT_BASELINE))
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    vectors, native = load_npz(Path(args.embeddings))
    vocab = json.loads((DATA / args.vocab_file).read_text(encoding="utf-8"))["words"]
    human = load_pairs("arabic-word-similarity-70.json")
    assoc = load_pairs("qarrabet-association-50.json")
    bpath = Path(args.baseline_embeddings)
    bvec, _ = load_npz(bpath) if bpath.exists() else ({}, 0)
    baseline_cov = {
        "human-70": {int(p["id"]) for p in human if p["word1"] in bvec and p["word2"] in bvec},
        "assoc-50": {int(p["id"]) for p in assoc if p["word1"] in bvec and p["word2"] in bvec},
    }
    requested = [native if x.strip() == "native" else int(x) for x in args.dims.split(",")]
    requested = sorted({d for d in requested if 0 < d <= native})

    pca_components: np.ndarray | None = None
    pca_mean: np.ndarray | None = None
    if args.mode == "pca":
        mat = np.stack([vectors[w] for w in vocab if w in vectors]).astype(np.float64)
        pca_mean = mat.mean(axis=0)
        # SVD on centered vocabulary matrix; components rows are principal axes.
        _, _, vt = np.linalg.svd(mat - pca_mean, full_matrices=False)
        pca_components = vt.astype(np.float32)

    def reduced(dim: int) -> dict[str, np.ndarray]:
        if dim == native:
            return vectors
        if args.mode in ("mrl", "truncate"):
            out = {}
            for k, v in vectors.items():
                x = np.asarray(v[:dim], dtype=np.float32)
                norm = float(np.linalg.norm(x))
                out[k] = (x / norm).astype(np.float32) if norm > 0 else x
            return out
        # PCA projection (mean + first dim components).
        if pca_components is None or pca_mean is None:
            raise RuntimeError("PCA not initialized")
        comp = pca_components[:dim]
        out = {}
        for k, v in vectors.items():
            x = (np.asarray(v, np.float32) - pca_mean) @ comp.T
            norm = float(np.linalg.norm(x))
            out[k] = (x / norm).astype(np.float32) if norm > 0 else x.astype(np.float32)
        return out

    def metrics_for(model_vec: dict[str, np.ndarray]) -> dict:
        assoc_eval = evaluate_pairs(assoc, model_vec, baseline_cov["assoc-50"])
        human_eval = evaluate_pairs(human, model_vec, baseline_cov["human-70"])
        ed = evaluate_editorial(model_vec, vocab)
        return {
            "assoc50_spearman": assoc_eval.get("spearman"),
            "assoc50_pearson": assoc_eval.get("pearson"),
            "assoc50_strong_minus_zero": assoc_eval.get("strong_minus_zero"),
            "human70_spearman": human_eval.get("spearman"),
            "human70_pearson": human_eval.get("pearson"),
            "editorial_dev_spearman": ed["dev"].get("spearman"),
            "editorial_dev_curated_ndcg4": ed["dev"].get("curated_ndcg_at_4"),
            "editorial_dev_curated_mrr": ed["dev"].get("curated_mrr_positive"),
            "editorial_dev_vocab_recall10": ed["dev"].get("vocab_recall_at_10"),
            "editorial_dev_unrelated_top50_rate": ed["dev"].get("vocab_unrelated_top50_rate"),
            "editorial_heldout_spearman": ed["heldout"].get("spearman"),
            "editorial_heldout_curated_ndcg4": ed["heldout"].get("curated_ndcg_at_4"),
            "editorial_heldout_curated_mrr": ed["heldout"].get("curated_mrr_positive"),
            "editorial_heldout_vocab_recall10": ed["heldout"].get("vocab_recall_at_10"),
            "editorial_heldout_unrelated_top50_rate": ed["heldout"].get("vocab_unrelated_top50_rate"),
        }

    native_metrics = metrics_for(vectors)
    variants = []
    for dim in requested:
        base_vec = reduced(dim)
        f32_metrics = native_metrics if dim == native else metrics_for(base_vec)
        q_vec = quantize_int8(base_vec)
        q_metrics = metrics_for(q_vec)
        variants.append({
            "dim": dim,
            "relative_dim": round(dim / native, 3),
            "float32": {
                "bytes_per_vector": dim * 4,
                "metrics": f32_metrics,
                "delta_vs_native_ndcg4_dev": r4((f32_metrics.get("editorial_dev_curated_ndcg4") or 0) - (native_metrics.get("editorial_dev_curated_ndcg4") or 0)),
                "delta_vs_native_recall10_dev": r4((f32_metrics.get("editorial_dev_vocab_recall10") or 0) - (native_metrics.get("editorial_dev_vocab_recall10") or 0)),
            },
            "int8_per_row_scale": {
                "bytes_per_vector": dim + 4,
                "metrics": q_metrics,
                "delta_vs_float32_ndcg4_dev": r4((q_metrics.get("editorial_dev_curated_ndcg4") or 0) - (f32_metrics.get("editorial_dev_curated_ndcg4") or 0)),
                "delta_vs_float32_recall10_dev": r4((q_metrics.get("editorial_dev_vocab_recall10") or 0) - (f32_metrics.get("editorial_dev_vocab_recall10") or 0)),
                "delta_vs_float32_ndcg4_heldout": r4((q_metrics.get("editorial_heldout_curated_ndcg4") or 0) - (f32_metrics.get("editorial_heldout_curated_ndcg4") or 0)),
            },
        })
    report = {
        "label": args.label,
        "embeddings": args.embeddings,
        "mode": args.mode,
        "native_dim": native,
        "note": "INT8 is symmetric per-vector with one float32 scale; metrics use L2-normalized dequantized vectors. MRL prefix truncation is only valid when the model was trained with MRL; PCA is unsupervised fit on shared vocabulary.",
        "native_float32_metrics": native_metrics,
        "variants": variants,
    }
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps({
        "label": args.label,
        "mode": args.mode,
        "native_dim": native,
        "variants": [
            {
                "dim": v["dim"],
                "f32_ndcg_dev": v["float32"]["metrics"].get("editorial_dev_curated_ndcg4"),
                "int8_ndcg_dev": v["int8_per_row_scale"]["metrics"].get("editorial_dev_curated_ndcg4"),
                "f32_recall10_dev": v["float32"]["metrics"].get("editorial_dev_vocab_recall10"),
                "int8_recall10_dev": v["int8_per_row_scale"]["metrics"].get("editorial_dev_vocab_recall10"),
                "int8_spearman_heldout": v["int8_per_row_scale"]["metrics"].get("editorial_heldout_spearman"),
                "bytes_int8": v["int8_per_row_scale"]["bytes_per_vector"],
            }
            for v in variants
        ],
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
