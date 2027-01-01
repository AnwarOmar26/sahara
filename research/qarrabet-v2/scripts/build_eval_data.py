#!/usr/bin/env python3
"""Validate Qarrabet V2 evaluation datasets and build the shared vocabulary.

Outputs (research/qarrabet-v2/data):
  eval-vocabulary-8000.json  deterministic representative 8,000-word lexicon subset
  eval-texts.json            union of shared vocabulary and all benchmark/editorial words
  eval-splits.json           split manifest, provenance, validation summary
Only small machine-readable JSON is committed; large embeddings stay outside Git.
"""
from __future__ import annotations

import json
import random
import re
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "research" / "qarrabet-v2" / "data"
LEXICON = ROOT / "data" / "qarrabet" / "lexicon.json"
VOCAB_SIZE = 8000
SEED = 20270101

DIACRITICS = re.compile(r"[\u0640\u064B-\u065F\u0670\u06D6-\u06ED]")
INVISIBLE = re.compile(r"[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]")


def norm(text: str) -> str:
    s = unicodedata.normalize("NFKC", str(text))
    s = INVISIBLE.sub("", s)
    s = DIACRITICS.sub("", s).strip().lower()
    return re.sub(r"\s+", " ", s)


def load_pairs(filename: str) -> list[dict]:
    data = json.loads((OUT / filename).read_text(encoding="utf-8"))
    pairs = []
    for p in data["pairs"]:
        if "word1" in p:
            w1, w2, rating = p["word1"], p["word2"], p["rating"]
        else:
            w1, w2, rating = p["word1_ar"], p["word2_ar"], p["human_rating"]
        pairs.append({"id": p["id"], "word1": w1, "word2": w2, "rating": rating})
    return pairs


def main() -> None:
    errors: list[str] = []
    lex = json.loads(LEXICON.read_text(encoding="utf-8"))
    words: list[str] = lex["words"]
    key_to_word = {norm(w): w for w in words}
    key_to_index = {norm(w): i for i, w in enumerate(words)}
    secrets = lex["secrets"]

    editorial = json.loads((OUT / "editorial-gameplay-105.json").read_text(encoding="utf-8"))
    entries = editorial["entries"]
    allowed = set(editorial["scale"])
    seen_secrets = set()
    label_counts: dict[str, int] = {}
    ambiguous = 0
    for i, entry in enumerate(entries):
        secret = entry["secret"]
        if norm(secret) not in key_to_index:
            errors.append(f"editorial missing secret: {secret}")
        if norm(secret) in seen_secrets:
            errors.append(f"duplicate secret: {secret}")
        seen_secrets.add(norm(secret))
        if entry.get("ambiguous"):
            ambiguous += 1
        relations = entry.get("relations") or []
        if len(relations) != 4:
            errors.append(f"{secret}: expected 4 relations, got {len(relations)}")
        used = set()
        for word, label in relations:
            label_counts[label] = label_counts.get(label, 0) + 1
            if label not in allowed:
                errors.append(f"{secret}: invalid label {label}")
            if norm(word) not in key_to_index:
                errors.append(f"{secret}: relation word missing from lexicon: {word}")
            if norm(word) == norm(secret) or norm(word) in used:
                errors.append(f"{secret}: duplicate/self relation {word}")
            used.add(norm(word))
        if i % 2 == 0 and entry.get("split") not in (None, "dev"):
            errors.append(f"{secret}: conflicting split")
        if i % 2 == 1 and entry.get("split") not in (None, "heldout"):
            errors.append(f"{secret}: conflicting split")
    dev_count = sum(1 for i in range(len(entries)) if i % 2 == 0)
    entry_splits = {
        "dev": [e["secret"] for i, e in enumerate(entries) if i % 2 == 0],
        "heldout": [e["secret"] for i, e in enumerate(entries) if i % 2 == 1],
    }
    categories = sorted({e["category"] for e in entries})
    if len(entries) < 100:
        errors.append(f"editorial entries {len(entries)} < 100")

    human = load_pairs("arabic-word-similarity-70.json")
    assoc = load_pairs("qarrabet-association-50.json")
    for name, pairs in [("human-70", human), ("assoc-50", assoc)]:
        for p in pairs:
            if norm(p["word1"]) not in key_to_index or norm(p["word2"]) not in key_to_index:
                pass  # OOV pairs are expected; coverage is reported below
    baseline_covered = {
        "human-70": sum(
            1 for p in human if norm(p["word1"]) in key_to_index and norm(p["word2"]) in key_to_index
        ),
        "assoc-50": sum(
            1 for p in assoc if norm(p["word1"]) in key_to_index and norm(p["word2"]) in key_to_index
        ),
    }

    # Required words: all secrets, editorial words, and every benchmark pair word
    # that exists in the baseline lexicon (coverage words included in vocab).
    required_keys: set[str] = set()
    for s in secrets:
        required_keys.add(norm(s["word"]))
    for entry in entries:
        required_keys.add(norm(entry["secret"]))
        for word, _ in entry["relations"]:
            required_keys.add(norm(word))
    for p in human + assoc:
        for w in (p["word1"], p["word2"]):
            if norm(w) in key_to_index:
                required_keys.add(norm(w))
    required_keys = {k for k in required_keys if k in key_to_index}

    remaining = [i for i, w in enumerate(words) if norm(w) not in required_keys]
    need = VOCAB_SIZE - len(required_keys)
    if need < 0:
        errors.append(f"required words {len(required_keys)} exceed vocabulary size {VOCAB_SIZE}")
        need = 0
    rng = random.Random(SEED)
    # Stratified sampling across four lexicon-order frequency/rank quartiles.
    bounds = [0, 5000, 10000, 15000, len(words)]
    bins = [[i for i in remaining if bounds[b] <= i < bounds[b + 1]] for b in range(4)]
    picks: list[int] = []
    per_bin = [need // 4 + (1 if b < need % 4 else 0) for b in range(4)]
    for b in range(4):
        take = min(per_bin[b], len(bins[b]))
        picks.extend(rng.sample(bins[b], take))
    if len(picks) < need:
        leftover = [i for b in bins for i in b if i not in set(picks)]
        picks.extend(rng.sample(leftover, need - len(picks)))
    vocab_indices = sorted({key_to_index[k] for k in required_keys} | set(picks))
    vocab = [words[i] for i in vocab_indices]
    if len(vocab) != VOCAB_SIZE:
        errors.append(f"vocabulary count {len(vocab)} != {VOCAB_SIZE}")

    # Smaller Stage-A screening vocabulary (all required words + stratified fill).
    screen_size = 1500
    screen_rng = random.Random(SEED + 1)
    screen_need = max(0, screen_size - len(required_keys))
    screen_picks: list[int] = []
    screen_bounds = [0, 5000, 10000, 15000, len(words)]
    screen_bins = [
        [i for i in remaining if screen_bounds[b] <= i < screen_bounds[b + 1]]
        for b in range(4)
    ]
    screen_per_bin = [
        screen_need // 4 + (1 if b < screen_need % 4 else 0) for b in range(4)
    ]
    for b in range(4):
        take = min(screen_per_bin[b], len(screen_bins[b]))
        screen_picks.extend(screen_rng.sample(screen_bins[b], take))
    if len(screen_picks) < screen_need:
        picked = set(screen_picks)
        leftover = [i for b in screen_bins for i in b if i not in picked]
        screen_picks.extend(screen_rng.sample(leftover, screen_need - len(screen_picks)))
    screen_vocab = [words[i] for i in sorted({key_to_index[k] for k in required_keys} | set(screen_picks))]
    (OUT / "eval-vocabulary-screen.json").write_text(
        json.dumps(
            {
                "id": "qarrabet-v2-eval-vocabulary-screen",
                "description": "Stage-A screening vocabulary (~1500 words, same required words as full vocab).",
                "seed": SEED + 1,
                "count": len(screen_vocab),
                "words": screen_vocab,
            },
            ensure_ascii=False,
            indent=1,
        )
        + "\n",
        encoding="utf-8",
    )
    vocab_json = {
        "id": "qarrabet-v2-eval-vocabulary-8000",
        "description": "Deterministic shared representative vocabulary for Qarrabet V2 model comparison.",
        "source": "data/qarrabet/lexicon.json accepted words (FastText-derived; see data/qarrabet/NOTICE.md)",
        "seed": SEED,
        "count": len(vocab),
        "required_words_before_sampling": len(required_keys),
        "words": vocab,
    }
    (OUT / "eval-vocabulary-8000.json").write_text(
        json.dumps(vocab_json, ensure_ascii=False, indent=1) + "\n", encoding="utf-8"
    )

    # Spelling/morphology tokenizer sensitivity diagnostic: canonical word vs
    # article/hamza/ta-marbuta/alef-maqsura spelling variant (raw text only;
    # production resolves variants to canonical lexicon entries before embedding).
    rule_candidates: dict[str, list[dict]] = {
        "alef_hamza": [],
        "ta_marbuta": [],
        "alef_maqsura": [],
        "ya": [],
        "article": [],
    }
    seen_bases = set()
    for s in secrets:
        w = s["word"]
        if w in seen_bases:
            continue
        variant = None
        rule = None
        if w[0] in "أإآ":
            candidate = "ا" + w[1:]
            if candidate != w:
                variant, rule = candidate, "alef_hamza"
        elif w.endswith("ة"):
            candidate = w[:-1] + "ه"
            if candidate != w:
                variant, rule = candidate, "ta_marbuta"
        elif w.endswith("ى"):
            candidate = w[:-1] + "ي"
            if candidate != w:
                variant, rule = candidate, "alef_maqsura"
        elif w.endswith("ي") and len(w) >= 3:
            candidate = w[:-1] + "ى"
            if candidate != w:
                variant, rule = candidate, "ya"
        elif len(w) >= 2:
            variant, rule = "ال" + w, "article"
        if variant and rule and len(rule_candidates[rule]) < 8:
            rule_candidates[rule].append({"word": w, "variant": variant, "rule": rule, "category": s["category"]})
            seen_bases.add(w)
    spelling_pairs = [p for rule in ("alef_hamza", "ta_marbuta", "alef_maqsura", "ya", "article") for p in rule_candidates[rule]]
    (OUT / "spelling-variants.json").write_text(
        json.dumps(
            {
                "id": "qarrabet-v2-spelling-variants",
                "description": "Diagnostic canonical/variant spelling pairs from curated secrets; production resolves variants to canonical lexicon keys before embedding/ranking.",
                "count": len(spelling_pairs),
                "pairs": spelling_pairs,
            },
            ensure_ascii=False,
            indent=1,
        )
        + "\n",
        encoding="utf-8",
    )

    # Union of text keys to embed once per model/configuration.
    texts = list(vocab)
    seen_texts = set(texts)
    for entry in entries:
        for w in [entry["secret"], *[x[0] for x in entry["relations"]]]:
            if w not in seen_texts:
                seen_texts.add(w)
                texts.append(w)
    for p in human + assoc:
        for w in (p["word1"], p["word2"]):
            if w not in seen_texts:
                seen_texts.add(w)
                texts.append(w)
    for p in spelling_pairs:
        for w in (p["word"], p["variant"]):
            if w not in seen_texts:
                seen_texts.add(w)
                texts.append(w)
    (OUT / "eval-texts.json").write_text(
        json.dumps(
            {
                "id": "qarrabet-v2-eval-texts",
                "description": "Union of shared vocabulary and all benchmark/editorial word strings.",
                "count": len(texts),
                "texts": texts,
            },
            ensure_ascii=False,
            indent=1,
        )
        + "\n",
        encoding="utf-8",
    )
    benchmark_words: list[str] = []
    for entry in entries:
        benchmark_words.extend([entry["secret"], *[x[0] for x in entry["relations"]]])
    for p in human + assoc:
        benchmark_words.extend([p["word1"], p["word2"]])
    screen_set = set(screen_vocab)
    screen_extra = dict.fromkeys(benchmark_words + [p["variant"] for p in spelling_pairs] + [p["word"] for p in spelling_pairs])
    screen_texts = list(screen_vocab) + [
        w for w in screen_extra if w not in screen_set
    ]
    (OUT / "eval-texts-screen.json").write_text(
        json.dumps(
            {
                "id": "qarrabet-v2-eval-texts-screen",
                "description": "Union of screening vocabulary and all benchmark/editorial word strings.",
                "count": len(screen_texts),
                "texts": screen_texts,
            },
            ensure_ascii=False,
            indent=1,
        )
        + "\n",
        encoding="utf-8",
    )

    manifest = {
        "id": "qarrabet-v2-evaluation-splits",
        "datasets": {
            "editorial-gameplay-105": {
                "file": "editorial-gameplay-105.json",
                "secrets": len(entries),
                "categories": len(categories),
                "pairs": sum(len(e["relations"]) for e in entries),
                "label_counts": label_counts,
                "ambiguous_secrets": ambiguous,
                "split_rule": "even 0-based entry index = dev; odd = heldout",
                "splits": entry_splits,
            },
            "qarrabet-association-50": {
                "file": "qarrabet-association-50.json",
                "role": "dev silver",
                "pairs": len(assoc),
                "baseline_covered_pairs": baseline_covered["assoc-50"],
            },
            "arabic-word-similarity-70": {
                "file": "arabic-word-similarity-70.json",
                "role": "heldout human (do not tune on this set)",
                "pairs": len(human),
                "baseline_covered_pairs": baseline_covered["human-70"],
            },
        },
        "vocabulary": {
            "file": "eval-vocabulary-8000.json",
            "count": len(vocab),
            "seed": SEED,
            "required_words": len(required_keys),
            "screen_file": "eval-vocabulary-screen.json",
            "screen_count": len(screen_vocab),
            "screen_seed": SEED + 1,
        },
        "texts": {
            "file": "eval-texts.json",
            "count": len(texts),
            "screen_file": "eval-texts-screen.json",
            "screen_count": len(screen_texts),
        },
        "validation_errors": errors,
    }
    (OUT / "eval-splits.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=1) + "\n", encoding="utf-8"
    )
    print(
        json.dumps(
            {
                "ok": not errors,
                "errors": errors[:20],
                "editorial": {"secrets": len(entries), "dev": dev_count, "heldout": len(entries) - dev_count, "categories": len(categories), "ambiguous": ambiguous, "labels": label_counts},
                "baseline_covered": baseline_covered,
                "vocab": len(vocab),
                "screen_vocab": len(screen_vocab),
                "texts": len(texts),
                "screen_texts": len(screen_texts),
            },
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    main()
