import fs from "node:fs";
const read = (f: string) =>
  JSON.parse(fs.readFileSync(new URL("../data/" + f, import.meta.url), "utf8"));
export const original = read("thirty-original.json");
export const baraBank: { name: string; items: string[] }[] =
  read("bara-original.json").base;
export const imported = read("quiz-imported.json");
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
  const entry = imported.find((q: { id: string }) => q.id === fix.id);
  const row = original[entry.source.bank][entry.category][entry.source.index];
  if (row[0] !== entry.question || row[1] !== entry.answer)
    throw new Error("Check original question mapping " + fix.id);
  row[0] = entry.question = fix.question;
  row[1] = entry.answer = fix.answer ?? entry.answer;
}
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
];
export const partyBluff = read("bluff-party.json");
export const prompts: string[] = read("drawing-prompts.json");
export const tabooBank: { word: string; forbidden: string[] }[] =
  read("taboo.json");
export const bluffBank = read("bluff.json");
export const coinBank: {
  id: string;
  category: string;
  question: string;
  answer: number;
  easy?: boolean;
  explanation?: string;
  calculation?: string;
}[] = read("coins.json");

export const artistWords: string[] = read("artist-words.json");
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
