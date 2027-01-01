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
    id: "original-clash-q-1",
    question: "شو السلاح اللي بيحمله راكب الخنزير بإيده؟",
    answer: "مطرقة (Hammer)",
  },
  {
    id: "original-football-q-24",
    question: "أي منتخب خسر نهائي مونديال 2010 قدّام إسبانيا؟",
    answer: "هولندا (Netherlands)",
  },
  {
    id: "original-football-q-25",
    question: "مين خسر نهائي مونديال 2014 قدّام ألمانيا؟",
    answer: "الأرجنتين (Argentina)",
  },
  {
    id: "original-football-q-26",
    question: "أي منتخب وصل لنهائي مونديال 2018 بقيادة لوكا مودريتش؟",
    answer: "كرواتيا (Croatia)",
  },
  {
    id: "original-football-q-27",
    question:
      "شو كانت نتيجة نهائي مونديال 2022 بعد الوقت الإضافي وقبل ركلات الترجيح؟",
    answer: "٣–٣",
  },
  {
    id: "original-football-q-28",
    question: "شو كانت نتيجة نهائي مونديال 2018 بين فرنسا وكرواتيا؟",
    answer: "٤–٢ لفرنسا",
  },
  {
    id: "original-football-h-15",
    question: "بأي مدينة انلعب نهائي مونديال 2010 بين هولندا وإسبانيا؟",
    answer: "جوهانسبرغ (Johannesburg)",
  },
  {
    id: "original-football-h-28",
    question:
      "مين اختارته يويفا رجل المباراة بنهائي دوري أبطال أوروبا سنة 2026؟",
    answer: "فيتينيا (Vitinha)",
  },
  {
    id: "original-clash-h-0",
    question: "أي بطاقة نزلت بأيلول 2026، بتطير وبتهاجم المباني؟",
  },
  {
    id: "original-clash-h-4",
    question:
      "أي تطوير نزل بتشرين التاني 2026 وبينسخ آخر بطاقة لعبتها بنسختها المطوّرة إذا إلها تطوير؟",
  },
  {
    id: "original-clash-h-5",
    question:
      "شو اسم وضع اللعب بالإنكليزي اللي نزل بتشرين التاني 2026 وبيعطيك لغز جديد كل يوم؟",
    answer: "Daily Puzzles",
  },
  {
    id: "original-football-h-86",
    question: "بأي مدينة انلعب نهائي دوري أبطال أوروبا سنة 2026؟",
    answer: "بودابست (Budapest)",
  },
  {
    id: "original-football-h-7",
    question: "شو كانت نتيجة ركلات الترجيح بنهائي دوري أبطال أوروبا سنة 2026؟",
    answer: "٤–٣ لباريس سان جيرمان",
  },
  {
    id: "original-football-h-0",
    question: "مين سجّل هدف الفوز لإسبانيا بنهائي مونديال 2026؟",
    answer: "فيران توريس (Ferran Torres)",
  },
  {
    id: "original-clash-q-18",
    question:
      "مين المهاجم صاحب تسريحة الموهوك اللي بيحمل مطرقة وبينطّ فوق النهر ليضرب المباني؟",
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
// Exclude repeat facts by stable source index, without renumbering historical rows.
// Champions League winner vs "who beat X?" and runner-up vs "who faced X?"
const range = (first: number, last: number, step = 1) =>
  Array.from(
    { length: Math.floor((last - first) / step) + 1 },
    (_, i) => first + step * i,
  );
const sameLevelEasy = new Set([65, 66, 67, 69]);
const sameLevelMedium = new Set(range(127, 141));
const sameLevelHard = new Set([...range(46, 74, 2), 88]);

export function knowledgeIndices(category: string, level: string): number[] {
  const indices: number[] =
    level === "hard"
      ? original.HARD[category].map((_: unknown, i: number) => i)
      : (level === "easy" ? original.EASY : original.MEDIUM)[category];
  if (category !== "football") return indices;
  const duplicates =
    level === "hard"
      ? sameLevelHard
      : level === "easy"
        ? sameLevelEasy
        : sameLevelMedium;
  return indices.filter((i) => !duplicates.has(i));
}

// Finger combines all levels and the party/curated banks.
const duplicateImportedIds = new Set([
  ...[
    0,
    1,
    3,
    4,
    8,
    12,
    13,
    16,
    17,
    22,
    54,
    61,
    ...range(62, 67),
    69,
    71,
    76,
    77,
    102,
    113,
    114,
    115,
    116,
    117,
    120,
    ...range(127, 153),
  ].map((i) => "original-football-q-" + i),
  ...[12, 13, 23, 26, 31, 33, ...sameLevelHard, ...range(75, 85)].map(
    (i) => "original-football-h-" + i,
  ),
  ...[8, 10, 11, 13, 15, 19, 20, 22, 25].map((i) => "original-clash-h-" + i),
  ...[2, 4, 10, 16, 19].map((i) => "original-clash-q-" + i),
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
export const spectrumBank: { id: string; left: string; right: string }[] =
  read("spectrum-bank.json");
export const laughBank: { id: string; prompt: string }[] =
  read("laugh-prompts.json");
export const courtBank: {
  id: string;
  title: string;
  charge: string;
  evidence: string[];
}[] = read("court-cases.json");
export const messageBank: { id: string; word: string }[] =
  read("message-keywords.json");
export const missionBank: { id: string; text: string }[] =
  read("missions.json");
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
  const merged = baraOriginalBank.map(
    (topic: { name: string; items: string[] }) => ({
      name: topic.name,
      items: [...topic.items],
    }),
  );
  for (const extension of expansion.extend || []) {
    const target = merged.find((topic) => topic.name === extension.name);
    if (!target)
      throw new Error("Unknown Bara expansion category: " + extension.name);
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
// Calendar year of senior debut, not the season's opening year or a youth stint.
const debuts: Record<string, CareerCard["clubs"][number]> = {
  "career-48280": { club: "Danubio FC", year: 2006 },
  "career-4380": { club: "Feyenoord", year: 2002 },
  "career-166277": { club: "Akademiya Tolyatti", year: 2011 },
};
for (const card of careers) {
  if (debuts[card.id]) card.clubs[0] = debuts[card.id];
}
// Keep the snapshot reproducible. De Paul's loan continued in Miami despite
// the administrative return recorded at the end of 2025.
const dePaul = careers.find((c) => c.id === "career-255901");
if (
  dePaul?.clubs.at(-1)?.club !== "Atlético Madrid" ||
  dePaul.clubs.at(-2)?.club !== "Inter Miami"
)
  throw new Error("Review De Paul career override");
dePaul.clubs.pop();
const milestones: Record<string, CareerCard["clubs"]> = read(
  "career-milestones.json",
);
for (const [id, additions] of Object.entries(milestones)) {
  const card = careers.find((c) => c.id === id);
  if (!card) throw new Error("Unknown career " + id);
  card.clubs.push(...additions);
}
