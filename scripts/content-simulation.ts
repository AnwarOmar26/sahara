import fs from "node:fs";
import {
  artistWords,
  baraBank,
  bluffBank,
  careers,
  coinBank,
  courtBank,
  curated,
  imported,
  knowledgeIndices,
  laughBank,
  messageBank,
  missionBank,
  original,
  partyBluff,
  partyQuiz,
  prompts,
  spectrumBank,
  tabooBank,
  thirtyExpansion,
} from "../server/banks.ts";
import {
  HOTPOTATO_CHALLENGE_IDS,
  HOTPOTATO_DIFFICULTIES,
  generateHotpotatoChallenge,
  hotpotatoTypes,
  solveHotpotatoChallenge,
  validateHotpotatoAnswer,
} from "../server/games/hotpotatoChallenges.ts";
import {
  drawContent,
  drawWeightedContent,
  contentKey,
  USED_HISTORY_LIMIT,
} from "../server/content.ts";
import {
  CAREER_LEVELS,
  CAREER_MIXED_CASUAL_WEIGHTS,
} from "../shared/catalog.ts";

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

function simulateWeighted(
  label: string,
  groups: { level: string; weight: number; items: any[] }[],
  matches: number,
  rounds: number,
  seed: number,
) {
  const random = lcg(seed);
  const index = (size: number) => Math.floor(random() * size);
  let seen: string[] = [];
  const order: any[] = [];
  const tierCounts: Record<string, number> = {};
  let immediateRepeats = 0;
  let last = "";
  let exhaustionEvents = 0;
  for (let m = 0; m < matches; m++) {
    for (let r = 0; r < rounds; r++) {
      const result = drawWeightedContent(groups, seen, index);
      if (result.exhausted) exhaustionEvents++;
      const chosen: any = result.selected;
      const key = contentKey(chosen);
      if (key === last) immediateRepeats++;
      last = key;
      order.push(chosen);
      tierCounts[chosen.level] = (tierCounts[chosen.level] || 0) + 1;
      seen = result.history;
    }
  }
  const keys = order.map((item) => contentKey(item));
  const unique = new Set(keys).size;
  let minGap: number | null = null;
  const lastSeen = new Map<string, number>();
  keys.forEach((key, i) => {
    if (lastSeen.has(key)) {
      const gap = i - lastSeen.get(key)!;
      minGap = minGap === null ? gap : Math.min(minGap, gap);
    }
    lastSeen.set(key, i);
  });
  const draws = order.length;
  const tierPercentages = Object.fromEntries(
    ["easy", "medium", "hard", "expert"].map((tier) => [
      tier,
      Number((((tierCounts[tier] || 0) / draws) * 100).toFixed(2)),
    ]),
  );
  return {
    label,
    poolSize: groups.reduce((sum, group) => sum + group.items.length, 0),
    draws,
    unique,
    duplicates: draws - unique,
    immediateRepeats,
    poolExhaustionDraws: exhaustionEvents,
    minRepeatGap: minGap,
    tierCounts: Object.fromEntries(
      ["easy", "medium", "hard", "expert"].map((tier) => [
        tier,
        tierCounts[tier] || 0,
      ]),
    ),
    tierPercentages,
    cap: USED_HISTORY_LIMIT,
  };
}

function simulateHotpotatoGenerators(samplesPerBucket = 100) {
  const random = lcg(271828);
  const puzzles: string[] = [];
  let solved = 0;
  let validWrong = 0;
  let invalidRejected = 0;
  for (const type of HOTPOTATO_CHALLENGE_IDS) {
    for (const difficulty of HOTPOTATO_DIFFICULTIES) {
      for (let sample = 0; sample < samplesPerBucket; sample++) {
        const gen = generateHotpotatoChallenge(type, difficulty, random);
        puzzles.push(type + ":" + difficulty + ":" + JSON.stringify(gen.publicData));
        const answer = solveHotpotatoChallenge(
          { type: gen.type, ...gen.publicData },
          { sequence: gen.publicData.sequence },
        );
        if (
          validateHotpotatoAnswer(
            type,
            gen.answerData,
            gen.answerKey,
            answer,
          ) === "correct"
        )
          solved++;
        if (
          validateHotpotatoAnswer(
            type,
            gen.answerData,
            gen.answerKey,
            undefined,
          ) === "invalid"
        )
          invalidRejected++;
        if (type !== "reaction") {
          let wrong: any;
          if (
            ["colorMemory", "buttonSequence"].includes(type)
          ) {
            wrong = [...answer];
            const first = wrong[0];
            const other = wrong.findIndex((value) => value !== first);
            [wrong[0], wrong[other]] = [wrong[other], wrong[0]];
          } else if (type === "numberSorting") {
            wrong = [...answer].reverse();
          } else if (type === "selectParity") {
            const all = gen.answerData.numbers.map((item: any) => item.id);
            const missing = all.find((id: string) => !answer.includes(id));
            wrong = missing ? [...answer, missing] : answer.slice(1);
          } else if (type === "trueFalseArithmetic") {
            wrong = answer === "true" ? "false" : "true";
          } else if (type === "arithmeticComparison") {
            wrong = answer === "a" ? "b" : "a";
          } else {
            const options =
              gen.answerData.options ||
              gen.answerData.items ||
              gen.answerData.words ||
              [];
            wrong = options.find((option: any) => option.id !== answer)?.id;
          }
          if (
            validateHotpotatoAnswer(
              type,
              gen.answerData,
              gen.answerKey,
              wrong,
            ) === "wrong"
          )
            validWrong++;
        }
      }
    }
  }
  const unique = new Set(puzzles).size;
  return {
    label: `Hot Potato interactive generators (${HOTPOTATO_CHALLENGE_IDS.length} types x ${HOTPOTATO_DIFFICULTIES.length} difficulties x ${samplesPerBucket})`,
    poolSize: HOTPOTATO_CHALLENGE_IDS.length * HOTPOTATO_DIFFICULTIES.length,
    draws: puzzles.length,
    unique,
    duplicates: puzzles.length - unique,
    immediateRepeats: 0,
    poolExhaustionDraws: 0,
    minRepeatGap: null,
    cap: USED_HISTORY_LIMIT,
    solverAccepted: solved,
    validWrongRejected: validWrong,
    incompleteRejected: invalidRejected,
  };
}

function measureDistribution(
  label: string,
  groups: { level: string; weight: number; items: any[] }[],
  draws: number,
  seed: number,
) {
  const random = lcg(seed);
  const index = (size: number) => Math.floor(random() * size);
  const tierCounts: Record<string, number> = {};
  for (let i = 0; i < draws; i++) {
    const result = drawWeightedContent(groups, [], index);
    tierCounts[result.selected.level] = (tierCounts[result.selected.level] || 0) + 1;
  }
  return {
    label,
    distribution: true,
    poolSize: groups.reduce((sum, group) => sum + group.items.length, 0),
    draws,
    tierCounts: Object.fromEntries(
      ["easy", "medium", "hard", "expert"].map((tier) => [
        tier,
        tierCounts[tier] || 0,
      ]),
    ),
    tierPercentages: Object.fromEntries(
      ["easy", "medium", "hard", "expert"].map((tier) => [
        tier,
        Number((((tierCounts[tier] || 0) / draws) * 100).toFixed(2)),
      ]),
    ),
  };
}

const careerWeightedGroups = CAREER_LEVELS.map((level) => ({
  level,
  weight: CAREER_MIXED_CASUAL_WEIGHTS[level],
  items: careers.filter((card) => card.level === level),
}));
const careerUniformGroups = CAREER_LEVELS.map((level) => ({
  level,
  weight: careers.filter((card) => card.level === level).length,
  items: careers.filter((card) => card.level === level),
}));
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
  simulate("Career competitive mixed (10×10)", careers, 10, 10, 112),
  simulateWeighted(
    "Career casual mixed (10×10)",
    careerWeightedGroups,
    10,
    10,
    116,
  ),
  simulateWeighted(
    "Career casual mixed full cycle (80×10)",
    careerWeightedGroups,
    80,
    10,
    117,
  ),
  simulateWeighted(
    "Career casual mixed after renewal (81×10)",
    careerWeightedGroups,
    81,
    10,
    118,
  ),
  measureDistribution(
    "Career casual mixed distribution (25000 fresh draws)",
    careerWeightedGroups,
    25_000,
    119,
  ),
  measureDistribution(
    "Career competitive mixed distribution (25000 fresh draws)",
    careerUniformGroups,
    25_000,
    120,
  ),
  simulate("Wave spectrum pairs (20A-8)", spectrumBank, 20, 8, 116),
  simulate("Laugh prompts (25A-10)", laughBank, 25, 10, 121),
  simulate("Court cases (20A-8)", courtBank, 20, 8, 122),
  simulate("Message keywords (92A-10)", messageBank, 92, 10, 123),
  simulate("Message team keywords (116A-8)", messageBank, 116, 8, 125),
  simulate("Secret missions (22A-10)", missionBank, 22, 10, 124),
  simulate(
    "Hot Potato challenge types (8A-15)",
    hotpotatoTypes,
    8,
    15,
    117,
  ),
  simulateHotpotatoGenerators(100),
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
for (const row of results) {
  if (row.distribution) {
    console.log(
      `${row.label} | pool=${row.poolSize} draws=${row.draws} | tiers=${JSON.stringify(row.tierCounts)} pct=${JSON.stringify(row.tierPercentages)}`,
    );
    continue;
  }
  console.log(
    `${row.label} | pool=${row.poolSize} draws=${row.draws} unique=${row.unique} duplicates=${row.duplicates} immediate=${row.immediateRepeats} exhaust=${row.poolExhaustionDraws} minGap=${row.minRepeatGap}` +
      (row.tierCounts
        ? ` | tiers=${JSON.stringify(row.tierCounts)} pct=${JSON.stringify(row.tierPercentages)}`
        : ""),
  );
}
