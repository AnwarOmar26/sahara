import fs from "node:fs";
import { contentKey } from "./content.ts";
const read = (f: string) =>
  JSON.parse(fs.readFileSync(new URL("../data/" + f, import.meta.url), "utf8"));
export const original = read("thirty-original.json");
// Keep the historical source file untouched, but suppress duplicate clues in play.
for (const level of Object.keys(original.FOOTBALL_CAREERS)) {
  const seen = new Set<string>();
  original.FOOTBALL_CAREERS[level] = original.FOOTBALL_CAREERS[level].filter(
    (row: string[]) => {
      const key = contentKey(row[0]);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    },
  );
}
export const thirtyExpansion = read("thirty-expansion.json");
export const baraOriginalBank: { name: string; items: string[] }[] =
  read("bara-original.json").base;
const importedRaw = read("quiz-imported.json");
// Apply corrections to both live pools without altering the original HTML or exports.
const corrections = [
  {
    id: "original-clash-q-18",
    question:
      "مين حامل المطرقة اللي بيركب خنزير وبيقفز فوق النهر ليهاجم المباني؟",
    answer: "راكب الخنزير (Hog Rider)",
  },
  {
    id: "original-clash-h-6",
    question: "أي بطل عنده قدرة Pensive Protection اللي بتردّ المقذوفات؟",
  },
  {
    id: "original-clash-h-18",
    question:
      "مين البطل اللي بتزيد سرعة إطلاقه كلّ ما ضلّ ثابت وعم يضرب، وبيقدر يستدعي الحارسة؟",
    answer: "الأمير الصغير (Little Prince)",
  },
  {
    id: "original-clash-q-15",
    question: "أي وحدة طايرة بتهاجم المباني وبتترك قنبلة لمّا تنضرب وتسقط؟",
  },
  {
    id: "original-clash-q-11",
    question: "أي تعويذة خشبيّة بتتدحرج عالأرض وبتدفع الوحدات الأرضيّة؟",
  },
];
for (const fix of corrections) {
  const entry = importedRaw.find((q: { id: string }) => q.id === fix.id);
  const row = original[entry.source.bank][entry.category][entry.source.index];
  if (row[0] !== entry.question || row[1] !== entry.answer)
    throw new Error("Check original question mapping " + fix.id);
  row[0] = entry.question = fix.question;
  row[1] = entry.answer = fix.answer ?? entry.answer;
}
// Keep the historical 357-question export intact, but do not serve two exact duplicates
// in the live Finger pool.
const duplicateImportedIds = new Set([
  "original-football-h-33",
  "original-football-q-61",
]);
export const imported = importedRaw.filter(
  (q: { id: string }) => !duplicateImportedIds.has(q.id),
);
// Furnace became a troop in August 2025. Date the original auction explicitly.
original.A.clash[1][0] =
  "سمِّ بطاقات مبانٍ بكلاش رويال قبل تحديث آب ٢٠٢٥، وقت كان الفرن مبنى.";
export const curated = read("quiz-curated.json");
const partySelection: Record<string, number[]> = {
  football: [1, 2, 3, 5, 6, 8],
  geography: [1, 3, 4, 5, 7, 8],
  screen: [1, 2, 3, 4, 5, 6],
  games: [2, 4, 5, 6, 7, 8],
  lebanon: [1, 2, 3, 4, 5, 7],
};
export const partyQuiz = [
  ...curated.filter((q: { id: string; category: string }) =>
    partySelection[q.category]?.includes(Number(q.id.split("-").at(-1))),
  ),
  ...read("quiz-party.json"),
  ...read("quiz-party-expansion.json"),
];
export const partyBluff = [
  ...read("bluff-party.json"),
  ...read("bluff-party-expansion.json"),
];
export const prompts: string[] = [
  ...read("drawing-prompts.json"),
  ...read("drawing-prompts-expansion.json"),
];
export const tabooBank: { id: string; word: string; forbidden: string[] }[] = [
  ...read("taboo.json"),
  ...read("taboo-expansion.json"),
];
export const bluffBank = read("bluff.json");
export const coinBank: {
  id: string;
  category: string;
  question: string;
  answer: number;
  easy?: boolean;
  difficulty?: string;
  explanation?: string;
  calculation?: string;
}[] = [...read("coins.json"), ...read("coins-expansion.json")];

export const artistWords: string[] = [
  ...read("artist-words.json"),
  ...read("artist-words-expansion.json"),
];

function mergeBaraBank() {
  const expansion = read("bara-expansion.json");
  const merged = baraOriginalBank.map((topic: { name: string; items: string[] }) => ({
    name: topic.name,
    items: [...topic.items],
  }));
  for (const extension of expansion.extend || []) {
    const target = merged.find((topic) => topic.name === extension.name);
    if (!target) throw new Error("Unknown Bara expansion category: " + extension.name);
    const seen = new Set(target.items.map((word) => word.trim()));
    for (const word of extension.items) {
      if (!seen.has(word)) {
        seen.add(word);
        target.items.push(word);
      }
    }
  }
  for (const topic of expansion.add || []) {
    if (merged.some((existing) => existing.name === topic.name))
      throw new Error("Duplicate Bara expansion category: " + topic.name);
    merged.push({ name: topic.name, items: [...topic.items] });
  }
  return merged;
}
export const baraBank: { name: string; items: string[] }[] = mergeBaraBank();
export type CareerCard = {
  id: string;
  name: string;
  ar: string;
  country: string;
  born: number;
  position: string;
  level: string;
  clubs: { club: string; year: number }[];
};
export const careers: CareerCard[] = read("careers.json");
