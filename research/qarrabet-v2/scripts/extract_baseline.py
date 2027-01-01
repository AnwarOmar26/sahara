#!/usr/bin/env python3
"""Extract normalized float32 production FastText baseline vectors for eval texts.

Reads Sahara's server data/qarrabet int8 vectors/scales, dequantises, L2-normalises
and saves an NPZ under OUT_DIR (default: output/qarrabet-v2/embeddings, ignored
by Git, or QARRABET_V2_WORK/embeddings when set). Large embedding files live
outside Git.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import unicodedata
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[3]
DATA = ROOT / "research" / "qarrabet-v2" / "data"
LEX = ROOT / "data" / "qarrabet"

DIACRITICS = re.compile(r"[\u0640\u064B-\u065F\u0670\u06D6-\u06ED]")
INVISIBLE = re.compile(r"[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]")


def norm(text: str) -> str:
    s = unicodedata.normalize("NFKC", str(text))
    s = INVISIBLE.sub("", s)
    s = DIACRITICS.sub("", s).strip().lower()
    return re.sub(r"\s+", " ", s)


def main() -> None:
    ap = argparse.ArgumentParser()
    default_work = Path(os.environ.get("QARRABET_V2_WORK", ROOT / "output" / "qarrabet-v2"))
    ap.add_argument("--out-dir", default=str(default_work / "embeddings"))
    ap.add_argument("--name", default="fasttext_cc_int8")
    ap.add_argument("--texts-file", default="eval-texts.json")
    args = ap.parse_args()

    lex = json.loads((LEX / "lexicon.json").read_text(encoding="utf-8"))
    words = lex["words"]
    count, dim = len(words), int(lex["dim"])
    q = np.fromfile(LEX / "vectors.bin", dtype=np.int8, count=count * dim).reshape(count, dim)
    scales = np.fromfile(LEX / "scales.bin", dtype="<f4", count=count)
    deq = q.astype(np.float32) * scales[:, None]
    norms = np.linalg.norm(deq, axis=1, keepdims=True)
    norms[norms == 0] = 1.0
    unit = deq / norms

    key_to_idx = {norm(w): i for i, w in enumerate(words)}
    texts = json.loads((DATA / args.texts_file).read_text(encoding="utf-8"))["texts"]
    kept, vectors, missing = [], [], []
    for text in texts:
        idx = key_to_idx.get(norm(text))
        if idx is None:
            missing.append(text)
            continue
        kept.append(text)
        vectors.append(unit[idx])
    arr = np.stack(vectors).astype(np.float32) if vectors else np.zeros((0, dim), np.float32)
    out = Path(args.out_dir)
    out.mkdir(parents=True, exist_ok=True)
    path = out / f"{args.name}.npz"
    np.savez_compressed(
        path,
        texts=np.array(kept, dtype=object),
        vectors=arr,
        dim=np.int32(dim),
        model=np.array(["fasttext_cc_int8"]),
        template=np.array(["raw"]),
    )
    meta = {
        "model": "fasttext_cc_int8",
        "label": "FastText Arabic Common Crawl (production int8 300d baseline)",
        "template": "raw",
        "dim": dim,
        "texts": len(texts),
        "covered": len(kept),
        "missing": len(missing),
        "missing_sample": missing[:20],
        "normalized": True,
        "source": "data/qarrabet/vectors.bin + scales.bin",
        "npz": str(path),
    }
    (out / f"{args.name}.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps(meta, ensure_ascii=False))


if __name__ == "__main__":
    main()
