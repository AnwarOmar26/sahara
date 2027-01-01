#!/usr/bin/env python3
"""Collect evaluation JSON files into one machine-readable comparison table."""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
RESULTS = ROOT / "research" / "qarrabet-v2" / "results"


def pick(path: Path) -> dict | None:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return None
    if "pairs" not in data or "editorial" not in data:
        return None
    assoc_cov = data["pairs"]["assoc-50-dev"]["baseline_covered"]
    human_cov = data["pairs"]["human-70-heldout"]["baseline_covered"]
    assoc_all = data["pairs"]["assoc-50-dev"]["all_available"]
    human_all = data["pairs"]["human-70-heldout"]["all_available"]
    ed = data["editorial"]
    return {
        "file": path.name,
        "label": data.get("label"),
        "dim": data.get("dim"),
        "texts_embedded": data.get("texts_embedded"),
        "vocab_embedded": data.get("vocab_embedded"),
        "assoc50_cov": assoc_cov.get("n_covered"),
        "assoc50_spearman_cov": assoc_cov.get("spearman"),
        "assoc50_pearson_cov": assoc_cov.get("pearson"),
        "assoc50_strong_minus_zero_cov": assoc_cov.get("strong_minus_zero"),
        "assoc50_spearman_all": assoc_all.get("spearman"),
        "human70_cov": human_cov.get("n_covered"),
        "human70_spearman_cov": human_cov.get("spearman"),
        "human70_pearson_cov": human_cov.get("pearson"),
        "human70_spearman_all": human_all.get("spearman"),
        "ed_dev_spearman": ed["dev"].get("spearman"),
        "ed_held_spearman": ed["heldout"].get("spearman"),
        "ed_dev_ndcg4": ed["dev"].get("curated_ndcg_at_4"),
        "ed_held_ndcg4": ed["heldout"].get("curated_ndcg_at_4"),
        "ed_dev_mrr": ed["dev"].get("curated_mrr_positive"),
        "ed_held_mrr": ed["heldout"].get("curated_mrr_positive"),
        "ed_dev_recall10": ed["dev"].get("vocab_recall_at_10"),
        "ed_held_recall10": ed["heldout"].get("vocab_recall_at_10"),
        "ed_dev_recall50": ed["dev"].get("vocab_recall_at_50"),
        "ed_held_recall50": ed["heldout"].get("vocab_recall_at_50"),
        "ed_dev_high_mean": ed["dev"].get("high_positive_mean"),
        "ed_dev_unrelated_mean": ed["dev"].get("unrelated_mean"),
        "ed_dev_unrelated_top50": ed["dev"].get("vocab_unrelated_top50_rate"),
        "ed_dev_weak_top50": ed["dev"].get("vocab_weak_top50_rate"),
        "ed_ambiguous_ndcg4": ed["ambiguous"].get("curated_ndcg_at_4"),
    }


def main() -> None:
    rows = []
    for path in sorted(RESULTS.glob("eval-*.json")):
        row = pick(path)
        if row:
            rows.append(row)
    compact = {"count": len(rows), "rows": rows}
    (RESULTS / "comparison-rows.json").write_text(json.dumps(compact, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    for r in rows:
        print(r["label"], r["dim"], "assoc", r["assoc50_spearman_cov"], "human", r["human70_spearman_cov"], "ed_dev", r["ed_dev_ndcg4"], "recall10", r["ed_dev_recall10"])


if __name__ == "__main__":
    main()
