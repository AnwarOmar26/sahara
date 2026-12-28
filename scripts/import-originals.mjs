import fs from "node:fs";
import vm from "node:vm";
import { createHash } from "node:crypto";
fs.mkdirSync("data", { recursive: true });
const files = fs.readdirSync(".");
const thirty = files.find((f) => /^tahaddi_althalatheen.*\.html$/.test(f));
const read = (f) => fs.readFileSync(f, "utf8");
const script = (f) => read(f).match(/<script>([\s\S]*?)<\/script>/)[1];
const context = {
  document: { getElementById: () => ({}) },
  localStorage: { getItem: () => null, setItem: () => {} },
  window: {},
  console,
};
const code = script(thirty).replace(
  /window\.G\s*=\s*G;\s*render\(\);/,
  "globalThis.extracted={Q,A,HARD,EASY,MEDIUM,AUCTION_LEVELS,FOOTBALL_CAREERS,STAGES,OPEN_AUCTION_2026,defaults:defaults()};",
);
vm.runInNewContext(code, context, { timeout: 2000 });
const bara = {};
vm.runInNewContext(
  script("bara_elsalfe_scores.html").split(/let lib\s*=/)[0] +
    ";globalThis.bank={base,legacyBase};",
  bara,
  { timeout: 2000 },
);
const write = (name, obj) =>
  fs.writeFileSync("data/" + name, JSON.stringify(obj, null, 2) + "\n");
// Retain the hashes recorded at the initial import, before source formatting.
if (
  fs.existsSync("data/import-manifest.json") &&
  !fs.existsSync("data/source-import-baseline.json")
)
  fs.copyFileSync(
    "data/import-manifest.json",
    "data/source-import-baseline.json",
  );
for (const [file, value] of [
  ["thirty-original.json", context.extracted],
  ["bara-original.json", bara.bank],
]) {
  if (
    fs.existsSync("data/" + file) &&
    JSON.stringify(JSON.parse(read("data/" + file))) !== JSON.stringify(value)
  )
    throw new Error("Extracted source changed: " + file);
}
write("thirty-original.json", context.extracted);
write("bara-original.json", bara.bank);
const questions = [];
for (const [category, items] of Object.entries(context.extracted.Q))
  items.forEach(([question, answer], i) =>
    questions.push({
      id: `original-${category}-q-${i}`,
      category,
      difficulty: context.extracted.EASY[category].includes(i)
        ? "easy"
        : "medium",
      question,
      answer,
      source: { file: thirty, bank: "Q", index: i, verified: false },
    }),
  );
for (const [category, items] of Object.entries(context.extracted.HARD))
  items.forEach(([question, answer], i) =>
    questions.push({
      id: `original-${category}-h-${i}`,
      category,
      difficulty: "hard",
      question,
      answer,
      source: { file: thirty, bank: "HARD", index: i, verified: false },
    }),
  );
write("quiz-imported.json", questions);
write("import-manifest.json", {
  sources: [
    thirty,
    "bara_elsalfe_scores.html",
    "mafia_public_voting_updated.html",
  ].map((file) => ({
    file,
    bytes: Buffer.byteLength(read(file)),
    sha256: createHash("sha256").update(read(file)).digest("hex"),
  })),
  quizQuestions: questions.length,
  baraCategories: bara.bank.base.length,
  baraWords: bara.bank.base.reduce((n, t) => n + t.items.length, 0),
  note: "Source content preserved verbatim. Imported facts are not independently verified. AUCTION_LEVELS retains original final filters; A retains all original entries.",
});
console.log(
  "Imported",
  questions.length,
  "quiz questions and",
  bara.bank.base.reduce((n, t) => n + t.items.length, 0),
  "Bara words.",
);
