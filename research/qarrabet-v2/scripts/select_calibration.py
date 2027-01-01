#!/usr/bin/env python3
"""Choose proximity calibration on dev sets only using a transparent score.

dev_score = high_positive_mean - weak_mean - zero_mean (all percentages 0..100),
computed on editorial-dev + association-50 dev. Heldout editorial/human values
are reported for confirmation only and never used in the choice.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--calibrations", nargs="+", required=True)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    all_rows = {}
    for path in args.calibrations:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        label = data.get("label", Path(path).stem)
        rows = []
        for name, per in data["calibrations"].items():
            dev = per["editorial-dev"]
            held = per["editorial-heldout"]
            pos = dev.get("high_positive_mean") or 0.0
            weak = dev.get("weak_mean") or 0.0
            zero = dev.get("zero_mean") or 0.0
            score = pos - weak - zero
            rows.append({
                "calibration": name,
                "dev_score": round(score, 3),
                "dev": dev,
                "heldout_editorial": held,
                "dev_assoc50": per.get("assoc-50-dev"),
                "heldout_human70": per.get("human-70-heldout"),
            })
        rows.sort(key=lambda r: -r["dev_score"])
        all_rows[label] = rows
    out = {
        "selection_rule": "maximize dev_score = editorial-dev high_positive_mean - weak_mean - zero_mean; heldout not used",
        "models": all_rows,
    }
    Path(args.out).write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    for label, rows in all_rows.items():
        top = rows[0]
        print(label, "selected", top["calibration"], "dev_score", top["dev_score"],
              "dev_pos", top["dev"].get("high_positive_mean"), "weak", top["dev"].get("weak_mean"),
              "zero", top["dev"].get("zero_mean"), "held_pos", top["heldout_editorial"].get("high_positive_mean"),
              "assoc_spear", (top["dev_assoc50"] or {}).get("spearman"), "human_spear", (top["heldout_human70"] or {}).get("spearman"))


if __name__ == "__main__":
    main()
