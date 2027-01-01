# Qarrabet V2 research data notices

Small machine-readable evaluation assets committed under
`research/qarrabet-v2/data/`. Model weights, embeddings and downloaded caches are
kept outside Git in a local work directory.

- **`editorial-gameplay-105.json`** — original editorial gameplay benchmark
  authored for this research phase (105 secrets, 420 pairs, 10 ambiguous
  entries), released under **CC BY 4.0**. It is an editorial/offline benchmark,
  **not** human evaluation results and not a player study.
- **`qarrabet-association-50.json`** — original Qarrabet author-authored silver
  association set (50 pairs), released under **CC BY 4.0**; copied unchanged
  from the standalone Qarrabet prototype.
- **`arabic-word-similarity-70.json`** — Arabic Word Semantic Similarity
  benchmark (70 pairs, human ratings), F. Almarsoomi, J. D. O'Shea, Z. Bandar,
  K. Crockett (2012), CC BY 4.0; copied unchanged with citation/DOI metadata in
  the file. Licence text is bundled at `public/licenses/CC-BY-4.0.txt`.
- **`eval-vocabulary-8000.json`**, **`eval-vocabulary-screen.json`**,
  **`eval-texts.json`**, **`eval-texts-screen.json`** — deterministic word
  lists derived from the Qarrabet accepted lexicon (`data/qarrabet/lexicon.json`).
  The underlying FastText Arabic Common Crawl vectors/data are **CC BY-SA 3.0**
  (see `data/qarrabet/NOTICE.md` and `public/licenses/CC-BY-SA-3.0.txt`); the
  300 curated secrets are CC BY 4.0. These derived word lists are likewise
  shared under CC BY-SA 3.0/CC BY 4.0 as applicable.
- **`spelling-variants.json`** — diagnostic spelling variants generated
  programmatically from curated secret words; original content CC BY 4.0.
- **`model-registry.json`** — metadata/links only; model weights remain under
  their respective licences (Apache-2.0, MIT, CC BY-SA 3.0 baseline, etc.).
  No model weights are redistributed in this repository by this research.
