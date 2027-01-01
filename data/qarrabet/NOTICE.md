# قرّبت! runtime data notices

The files in this folder are the unchanged runtime dataset from the standalone
Qarrabet Phase 2 prototype (commit `cbff511`) and are used by Sahara's 19th game
`qarrabet` (قرّبت!). They are loaded lazily on the server and never sent to
clients.

## FastText Arabic Common Crawl vectors — CC BY-SA 3.0

`lexicon.json`, `vectors.bin` and `scales.bin` are derived from:

- **FastText Arabic Common Crawl word vectors** (`cc.ar.300.vec.gz`, first
  100,000 Arabic-script tokens; original ranks 0–106,198 of a 2,000,000-token
  vocabulary).
  - Source: <https://fasttext.cc/docs/en/crawl-vectors.html> and
    <https://dl.fbaipublicfiles.com/fasttext/vectors-crawl/cc.ar.300.vec.gz>
  - Licence: **Creative Commons Attribution-ShareAlike 3.0 Unported
    (CC BY-SA 3.0)**, <https://creativecommons.org/licenses/by-sa/3.0/>. The
    full licence text ships at
    [`/licenses/CC-BY-SA-3.0.txt`](/licenses/CC-BY-SA-3.0.txt) (source copy:
    `public/licenses/CC-BY-SA-3.0.txt`).
  - Attribution: FastText Arabic Common Crawl vectors by the fastText team /
    Facebook AI Research (P. Bojanowski, E. Grave, A. Joulin, T. Mikolov,
    “Enriching Word Vectors with Subword Information”, TACL 2017; E. Grave,
    P. Bojanowski, P. Gupta, A. Joulin, T. Mikolov, “Learning Word Vectors for
    157 Languages”, LREC 2018).
  - Changes made for Qarrabet: a bounded slice of the first 100,000
    Arabic-script tokens was extracted; 20,000 base words were selected from
    that frequency-ordered vocabulary with stopword, article/clitic and suffix
    heuristics; 30 curated secret words were force-included; vectors were L2
    normalised and quantised to signed int8 with one float32 scale per word.
    The lexicon stores words, secret indices/categories and rank-mode metadata;
    per-secret rankings and calibration statistics are computed lazily at
    runtime on the server and are not part of the shipped data. No other
    changes were made to the derived files.
  - The derived runtime files (`lexicon.json`, `vectors.bin`, `scales.bin`) are
    distributed under **CC BY-SA 3.0**. If you redistribute them or adapted
    versions, keep this attribution and share the derived data under the same
    licence.

## Curated secret list — CC BY 4.0

The 300 MSA secret words across 15 categories included in `lexicon.json` are
original Qarrabet content, released under CC BY 4.0
(<https://creativecommons.org/licenses/by/4.0/>; local copy:
`public/licenses/CC-BY-4.0.txt` and `/licenses/CC-BY-4.0.txt`).

## Files and checksums

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `lexicon.json` | 417,783 | `17e4791a99f40908b6deda436dc1b0a6ebd5a7513c23917664f718656f8db043` |
| `vectors.bin` | 6,009,000 | `a567ebe761701e6ca6512eefa0173b321e675f0b7e0c6efb64413c86f5b4b460` |
| `scales.bin` | 80,120 | `00853b20823629a90bbf80a1738cb47c97fcaecf11a6b28342c77166629dd31c` |

`BUILD.json` records the original build metadata from the prototype. The
committed dataset files are byte-identical to the standalone prototype's
derived files (`lexicon.json` uses the original CRLF line endings; `.gitattributes`
marks these paths `-text`/`binary` so checkouts preserve the exact checksums
above).
