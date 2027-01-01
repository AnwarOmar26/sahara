# Qarrabet V2 research progress

Status: **completed (research only), recommendation awaiting approval.** Branch
`dev` only; `main`, `production`, `v0.1.0`, runtime Qarrabet and the 18 other
games were not modified. No production vectors were generated.

## Environment / artifact locations

- Windows x64, Intel i7-11850H (16 logical CPUs), 16 GB RAM, NVIDIA T1200 4 GB,
  Python 3.14.5. Local network was ~0.25–0.32 MiB/s, which dominated weight
  download time (~30–40 min for 500 MB).
- Isolated external work directory outside Git (configurable with
  `QARRABET_V2_WORK` / `HF_HOME`): Python venv (torch 2.16.0+cpu,
  transformers 5.27.1, sentence-transformers 6.3.0, tokenizers 0.23.3, numpy
  2.6.0), HF cache, weights for `{gate_distilled,triplet_distilled,gate_full}`,
  embeddings and logs. No machine-specific path is committed.
- Committed research assets: `research/qarrabet-v2/{scripts,data,results,PROGRESS.md}`,
  report `docs/QARRABET-V2-RESEARCH.md`. Large weights/embeddings stay outside Git.

## Completed experiments

1. **Candidate verification** (`data/model-registry.json`): FastText baseline;
   GATE-AraBert-v1 / ATM2 (Apache-2.0, 135M/768d, 540.8 MiB); Arabic-MiniLM-L12
   (Apache-2.0, 384d, 448.8 MiB); Model2Vec GATE/Triplet distilled (MIT,
   256d static, 62.5 MiB each); Qwen3-0.6B/BGE-M3 verified but not locally
   downloaded (1.19/2.27 GB); Qwen3-8B excluded resource; AraGemma excluded
   gated/HTTP 401 + Gemma base terms; Swan excluded unavailable (repo 404);
   AraVec and undeclared-license Arabic-STS excluded licensing.
2. **Evaluation data** (`data/`): editorial-gameplay-105 (105 secrets/420
   pairs/15 categories/10 ambiguous; dev 53/heldout 52; editorial not human);
   association-50 dev; human-70 heldout; deterministic shared vocab 8,000
   (`seed 20270101`) and 1,500 screen vocab (`seed 20270102`); spelling variants
   33 pairs; `eval-splits.json`, `NOTICE.md`. `build_eval_data.py` validation 0 errors.
   Baseline coverage: assoc 48/50, human 54/70.
3. **Baseline extraction/evaluation**: FastText int8 300d dequantized/unit
   vectors; `evaluate_embeddings.py`, `evaluate_calibrations.py`,
   `evaluate_hybrid.py`, `evaluate_quantization.py`, `evaluate_hybrid_quantized.py`,
   `evaluate_spelling.py`, `select_calibration.py`, `resource_metrics.py`,
   `summarize_results.py`, `benchmark_ranking_projection.mjs`.
   Baseline full metrics (`results/eval-fasttext_cc_int8.json`): assoc cov 48
   Spearman/Pearson 0.7571/0.7711; human cov 54 0.8115/0.7968; editorial dev
   NDCG@4 0.8905, heldout 0.8852; dev Recall@10 0.3396, heldout 0.3173.
4. **Stage A screen (1,500 vocab)**: both Model2Vec distilled static models
   eliminated: assoc cov Spearman 0.494–0.680 vs baseline 0.757; human 0.430–0.594
   vs 0.812; editorial NDCG 0.800–0.837 vs 0.891; Recall@10 0.142–0.207 vs
   0.528. Screen JSONs: `results/eval-screen-{gate,triplet}_distilled__*.json`.
   No full-scale/quantization work on eliminated models.
5. **Stage B full GATE-AraBert-v1** (~518 MiB download; full raw CPU encoding
   8,037 texts in 15.22 s + 1.21 s load = 1.89 s/1,000; cold screen run
   5.87 s/1,000; arabiya template 8.01 s/1,000): raw vs neutral templates
   evaluated; full raw/arabiya results in
   `results/eval-gate_arabert_v1__full__*.json`, templates on screen in
   `results/eval-screen-gate_arabert_v1__*.json`. Dev rule favored raw
   (dev score 0.7231 vs arabiya 0.7101); GATE raw assoc cov 0.8761, human cov
   0.7969 (human all 70 0.7738), editorial dev NDCG 0.8876/heldout 0.8970,
   dev Recall@10 0.4057/heldout 0.3558.
6. **Stage C hybrid GATE raw + FastText**: grid weights 0..1 in
   `results/hybrid-gate_arabert_v1__raw__fasttext.json`; dev selected **w=0.5**
   (dev score 0.7618; w=0: 0.6624, w=1: 0.7231). Selected dev: editorial NDCG
   0.9037, Recall@10 0.5000, assoc 0.8816; heldout NDCG 0.9024, Recall@10
   0.4135, human-70 Spearman 0.8619 (vs baseline 0.8115).
7. **Stage D finalists**: GATE MRL 128/256/384/768 + INT8
   (`results/quantization-gate_arabert_v1__raw.json`; INT8 loss negligible);
   compact hybrid table (`results/hybrid-compact-gate_arabert_v1__raw__fasttext.json`):
   dev scores 128=0.7603, **256=0.7649 selected**, 384=0.7645, 768=0.7618.
   Selected compact 256d INT8 hybrid: 564 B/word, assoc cov 0.8824, human cov
   0.8660, dev NDCG 0.8934/Recall@10 0.5189, heldout NDCG 0.9037/Recall@10
   0.4038, unrelated top-50 0%, ambiguous NDCG 0.8901 (see
   `results/eval-hybrid_gate256int8_fasttext300int8_w50.json`).
8. **Calibration on final hybrid** (`results/calibration-hybrid_gate256int8_fasttext300int8_w50.json`,
   selection JSON): dev-selected `hybrid_min_z3` (z logistic center 3.0, scale
   0.9): dev high+/weak/zero 76.05/59.60/3.26, heldout 67.61/53.13/4.37,
   assoc 0.8655, human 0.8527; current `hybrid_min` dev 83.03/69.11/5.53,
   heldout 75.88/62.65/7.15, zero≥55 already 0% both. Runtime unchanged.
   Caveat: calibration used the 8,000-word shared vocabulary, not the full
   20,030-word lexicon; re-validate before integration.
9. **Spelling diagnostic**: GATE raw full 33/33 pairs mean cosine 0.8325 (min
   0.4712); baseline 12 covered 0.7146; raw spelling sensitivity reinforces
   canonicalizing inputs before embedding.
10. **Resources**: `results/storage-projections.json` + synthetic Node
    `results/ranking-projection-node.json`. Recommended compact hybrid exact
    storage: 26.89 MiB @50k, 53.79 MiB @100k, 107.57 MiB @200k raw data; est
    lexicon RSS with LRU64 74.03/148.07/296.14 MiB (+100 MiB Sahara baseline:
    174/248/396 MiB); synthetic ranking init 30.98 ms @20,030, 74.64 @50k,
    208.16 @100k, 521.16 @200k. Generation throughput projects ~95 s/50k,
    189 s/100k, 378 s/200k offline on local 16-thread CPU. 200k is close to
    Render 512 MB; re-measure and consider LRU 32 before expanding.

## Final recommendation (not integrated)

Hybrid: GATE-AraBert-v1 raw single-word, MRL 256d, symmetric per-row INT8
(260 B/word) + existing FastText CC 300d INT8 (304 B/word), cosine weights
0.5/0.5; calibration `hybrid_min_z3` for future approved integration. Machine
readable summary: `research/qarrabet-v2/results/final-recommendation.json`.
Report: `docs/QARRABET-V2-RESEARCH.md`.

## Next steps (need approval)

1. Approve or reject hybrid GATE 256d INT8 + FastText w=0.5 and calibration
   `hybrid_min_z3` (or keep current baseline/calibration).
2. If approved, implement a separate offline vector-build pipeline and runtime
   loader update, keeping canonical Arabic normalization, both licences,
   20,030/300 data unchanged until a separate dictionary-expansion decision;
   re-validate calibration (`hybrid_min_z3`) on the full 20,030-word lexicon;
   and re-benchmark on Render Free (especially 50k/100k/200k memory and CPU).
3. Do not integrate during this research-only task; production is untouched.
