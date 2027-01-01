# Qarrabet V2 — embedding and calibration research

Status: **research phases completed; recommendation awaiting approval.**
Production is unchanged and no runtime vectors/model were integrated. This
report distinguishes published evidence, local measurements and projections
explicitly.

## 1. Scope and constraints

- Repository branch: `dev` only. Production, `main`, `v0.1.0`, the 18 other
  games and the live Qarrabet runtime were not modified. No production vectors
  were generated or replaced.
- Goal: identify the best practical open-source embedding approach for Arabic
  semantic word association in Qarrabet and investigate proximity calibration.
- Production constraints: offline embedding generation only; precomputed
  vectors; no runtime neural inference, paid APIs or external requests; Render
  Free 512 MB RAM / 0.1 CPU; existing Sahara baseline uses 6.21 MiB of runtime
  data and 2.58% of one CPU core over a 20-player five-minute match.
- Local machine: Windows x64, Intel i7-11850H (16 logical CPUs), 16 GB RAM,
  NVIDIA T1200 4 GB VRAM, Python 3.14.5. Local **data network throughput was
  ~0.25–0.32 MiB/s**, which made multi-GB weight downloads the dominant cost;
  consequently large weights were not downloaded blindly.
- Large weights/embeddings/caches live in an external local work directory
  outside Git (configurable via `QARRABET_V2_WORK` / `HF_HOME`); no
  machine-specific paths, weights or large embeddings are committed. The
  repository contains only small scripts, machine-readable datasets and compact
  result summaries.

## 2. Models researched and shortlist decisions

Verified from the Hugging Face API/model cards and public repositories on
2027-01-01; full details, licenses and sizes are in
[`research/qarrabet-v2/data/model-registry.json`](../research/qarrabet-v2/data/model-registry.json).

| Candidate | Architecture / native dim | License | Verification / decision |
| --- | --- | --- | --- |
| **FastText Arabic Common Crawl** (`cc.ar.300`) | static 300d, int8 per-row scale; 20,030-word production slice | CC BY-SA 3.0 (curated secrets CC BY 4.0) | **Baseline**; already in production |
| **Arabic Triplet Matryoshka V2 (ATM2)** | SentenceTransformer, AraBERTv02 BERT-base 135M, 768d mean pooling, 512 ctx, Matryoshka loss; 540.8 MiB | Apache-2.0 | Verified, shortlisted; same family as GATE (GATE is fine-tuned from ATM2) |
| **GATE-AraBert-v1** | SentenceTransformer, AraBERTv02 fine-tuned from ATM2 on AllNLI + Arabic STS, 135M, 768d, 512 ctx; 540.8 MiB | Apache-2.0 | Verified, shortlisted; full weights downloaded for Stage B |
| **Arabic-MiniLM-L12-v2-all-nli-triplet** | MiniLM-L12/BERT 384d mean pooling, ~449 MiB | Apache-2.0 | Verified, shortlisted lightweight fallback; not locally benchmarked due download budget |
| **Model2Vec GATE-AraBert distilled** | static distilled token lookup 256d; 62.5 MiB | MIT (base Apache-2.0) | Verified, shortlisted; **eliminated at Stage A** |
| **Model2Vec Arabic-Triplet distilled** | static distilled token lookup 256d; 62.5 MiB | MIT (base Apache-2.0) | Verified, shortlisted; **eliminated at Stage A** |
| Qwen3-Embedding-0.6B | Qwen3 28-layer embedding, 1024d, MRL 32–1024, 32k ctx; 1.19 GB safetensors | Apache-2.0 | Verified; not locally downloaded due 1.19 GB weight/bandwidth budget |
| BGE-M3 | XLM-R base, 568M, 1024d (no MRL dense), 8192 ctx; 2.27 GB bin | MIT | Verified; not locally downloaded due 2.27 GB weight/bandwidth budget |
| Qwen3-Embedding-8B | 8B, 4096d, 32–4096 MRL, ~16 GB bf16+ | Apache-2.0 | Verified; **excluded** for local 4 GB VRAM/16 GB RAM practicality |
| AraGemma-Embedding-300m | Gemma3 embedding 300M, Matryoshka | Card says Apache-2.0, base `google/embeddinggemma-300m` is gated/manual `gemma` | **Excluded**: model file returned HTTP 401; derivative access/redistribution unresolved |
| Swan-Small / Swan-Large | ARBERTv2/ArMistral embedding models (ArabicMTEB paper) | Not verified | **Excluded**: GitHub `UBC-NLP/swan` 404 and no HF weights found at verification |
| AraVec | static Word2Vec 100/300d | README says free to use; no LICENSE file found | **Excluded**: redistribution terms unresolved |
| `omarelshehy/Arabic-STS-Matryoshka-V2` | AraBERTv02 BERT-base 768d, 515.7 MiB | No license declared | **Excluded**: unresolved license |

Published ArabicMTEB/MTEB rankings were used only as screening signals. They do
not measure Qarrabet's word-association gameplay and are not substituted for
local evidence.

## 3. Evaluation framework

Scripts: [`research/qarrabet-v2/scripts/`](../research/qarrabet-v2/scripts).
Datasets are machine-readable under
[`research/qarrabet-v2/data/`](../research/qarrabet-v2/data).

### Data and splits

- **Shared representative vocabulary:** **8,000 words** from the 20,030-word
  production lexicon (`eval-vocabulary-8000.json`, seed 20270101): all required
  evaluation words plus stratified samples across four lexicon-order rank
  quartiles. A **1,500-word** stratified screening subset
  (`eval-vocabulary-screen.json`) is used for Stage A only. All required
  evaluation/editorial words are included in both vocabularies so rankings are
  comparable; screen and full metrics are kept separate.
- **Editorial gameplay benchmark:** `editorial-gameplay-105.json`, **105
  diverse secrets** across all 15 categories (7 per category), **420 pairs**:
  105 high-positive (87 strong everyday associations + 18 synonyms), 105
  conceptual/category-feature, 105 weak/secondary associations, 105 unrelated.
  10 secrets are flagged ambiguous (e.g. عين، رجل، سوق، ورقة، عمل، كرة، هدف،
  شهر، لوحة، شبكة). Clearly labelled **editorial, not human evaluation**.
  Splits: alternating entries → **53 dev / 52 heldout secrets**.
- **External dev set:** Qarrabet association silver set (50 author-labelled
  pairs; baseline coverage **48/50**). Used for dev model/calibration analysis.
- **External held-out set:** Arabic word semantic similarity 70 (human ratings,
  CC BY 4.0; baseline coverage **54/70**). **Never used for model/weight/
  calibration selection**, only confirmation. Coverage subsets are reported for
  apples-to-apples comparison against FastText; transformer full coverage is
  reported separately.
- **Spelling diagnostic:** `spelling-variants.json` (33 canonical/variant pairs
  covering hamza/alef, ta-marbuta, alef-maqsura, ya and article variants). This
  is a raw tokenizer-sensitivity diagnostic; production resolves variants to
  canonical lexicon keys before embedding.
- **Definitions:** no reliable open Arabic definitions aligned to the 20k
  lexicon were available offline; definition-based embeddings were therefore
  not evaluated rather than inventing definitions.

### Metrics

Pairwise Spearman/Pearson, strong-vs-unrelated/weak AUC and mean gaps;
curated 4-candidate Precision@2, NDCG@4, MRR and strong/unrelated rank; full
8k-vocabulary Recall@10/50/100, positive MRR, weak/unrelated false-positive
rates in the top 50 and mean rank percentiles; category and ambiguous slices;
quantization quality loss; and automatic nearest-neighbour examples.
`hybrid_min` and alternative calibration curves are evaluated separately using
ranks/raw distributions over the same shared vocabulary; exact rank #1 stays
100%, and true ranking remains authoritative.

### Commands

```text
python research/qarrabet-v2/scripts/build_eval_data.py
python research/qarrabet-v2/scripts/extract_baseline.py
python research/qarrabet-v2/scripts/download_model.py --repo ... --dest ...
python research/qarrabet-v2/scripts/embed_texts.py --model ... --texts-file ... --template ... --out ...
python research/qarrabet-v2/scripts/evaluate_embeddings.py --embeddings ... --label ... --out ...
python research/qarrabet-v2/scripts/evaluate_calibrations.py --embeddings ... --label ... --out ...
python research/qarrabet-v2/scripts/evaluate_hybrid.py ...
python research/qarrabet-v2/scripts/evaluate_quantization.py ...
python research/qarrabet-v2/scripts/evaluate_spelling.py ...
python research/qarrabet-v2/scripts/resource_metrics.py
node research/qarrabet-v2/scripts/benchmark_ranking_projection.mjs
```

## 4. Baseline (FastText CC int8 300d) measurements

Source: `results/eval-fasttext_cc_int8.json` (full 8k vocabulary) and
`results/eval-screen-fasttext_cc_int8.json` (screen). FastText covers **8,007 of
8,037** evaluation texts (all 8,000 shared-vocabulary words; 30 secondary
benchmark/variant strings are OOV). Pairwise comparisons use baseline-covered
pairs (48/50 association, 54/70 human) for like-for-like comparison.

| Metric | Baseline value |
| --- | ---: |
| Association-50 covered (48/50) Spearman / Pearson | **0.7571 / 0.7711** |
| Association strong−zero cosine gap | 0.2581 |
| Human-70 covered (54/70) Spearman / Pearson | **0.8115 / 0.7968** |
| Editorial dev Spearman / Pearson | 0.6108 / 0.5769 |
| Editorial heldout Spearman / Pearson | 0.6360 / 0.5953 |
| Editorial dev curated NDCG@4 / MRR | 0.8905 / 0.9057 |
| Editorial heldout curated NDCG@4 / MRR | 0.8852 / 0.9231 |
| Editorial dev vocab Recall@10 / Recall@50 | 0.3396 / 0.6415 |
| Editorial heldout vocab Recall@10 / Recall@50 | 0.3173 / 0.6346 |
| Editorial dev unrelated top-50 false-positive rate | 0.0000 |
| Editorial dev weak/secondary top-50 rate | 0.5660 |
| Editorial ambiguous (10 secrets) curated NDCG@4 | 0.8469 |
| High-positive vs unrelated cosine mean (dev) | 0.4101 vs 0.1521 (AUC 0.9665) |

## 5. Stage A screening

Both Model2Vec static distilled models were screened on the 1,500-word
vocabulary + all benchmark/editorial pairs (raw and neutral templates). They
were **eliminated** due poor semantic quality relative to the FastText baseline;
no expensive full-scale or quantization experiments were run on them.

| Model / template | Association-50 Spearman (48) | Human-70 Spearman (54) | Editorial dev NDCG@4 | Editorial dev vocab Recall@10 |
| --- | ---: | ---: | ---: | ---: |
| FastText baseline | **0.7571** | **0.8115** | **0.8905** | **0.5283** |
| GATE-AraBert distilled static, raw | 0.5588 | 0.5937 | 0.8166 | 0.2075 |
| GATE-AraBert distilled static, `كلمة {word}` | 0.6183 | 0.5381 | 0.8260 | 0.1792 |
| GATE-AraBert distilled static, `معنى كلمة {word}` | 0.6795 | 0.5136 | 0.8135 | 0.1509 |
| Arabic-Triplet distilled static, raw | 0.5749 | 0.5795 | 0.8367 | 0.1792 |
| Arabic-Triplet distilled static, `كلمة {word}` | 0.4943 | 0.5258 | 0.8178 | 0.1887 |
| Arabic-Triplet distilled static, `معنى كلمة {word}` | 0.5194 | 0.4303 | 0.7999 | 0.1792 |

(The screen vocabulary is smaller than 8k, so its Recall@10 is not directly
comparable to the full-vocabulary baseline table; pairwise correlations and
curated NDCG are directly comparable across models on the same text set.)

## 6. Stage B — detailed evaluation (shared 8,000-word vocabulary)

GATE-AraBert-v1 loaded from the official Apache-2.0 checkpoint (518.2 MiB
download including tokenizer; CPU `SentenceTransformer` mean pooling). Raw
single-word embeddings and neutral Arabic templates were tested; full-vocab dev
selection favored **raw canonical single-word input** over `كلمة {word}`,
`معنى كلمة {word}` and `كلمة {word} في اللغة العربية`. Template observations on
the screen vocabulary are in `results/eval-screen-gate_arabert_v1__*.json`;
full GATE raw/arabiya files are in `results/eval-gate_arabert_v1__full__*.json`.

| Metric | FastText baseline 300d | GATE-AraBert-v1 raw 768d | GATE `كلمة {word} في اللغة العربية` | **Hybrid 256d INT8 + FastText (w=0.5)** |
| --- | ---: | ---: | ---: | ---: |
| Association-50 dev, baseline-covered Spearman / Pearson (48) | 0.7571 / 0.7711 | **0.8761 / 0.8784** | 0.8398 / 0.8412 | **0.8824 / 0.8709** |
| Association-50 all available (50 for GATE, 48 baseline) | 0.7571 / 0.7711 | 0.8777 / 0.8812 | 0.8429 / 0.8444 | 0.8824 / 0.8709 (48) |
| Human-70 heldout, baseline-covered Spearman / Pearson (54) | 0.8115 / 0.7968 | 0.7969 / 0.8247 | 0.8339 / 0.8262 | **0.8660 / 0.8594** |
| Human-70 heldout, all 70 words (transformers only) | n/a (54 covered) | 0.7738 / 0.7895 | 0.7451 / 0.7478 | 0.8660 / 0.8594 (54) |
| Editorial dev Spearman / Pearson | 0.6108 / 0.5769 | 0.6739 / 0.6541 | 0.7031 / 0.6769 | 0.6867 / 0.6691 |
| Editorial heldout Spearman / Pearson | 0.6360 / 0.5953 | 0.5815 / 0.5562 | 0.6093 / 0.5833 | **0.6524 / 0.6189** |
| Editorial dev curated NDCG@4 / MRR | 0.8905 / 0.9057 | 0.8876 / 0.9151 | 0.8848 / 0.9245 | 0.8934 / 0.9245 |
| Editorial heldout curated NDCG@4 / MRR | 0.8852 / 0.9231 | 0.8970 / 0.9615 | 0.8779 / 0.9135 | **0.9037 / 0.9615** |
| Editorial dev vocab Recall@10 / Recall@50 | 0.3396 / 0.6415 | 0.4057 / 0.7453 | 0.4057 / 0.7642 | **0.5189 / 0.8019** |
| Editorial heldout vocab Recall@10 / Recall@50 | 0.3173 / 0.6346 | 0.3558 / 0.5769 | 0.2885 / 0.5481 | **0.4038 / 0.7019** |
| Editorial dev weak/secondary top-50 rate | 0.5660 | 0.4151 | 0.4340 | 0.6038 |
| Editorial dev unrelated top-50 rate | 0.0000 | 0.0000 | 0.0000 | 0.0000 |
| Editorial ambiguous 10 secrets curated NDCG@4 | 0.8469 | 0.8701 | 0.8532 | **0.8901** |
| Editorial dev high-positive vs unrelated mean cosine | 0.4101 / 0.1521 | 0.5687 / 0.1338 | 0.6476 / 0.3248 | 0.4968 / 0.1400 |

Notes: GATE raw substantially improves association ranking and retrieval over
FastText, but its human-70 baseline-covered Spearman is slightly lower
(0.7969 vs 0.8115). The `arabiya` template raises human-70 covered Spearman to
0.8339 and editorial Spearman, but lowers association/retrieval; raw wins the
dev-only selection score `mean(editorial-dev NDCG@4, editorial-dev Recall@10,
association-50-dev Spearman)` = 0.7231 vs 0.7101 for `arabiya` (screen-template
results are kept separately). **No heldout metric was used to select raw vs
template.**

## 7. Stage C — hybrid weights (GATE raw + FastText)

`evaluate_hybrid.py` swept normalized cosine weights
`0.05,…,1.0` (`hybrid = w*GATE + (1-w)*FastText` on unit vectors) using dev
metrics only; grid full output is in
`results/hybrid-gate_arabert_v1__raw__fasttext.json`.

| Transformer weight `w` | Dev score | Dev editorial NDCG@4 | Dev Recall@10 | Dev Assoc-50 Spearman | Heldout editorial NDCG@4 | Heldout Recall@10 | Heldout human-70 Spearman |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0.00 (FastText) | 0.6624 | 0.8905 | 0.3396 | 0.7571 | 0.8852 | 0.3173 | 0.8115 |
| 0.25 | 0.7327 | 0.8986 | 0.4434 | 0.8562 | 0.9041 | 0.4038 | 0.8609 |
| **0.50 (selected)** | **0.7618** | **0.9037** | **0.5000** | **0.8816** | **0.9024** | **0.4135** | **0.8619** |
| 0.75 | 0.7531 | 0.8910 | 0.4811 | 0.8872 | 0.9005 | 0.3942 | 0.8406 |
| 1.00 (GATE only) | 0.7231 | 0.8876 | 0.4057 | 0.8761 | 0.8970 | 0.3558 | 0.7969 |

The hybrid beats both individual models on dev and confirms that ranking on
heldout editorial/human sets. The gain is largest over FastText on human-70
heldout (+0.054 Spearman, +0.063 Pearson) while retaining FastText's lexical
association strength.

## 8. Stage D — dimensionality and INT8 quantization (finalists only)

GATE raw 768d was tested with MRL prefix truncation (`dim=128/256/384/768`, L2
renormalized) and symmetric per-vector INT8 quantization (float32 scale;
`results/quantization-gate_arabert_v1__raw.json`). INT8 quality loss was
negligible at every tested dimension (e.g. dev NDCG 256d 0.8972 f32 vs 0.8923
int8; 384d unchanged 0.8883; 768d unchanged 0.8876). Compact hybrid variants
(GATE reduced/INT8 + FastText INT8, fixed dev-selected hybrid weight 0.5) are in
`results/hybrid-compact-gate_arabert_v1__raw__fasttext.json`:

| GATE dim (INT8) | Dev score | Assoc-50 Spearman | Human-70 Spearman (54) | Dev NDCG@4 | Dev Recall@10 | Heldout NDCG@4 | Heldout Recall@10 | Bytes/word (both models) |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 128 | 0.7603 | 0.8742 | 0.8424 | 0.8973 | 0.5094 | **0.9071** | **0.4135** | 436 |
| **256 (selected)** | **0.7649** | **0.8824** | **0.8660** | 0.8934 | **0.5189** | 0.9037 | 0.4038 | **564** |
| 384 | 0.7645 | 0.8853 | 0.8723 | 0.8989 | 0.5094 | 0.9008 | 0.4038 | 692 |
| 768 | 0.7618 | 0.8816 | 0.8619 | **0.9037** | 0.5000 | 0.9024 | 0.4135 | 1076 |

256d INT8 is the dev-selected sweet spot: essentially the same semantic quality
as native 768d hybrid (slightly better dev Recall@10, heldout NDCG 0.9037 vs
0.9024), at **564 B/word** total (existing 304 B FastText + 260 B GATE) instead
of 1,076 B/word. 128d is a viable storage-first fallback (436 B/word, 23% less
than 256d) with comparable heldout metrics but slightly lower dev score.

### Spelling/morphology diagnostic

Raw canonical/variant pair cosine diagnostic (`results/spelling-*.json`):
GATE raw full covers all 33 pairs, mean 0.8325 (min 0.4712; alef/hamza 0.9049,
article 0.8831, ya 0.8060, ta-marbuta 0.7643, alef-maqsura 0.7390). FastText
baseline covers 12 of these raw strings (mean 0.7146). Production already
resolves spelling variants to canonical lexicon entries before scoring, so the
offline embedding pipeline must likewise normalize/canonicalize each word
before embedding; raw tokenizer sensitivity should not be relied on.

## 9. Proximity calibration (dev-selected; runtime not changed)

Calibration does not alter ranking or winners; exact rank #1 stays 100%.
`evaluate_calibrations.py` evaluated 11 curves on baseline and the final hybrid
using the shared vocabulary (`results/calibration-*.json`).
`select_calibration.py` chooses on dev only:
`dev_score = editorial-dev high_positive_mean − weak_mean − zero_mean`.
Heldout values are confirmation only.

| Calibration on final hybrid 256d INT8 (w=0.5) | Dev high+ / weak / zero | Dev zero≥55 / weak≥55 | Heldout high+ / weak / zero | Calibrated Assoc-50 Spearman | Calibrated Human-70 Spearman |
| --- | ---: | ---: | ---: | ---: | ---: |
| `rank6_current` | 94.49 / 88.09 / 10.98 | 5.7% / 92.5% | 92.09 / 82.58 / 12.94 | 0.8821 | 0.8592 |
| `z_old` (center 2.4, scale 0.9) | 83.03 / 69.26 / 7.58 | 0% / 71.7% | 75.91 / 62.83 / 9.04 | 0.8656 | 0.8507 |
| `hybrid_min` (approved current) | 83.03 / 69.11 / 5.53 | 0% / 71.7% | 75.88 / 62.65 / 7.15 | 0.8679 | 0.8503 |
| `hybrid_geo` | 88.16 / 77.42 / 8.06 | 0% / 83.0% | 82.98 / 71.17 / 9.90 | 0.8667 | 0.8513 |
| **`hybrid_min_z3` (dev-selected)** | **76.05 / 59.60 / 3.26** | **0% / 56.6%** | **67.61 / 53.13 / 4.37** | **0.8655** | **0.8527** |

`hybrid_min_z3` uses the same rank6 cap with the z-score logistic center moved
from 2.4 to 3.0 (`scale 0.9`). It reduces weak/secondary associations scoring
≥55 from 71.7% to 56.6% (dev) and 62.7% to 53.1% (heldout), cuts unrelated
mean from 5.5 to 3.3 (dev) and 7.2 to 4.4 (heldout), and keeps high-positive
mean at 76.1 dev / 67.6 heldout (association strong 87.4, human strong 88.5),
with similar human-70 Spearman (0.8527 vs 0.8503) and assoc Spearman (0.8655 vs
0.8679). The tradeoff is ~7 points lower high-positive percentages. Current
`hybrid_min` already suppresses unrelated ≥55 to 0%, but still labels 71.7% of
editorial secondary associations warm; `hybrid_min_z3` is the recommended
calibration if the goal is fewer misleading warm readings. **No formula change
is applied to production in this research phase.** All calibration curves here
were computed on the shared 8,000-word evaluation vocabulary, not the full
20,030-word production lexicon; the recommended formula must be re-validated on
the full lexicon before any integration, because μ/σ/rank normalization changes
when the candidate set changes.

## 10. Storage and runtime resource projections

Measured baseline (current production data): 6.21 MiB for 20,030 × 300d int8 +
scales; lazy-load RSS delta 20.20 MiB; ranking init 24.6–44.6 ms; existing
20-player five-minute match CPU 2.58% of one core, peak RSS 130.63 MiB.
Storage bytes below are exact formulas; 50k–200k runtime figures are
**projections** from baseline (word-index overhead scaled; LRU cache 64) and
not measured production runs. Synthetic Node ranking measurements use the
production dot+sort algorithm shape (`results/ranking-projection-node.json`).

**Offline embedding generation time (measured and projected):** GATE raw
single-word encoding of the full 8,037 evaluation texts took **15.22 s encode +
1.21 s model load** on the local CPU (16 threads, batch 128; **1.89 s/1,000
texts**, `gate_arabert_v1__full__raw.json`). A cold screen run of 1,541 raw
texts took 9.04 s encode + 3.05 s load (5.87 s/1,000); the longer
`كلمة {word} في اللغة العربية` template took 64.38 s for 8,037 texts (8.01
s/1,000). Model2Vec static models encoded in about 0.05–0.06 s/1,000 on the
screen set. Projecting the selected raw GATE encoder at the measured full-run
throughput gives **~95 s at 50k**, **~189 s at 100k** and **~378 s at 200k**
(about 1.6 / 3.2 / 6.3 min on this 16-thread CPU; conservative cold-screen rate
~4.9 / 9.8 / 19.6 min). These are offline CPU figures, not Render runtime; no
GPU/CUDA was used. Quantization/truncation/hybrid assembly are negligible next
to transformer encoding at this scale but were not separately timed at 50k–200k.

**Runtime CPU/resources:** the hybrid has no neural inference at runtime; each
uncached ranking is a 556-dim int8 dot product + sort versus the baseline's
300-dim computation (about 1.85× dot-product work). Synthetic ranking shape at
20,030 words is **30.98 ms** (556d) versus 20.15 ms (300d) measured in the same
synthetic harness; the measured production baseline first-ranking latency was
24.6–44.6 ms including real index/cache setup. A full 20-player five-minute
hybrid match on Render Free was **not** re-measured, so runtime CPU/RSS in
production remains a projection until an approved integration benchmark.

| Recommended hybrid (`GATE 256d int8 + FastText 300d int8`, 564 B/word) | 20,030 words (formula) | 50,000 | 100,000 | 200,000 |
| --- | ---: | ---: | ---: | ---: |
| Raw vector+scale data MiB | 10.77 | 26.89 | 53.79 | 107.57 |
| LRU-64 ranking cache MiB (N×4×64) | 4.89 | 12.21 | 24.41 | 48.83 |
| Estimated lexicon RSS delta + full LRU MiB (projection) | 29.66 | 74.03 | 148.07 | 296.14 |
| Estimated total with 100 MiB Sahara baseline MiB (projection) | 129.66 | 174.03 | 248.07 | 396.14 |
| Synthetic Node ranking init ms (measured algorithm shape) | **30.98 ms** | **74.64 ms** | **208.16 ms** | **521.16 ms** |

The 200k projection is close enough to Render Free's 512 MB ceiling that a
production rollout should cap/configure the ranking LRU (e.g. 32) and re-measure
on Render; 50k–100k is comfortably within 512 MB in this projection. The
hybrid requires 556 dot-product dims per ranking (256 GATE + 300 FastText), but
inference is offline; production only stores precomputed INT8 vectors and
caches Uint32 ranks. Existing production data and dependencies remain
unchanged until approval. Full storage formula tables for dims 128–1024 are in
`results/storage-projections.json`.

## 11. Representative nearest-neighbour examples

Full machine-readable examples: `results/nearest-neighbours-examples.json`.
Top neighbours shown as `word (cosine)` from the 8k shared vocabulary.

| Secret | FastText baseline | Recommended hybrid (256d INT8 + FT, w=0.5) |
| --- | --- | --- |
| كتاب | مؤلف (0.63)، كتابا (0.59)، مقال (0.56)، رواية (0.53)، كتب (0.51) | كتابا (0.77)، كتب (0.71)، مؤلف (0.65)، كتبا (0.63)، مجلد (0.61) |
| مدرسة | ثانوية (0.63)، أكاديمية (0.57)، إعدادية (0.57)، مسجد (0.53)، معهد (0.53) | معلم (0.66)، تدريس (0.65)، تعليم (0.64)، مدرسين (0.63)، معلمات (0.63) |
| طبيب | طبيبة (0.67)، اختصاصي (0.66)، أطباء (0.62)، اخصائي (0.62)، استشاري (0.61) | طبيبة (0.79)، أطباء (0.76)، دكتور (0.73)، اخصائي (0.71)، اختصاصي (0.69) |
| كرة | لاعب (0.62)، سلة (0.58)، قدم (0.56)، رياضة (0.53)، منتخب (0.51) | لاعب (0.65)، رياضة (0.62)، مباراة (0.59)، مباريات (0.56)، رياضي (0.53) |
| حب | عشق (0.42)، بحب (0.39)، ورومانسيه (0.37)، ذم (0.36)، رومانسية (0.35) | بحب (0.67)، عشق (0.64)، محبة (0.58)، رومانسية (0.56)، ورومانسيه (0.53) |
| حاسوب | كمبيوتر (0.64)، مبرمج (0.56)، جهاز (0.54)، لابتوب (0.52)، محمول (0.51) | كمبيوتر (0.79)، لابتوب (0.61)، جهاز (0.54)، إنترنت (0.53)، مبرمج (0.50) |

Residual noise includes inflected/clitic forms (`كتابا`, `وبحر`, `لسوق`) present
in the accepted FastText-derived vocabulary; the hybrid improves everyday
association neighbours but lexicon cleaning would be a separate future task.

## 12. Licensing and redistribution

- **GATE-AraBert-v1 / ATM2:** Apache-2.0. Keep the model licence/attribution
  notice in research/build documentation; derived vectors can be distributed
  under Apache-2.0 terms with attribution; no copyleft. Full model weights are
  not committed to this repository.
- **FastText baseline and derived data:** CC BY-SA 3.0 for derived vectors
  (curated secrets CC BY 4.0); existing `data/qarrabet/NOTICE.md` and
  `public/licenses/` notices must remain. The hybrid contains FastText-derived
  values, so preserve the existing CC BY-SA obligations for that portion (the
  combined derived vector artifact should be treated as carrying CC BY-SA 3.0
  share-alike obligations for the FastText-derived portion) and the Apache-2.0
  attribution for GATE-derived vectors; do not drop attribution or imply
  FastText-origin data is Apache-only. This is a documentation assessment, not
  legal advice.
- **Evaluation data:** editorial-105 and association-50 are original CC BY 4.0;
  human-70 is Almarsoomi et al. CC BY 4.0; derived vocab lists from the FastText
  lexicon remain CC BY-SA 3.0 where applicable. Details in
  `research/qarrabet-v2/data/NOTICE.md`.
- **Excluded on licensing/access:** AraGemma-Embedding-300m (gated model file
  returned HTTP 401; base EmbeddingGemma is gated/manual with Gemma terms and
  derivative redistribution is unresolved), Swan (weights unavailable, GitHub
  repo 404), AraVec (no explicit LICENSE; "free to use" is ambiguous), and
  undeclared-license Arabic-STS-Matryoshka-V2. Qwen3-0.6B (Apache-2.0) and
  BGE-M3 (MIT) are license-compatible but were not locally benchmarked, so no
  production recommendation is made for them without evidence.

## 13. Recommendation and remaining limitations

**Recommended configuration (awaiting approval; not implemented):**
1. Build offline vectors for the existing 20,030-word accepted lexicon from
   **GATE-AraBert-v1** using canonical/single-word raw input, Matryoshka prefix
   **256 dimensions**, symmetric per-vector **INT8 + float32 scale** (260 B/word).
2. Keep the existing **FastText CC 300d INT8** vectors and score words as
   `0.5 × cosine(GATE_256) + 0.5 × cosine(FastText_300)` on unit vectors.
3. Keep true semantic ranking as the winner criterion and exact rank #1 = 100%.
   Evaluate **`hybrid_min_z3`** calibration for display (`min(rank6,
   z_old(center=3.0, scale=0.9))`, clamped 0–99, exact 100%) in a separate
   approved integration pass, first re-validating it on the full 20,030-word
   lexicon rather than the 8,000-word evaluation vocabulary.
4. Preserve both FastText/CC BY-SA and GATE/Apache-2.0 notices. Keep the ranking
   cache bounded and re-measure at 50k/100k/200k before increasing the
   dictionary; the 200k projection is near the 512 MB limit.

**Why this over the tested alternatives:** GATE alone improves association and
retrieval but slightly lowers human-70 covered correlation; FastText alone is
weaker on association/retrieval; the equal-weight hybrid improves both dev and
heldout metrics and the compact 256d INT8 version retains the quality at
564 B/word. Model2Vec static distilled models were eliminated at Stage A.
Qwen3-0.6B, BGE-M3, ATM2 and Arabic-MiniLM-L12 were not locally benchmarked
due download/weight budget; therefore this is the best **tested** configuration,
not a claim of superiority over untested models.

**Limitations:** editorial-105 is not human evaluation and its weak label
contains secondary associations; human-70 primary comparison has 54/70 baseline
coverage (full-70 transformer values are reported separately); network-limited
downloads prevented local testing of several strong candidates; 50k–200k
storage/runtime figures are projections and ranking times are synthetic JS
measurements, and the hybrid was not benchmarked in a live Render Free party;
calibration was evaluated on the 8,000-word offline vocabulary (not the full
20,030 lexicon) and not with live players; no production integration, model
commit or vector replacement was performed. See
`research/qarrabet-v2/results/final-recommendation.json` and
`research/qarrabet-v2/PROGRESS.md` for machine-readable decisions and resume
state.
