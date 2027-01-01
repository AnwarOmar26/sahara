import fs from "node:fs";
import {
  artistWords,
  baraBank,
  bluffBank,
  careers,
  coinBank,
  curated,
  imported,
  knowledgeIndices,
  original,
  partyBluff,
  partyQuiz,
  prompts,
  tabooBank,
  thirtyExpansion,
} from "../server/banks.ts";
import {
  drawContent,
  contentKey,
  USED_HISTORY_LIMIT,
} from "../server/content.ts";

function lcg(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function simulate(
  label: string,
  items: any[],
  matches: number,
  rounds: number,
  seed: number,
) {
  const random = lcg(seed);
  let seen: string[] = [];

  const order: string[] = [];
  let immediateRepeats = 0;
  let last = "";
  let exhaustionEvents = 0;
  for (let m = 0; m < matches; m++) {
    for (let r = 0; r < rounds; r++) {
      const result = drawContent(items, seen, (size) =>
        Math.floor(random() * size),
      );
      if (result.exhausted) exhaustionEvents++;
      const chosen = contentKey(result.selected);
      if (chosen === last) immediateRepeats++;
      last = chosen;
      order.push(chosen);
      seen = result.history;
    }
  }
  const unique = new Set(order).size;
  let maxGapMin = order.length;
  const lastSeen = new Map<string, number>();
  order.forEach((k, i) => {
    if (lastSeen.has(k)) maxGapMin = Math.min(maxGapMin, i - lastSeen.get(k)!);
    lastSeen.set(k, i);
  });
  return {
    label,
    poolSize: items.length,
    draws: order.length,
    unique,
    duplicates: order.length - unique,
    immediateRepeats,
    poolExhaustionDraws: exhaustionEvents,
    minRepeatGap: maxGapMin === order.length ? null : maxGapMin,
    cap: USED_HISTORY_LIMIT,
  };
}

const quickFull = [
  ...curated,
  ...partyQuiz.filter((q: any) => q.id.startsWith("party-")),
];
const fingerFull = [...quickFull, ...imported];
const results = [
  simulate("Quick party (10×10)", partyQuiz, 10, 10, 101),
  simulate("Quick full (10×10)", quickFull, 10, 10, 102),
  simulate("Finger shared full (10×10)", fingerFull, 10, 10, 103),
  simulate("Bluff party (10×5)", partyBluff, 10, 5, 104),
  simulate("Bluff full (10×5)", [...bluffBank, ...partyBluff], 10, 5, 105),
  simulate(
    "Coins party easy (10×5)",
    coinBank.filter((q) => q.easy),
    10,
    5,
    106,
  ),
  simulate("Coins full (10×5)", coinBank, 10, 5, 107),
  simulate("Taboo (5×16)", tabooBank, 5, 16, 108),
  simulate("Artist (20 matches)", artistWords, 20, 1, 109),
  simulate("Telephone 4p (20 matches)", prompts, 20, 4, 110),
  simulate(
    "Career easy (10×10)",
    careers.filter((c) => c.level === "easy"),
    10,
    10,
    111,
  ),
  simulate("Career mixed (10×10)", careers, 10, 10, 112),
  {
    ...(simulate(
      "Bara smallest category " +
        baraBank.reduce((a, b) => (a.items.length <= b.items.length ? a : b))
          .name,
      baraBank.reduce((a, b) => (a.items.length <= b.items.length ? a : b))
        .items,
      20,
      1,
      113,
    ) as any),
  },
  simulate(
    "Thirty general medium knowledge (10×6)",
    [
      ...knowledgeIndices("general", "medium").map((i: number) => original.Q.general[i][0]),
      ...(thirtyExpansion.knowledge.general.medium || []).map(
        (x: any) => x.question,
      ),
    ],
    10,
    6,
    114,
  ),
  simulate(
    "Small pool exhaustion test (4×5 from 5)",
    [1, 2, 3, 4, 5],
    4,
    5,
    115,
  ),
];
fs.mkdirSync("output/content-expansion", { recursive: true });
fs.writeFileSync(
  "output/content-expansion/simulation.json",
  JSON.stringify(results, null, 2),
);
for (const row of results)
  console.log(
    `${row.label} | pool=${row.poolSize} draws=${row.draws} unique=${row.unique} duplicates=${row.duplicates} immediate=${row.immediateRepeats} exhaust=${row.poolExhaustionDraws} minGap=${row.minRepeatGap}`,
  );
