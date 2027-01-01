#!/usr/bin/env python3
"""Resumable HuggingFace model downloader keeping weights outside Git.

Downloads only small config/tokenizer/model files by default; large caches go
to a local destination outside Git (e.g. <work-dir>/models/<name>). Skips files
already present with matching size.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
import time
from pathlib import Path

import requests


def api_model(repo: str) -> dict:
    r = requests.get(f"https://huggingface.co/api/models/{repo}", params={"blobs": "true"}, timeout=30)
    r.raise_for_status()
    return r.json()


def download_file(repo: str, filename: str, expected: int | None, dest: Path) -> None:
    url = f"https://huggingface.co/{repo}/resolve/main/{filename}"
    target = dest / filename
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists() and (expected is None or target.stat().st_size == expected):
        return
    for attempt in range(3):
        have = target.stat().st_size if target.exists() else 0
        if expected is not None and have > expected:
            target.unlink()
            have = 0
        headers = {"Range": f"bytes={have}-"} if have else {}
        started = time.time()
        try:
            with requests.get(url, headers=headers, stream=True, timeout=60) as r:
                if r.status_code not in (200, 206):
                    raise RuntimeError(f"HTTP {r.status_code}")
                mode = "ab" if have and r.status_code == 206 else "wb"
                if mode == "wb":
                    have = 0
                with open(target, mode) as f:
                    for chunk in r.iter_content(1024 * 512):
                        if chunk:
                            f.write(chunk)
            size = target.stat().st_size
            if expected is not None and size != expected:
                raise RuntimeError(f"size mismatch {size} != {expected}")
            return
        except Exception as e:
            print(f"retry {repo}/{filename}: {e}", flush=True)
            time.sleep(2)
    raise RuntimeError(f"Failed to download {repo}/{filename}")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", required=True)
    ap.add_argument("--dest", required=True)
    ap.add_argument("--include-large", action="store_true")
    ap.add_argument("--max-mb", type=float, default=700)
    ap.add_argument("--patterns", default="")
    args = ap.parse_args()
    info = api_model(args.repo)
    dest = Path(args.dest)
    dest.mkdir(parents=True, exist_ok=True)
    files = []
    for s in info.get("siblings") or []:
        name = s.get("rfilename")
        size = s.get("size") or 0
        if name is None or name.startswith(".") or name.endswith(".md"):
            continue
        if not args.include_large and size > args.max_mb * 1024 * 1024:
            continue
        if args.patterns and not any(name.endswith(p) or p in name for p in args.patterns.split(",")):
            continue
        files.append((name, size))
    # Safety: avoid accidental multi-GB files unless explicitly raised.
    files.sort(key=lambda x: x[1])
    total = sum(sz for _, sz in files)
    print(json.dumps({"repo": args.repo, "files": len(files), "total_mb": round(total / 1048576, 1), "license": (info.get("cardData") or {}).get("license"), "gated": info.get("gated")}), flush=True)
    for name, size in files:
        print(f"downloading {name} ({round(size / 1048576, 2)} MiB)", flush=True)
        download_file(args.repo, name, size, dest)
    (dest / "_source.json").write_text(
        json.dumps(
            {
                "repo": args.repo,
                "license": (info.get("cardData") or {}).get("license"),
                "base_model": (info.get("cardData") or {}).get("base_model"),
                "tags": info.get("tags", []),
                "revision": info.get("sha"),
                "files": [n for n, _ in files],
            },
            ensure_ascii=False,
            indent=1,
        )
        + "\n",
        encoding="utf-8",
    )
    print("done", args.repo, round(total / 1048576, 1), "MiB", flush=True)


if __name__ == "__main__":
    main()
