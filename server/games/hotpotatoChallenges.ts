import { randomInt } from "node:crypto";

export type HotpotatoDifficulty = "easy" | "normal" | "hard";
export const HOTPOTATO_DIFFICULTIES = ["easy", "normal", "hard"] as const;

export const HOTPOTATO_CHALLENGE_IDS = [
  "arithmetic",
  "numberSequence",
  "colorMemory",
  "colorInterference",
  "numberSorting",
  "oddShape",
  "reaction",
  "oppositeDirection",
  "arithmeticComparison",
  "counting",
  "visualPattern",
  "buttonSequence",
  "trueFalseArithmetic",
  "selectParity",
  "unrelatedWord",
] as const;
export type HotpotatoChallengeTypeId =
  (typeof HOTPOTATO_CHALLENGE_IDS)[number];

export type HotpotatoType = {
  id: HotpotatoChallengeTypeId;
  title: string;
};

export const hotpotatoTypes: HotpotatoType[] = [
  { id: "arithmetic", title: "حساب سريع" },
  { id: "numberSequence", title: "تسلسل الأرقام" },
  { id: "colorMemory", title: "ذاكرة الألوان" },
  { id: "colorInterference", title: "تشويش الألوان" },
  { id: "numberSorting", title: "ترتيب الأرقام" },
  { id: "oddShape", title: "الشكل الغريب" },
  { id: "reaction", title: "ردّة فعل" },
  { id: "oppositeDirection", title: "الاتجاه المعاكس" },
  { id: "arithmeticComparison", title: "أيّهم أكبر؟" },
  { id: "counting", title: "عدّ الأشكال" },
  { id: "visualPattern", title: "النمط الناقص" },
  { id: "buttonSequence", title: "تسلسل الأزرار" },
  { id: "trueFalseArithmetic", title: "صح أو غلط؟" },
  { id: "selectParity", title: "زوجي أو فردي؟" },
  { id: "unrelatedWord", title: "الكلمة الغريبة" },
];

export type Rng = () => number;
export type HotpotatoAnswer = string | string[] | boolean;
export type AnswerValidation = "invalid" | "wrong" | "correct";
export type HotpotatoExpression = {
  terms: number[];
  ops: ("+" | "-" | "×")[];
};

export type HotpotatoGenerated = {
  type: HotpotatoChallengeTypeId;
  title: string;
  initialStage: "answer" | "show" | "waiting";
  publicData: Record<string, any>;
  answerData: Record<string, any>;
  answerKey: any;
  solutionLabel: string;
  showMs?: number;
  waitMs?: number;
  reactionWindowMs?: number;
};

type ColorInfo = {
  id: string;
  name: string;
  symbol: string;
  hex: string;
};

const COLORS: ColorInfo[] = [
  { id: "red", name: "أحمر", symbol: "●", hex: "#E4574F" },
  { id: "blue", name: "أزرق", symbol: "▲", hex: "#3F7FD8" },
  { id: "green", name: "أخضر", symbol: "■", hex: "#3FA66A" },
  { id: "yellow", name: "أصفر", symbol: "★", hex: "#D49A1F" },
  { id: "purple", name: "بنفسجي", symbol: "◆", hex: "#8E63D8" },
  { id: "orange", name: "برتقالي", symbol: "✚", hex: "#DD7832" },
];

const SHAPE_NAMES: Record<string, string> = {
  circle: "دائرة",
  square: "مربع",
  triangle: "مثلث",
  star: "نجمة",
  diamond: "معيّن",
  hexagon: "شكل سداسي",
  pentagon: "شكل خماسي",
  plus: "شكل زائد",
};

const COUNT_SHAPES = ["circle", "triangle", "star", "square", "diamond"];

export const hotpotatoWordCategories = [
  {
    id: "animals",
    name: "حيوانات",
    words: ["أسد", "فيل", "أرنب", "قطة", "حصان", "دلفين", "نسر", "غزال"],
  },
  {
    id: "fruits",
    name: "فواكه",
    words: ["تفاح", "موز", "عنب", "مانجا", "أناناس", "كرز", "خوخ", "بطيخ"],
  },
  {
    id: "vegetables",
    name: "خضار",
    words: ["خيار", "بصل", "جزر", "بطاطا", "باذنجان", "فجل", "ملفوف", "بازيلاء"],
  },
  {
    id: "vehicles",
    name: "وسائل نقل",
    words: ["سيارة", "قطار", "طيارة", "باخرة", "باص", "دراجة", "شاحنة", "مترو"],
  },
  {
    id: "school",
    name: "أدوات مدرسية",
    words: ["قلم", "دفتر", "مسطرة", "محاية", "حقيبة", "مقص", "لاصق", "كتاب"],
  },
  {
    id: "clothes",
    name: "ملابس",
    words: ["قميص", "بنطلون", "جاكيت", "حذاء", "قبعة", "وشاح", "جوارب", "تنورة"],
  },
  {
    id: "kitchen",
    name: "أدوات مطبخ",
    words: ["ملعقة", "شوكة", "سكين", "طنجرة", "صينية", "كاسة", "غلاية", "مقلاة"],
  },
  {
    id: "nature",
    name: "طبيعة",
    words: ["جبل", "بحر", "نهر", "شجرة", "زهرة", "غيمة", "شمس", "قمر"],
  },
  {
    id: "sports",
    name: "رياضة",
    words: ["ملعب", "كرة", "مسبح", "شبكة", "سباق", "جمباز", "تنس", "ركض"],
  },
  {
    id: "colors",
    name: "ألوان",
    words: ["أحمر", "أزرق", "أخضر", "أصفر", "أبيض", "أسود", "وردي", "بنفسجي"],
  },
  {
    id: "jobs",
    name: "مهن",
    words: ["طبيب", "مهندس", "معلم", "نجار", "طباخ", "شرطي", "فلاح", "بحار"],
  },
  {
    id: "sweets",
    name: "حلويات",
    words: ["كعكة", "بوظة", "شوكولا", "بقلاوة", "مهلبية", "كنافة", "بسكويت", "مربى"],
  },
  {
    id: "body",
    name: "أجزاء الجسم",
    words: ["إيد", "رجل", "عين", "أنف", "أذن", "راس", "سن", "شعر"],
  },
];

const DIRECTIONS: Record<string, string> = {
  up: "فوق",
  down: "تحت",
  left: "يسار",
  right: "يمين",
  upLeft: "فوق-يسار",
  upRight: "فوق-يمين",
  downLeft: "تحت-يسار",
  downRight: "تحت-يمين",
};
const CARDINAL_DIRECTIONS = ["up", "down", "left", "right"];
const ALL_DIRECTIONS = [
  "up",
  "down",
  "left",
  "right",
  "upLeft",
  "upRight",
  "downLeft",
  "downRight",
];
const OPPOSITE_DIRECTION: Record<string, string> = {
  up: "down",
  down: "up",
  left: "right",
  right: "left",
  upLeft: "downRight",
  downRight: "upLeft",
  upRight: "downLeft",
  downLeft: "upRight",
};

const defaultRng: Rng = () => randomInt(0, 1_000_000_000) / 1_000_000_000;

const int = (rng: Rng, min: number, max: number) =>
  min + Math.min(max - min, Math.floor(rng() * (max - min + 1)));

const pick = <T>(rng: Rng, items: readonly T[]): T =>
  items[Math.min(items.length - 1, Math.max(0, Math.floor(rng() * items.length)))];

const shuffle = <T>(rng: Rng, items: readonly T[]): T[] => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rng() * (i + 1)));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

const cloneColor = (c: ColorInfo): ColorInfo => ({ ...c });

const difficultyFactor = (d: HotpotatoDifficulty) =>
  d === "easy" ? 0 : d === "normal" ? 1 : 2;

export function formatHotpotatoExpression(expr: HotpotatoExpression): string {
  let text = String(expr.terms[0]);
  for (let i = 0; i < expr.ops.length; i++)
    text += ` ${expr.ops[i]} ${expr.terms[i + 1]}`;
  return text;
}

export function evaluateHotpotatoExpression(expr: HotpotatoExpression): number {
  let total = 0;
  let sign = 1;
  let term = expr.terms[0];
  for (let i = 0; i < expr.ops.length; i++) {
    const op = expr.ops[i];
    const next = expr.terms[i + 1];
    if (op === "×") term *= next;
    else {
      total += sign * term;
      sign = op === "+" ? 1 : -1;
      term = next;
    }
  }
  return total + sign * term;
}

function numericOptions(
  rng: Rng,
  correct: number,
  candidates: number[],
  count: number,
): { options: { id: string; value: number }[]; answerKey: string } {
  const values = [correct];
  for (const candidate of shuffle(rng, candidates)) {
    if (
      values.length >= count ||
      !Number.isInteger(candidate) ||
      candidate < 0 ||
      values.includes(candidate)
    )
      continue;
    values.push(candidate);
  }
  let delta = 1;
  while (values.length < count) {
    for (const candidate of [correct + delta, correct - delta]) {
      if (values.length >= count) break;
      if (candidate >= 0 && !values.includes(candidate)) values.push(candidate);
    }
    delta++;
    if (delta > 1000) throw new Error("Could not build unique numeric options");
  }
  const options = shuffle(rng, values).map((value, index) => ({
    id: "o" + (index + 1),
    value,
  }));
  return {
    options,
    answerKey: options.find((option) => option.value === correct)!.id,
  };
}

function packageChoices<T extends Record<string, any>>(
  rng: Rng,
  rawItems: T[],
  isCorrect: (item: T & { id: string }) => boolean,
): { options: (T & { id: string })[]; answerKey: string } {
  const options = shuffle(rng, rawItems).map((item, index) => ({
    ...item,
    id: "o" + (index + 1),
  }));
  const correct = options.find(isCorrect);
  if (!correct) throw new Error("Correct option missing");
  return { options, answerKey: correct.id };
}

function makeSimpleExpression(
  rng: Rng,
  difficulty: HotpotatoDifficulty,
): HotpotatoExpression {
  if (difficulty === "easy") {
    const op = rng() < 0.5 ? "+" : "-";
    let a = int(rng, 1, 9);
    let b = int(rng, 1, 9);
    if (op === "-" && a <= b) [a, b] = [b, a];
    if (op === "-" && a === b) a = Math.min(9, a + 1);
    return { terms: [a, b], ops: [op] };
  }
  if (difficulty === "normal") {
    const kind = int(rng, 0, 2);
    if (kind === 0) {
      return {
        terms: [int(rng, 10, 45), int(rng, 10, 45)],
        ops: ["+"],
      };
    }
    if (kind === 1) {
      const b = int(rng, 10, 35);
      const a = b + int(rng, 1, 35);
      return { terms: [a, b], ops: ["-"] };
    }
    return {
      terms: [int(rng, 2, 6), int(rng, 2, 9)],
      ops: ["×"],
    };
  }
  // Hard: two operations, precedence still ordinary mental arithmetic.
  const kind = int(rng, 0, 2);
  if (kind === 0)
    return {
      terms: [int(rng, 1, 9), int(rng, 2, 6), int(rng, 2, 9)],
      ops: ["+", "×"],
    };
  if (kind === 1)
    return {
      terms: [int(rng, 2, 6), int(rng, 2, 9), int(rng, 1, 15)],
      ops: ["×", "+"],
    };
  const b = int(rng, 2, 5);
  const c = int(rng, 2, 6);
  const a = b * c + int(rng, 2, 25);
  return { terms: [a, b, c], ops: ["-", "×"] };
}

function expressionDistractors(correct: number): number[] {
  return [correct + 1, correct - 1, correct + 2, correct - 2, correct + 3, correct - 3, correct + 10, correct - 10];
}

function makeArithmetic(rng: Rng, difficulty: HotpotatoDifficulty): HotpotatoGenerated {
  const expression = makeSimpleExpression(rng, difficulty);
  const value = evaluateHotpotatoExpression(expression);
  const { options, answerKey } = numericOptions(
    rng,
    value,
    expressionDistractors(value),
    difficulty === "easy" ? 3 : 4,
  );
  const data = {
    prompt: "شو نتيجة العملية؟",
    expression,
    options,
  };
  return {
    type: "arithmetic",
    title: "حساب سريع".replace("حساب", "حساب"),
    initialStage: "answer",
    publicData: data,
    answerData: data,
    answerKey,
    solutionLabel: String(value),
  };
}

function makeNumberSequence(
  rng: Rng,
  difficulty: HotpotatoDifficulty,
): HotpotatoGenerated {
  let shown: number[];
  let correct: number;
  if (difficulty === "easy") {
    const first = int(rng, 1, 10);
    const step = int(rng, 1, 5);
    shown = Array.from({ length: 4 }, (_, i) => first + i * step);
    correct = shown[3] + step;
  } else if (difficulty === "normal") {
    const first = int(rng, 5, 25);
    const step = int(rng, 3, 9);
    shown = Array.from({ length: 5 }, (_, i) => first + i * step);
    correct = shown[4] + step;
  } else {
    const first = int(rng, 2, 10);
    const startDiff = int(rng, 2, 5);
    const increase = int(rng, 1, 3);
    shown = [first];
    for (let i = 0; i < 4; i++)
      shown.push(shown[i] + startDiff + i * increase);
    correct = shown[4] + startDiff + 4 * increase;
  }
  const { options, answerKey } = numericOptions(
    rng,
    correct,
    [correct + 1, correct - 1, correct + 2, correct - 2, correct + 3, correct - 3],
    difficulty === "easy" ? 3 : 4,
  );
  const data = {
    prompt: "شو الرقم الناقص؟",
    shown,
    options,
  };
  return {
    type: "numberSequence",
    title: "تسلسل الأرقام",
    initialStage: "answer",
    publicData: data,
    answerData: data,
    answerKey,
    solutionLabel: String(correct),
  };
}

function makeColorMemory(
  rng: Rng,
  difficulty: HotpotatoDifficulty,
): HotpotatoGenerated {
  const length = { easy: 3, normal: 4, hard: 5 }[difficulty];
  const paletteSize = { easy: 4, normal: 5, hard: 6 }[difficulty];
  const palette = COLORS.slice(0, paletteSize).map(cloneColor);
  let sequence: string[] = [];
  do {
    sequence = Array.from({ length }, () => pick(rng, palette).id);
  } while (new Set(sequence).size < 2);
  const publicData = {
    prompt: "احفظ ترتيب الألوان بسرعة! بعدها بيرجع يختفي.",
    palette,
    length,
    sequence,
  };
  const answerData = {
    prompt: "اضغط الألوان بنفس الترتيب اللي شفته.",
    palette,
    length,
  };
  return {
    type: "colorMemory",
    title: "ذاكرة الألوان",
    initialStage: "show",
    publicData,
    answerData,
    answerKey: [...sequence],
    solutionLabel: sequence
      .map((id) => palette.find((color) => color.id === id)?.name || id)
      .join("، "),
    showMs: length * 400,
  };
}

function makeColorInterference(
  rng: Rng,
  difficulty: HotpotatoDifficulty,
): HotpotatoGenerated {
  const optionCount = { easy: 3, normal: 4, hard: 5 }[difficulty];
  const palette = COLORS.slice(0, 5);
  const wordColor = pick(rng, palette);
  const inkColor = pick(
    rng,
    palette.filter((color) => color.id !== wordColor.id),
  );
  const others = shuffle(
    rng,
    palette.filter(
      (color) => color.id !== wordColor.id && color.id !== inkColor.id,
    ),
  );
  const options = shuffle(rng, [
    cloneColor(inkColor),
    cloneColor(wordColor),
    ...others.slice(0, optionCount - 2).map(cloneColor),
  ]);
  const data = {
    prompt: "شو لون الحبر اللي مكتوب فيه الكلمة؟ مش معنى الكلمة!",
    word: wordColor.name,
    inkHex: inkColor.hex,
    options,
  };
  return {
    type: "colorInterference",
    title: "تشويش الألوان",
    initialStage: "answer",
    publicData: data,
    answerData: data,
    answerKey: inkColor.id,
    solutionLabel: `${inkColor.name} ${inkColor.symbol}`,
  };
}

function makeNumberSorting(
  rng: Rng,
  difficulty: HotpotatoDifficulty,
): HotpotatoGenerated {
  const count = { easy: 3, normal: 4, hard: 5 }[difficulty];
  const direction =
    difficulty === "easy" ? "asc" : rng() < 0.5 ? "asc" : "desc";
  const [min, max] =
    difficulty === "easy"
      ? [1, 20]
      : difficulty === "normal"
        ? [1, 60]
        : [10, 99];
  const values = new Set<number>();
  while (values.size < count) values.add(int(rng, min, max));
  const sortedValues = [...values].sort((a, b) =>
    direction === "asc" ? a - b : b - a,
  );
  let items: { value: number; id: string }[] = [];
  do {
    items = shuffle(rng, [...values]).map((value, index) => ({
      value,
      id: "n" + (index + 1),
    }));
  } while (
    items.map((item) => item.value).join(",") === sortedValues.join(",")
  );
  const answerKey = items
    .slice()
    .sort((a, b) =>
      direction === "asc" ? a.value - b.value : b.value - a.value,
    )
    .map((item) => item.id);
  const data = {
    prompt:
      direction === "asc"
        ? "اضغط الأرقام من الأصغر للأكبر."
        : "اضغط الأرقام من الأكبر للأصغر.",
    direction,
    items,
  };
  return {
    type: "numberSorting",
    title: "ترتيب الأرقام",
    initialStage: "answer",
    publicData: data,
    answerData: data,
    answerKey,
    solutionLabel: sortedValues.join("، "),
  };
}

const ODD_SHAPE_PAIRS: Record<HotpotatoDifficulty, [string, string][]> = {
  easy: [
    ["circle", "square"],
    ["triangle", "star"],
    ["plus", "square"],
    ["circle", "star"],
  ],
  normal: [
    ["hexagon", "pentagon"],
    ["diamond", "square"],
    ["star", "plus"],
    ["triangle", "diamond"],
  ],
  hard: [
    ["hexagon", "pentagon"],
    ["pentagon", "diamond"],
    ["diamond", "square"],
    ["star", "plus"],
  ],
};

function makeOddShape(
  rng: Rng,
  difficulty: HotpotatoDifficulty,
): HotpotatoGenerated {
  const count = { easy: 4, normal: 6, hard: 9 }[difficulty];
  const columns = { easy: 2, normal: 3, hard: 3 }[difficulty];
  const pair = pick(rng, ODD_SHAPE_PAIRS[difficulty]);
  const [base, odd] =
    rng() < 0.5 ? [pair[0], pair[1]] : [pair[1], pair[0]];
  const oddIndex = int(rng, 0, count - 1);
  const items = Array.from({ length: count }, (_, index) => ({
    id: "s" + (index + 1),
    shape: index === oddIndex ? odd : base,
  }));
  const data = {
    prompt: "اختار الشكل المختلف عن الباقي.",
    columns,
    items,
  };
  return {
    type: "oddShape",
    title: "الشكل الغريب",
    initialStage: "answer",
    publicData: data,
    answerData: data,
    answerKey: items[oddIndex].id,
    solutionLabel: SHAPE_NAMES[odd] || odd,
  };
}

function makeReaction(
  rng: Rng,
  difficulty: HotpotatoDifficulty,
): HotpotatoGenerated {
  const waitMs = int(rng, 900, 2100);
  const reactionWindowMs = { easy: 2600, normal: 2000, hard: 1500 }[
    difficulty
  ];
  const data = {
    prompt: "استنّى الإشارة الخضراء واكبس بسرعة! أي كبسة قبلها ما بتنحسب.",
  };
  return {
    type: "reaction",
    title: "ردّة فعل",
    initialStage: "waiting",
    publicData: data,
    answerData: data,
    answerKey: true,
    solutionLabel: "كبسة سريعة بعد الإشارة",
    waitMs,
    reactionWindowMs,
  };
}

function makeOppositeDirection(
  rng: Rng,
  difficulty: HotpotatoDifficulty,
): HotpotatoGenerated {
  const stimulus =
    difficulty === "easy"
      ? pick(rng, CARDINAL_DIRECTIONS)
      : pick(rng, ALL_DIRECTIONS);
  const opposite = OPPOSITE_DIRECTION[stimulus];
  let directions: string[];
  if (difficulty === "hard") {
    directions = shuffle(rng, ALL_DIRECTIONS);
  } else if (difficulty === "easy") {
    directions = shuffle(rng, CARDINAL_DIRECTIONS);
  } else {
    const pool = ALL_DIRECTIONS.filter((d) => d !== opposite && d !== stimulus);
    const extras = shuffle(rng, pool).slice(0, 3);
    directions = shuffle(rng, [opposite, ...extras]);
  }
  const options = directions.map((direction, index) => ({
    id: "o" + (index + 1),
    direction,
    label: DIRECTIONS[direction],
  }));
  const data = {
    prompt: "اختار الاتجاه المعاكس للاتجاه الضاهر.",
    stimulus,
    options,
  };
  return {
    type: "oppositeDirection",
    title: "الاتجاه المعاكس",
    initialStage: "answer",
    publicData: data,
    answerData: data,
    answerKey: options.find((option) => option.direction === opposite)!.id,
    solutionLabel: DIRECTIONS[opposite],
  };
}

function makeComparisonExpression(
  rng: Rng,
  difficulty: HotpotatoDifficulty,
): HotpotatoExpression {
  if (difficulty === "easy") {
    const op = rng() < 0.5 ? "+" : "-";
    let a = int(rng, 2, 9);
    let b = int(rng, 1, 8);
    if (op === "-" && a <= b) [a, b] = [b, a];
    if (op === "-" && a === b) a = Math.min(9, a + 1);
    return { terms: [a, b], ops: [op] };
  }
  if (difficulty === "normal") {
    const kind = int(rng, 0, 2);
    if (kind === 0)
      return { terms: [int(rng, 10, 40), int(rng, 5, 35)], ops: ["+"] };
    if (kind === 1) {
      const b = int(rng, 10, 30);
      return { terms: [b + int(rng, 1, 25), b], ops: ["-"] };
    }
    return { terms: [int(rng, 3, 8), int(rng, 2, 7)], ops: ["×"] };
  }
  const kind = int(rng, 0, 2);
  if (kind === 0)
    return {
      terms: [int(rng, 2, 9), int(rng, 2, 7), int(rng, 2, 8)],
      ops: ["×", "+"],
    };
  if (kind === 1)
    return {
      terms: [int(rng, 2, 9), int(rng, 2, 6), int(rng, 2, 9)],
      ops: ["+", "×"],
    };
  const b = int(rng, 2, 5);
  const c = int(rng, 2, 6);
  return {
    terms: [b * c + int(rng, 2, 20), b, c],
    ops: ["-", "×"],
  };
}

function makeArithmeticComparison(
  rng: Rng,
  difficulty: HotpotatoDifficulty,
): HotpotatoGenerated {
  let exprA: HotpotatoExpression;
  let exprB: HotpotatoExpression;
  let valueA: number;
  let valueB: number;
  let guard = 0;
  do {
    exprA = makeComparisonExpression(rng, difficulty);
    exprB = makeComparisonExpression(rng, difficulty);
    valueA = evaluateHotpotatoExpression(exprA);
    valueB = evaluateHotpotatoExpression(exprB);
  } while ((valueA === valueB || valueA < 0 || valueB < 0) && guard++ < 500);
  if (valueA === valueB || valueA < 0 || valueB < 0) {
    if (difficulty === "easy") {
      exprA = { terms: [4, 5], ops: ["+"] };
      exprB = { terms: [3, 5], ops: ["+"] };
    } else if (difficulty === "normal") {
      exprA = { terms: [4, 5], ops: ["×"] };
      exprB = { terms: [3, 6], ops: ["×"] };
    } else {
      exprA = { terms: [2, 3, 4], ops: ["×", "+"] };
      exprB = { terms: [2, 3, 1], ops: ["+", "×"] };
    }
    valueA = evaluateHotpotatoExpression(exprA);
    valueB = evaluateHotpotatoExpression(exprB);
  }
  const largerIsA = valueA > valueB;
  const data = {
    prompt: "اختار العملية اللي نتيجتها أكبر.",
    options: [
      { id: "a", expression: exprA },
      { id: "b", expression: exprB },
    ],
  };
  const largerExpr = largerIsA ? exprA : exprB;
  const largerValue = largerIsA ? valueA : valueB;
  const smallerValue = largerIsA ? valueB : valueA;
  return {
    type: "arithmeticComparison",
    title: "أيّهم أكبر؟",
    initialStage: "answer",
    publicData: data,
    answerData: data,
    answerKey: largerIsA ? "a" : "b",
    solutionLabel: `${formatHotpotatoExpression(largerExpr)} = ${largerValue} > ${smallerValue}`,
  };
}

function makeCounting(
  rng: Rng,
  difficulty: HotpotatoDifficulty,
): HotpotatoGenerated {
  const total =
    difficulty === "easy"
      ? int(rng, 4, 7)
      : difficulty === "normal"
        ? int(rng, 7, 10)
        : int(rng, 10, 13);
  const targetShape = pick(rng, COUNT_SHAPES);
  const others = COUNT_SHAPES.filter((shape) => shape !== targetShape);
  let targetCount =
    difficulty === "easy"
      ? int(rng, 1, 4)
      : difficulty === "normal"
        ? int(rng, 2, 6)
        : int(rng, 4, 8);
  targetCount = Math.max(1, Math.min(total - 1, targetCount));
  const rest = Array.from({ length: total - targetCount }, () =>
    pick(rng, others),
  );
  const items = shuffle(rng, [
    ...Array.from({ length: targetCount }, () => targetShape),
    ...rest,
  ]);
  const optionCount = difficulty === "easy" ? 3 : 4;
  const { options, answerKey } = numericOptions(
    rng,
    targetCount,
    [targetCount + 1, targetCount - 1, targetCount + 2, targetCount - 2, targetCount + 3],
    optionCount,
  );
  const target = { id: targetShape, name: SHAPE_NAMES[targetShape] };
  const data = {
    prompt: `عدّ ${target.name} واختار العدد الصح.`,
    target,
    items,
    options,
  };
  return {
    type: "counting",
    title: "عدّ الأشكال",
    initialStage: "answer",
    publicData: data,
    answerData: data,
    answerKey,
    solutionLabel: String(targetCount),
  };
}

function makeVisualPattern(
  rng: Rng,
  difficulty: HotpotatoDifficulty,
): HotpotatoGenerated {
  const period = { easy: 2, normal: 3, hard: 4 }[difficulty];
  const shownLength = { easy: 4, normal: 5, hard: 6 }[difficulty];
  const optionCount = { easy: 3, normal: 4, hard: 5 }[difficulty];
  const pool = Object.keys(SHAPE_NAMES);
  const cycle = shuffle(rng, pool).slice(0, period);
  const shown = Array.from(
    { length: shownLength },
    (_, index) => cycle[index % period],
  );
  const correctShape = cycle[shownLength % period];
  const rawOptions = [
    { shape: correctShape },
    ...shuffle(
      rng,
      pool.filter((shape) => shape !== correctShape),
    )
      .slice(0, optionCount - 1)
      .map((shape) => ({ shape })),
  ];
  const { options, answerKey } = packageChoices(
    rng,
    rawOptions,
    (item) => item.shape === correctShape,
  );
  const data = {
    prompt: "شو الشكل الناقص بالنمط؟",
    shown,
    options,
  };
  return {
    type: "visualPattern",
    title: "النمط الناقص",
    initialStage: "answer",
    publicData: data,
    answerData: data,
    answerKey,
    solutionLabel: SHAPE_NAMES[correctShape] || correctShape,
  };
}

function makeButtonSequence(
  rng: Rng,
  difficulty: HotpotatoDifficulty,
): HotpotatoGenerated {
  const length = { easy: 3, normal: 4, hard: 5 }[difficulty];
  const buttonCount = { easy: 4, normal: 6, hard: 9 }[difficulty];
  const buttons = Array.from({ length: buttonCount }, (_, index) => ({
    id: "b" + (index + 1),
    label: String(index + 1),
  }));
  let sequence: string[] = [];
  do {
    sequence = Array.from({ length }, () => pick(rng, buttons).id);
  } while (new Set(sequence).size < 2);
  const publicData = {
    prompt: "احفظ ترتيب الأزرار المضيئة بسرعة!",
    buttons,
    length,
    sequence,
  };
  const answerData = {
    prompt: "اضغط الأزرار بنفس الترتيب.",
    buttons,
    length,
  };
  return {
    type: "buttonSequence",
    title: "تسلسل الأزرار",
    initialStage: "show",
    publicData,
    answerData,
    answerKey: [...sequence],
    solutionLabel: sequence
      .map((id) => buttons.find((button) => button.id === id)?.label || id)
      .join("، "),
    showMs: length * 400,
  };
}

function makeTrueFalseArithmetic(
  rng: Rng,
  difficulty: HotpotatoDifficulty,
): HotpotatoGenerated {
  const expression = makeSimpleExpression(rng, difficulty);
  const value = evaluateHotpotatoExpression(expression);
  const truth = rng() < 0.5;
  let claimed = value;
  if (!truth) {
    const deltas = [1, -1, 2, -2, 3, -3, 10, -10];
    do {
      claimed = value + pick(rng, deltas);
    } while (claimed === value || claimed < 0);
  }
  const options = [
    { id: "true", label: "صح" },
    { id: "false", label: "غلط" },
  ];
  const data = {
    prompt: "العبارة الحسابية هي صح ولا غلط؟",
    expression,
    claimed,
    options,
  };
  return {
    type: "trueFalseArithmetic",
    title: "صح أو غلط؟",
    initialStage: "answer",
    publicData: data,
    answerData: data,
    answerKey: truth ? "true" : "false",
    solutionLabel: `${truth ? "صح" : "غلط"}: ${formatHotpotatoExpression(expression)} = ${value}`,
  };
}

function makeSelectParity(
  rng: Rng,
  difficulty: HotpotatoDifficulty,
): HotpotatoGenerated {
  const count = { easy: 4, normal: 6, hard: 8 }[difficulty];
  const targetCount = { easy: 2, normal: 3, hard: 4 }[difficulty];
  const parity = rng() < 0.5 ? "odd" : "even";
  const [min, max] =
    difficulty === "easy"
      ? [1, 20]
      : difficulty === "normal"
        ? [1, 50]
        : [10, 99];
  const targetNumbers = new Set<number>();
  const otherNumbers = new Set<number>();
  const matches = (value: number) =>
    parity === "even" ? value % 2 === 0 : value % 2 !== 0;
  while (targetNumbers.size < targetCount) {
    const value = int(rng, min, max);
    if (matches(value)) targetNumbers.add(value);
  }
  while (otherNumbers.size < count - targetCount) {
    const value = int(rng, min, max);
    if (!matches(value)) otherNumbers.add(value);
  }
  const numbers = shuffle(rng, [
    ...targetNumbers,
    ...otherNumbers,
  ]).map((value, index) => ({
    id: "n" + (index + 1),
    value,
  }));
  const answerKey = numbers
    .filter((item) => matches(item.value))
    .map((item) => item.id);
  const data = {
    prompt:
      parity === "even"
        ? "اختار كل الأرقام الزوجية."
        : "اختار كل الأرقام الفردية.",
    parity,
    numbers,
  };
  return {
    type: "selectParity",
    title: "زوجي أو فردي؟",
    initialStage: "answer",
    publicData: data,
    answerData: data,
    answerKey,
    solutionLabel: numbers
      .filter((item) => matches(item.value))
      .map((item) => item.value)
      .sort((a, b) => a - b)
      .join("، "),
  };
}

function makeUnrelatedWord(
  rng: Rng,
  difficulty: HotpotatoDifficulty,
): HotpotatoGenerated {
  const count = { easy: 4, normal: 5, hard: 6 }[difficulty];
  const mainCategory = pick(rng, hotpotatoWordCategories);
  const oddCategory = pick(
    rng,
    hotpotatoWordCategories.filter(
      (category) => category.id !== mainCategory.id,
    ),
  );
  const mainWords = shuffle(rng, mainCategory.words).slice(0, count - 1);
  const oddWord = pick(rng, oddCategory.words);
  const { options, answerKey } = packageChoices(
    rng,
    [...mainWords.map((text) => ({ text })), { text: oddWord }],
    (item) => item.text === oddWord,
  );
  const data = {
    prompt: "اختار الكلمة اللي ما إلها علاقة بالباقي.",
    words: options,
  };
  return {
    type: "unrelatedWord",
    title: "الكلمة الغريبة",
    initialStage: "answer",
    publicData: data,
    answerData: data,
    answerKey,
    solutionLabel: `${oddWord} (${oddCategory.name})`,
  };
}

export function generateHotpotatoChallenge(
  type: string,
  difficulty: string,
  rng: Rng = defaultRng,
): HotpotatoGenerated {
  if (!HOTPOTATO_DIFFICULTIES.includes(difficulty as HotpotatoDifficulty))
    throw new Error(`Invalid Hot Potato difficulty: ${difficulty}`);
  const diff = difficulty as HotpotatoDifficulty;
  switch (type) {
    case "arithmetic":
      return makeArithmetic(rng, diff);
    case "numberSequence":
      return makeNumberSequence(rng, diff);
    case "colorMemory":
      return makeColorMemory(rng, diff);
    case "colorInterference":
      return makeColorInterference(rng, diff);
    case "numberSorting":
      return makeNumberSorting(rng, diff);
    case "oddShape":
      return makeOddShape(rng, diff);
    case "reaction":
      return makeReaction(rng, diff);
    case "oppositeDirection":
      return makeOppositeDirection(rng, diff);
    case "arithmeticComparison":
      return makeArithmeticComparison(rng, diff);
    case "counting":
      return makeCounting(rng, diff);
    case "visualPattern":
      return makeVisualPattern(rng, diff);
    case "buttonSequence":
      return makeButtonSequence(rng, diff);
    case "trueFalseArithmetic":
      return makeTrueFalseArithmetic(rng, diff);
    case "selectParity":
      return makeSelectParity(rng, diff);
    case "unrelatedWord":
      return makeUnrelatedWord(rng, diff);
    default:
      throw new Error(`Unknown Hot Potato challenge type: ${type}`);
  }
}

function optionIdsFor(type: string, data: any): string[] {
  switch (type) {
    case "oddShape":
      return (data.items || []).map((item: any) => item.id);
    case "unrelatedWord":
      return (data.words || []).map((item: any) => item.id);
    default:
      return (data.options || []).map((item: any) => item.id);
  }
}

function choiceValidation(
  ids: string[],
  answerKey: any,
  answer: unknown,
): AnswerValidation {
  if (typeof answer !== "string" || !ids.includes(answer)) return "invalid";
  return answer === answerKey ? "correct" : "wrong";
}

function sameList(a: unknown[], b: unknown[]) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

export function validateHotpotatoAnswer(
  type: string,
  data: any,
  answerKey: any,
  answer: unknown,
): AnswerValidation {
  if (answer === undefined || answer === null) return "invalid";
  switch (type) {
    case "arithmetic":
    case "numberSequence":
    case "colorInterference":
    case "oppositeDirection":
    case "counting":
    case "visualPattern":
      return choiceValidation(optionIdsFor(type, data), answerKey, answer);
    case "arithmeticComparison": {
      const ids = (data.options || []).map((option: any) => option.id);
      return choiceValidation(ids, answerKey, answer);
    }
    case "oddShape":
    case "unrelatedWord":
      return choiceValidation(optionIdsFor(type, data), answerKey, answer);
    case "trueFalseArithmetic": {
      const ids = (data.options || []).map((option: any) => option.id);
      return choiceValidation(ids, answerKey, answer);
    }
    case "colorMemory":
    case "buttonSequence": {
      const listKey = type === "colorMemory" ? "palette" : "buttons";
      const validIds = new Set(
        (data[listKey] || []).map((item: any) => item.id),
      );
      const length = Number(data.length);
      if (!Array.isArray(answer) || answer.length !== length)
        return "invalid";
      if (
        answer.some(
          (value) => typeof value !== "string" || !validIds.has(value),
        )
      )
        return "invalid";
      return sameList(answer, answerKey) ? "correct" : "wrong";
    }
    case "numberSorting": {
      const items = data.items || [];
      const ids = new Set(items.map((item: any) => item.id));
      if (!Array.isArray(answer) || answer.length !== items.length)
        return "invalid";
      if (
        answer.some((value) => typeof value !== "string" || !ids.has(value)) ||
        new Set(answer).size !== answer.length
      )
        return "invalid";
      return sameList(answer, answerKey) ? "correct" : "wrong";
    }
    case "selectParity": {
      const ids = new Set(data.numbers.map((item: any) => item.id));
      if (!Array.isArray(answer) || answer.length === 0) return "invalid";
      if (
        answer.some((value) => typeof value !== "string" || !ids.has(value)) ||
        new Set(answer).size !== answer.length
      )
        return "invalid";
      const expected = new Set(answerKey);
      const given = new Set(answer);
      return expected.size === given.size &&
        [...expected].every((id) => given.has(id))
        ? "correct"
        : "wrong";
    }
    case "reaction":
      return answer === true ? "correct" : "invalid";
    default:
      return "invalid";
  }
}

function calculateSequenceNext(shown: number[]): number {
  const diffs = shown.slice(1).map((n, index) => n - shown[index]);
  if (diffs.every((d) => d === diffs[0])) return shown[shown.length - 1] + diffs[0];
  const second = diffs.slice(1).map((d, index) => d - diffs[index]);
  if (second.every((d) => d === second[0]))
    return (
      shown[shown.length - 1] +
      diffs[diffs.length - 1] +
      second[0]
    );
  throw new Error("Sequence has no unique simple progression");
}

function findPatternNext(shown: string[]): string {
  for (let period = 1; period <= shown.length; period++) {
    let ok = true;
    for (let i = period; i < shown.length; i++)
      if (shown[i] !== shown[i % period]) {
        ok = false;
        break;
      }
    if (ok) return shown[shown.length % period];
  }
  throw new Error("Pattern has no repeating cycle");
}

export function solveHotpotatoChallenge(
  rawChallenge: Record<string, any>,
  extras: { sequence?: string[] } = {},
): HotpotatoAnswer {
  const type = rawChallenge.type as string;
  const challenge = rawChallenge;
  switch (type) {
    case "arithmetic": {
      const value = evaluateHotpotatoExpression(challenge.expression);
      const option = challenge.options.find((o: any) => o.value === value);
      if (!option) throw new Error("Arithmetic solution missing");
      return option.id;
    }
    case "numberSequence": {
      const value = calculateSequenceNext(challenge.shown);
      const option = challenge.options.find((o: any) => o.value === value);
      if (!option) throw new Error("Sequence solution missing");
      return option.id;
    }
    case "colorMemory":
    case "buttonSequence": {
      const sequence = challenge.sequence ?? extras.sequence;
      if (!Array.isArray(sequence) || sequence.length !== challenge.length)
        throw new Error("Sequence is not available in the answer phase");
      return [...sequence];
    }
    case "colorInterference": {
      const option = challenge.options.find(
        (o: any) => o.hex === challenge.inkHex,
      );
      if (!option) throw new Error("Ink colour option missing");
      return option.id;
    }
    case "numberSorting": {
      return challenge.items
        .slice()
        .sort((a: any, b: any) =>
          challenge.direction === "asc"
            ? a.value - b.value
            : b.value - a.value,
        )
        .map((item: any) => item.id);
    }
    case "oddShape": {
      const counts = new Map<string, number>();
      for (const item of challenge.items)
        counts.set(item.shape, (counts.get(item.shape) || 0) + 1);
      const odd = [...counts.entries()].find(([, count]) => count === 1);
      if (!odd) throw new Error("Odd shape not found");
      const item = challenge.items.find((i: any) => i.shape === odd[0]);
      return item.id;
    }
    case "reaction":
      return true;
    case "oppositeDirection": {
      const target = OPPOSITE_DIRECTION[challenge.stimulus];
      const option = challenge.options.find(
        (o: any) => o.direction === target,
      );
      if (!option) throw new Error("Opposite direction option missing");
      return option.id;
    }
    case "arithmeticComparison": {
      const values = challenge.options.map((option: any) => ({
        id: option.id,
        value: evaluateHotpotatoExpression(option.expression),
      }));
      values.sort((a: any, b: any) => b.value - a.value);
      if (values.length < 2 || values[0].value === values[1].value)
        throw new Error("Comparison is ambiguous");
      return values[0].id;
    }
    case "counting": {
      const count = challenge.items.filter(
        (shape: string) => shape === challenge.target.id,
      ).length;
      const option = challenge.options.find((o: any) => o.value === count);
      if (!option) throw new Error("Counting option missing");
      return option.id;
    }
    case "visualPattern": {
      const next = findPatternNext(challenge.shown);
      const option = challenge.options.find((o: any) => o.shape === next);
      if (!option) throw new Error("Pattern option missing");
      return option.id;
    }
    case "trueFalseArithmetic": {
      const value = evaluateHotpotatoExpression(challenge.expression);
      return value === challenge.claimed ? "true" : "false";
    }
    case "selectParity": {
      return challenge.numbers
        .filter((item: any) =>
          challenge.parity === "even"
            ? item.value % 2 === 0
            : item.value % 2 !== 0,
        )
        .map((item: any) => item.id);
    }
    case "unrelatedWord": {
      const owner = new Map<string, string>();
      for (const category of hotpotatoWordCategories)
        for (const word of category.words) owner.set(word, category.id);
      const counts = new Map<string, number>();
      const idsByCategory = new Map<string, string[]>();
      for (const item of challenge.words) {
        const category = owner.get(item.text);
        if (!category) throw new Error(`Unknown word: ${item.text}`);
        counts.set(category, (counts.get(category) || 0) + 1);
        idsByCategory.set(category, [
          ...(idsByCategory.get(category) || []),
          item.id,
        ]);
      }
      const odd = [...counts.entries()].find(([, count]) => count === 1);
      if (!odd) throw new Error("Unrelated word is ambiguous");
      return idsByCategory.get(odd[0])![0];
    }
    default:
      throw new Error(`Unknown Hot Potato challenge type: ${type}`);
  }
}

// Keep the difficulty helper exported for validation scripts/tests that need
// to describe the progression without reaching into generator internals.
export const HOTPOTATO_DIFFICULTY_FACTORS: Record<HotpotatoDifficulty, number> = {
  easy: difficultyFactor("easy"),
  normal: difficultyFactor("normal"),
  hard: difficultyFactor("hard"),
};
