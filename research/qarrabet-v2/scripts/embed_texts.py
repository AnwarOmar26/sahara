#!/usr/bin/env python3
"""Offline embedding generation for Qarrabet V2 candidates.

Runs on CPU/GPU locally with cached HF weights outside Git; saves normalized
float32 NPZ for evaluation. Supports raw words and neutral Arabic templates.
No network requests are made at gameplay time; this is research-only tooling.
"""
from __future__ import annotations

import argparse
import json
import os
import time
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[3]
DATA = ROOT / "research" / "qarrabet-v2" / "data"

TEMPLATES = {
    "raw": "{word}",
    "kalam": "كلمة {word}",
    "maana": "معنى كلمة {word}",
    "arabiya": "كلمة {word} في اللغة العربية",
}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", required=True, help="Local model directory or HF repo id")
    ap.add_argument("--label", required=True)
    ap.add_argument("--texts-file", default="eval-texts.json")
    ap.add_argument("--template", default="raw", choices=sorted(TEMPLATES))
    ap.add_argument("--out", required=True, help="Output NPZ path (outside Git recommended)")
    ap.add_argument("--batch-size", type=int, default=64)
    ap.add_argument("--device", default="cpu")
    ap.add_argument("--threads", type=int, default=0)
    ap.add_argument("--max-length", type=int, default=0)
    args = ap.parse_args()

    import torch
    from sentence_transformers import SentenceTransformer

    if args.threads > 0:
        torch.set_num_threads(args.threads)
    texts = json.loads((DATA / args.texts_file).read_text(encoding="utf-8"))["texts"]
    pattern = TEMPLATES[args.template]
    inputs = [pattern.format(word=w) for w in texts]
    started = time.time()
    model = SentenceTransformer(
        args.model,
        device=args.device,
        cache_folder=os.environ.get("HF_HOME") or None,
        trust_remote_code=False,
    )
    if args.max_length > 0:
        model.max_seq_length = args.max_length
    load_s = time.time() - started
    encode_started = time.time()
    vectors = model.encode(
        inputs,
        batch_size=args.batch_size,
        show_progress_bar=False,
        normalize_embeddings=True,
        convert_to_numpy=True,
    )
    encode_s = time.time() - encode_started
    vectors = np.asarray(vectors, dtype=np.float32)
    norms = np.linalg.norm(vectors, axis=1, keepdims=True)
    norms[norms == 0] = 1.0
    vectors = vectors / norms
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(
        out,
        texts=np.array(texts, dtype=object),
        vectors=vectors,
        dim=np.int32(vectors.shape[1]),
        model=np.array([args.label]),
        template=np.array([args.template]),
    )
    import math
    raw_seq = getattr(model, "max_seq_length", 0) or 0
    try:
        max_seq = int(raw_seq) if math.isfinite(float(raw_seq)) else 0
    except Exception:
        max_seq = 0
    meta = {
        "model": args.label,
        "model_path": args.model,
        "template": args.template,
        "template_pattern": pattern,
        "texts_file": args.texts_file,
        "texts": len(texts),
        "dim": int(vectors.shape[1]),
        "device": args.device,
        "batch_size": args.batch_size,
        "torch_threads": int(torch.get_num_threads()),
        "max_seq_length": max_seq,
        "load_seconds": round(load_s, 2),
        "encode_seconds": round(encode_s, 2),
        "seconds_per_1000": round(encode_s / max(1, len(texts)) * 1000, 2),
        "npz": str(out.resolve()),
    }
    Path(str(out.with_suffix(".json"))).write_text(json.dumps(meta, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps(meta, ensure_ascii=False))


if __name__ == "__main__":
    main()
