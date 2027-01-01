#!/usr/bin/env python3
"""Exact storage formulas and clearly-labelled runtime projections.

Measured baseline reference (Sahara final benchmark, this machine):
- 20,030 accepted words x 300d int8 + float32 scale = 6,506,903 B data files
  (vectors 6,009,000 + scales 80,120 + lexicon JSON 417,783).
- Lazy lexicon load RSS delta 20.20 MiB; first ranking compute 24.6-44.6 ms;
  RLU rank cache 64 x 80,120 B.
Projections below scale storage exactly and estimate runtime RSS/ranking init
from the measured baseline; they are not measured production runs at 50k-200k.
"""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "research" / "qarrabet-v2" / "results"
BASE_N = 20030
BASE_DIM = 300
BASE_DATA_BYTES = 6_506_903
BASE_RSS_DELTA_MIB = 20.20
BASE_RANK_MS = [24.6, 44.6]  # final benchmark low/high observations on this machine
RANK_LRU = 64


def mib(n: float) -> float:
    return round(n / 1048576, 2)


def projection(n: int, dim: int) -> dict:
    data_bytes = n * dim + n * 4  # int8 vectors + float32 per-row scales (no word list)
    # Scale unmeasured lexicon/index overhead by N/baseline N. Estimate only.
    base_fixed = BASE_RSS_DELTA_MIB * 1048576 - BASE_DATA_BYTES
    estimated_overhead = base_fixed * (n / BASE_N)
    rank_cache_bytes = n * 4 * RANK_LRU
    estimated_rss_mib = mib(data_bytes + estimated_overhead + n * 4)  # + one cached ranking
    # Linear dot-product scaling plus mild N log N sort factor, relative to measured baseline.
    sort_factor = (n * (n.bit_length())) / (BASE_N * (BASE_N.bit_length()))
    dot_factor = (n * dim) / (BASE_N * BASE_DIM)
    scaled_rank_ms = [round(ms * 0.8 * dot_factor + ms * 0.2 * sort_factor, 2) for ms in BASE_RANK_MS]
    return {
        "words": n,
        "dim": dim,
        "raw_int8_plus_scale_B": data_bytes,
        "raw_int8_plus_scale_MiB": mib(data_bytes),
        "raw_float32_MiB": mib(n * dim * 4),
        "lru64_ranking_cache_MiB": mib(rank_cache_bytes),
        "estimated_runtime_lexicon_rss_delta_MiB": estimated_rss_mib,
        "estimated_runtime_lexicon_rss_with_full_lru64_MiB": mib(data_bytes + estimated_overhead + rank_cache_bytes),
        "estimated_ranking_init_ms_range": scaled_rank_ms,
    }


def main() -> None:
    def hybrid_projection(n: int, gate_dim: int = 256) -> dict:
        bytes_per_word = (gate_dim + 4) + (300 + 4)  # GATE int8+scale + FastText int8+scale
        data_bytes = n * bytes_per_word
        base_fixed = BASE_RSS_DELTA_MIB * 1048576 - BASE_DATA_BYTES
        estimated_overhead = base_fixed * (n / BASE_N)
        rank_cache_bytes = n * 4 * RANK_LRU
        return {
            "config": f"gate_{gate_dim}d_int8 + fasttext_300d_int8",
            "words": n,
            "bytes_per_word": bytes_per_word,
            "raw_data_MiB": mib(data_bytes),
            "lru64_ranking_cache_MiB": mib(rank_cache_bytes),
            "estimated_runtime_lexicon_rss_delta_with_full_lru64_MiB": mib(data_bytes + estimated_overhead + rank_cache_bytes),
            "estimated_total_with_100MiB_sahara_baseline_MiB": round(mib(data_bytes + estimated_overhead + rank_cache_bytes) + 100, 2),
        }

    report = {
        "note": "Exact storage bytes are formulas; runtime RSS and ranking-init latency are projections from the measured 20,030 x 300 production baseline, not measurements at larger N. Ranking cache assumes LRU 64; word-index overhead scales linearly from baseline.",
        "recommended_hybrid_projections": [hybrid_projection(n) for n in [20030, 50000, 100000, 200000]],
        "baseline_measured": {
            "words": BASE_N,
            "dim": BASE_DIM,
            "data_files_B": BASE_DATA_BYTES,
            "lazy_load_rss_delta_MiB": BASE_RSS_DELTA_MIB,
            "ranking_init_ms_range": BASE_RANK_MS,
            "lru64_ranking_cache_MiB": mib(BASE_N * 4 * RANK_LRU),
        },
        "storage_measurements": {
            "current_production_data": {
                "lexicon_json_B": 417783,
                "vectors_bin_B": 6009000,
                "scales_bin_B": 80120,
                "total_B": BASE_DATA_BYTES,
                "total_MiB": mib(BASE_DATA_BYTES),
            }
        },
        "projections": [],
    }
    dims = [128, 256, 300, 384, 768, 1024]
    for n in [20030, 50000, 100000, 200000]:
        for dim in dims:
            report["projections"].append(projection(n, dim))
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "storage-projections.json").write_text(json.dumps(report, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    for row in report["projections"]:
        if row["words"] in (50000, 100000, 200000) and row["dim"] in (128, 256, 384, 768, 1024):
            print(row["words"], row["dim"], row["raw_int8_plus_scale_MiB"], "MiB data,", row["estimated_runtime_lexicon_rss_delta_MiB"], "MiB est RSS,", row["lru64_ranking_cache_MiB"], "MiB LRU64,", row["estimated_ranking_init_ms_range"], "ms est")


if __name__ == "__main__":
    main()
