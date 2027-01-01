#!/usr/bin/env node
/**
 * Lightweight content validation for all local banks.
 * Run: node --import tsx scripts/validate-content.mjs [--json]
 */
import {
  artistWords,
  baraBank,
  bluffBank,
  careers,
  coinBank,
  courtBank,
  curated,
  imported,
  original,
  partyBluff,
  partyQuiz,
  laughBank,
  messageBank,
  missionBank,
  prompts,
  spectrumBank,
  tabooBank,
  thirtyExpansion,
} from "../server/banks.ts";
import { contentKey } from "../server/content.ts";
import { messageKeywordKey } from "../server/games/message.ts";
import { QarrabetLexicon } from "../server/games/qarrabetLexicon.ts";
import { normalizeArabic } from "../server/games/qarrabetText.ts";
import {
  HOTPOTATO_DIFFICULTIES,
  generateHotpotatoChallenge,
  hotpotatoTypes,
  solveHotpotatoChallenge,
  validateHotpotatoAnswer,
} from "../server/games/hotpotatoChallenges.ts";

const errors = [];
const warnings = [];
const fail = (bank, id, message) => errors.push(`${bank}${id ? `[${id}]` : ""}: ${message}`);
const isArabic = (s) => /[\u0621-\u064a]/.test(String(s || ""));
const cleanText = (s) => typeof s === "string" && s.trim() === s && s.length > 0;

function uniqueBy(bank, items, key, label = key) {
  const seen = new Map();
  for (const item of items) {
    const k = key(item);
    if (!k) {
      fail(bank, item?.id, `empty ${label}`);
      continue;
    }
    if (seen.has(k)) fail(bank, item?.id || item, `duplicate ${label} with ${seen.get(k)}`);
    else seen.set(k, item?.id || item);
  }
}
function countBy(items, key) {
  return items.reduce((acc, item) => {
    const k = typeof key === "function" ? key(item) : item[key];
    acc[k] = (acc[k] || 0) + 1;
    return acc;
  }, {});
}

// Quiz banks: exactly four distinct options with one matching answer.
for (const [name, bank] of [["curated", curated], ["partyQuiz", partyQuiz]]) {
  uniqueBy(name, bank, (q) => q.id, "id");
  uniqueBy(name, bank, (q) => contentKey(q.question), "normalized question");
  for (const q of bank) {
    if (!cleanText(q.question) || !cleanText(q.answer) || !isArabic(q.question))
      fail(name, q.id, "missing question/answer or non-Arabic question");
    if (!["easy", "medium", "hard"].includes(q.difficulty))
      fail(name, q.id, `invalid difficulty ${q.difficulty}`);
    if (!Array.isArray(q.options) || q.options.length !== 4) {
      fail(name, q.id, "expected exactly four options");
      continue;
    }
    if (new Set(q.options.map((o) => contentKey(o))).size !== 4)
      fail(name, q.id, "duplicate options");
    if (q.options.filter((o) => o === q.answer).length !== 1)
      fail(name, q.id, "answer must appear once in options");
    if (q.options.some((o) => !cleanText(o)))
      fail(name, q.id, "option missing");
  }
}
uniqueBy("imported", imported, (q) => q.id, "id");
uniqueBy("imported", imported, (q) => contentKey(q.question), "normalized question");
for (const q of imported) {
  if (!cleanText(q.question) || !cleanText(q.answer))
    fail("imported", q.id, "missing question/answer");
  if (!["easy", "medium", "hard"].includes(q.difficulty))
    fail("imported", q.id, `invalid difficulty ${q.difficulty}`);
  if (!["football", "clash", "general"].includes(q.category))
    fail("imported", q.id, `invalid category ${q.category}`);
}
const allQuizKeys = new Map();
for (const [name, bank] of [["curated", curated], ["partyQuiz", partyQuiz], ["imported", imported]]) {
  for (const q of bank) {
    const k = contentKey(q.question);
    const previous = allQuizKeys.get(k);
    if (previous && previous.id !== q.id && previous.name !== name)
      warnings.push(`cross-pool quiz question: ${previous.name}/${previous.id} and ${name}/${q.id}`);
    else if (!previous) allQuizKeys.set(k, { name, id: q.id });
  }
}

// Bluff banks.
for (const [name, bank] of [["bluffBank", bluffBank], ["partyBluff", partyBluff]]) {
  uniqueBy(name, bank, (q) => q.id, "id");
  uniqueBy(name, bank, (q) => contentKey(q.question), "normalized question");
  for (const q of bank) {
    if (!cleanText(q.question) || !cleanText(q.answer) || !isArabic(q.question))
      fail(name, q.id, "missing question/answer or non-Arabic question");
    if (!["easy", "medium", "hard"].includes(q.difficulty))
      fail(name, q.id, `invalid difficulty ${q.difficulty}`);
    if (name === "partyBluff" && q.category !== "party")
      fail(name, q.id, `party category expected, got ${q.category}`);
  }
}

// Coins.
uniqueBy("coins", coinBank, (q) => q.id, "id");
uniqueBy("coins", coinBank, (q) => contentKey(q.question), "normalized question");
for (const q of coinBank) {
  if (!cleanText(q.question) || !isArabic(q.question)) fail("coins", q.id, "missing/non-Arabic question");
  if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer > 999_999_999_999)
    fail("coins", q.id, `invalid numeric answer ${q.answer}`);
  if (!cleanText(q.category)) fail("coins", q.id, "missing category");
  if (q.difficulty && !["easy", "medium", "hard"].includes(q.difficulty))
    fail("coins", q.id, `invalid difficulty ${q.difficulty}`);
  if (q.difficulty === "easy" && !q.easy) fail("coins", q.id, "easy difficulty missing easy flag");
}

// Taboo.
uniqueBy("taboo", tabooBank, (q) => contentKey(q.word), "normalized word");
const genericTabooFiller = new Set([
  "كلمة", "اسم", "شيء", "حكي", "وصف", "معنى", "تخمين", "سؤال", "جواب",
  "حزر", "تلميح", "إشارة", "جملة", "نقطة", "فريق", "دور", "لغة", "حرف",
  "صوت", "حركة", "شكل", "لون", "مكان", "زمان", "شخص", "لعبة", "فكرة",
]);
const forbiddenUse = new Map();
for (const q of tabooBank) {
  if (!cleanText(q.word) || !isArabic(q.word)) fail("taboo", q.id, "missing/non-Arabic word");
  if (!Array.isArray(q.forbidden) || q.forbidden.length !== 5)
    fail("taboo", q.id, "expected five forbidden words");
  else {
    const keys = q.forbidden.map(contentKey);
    if (new Set(keys).size !== 5) fail("taboo", q.id, "duplicate forbidden words");
    if (keys.includes(contentKey(q.word))) fail("taboo", q.id, "forbidden list contains answer word");
    if (q.forbidden.some((w) => !cleanText(w) || !isArabic(w)))
      fail("taboo", q.id, "forbidden word missing/non-Arabic");
    const answerTokens = q.word.split(/\s+/).map(contentKey).filter(Boolean);
    if (answerTokens.length > 1 && keys.some((k) => answerTokens.includes(k)))
      fail("taboo", q.id, "forbidden list contains a word from the answer");
    if (q.id?.startsWith("taboo-exp-")) {
      const filler = q.forbidden.filter((w) => genericTabooFiller.has(w));
      if (filler.length) fail("taboo", q.id, `generic filler forbidden: ${filler.join(", ")}`);
    }
    for (const k of keys) forbiddenUse.set(k, (forbiddenUse.get(k) || 0) + 1);
  }
}

// Drawing and artist banks.
uniqueBy("artist", artistWords, contentKey, "normalized word");
uniqueBy("drawing", prompts, contentKey, "normalized prompt");
for (const w of artistWords)
  if (!cleanText(w) || !isArabic(w)) fail("artist", "?", `invalid word ${JSON.stringify(w)}`);
for (const w of prompts)
  if (!cleanText(w) || !isArabic(w)) fail("drawing", "?", `invalid prompt ${JSON.stringify(w)}`);
const bothDrawing = new Set(artistWords.map(contentKey));
const overlap = prompts.filter((p) => bothDrawing.has(contentKey(p)));
if (overlap.length) fail("drawing/artist", "?", `pairs overlap: ${overlap.slice(0, 3).join(", ")}`);

// Bara.
uniqueBy("bara", baraBank, (t) => t.name, "category");
for (const topic of baraBank) {
  if (!cleanText(topic.name) || !isArabic(topic.name)) fail("bara", topic.name, "invalid category name");
  if (!Array.isArray(topic.items) || topic.items.length < 8)
    fail("bara", topic.name, "category has fewer than 8 words");
  uniqueBy(`bara/${topic.name}`, topic.items, contentKey, "normalized word");
  for (const w of topic.items)
    if (!cleanText(w)) fail(`bara/${topic.name}`, "?", `invalid word ${JSON.stringify(w)}`);
}

// Thirty (original plus expansion).
for (const cat of ["football", "clash", "general"]) {
  for (const [label, rows] of [
    ["Q", original.Q[cat]],
    ["HARD", original.HARD[cat]],
    ["A", original.A[cat]],
  ]) {
    if (!Array.isArray(rows)) {
      fail("thirty", `${label}.${cat}`, "missing bank");
      continue;
    }
    uniqueBy(`thirty.${label}.${cat}`, rows, (row) => contentKey(row[0]), "normalized prompt");
    for (const row of rows) {
      if (!cleanText(row[0]) || !row[0]) fail("thirty", `${label}.${cat}`, "empty prompt");
      if (titleMissing(row)) fail("thirty", `${label}.${cat}`, `missing answer for ${row[0]}`);
    }
  }
  for (const difficulty of ["easy", "medium", "hard"]) {
    for (const item of thirtyExpansion.knowledge[cat]?.[difficulty] || []) {
      if (!cleanText(item.question) || !cleanText(item.answer))
        fail("thirty-expansion", cat, "empty knowledge item");
    }
    for (const item of thirtyExpansion.auction[cat]?.[difficulty] || []) {
      if (!cleanText(item.question) || !Array.isArray(item.answers) || item.answers.length < 3)
        fail("thirty-expansion", cat, "invalid auction item");
    }
  }
}
for (const difficulty of ["easy", "medium", "hard"]) {
  uniqueBy(`thirty.FOOTBALL_CAREERS.${difficulty}`, original.FOOTBALL_CAREERS[difficulty], (row) => contentKey(row[0]), "normalized prompt");
  for (const item of thirtyExpansion.careers[difficulty] || []) {
    if (!cleanText(item.clue) || !cleanText(item.answer))
      fail("thirty-expansion", "careers", "empty career clue");
  }
}
function titleMissing(row) {
  return !row[1] || (Array.isArray(row[1]) ? row[1].length === 0 : !String(row[1]).trim());
}

// Career.
uniqueBy("career", careers, (c) => c.id, "id");
uniqueBy("career", careers, (c) => contentKey(c.name), "normalized player name");
uniqueBy("career", careers, (c) => contentKey(c.ar), "normalized Arabic name");
for (const c of careers) {
  if (!cleanText(c.name) || !cleanText(c.ar) || !isArabic(c.ar))
    fail("career", c.id, "missing Latin/Arabic name");
  if (!Number.isInteger(c.born) || c.born < 1950 || c.born > 2015)
    fail("career", c.id, `invalid birth year ${c.born}`);
  if (!["Attack", "Midfield", "Defender", "Goalkeeper"].includes(c.position))
    fail("career", c.id, `invalid position ${c.position}`);
  if (!["easy", "medium", "hard", "expert"].includes(c.level))
    fail("career", c.id, `invalid level ${c.level}`);
  if (!Array.isArray(c.clubs) || c.clubs.length < 3) {
    fail("career", c.id, "fewer than three clubs");
    continue;
  }
  c.clubs.forEach((club, i) => {
    if (!cleanText(club.club)) fail("career", c.id, "empty club name");
    if (!Number.isInteger(club.year) || club.year < 1990 || club.year > 2026)
      fail("career", c.id, `invalid club year ${club.year}`);
    if (i && club.year < c.clubs[i - 1].year)
      fail("career", c.id, "clubs not chronological");
    if (i && club.club === c.clubs[i - 1].club)
      fail("career", c.id, "consecutive duplicate club");
  });
}

// Hot Potato interactive procedural challenges: 15 distinct mechanics, each
// generated for every difficulty and independently solved/validated.
uniqueBy("hotpotato", hotpotatoTypes, (t) => t.id, "type id");
if (hotpotatoTypes.length !== 15)
  fail("hotpotato", "", `expected 15 challenge types, got ${hotpotatoTypes.length}`);
let hotpotatoVaried = 0;
let hotpotatoSamples = 0;
function hotpotatoRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}
for (const type of hotpotatoTypes) {
  if (!cleanText(type.title) || !isArabic(type.title))
    fail("hotpotato", type.id, "missing Arabic title");
  const variants = new Set();
  for (const difficulty of HOTPOTATO_DIFFICULTIES) {
    for (let sample = 0; sample < 12; sample++) {
      const gen = generateHotpotatoChallenge(
        type.id,
        difficulty,
        hotpotatoRng(
          1000 + type.id.length * 97 + difficulty.length * 13 + sample * 7919,
        ),
      );
      hotpotatoSamples++;
      variants.add(
        JSON.stringify({
          publicData: gen.publicData,
          showMs: gen.showMs,
          waitMs: gen.waitMs,
          reactionWindowMs: gen.reactionWindowMs,
        }),
      );
      if (gen.type !== type.id)
        fail("hotpotato", type.id, "generator returned another type");
      if (gen.title !== type.title)
        fail("hotpotato", type.id, "generator title mismatch");
      for (const text of [gen.publicData.prompt, gen.answerData.prompt]) {
        if (!cleanText(text) || !isArabic(text))
          fail("hotpotato", type.id, "missing Arabic prompt");
        if (/[{}]/.test(String(text)))
          fail("hotpotato", type.id, "unresolved placeholder");
        if (String(text).length > 130)
          fail("hotpotato", type.id, "prompt too long");
      }
      if (/answerKey/.test(JSON.stringify(gen.publicData)))
        fail("hotpotato", type.id, "answer key leaked into public data");
      const answer = solveHotpotatoChallenge(
        { type: gen.type, ...gen.publicData },
        { sequence: gen.publicData.sequence },
      );
      if (
        validateHotpotatoAnswer(
          type.id,
          gen.answerData,
          gen.answerKey,
          answer,
        ) !== "correct"
      )
        fail("hotpotato", type.id, "solver answer is not accepted");
      if (
        validateHotpotatoAnswer(
          type.id,
          gen.answerData,
          gen.answerKey,
          undefined,
        ) !== "invalid"
      )
        fail("hotpotato", type.id, "incomplete answer is not rejected");
    }
  }
  if (variants.size > 1) hotpotatoVaried++;
}
if (hotpotatoVaried !== 15)
  fail(
    "hotpotato",
    "",
    `expected procedural variation in all 15 types, got ${hotpotatoVaried}`,
  );
if (hotpotatoSamples !== 15 * 3 * 12)
  fail("hotpotato", "", `unexpected sample count ${hotpotatoSamples}`);

// Wave spectrum pairs: 150+ unique, coherent Arabic opposites.
uniqueBy("wave", spectrumBank, (p) => p.id, "id");
if (spectrumBank.length < 150)
  fail("wave", "", `expected at least 150 spectrum pairs, got ${spectrumBank.length}`);
uniqueBy(
  "wave",
  spectrumBank,
  (p) => [contentKey(p.left), contentKey(p.right)].sort().join("|"),
  "unordered pair",
);
for (const pair of spectrumBank) {
  for (const side of [pair.left, pair.right]) {
    if (!cleanText(side) || !isArabic(side))
      fail("wave", pair.id, "missing/non-Arabic side");
    if (String(side).length > 28)
      fail("wave", pair.id, `side too long: ${side}`);
  }
  if (contentKey(pair.left) === contentKey(pair.right))
    fail("wave", pair.id, "identical spectrum sides");
}

// Laugh prompts: 250+ original Arabic comedy prompts.
uniqueBy("laugh", laughBank, (p) => p.id, "id");
uniqueBy("laugh", laughBank, (p) => contentKey(p.prompt), "normalized prompt");
if (laughBank.length < 250)
  fail("laugh", "", `expected at least 250 laugh prompts, got ${laughBank.length}`);
for (const item of laughBank) {
  if (!cleanText(item.prompt) || !isArabic(item.prompt))
    fail("laugh", item.id, "missing/non-Arabic prompt");
  if (item.prompt.length > 120) fail("laugh", item.id, "prompt too long");
}

// Court cases: 150+ unique Arabic cases, each with 2+ coherent, distinct evidence lines.
uniqueBy("court", courtBank, (c) => c.id, "id");
uniqueBy("court", courtBank, (c) => contentKey(c.title), "normalized title");
if (courtBank.length < 150)
  fail("court", "", `expected at least 150 court cases, got ${courtBank.length}`);
const cjk = /[\u3000-\u9fff]/;
for (const item of courtBank) {
  for (const [label, value] of [
    ["title", item.title],
    ["charge", item.charge],
  ]) {
    if (!cleanText(value) || !isArabic(value))
      fail("court", item.id, `missing/non-Arabic ${label}`);
    if (cjk.test(String(value))) fail("court", item.id, `CJK text in ${label}`);
    if (String(value).length > 90) fail("court", item.id, `${label} too long`);
  }
  if (!Array.isArray(item.evidence) || item.evidence.length < 2) {
    fail("court", item.id, "fewer than two evidence lines");
    continue;
  }
  uniqueBy(
    "court/" + item.id,
    item.evidence,
    (e) => contentKey(e),
    "evidence",
  );
  for (const line of item.evidence) {
    if (!cleanText(line) || !isArabic(line))
      fail("court", item.id, "missing/non-Arabic evidence");
    if (cjk.test(String(line))) fail("court", item.id, "CJK text in evidence");
    if (String(line).length < 12 || String(line).length > 140)
      fail("court", item.id, `evidence length out of range: ${line}`);
  }
}

// Secret Message private keywords: 500+ unique guessable Arabic words/phrases.
uniqueBy("message", messageBank, (w) => w.id, "id");
uniqueBy("message", messageBank, (w) => contentKey(w.word), "normalized keyword");
uniqueBy(
  "message",
  messageBank,
  (w) => messageKeywordKey(w.word),
  "obvious-variant keyword",
);
if (messageBank.length < 900)
  fail("message", "", `expected reviewed 900+ secret keywords, got ${messageBank.length}`);
for (const item of messageBank) {
  if (!cleanText(item.word) || !isArabic(item.word))
    fail("message", item.id, "missing/non-Arabic keyword");
  if (/[^\u0600-\u06FF\s]/.test(String(item.word || "")))
    fail("message", item.id, "non-Arabic characters in keyword");
  if (String(item.word || "").length < 2 || String(item.word || "").length > 20)
    fail("message", item.id, "keyword length out of range");
  if (/\s{2,}/.test(String(item.word || "")))
    fail("message", item.id, "double spaces in keyword");
  if (!messageKeywordKey(item.word) || messageKeywordKey(item.word).length < 2)
    fail("message", item.id, "empty obvious-variant keyword");
}

// Secret Mission private missions: 200+ unique Arabic social missions.
uniqueBy("mission", missionBank, (m) => m.id, "id");
uniqueBy("mission", missionBank, (m) => contentKey(m.text), "normalized mission");
if (missionBank.length < 200)
  fail("mission", "", `expected at least 200 missions, got ${missionBank.length}`);
for (const item of missionBank) {
  if (!cleanText(item.text) || !isArabic(item.text))
    fail("mission", item.id, "missing/non-Arabic mission");
  if (/[^\u0600-\u06FF\s«»…،.:؛؟]/.test(String(item.text || "")))
    fail("mission", item.id, "unexpected characters in mission");
  if (String(item.text || "").length < 10 || String(item.text || "").length > 120)
    fail("mission", item.id, "mission length out of range");
  if (/[{}]/.test(String(item.text || "")))
    fail("mission", item.id, "unresolved placeholder");
}

// Qarrabet runtime lexicon: 20,030 accepted words and 300 curated secrets with
// the approved hybrid_min calibration probes intact.
const qarrabetLexicon = new QarrabetLexicon("data/qarrabet");
if (qarrabetLexicon.count !== 20030)
  fail("qarrabet", "", `expected 20,030 accepted words, got ${qarrabetLexicon.count}`);
if (qarrabetLexicon.secrets.length !== 300)
  fail("qarrabet", "", `expected 300 secrets, got ${qarrabetLexicon.secrets.length}`);
if (new Set(qarrabetLexicon.secrets.map((s) => s.category)).size !== 15)
  fail("qarrabet", "", "expected 15 secret categories");
if (qarrabetLexicon.meta?.model?.license !== "CC BY-SA 3.0")
  fail("qarrabet", "", "missing FastText CC BY-SA 3.0 attribution");
for (const secret of qarrabetLexicon.secrets) {
  if (!cleanText(secret.word) || !isArabic(secret.word))
    fail("qarrabet", secret.word, "missing/non-Arabic secret");
  const resolved = qarrabetLexicon.resolveGuess(normalizeArabic(secret.word));
  if (!resolved)
    fail("qarrabet", secret.word, "secret cannot be resolved by the game lexicon");
}
{
  const book = qarrabetLexicon.secrets.find((s) => s.word === "كتاب");
  const shoe = book ? qarrabetLexicon.resolveGuess("حذاء") : null;
  if (book && shoe) {
    const ranking = qarrabetLexicon.rankingFor(book.index);
    const rank = ranking.rankOf(shoe.index);
    const proximity = ranking.proximityFor(shoe.index, rank);
    if (rank !== 1342 || proximity !== 27 || ranking.proximityFor(book.index, 1) !== 100)
      fail("qarrabet", "كتاب/حذاء", `unexpected calibrated probe rank=${rank} proximity=${proximity}`);
  } else {
    fail("qarrabet", "كتاب/حذاء", "calibration probe secret or guess missing");
  }
}

const report = {
  counts: {
    qarrabetWords: qarrabetLexicon.count,
    qarrabetSecrets: qarrabetLexicon.secrets.length,
    hotpotatoChallengeTypes: hotpotatoTypes.length,
    hotpotatoDifficultySamples: hotpotatoSamples,
    waveSpectrumPairs: spectrumBank.length,
    laughPrompts: laughBank.length,
    courtCases: courtBank.length,
    courtEvidence: courtBank.reduce((n, c) => n + c.evidence.length, 0),
    messageKeywords: messageBank.length,
    secretMissions: missionBank.length,
    quizCurated: curated.length,
    quizImported: imported.length,
    quizParty: partyQuiz.length,
    bluffParty: partyBluff.length,
    bluffFull: bluffBank.length + partyBluff.length,
    coins: coinBank.length,
    coinsPartyEasy: coinBank.filter((q) => q.easy).length,
    taboo: tabooBank.length,
    drawingPrompts: prompts.length,
    artistWords: artistWords.length,
    careerPlayers: careers.length,
    baraCategories: baraBank.length,
    baraWords: baraBank.reduce((n, t) => n + t.items.length, 0),
    thirtyKnowledgeEasy: carefulCount("easy"),
    thirtyKnowledgeMedium: carefulCount("medium"),
    thirtyKnowledgeHard: carefulCount("hard"),
    thirtyAuction:
      ["easy", "medium", "hard"].reduce((n, d) => n + original.AUCTION_LEVELS[d].length, 0) +
      ["football", "clash", "general"].reduce(
        (n, cat) =>
          n +
          ["easy", "medium", "hard"].reduce(
            (m, d) => m + (thirtyExpansion.auction[cat]?.[d]?.length || 0),
            0,
          ),
        0,
      ),
    thirtyCareers: Object.values(original.FOOTBALL_CAREERS).reduce((n, g) => n + g.length, 0),
  },
  difficulty: {
    partyQuiz: countBy(partyQuiz, "difficulty"),
    partyBluff: countBy(partyBluff, "difficulty"),
    coins: countBy(coinBank, (q) => q.difficulty || (q.easy ? "easy" : "medium")),
    career: countBy(careers, "level"),
  },
  categories: {
    partyQuiz: countBy(partyQuiz, "category"),
    coins: countBy(coinBank, "category"),
    bara: Object.fromEntries(baraBank.map((t) => [t.name, t.items.length])),
  },
  maxTabooForbiddenFrequency: Math.max(...forbiddenUse.values()),
  errors,
  warnings,
};
function carefulCount(difficulty) {
  return ["football", "clash", "general"].reduce((n, c) => {
    const base = difficulty === "hard" ? original.HARD[c].length : (difficulty === "easy" ? original.EASY[c] : original.MEDIUM[c]).length;
    return n + base + (thirtyExpansion.knowledge[c]?.[difficulty]?.length || 0);
  }, 0);
}
if (process.argv.includes("--json")) console.log(JSON.stringify(report, null, 2));
else {
  console.log(JSON.stringify({ counts: report.counts, difficulty: report.difficulty, errors: errors.length, warnings: warnings.length }, null, 2));
  for (const e of errors.slice(0, 80)) console.log("ERROR", e);
  for (const w of warnings.slice(0, 30)) console.log("WARN", w);
}
if (errors.length) process.exitCode = 1;
