#!/usr/bin/env python3
"""Build a weighted hybrid embedding NPZ from transformer + FastText embeddings."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from evaluate_embeddings import load_npz  # type: ignore
from evaluate_quantization import quantize_int8  # type: ignore


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--transformer", required=True)
    ap.add_argument("--baseline", required=True)
    ap.add_argument("--label", required=True)
    ap.add_argument("--weight", type=float, default=0.5)
    ap.add_argument("--transformer-dim", default="native")
    ap.add_argument("--transformer-int8", action="store_true")
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    tvec, native = load_npz(Path(args.transformer))
    bvec, _ = load_npz(Path(args.baseline))
    dim = native if args.transformer_dim == "native" else int(args.transformer_dim)
    if dim != native:
        reduced = {}
        for k, v in tvec.items():
            x = np.asarray(v[:dim], dtype=np.float32)
            n = float(np.linalg.norm(x))
            reduced[k] = (x / n).astype(np.float32) if n > 0 else x
        tvec = reduced
    if args.transformer_int8:
        # Quantize only transformer vectors (all keys), keeping dequantized normalized values.
        tvec = quantize_int8(tvec)
    keys = sorted(set(tvec) & set(bvec))
    sw, sb = float(np.sqrt(args.weight)), float(np.sqrt(1.0 - args.weight))
    vectors = {
        k: np.concatenate([tvec[k] * sw, bvec[k] * sb]).astype(np.float32)
        for k in keys
    }
    arr = np.stack([vectors[k] for k in keys]).astype(np.float32)
    norms = np.linalg.norm(arr, axis=1, keepdims=True)
    norms[norms == 0] = 1.0
    arr = arr / norms
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(
        out,
        texts=np.array(keys, dtype=object),
        vectors=arr,
        dim=np.int32(arr.shape[1]),
        model=np.array([args.label]),
        template=np.array(["hybrid"]),
    )
    meta = {
        "label": args.label,
        "transformer": args.transformer,
        "transformer_dim": dim,
        "transformer_int8": args.transformer_int8,
        "baseline": args.baseline,
        "weight_transformer": args.weight,
        "vectors": len(keys),
        "dim": int(arr.shape[1]),
        "npz": str(out.resolve()),
    }
    Path(str(out.with_suffix(".json"))).write_text(json.dumps(meta, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps(meta, ensure_ascii=False))


if __name__ == "__main__":
    main()
