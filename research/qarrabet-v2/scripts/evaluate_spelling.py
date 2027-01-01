#!/usr/bin/env python3
"""Diagnostic raw spelling/morphology tokenizer sensitivity.

Compares cosine of canonical secret word vs article/hamza/ta-marbuta/alef-maqsura
variant raw text. Production resolves variants to canonical lexicon words before
embedding/ranking; this diagnostic measures raw input sensitivity only.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from evaluate_embeddings import DATA, load_npz, r4, mean  # type: ignore


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--embeddings", required=True)
    ap.add_argument("--label", required=True)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    vectors, _ = load_npz(Path(args.embeddings))
    data = json.loads((DATA / "spelling-variants.json").read_text(encoding="utf-8"))
    rows, missing = [], []
    for p in data["pairs"]:
        a, b = vectors.get(p["word"]), vectors.get(p["variant"])
        if a is None or b is None:
            missing.append({"word": p["word"], "variant": p["variant"]})
            continue
        rows.append({"word": p["word"], "variant": p["variant"], "rule": p["rule"], "cosine": float(np.dot(a, b))})
    by_rule = {}
    for rule in sorted({r["rule"] for r in rows}):
        vals = [r["cosine"] for r in rows if r["rule"] == rule]
        by_rule[rule] = {"n": len(vals), "mean_cosine": r4(mean(vals)), "min": r4(min(vals))}
    report = {
        "label": args.label,
        "note": "Raw variant sensitivity diagnostic; production resolves variants to canonical keys before embedding, so a transformer pipeline should canonicalize first.",
        "pairs_total": data["count"],
        "covered": len(rows),
        "missing": len(missing),
        "overall_mean_cosine": r4(mean([r["cosine"] for r in rows])),
        "min_cosine": r4(min([r["cosine"] for r in rows])) if rows else None,
        "by_rule": by_rule,
        "examples_lowest": sorted(rows, key=lambda r: r["cosine"])[:5],
        "missing_sample": missing[:5],
    }
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps({k: report[k] for k in ["label", "covered", "missing", "overall_mean_cosine", "min_cosine", "by_rule"]}, ensure_ascii=False))


if __name__ == "__main__":
    main()
