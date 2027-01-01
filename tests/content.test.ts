import { test } from "node:test";
import assert from "node:assert/strict";
import { Quiz } from "../server/games/quiz.ts";
import { Room } from "../server/room.ts";
import { Store } from "../server/store.ts";
import {
  contentKey,
  drawWeightedContent,
  USED_HISTORY_LIMIT,
} from "../server/content.ts";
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
import { Career, matchesPlayer } from "../server/games/career.ts";
import {
  CAREER_LEVELS,
  CAREER_LEVEL_VALUES,
  CAREER_MIXED_CASUAL_WEIGHTS,
  defaultSettings,
} from "../shared/catalog.ts";

function seeded(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

const count = (items: any[], key: string | ((x: any) => string)) => {
  const out: Record<string, number> = {};
  for (const item of items) {
    const k = typeof key === "function" ? key(item) : item[key];
    out[k] = (out[k] || 0) + 1;
  }
  return out;
};

test("expanded content banks pass structural validity and minimum coverage", () => {
  assert.ok(partyQuiz.length >= 500, `party quiz ${partyQuiz.length}`);
  assert.equal(partyBluff.length, 250);
  assert.ok(coinBank.length >= 350);
  assert.equal(tabooBank.length, 400);
  assert.ok(prompts.length >= 400);
  assert.ok(artistWords.length >= 400);
  assert.equal(careers.length, 800);
  assert.deepEqual(careers.find(c => c.id === "career-166277")?.clubs[0],
    { club: "Akademiya Tolyatti", year: 2011 });
  assert.equal(careers.find(c => c.id === "career-48280")?.clubs[0].year, 2006);
  assert.equal(careers.find(c => c.id === "career-4380")?.clubs[0].year, 2002);
  assert.equal(careers.find(c => c.id === "career-255901")?.clubs.at(-1)?.club, "Inter Miami");
  assert.deepEqual(careers.find(c => c.id === "career-470607")?.clubs.slice(-2).map(c => c.club), ["Crystal Palace", "Everton"]);
  assert.ok(baraBank.length >= 16);
  assert.ok(baraBank.reduce((n, x) => n + x.items.length, 0) >= 1000);
  assert.ok(thirtyExpansion.knowledge.general.medium.length > 0);
  assert.ok(thirtyExpansion.auction.football.easy.length > 0);
  assert.ok(thirtyExpansion.careers.medium.length > 0);

  assert.equal(new Set(partyQuiz.map((q) => q.id)).size, partyQuiz.length);
  assert.equal(
    new Set(partyQuiz.map((q) => contentKey(q.question))).size,
    partyQuiz.length,
  );
  for (const q of [...curated, ...partyQuiz]) {
    assert.equal(q.options.length, 4, q.id);
    assert.equal(new Set(q.options.map(contentKey)).size, 4, q.id);
    assert.equal(q.options.filter((o: string) => contentKey(o) === contentKey(q.answer)).length, 1, q.id);
  }
  assert.equal(new Set(partyBluff.map((q) => contentKey(q.question))).size, partyBluff.length);
  assert.ok(partyBluff.every((q) => q.category === "party" && q.options === undefined));
  assert.equal(imported.length, 254);
  assert.ok(!imported.some((q: any) => q.id === "original-football-q-153"));
  for (const [level, keep, skip] of [["easy", 0, 65], ["medium", 72, 127], ["hard", 45, 46]] as const) {
    const indices = knowledgeIndices("football", level);
    assert.ok(indices.includes(keep) && !indices.includes(skip));
  }
  assert.equal(bluffBank.length + partyBluff.length, 290);
  assert.equal(prompts.length, artistWords.length - 29);
  assert.equal(new Set(prompts.map(contentKey)).size, prompts.length);
  assert.equal(new Set(artistWords.map(contentKey)).size, artistWords.length);
  assert.equal(new Set(tabooBank.map((x) => contentKey(x.word))).size, tabooBank.length);
  for (const card of tabooBank) {
    assert.equal(card.forbidden.length, 5, card.word);
    assert.equal(new Set(card.forbidden.map(contentKey)).size, 5, card.word);
    assert.ok(!card.forbidden.map(contentKey).includes(contentKey(card.word)), card.word);
  }
  for (const c of coinBank) {
    assert.equal(typeof c.answer, "number", c.id);
    assert.ok(Number.isInteger(c.answer) && c.answer >= 0 && c.answer <= 999_999_999_999, c.id);
  }
  assert.equal(new Set(coinBank.map((q) => contentKey(q.question))).size, coinBank.length);
  assert.deepEqual(Object.keys(count(coinBank, "category")).sort(), [
    "أكل وحياة يومية",
    "ألعاب وسهرات",
    "الرياضة",
    "لبنان والعالم",
    "مسلسلات وسينما وموسيقى",
  ].sort());
});

test("difficulty and category balance supports ordinary party play", () => {
  const quiz = count(partyQuiz, "difficulty");
  assert.ok(quiz.easy / partyQuiz.length >= 0.5 && quiz.easy / partyQuiz.length <= 0.63);
  assert.ok(quiz.medium / partyQuiz.length >= 0.27 && quiz.medium / partyQuiz.length <= 0.37);
  assert.ok(quiz.hard / partyQuiz.length >= 0.07, JSON.stringify(quiz));
  assert.ok(Object.keys(count(partyQuiz, "category")).length >= 15);
  const bluff = count(partyBluff, "difficulty");
  assert.equal(bluff.easy, 150);
  assert.equal(bluff.medium, 73);
  assert.equal(bluff.hard, 27);
  const coins = count(coinBank, (q) => q.difficulty || (q.easy ? "easy" : "medium"));
  assert.ok(coins.easy >= 200 && coins.medium >= 100 && coins.hard >= 30, JSON.stringify(coins));
  assert.ok(coinBank.filter((q) => q.easy).length >= 200);
  assert.ok(careers.filter((c) => c.level === "easy").length >= 60);
  assert.ok(careers.filter((c) => c.level === "expert").length >= 170);
});

test("normalized content keys ignore Arabic diacritics, punctuation and common variants", () => {
  assert.equal(contentKey("ما عاصمة لبنان؟"), contentKey("ما عاصمة لبنان"));
  assert.equal(contentKey("أَكْرِمْ بِضَيْفٍ"), contentKey("اكرم بضيف"));
  assert.equal(contentKey("مدرسة"), contentKey("مدرسه"));
  assert.equal(contentKey("مستشفى"), contentKey("مستشفي"));
  assert.notEqual(contentKey("ما عاصمة لبنان؟"), contentKey("ما عاصمة الأردن؟"));
  // Different real words must never collapse into one key.
  assert.notEqual(contentKey("جبل"), contentKey("جمل"));
  assert.notEqual(contentKey("سكر"), contentKey("شكر"));
  assert.notEqual(contentKey("قلب"), contentKey("كلب"));
  for (const [a, b] of [["على", "علي"], ["سأل", "سال"], ["من هو", "منهو"], ["٢+٣", "٢-٣"], ["آدم", "ادم"]])
    assert.notEqual(contentKey(a), contentKey(b));
  assert.notEqual(contentKey("بحر"), contentKey("بخر"));
});

test("taboo expansion cards use specific forbidden words without answer components", () => {
  const generic = new Set([
    "كلمة", "اسم", "شيء", "حكي", "وصف", "معنى", "تخمين", "سؤال", "جواب",
    "حزر", "تلميح", "إشارة", "جملة", "نقطة", "فريق", "دور", "لغة", "حرف",
    "صوت", "حركة", "شكل", "لون", "مكان", "زمان", "شخص", "لعبة", "فكرة",
  ]);
  const expansion = tabooBank.filter((card) => card.id.startsWith("taboo-exp-"));
  assert.equal(expansion.length, 320);
  for (const card of expansion) {
    assert.equal(card.forbidden.length, 5, card.id);
    assert.ok(card.forbidden.every((word) => !generic.has(word)), card.id);
    const answerTokens = card.word.split(/\s+/).map(contentKey).filter(Boolean);
    if (answerTokens.length > 1) {
      assert.ok(card.forbidden.every((word) => !answerTokens.includes(contentKey(word))), card.id);
    }
  }
});

test("every content pool fits inside the shared selection history cap", () => {
  const baraTotal = baraBank.reduce((sum, topic) => sum + topic.items.length, 0);
  const pools = [
    partyQuiz,
    curated,
    [...curated, ...partyQuiz, ...imported],
    partyBluff,
    bluffBank,
    coinBank,
    tabooBank,
    prompts,
    artistWords,
    careers,
  ];
  for (const pool of pools) assert.ok(pool.length <= USED_HISTORY_LIMIT);
  assert.ok(baraTotal <= USED_HISTORY_LIMIT, `bara total ${baraTotal}`);
});

test("content selection avoids normalized duplicates and immediate repeats after exhaustion", () => {
  const store = new Store(":memory:");
  const room = new Room(store, "test-host");
  try {
    const host = room.join("s-host", { name: "Host", hostCode: "test-host" });
    const guest = room.join("s-guest", { name: "Guest" });
    room.command(host.id, {
      type: "start",
      game: "quick",
      participants: [host.id, guest.id],
      judge: null,
      settings: { ...defaultSettings, partyQuestions: true, rounds: 5 },
    });
    const ctx = room.context();
    const items = [
      { id: "a", question: "سؤال تجريبي أول؟" },
      { id: "b", question: "سؤال تجريبي تاني؟" },
      { id: "c", question: "سؤال تجريبي تالت؟" },
    ];
    const picks: string[] = [];
    for (let i = 0; i < 12; i++) picks.push(ctx.pick("pick-unit", items).id);
    for (let i = 0; i < picks.length; i += 3)
      assert.equal(new Set(picks.slice(i, i + 3)).size, 3);
    ctx.pick("switch", ["other"]);
    ctx.pick("switch", ["a", "b"]);
    ctx.pick("switch", ["a", "b"]);
    const renewed = ctx.pick("switch", ["a", "b"]);
    room.persist();
    const restored = new Room(store, "test-host");
    assert.deepEqual(restored.used.switch, ["other", renewed]);
    assert.notEqual(restored.context().pick("switch", ["a", "b"]), renewed);
    assert.equal(restored.context().pick("switch", ["other", "new"]), "new");
    for (let i = 1; i < picks.length; i++)
      assert.notEqual(picks[i], picks[i - 1], "immediate repeat after exhaustion");

    // Same normalized question with different ids is treated as one content item.
    const duplicate = [
      { id: "d1", question: "شو عاصمة لبنان؟" },
      { id: "d2", question: "شو عاصمة لبنان" },
    ];
    const first = ctx.pick("pick-dup", duplicate);
    assert.equal(room.used["pick-dup"].length, 1);
    assert.equal(room.used["pick-dup"][0], contentKey(first.question));
    room.command(host.id, { type: "cancel", confirm: true });
  } finally {
    store.close();
  }
});

test("consecutive matches do not repeat quiz questions until the pool requires it", () => {
  const store = new Store(":memory:");
  const room = new Room(store, "test-host");
  try {
    const host = room.join("s-host", { name: "Host", hostCode: "test-host" });
    const guest = room.join("s-guest", { name: "Guest" });
    const seen: string[] = [];
    for (let i = 0; i < 12; i++) {
      room.command(host.id, {
        type: "start",
        game: "quick",
        participants: [host.id, guest.id],
        judge: null,
        settings: { ...defaultSettings, partyQuestions: true, rounds: 1 },
      });
      seen.push(contentKey(room.view(host.id).game.question));
      room.command(host.id, { type: "cancel", confirm: true });
    }
    assert.equal(new Set(seen).size, seen.length);
    assert.ok(room.used.quiz.length >= 12);
    assert.ok(partyQuiz.length <= USED_HISTORY_LIMIT);
  } finally {
    store.close();
  }
});

test("Quick and Finger share quiz history and small category pools exhaust cleanly", () => {
  const store = new Store(":memory:");
  const room = new Room(store, "test-host");
  try {
    const host = room.join("s-host", { name: "Host", hostCode: "test-host" });
    const guest = room.join("s-guest", { name: "Guest" });
    const third = room.join("s-third", { name: "Third" });
    room.command(host.id, {
      type: "start",
      game: "quick",
      participants: [host.id, guest.id],
      judge: null,
      settings: { ...defaultSettings, partyQuestions: true, rounds: 1 },
    });
    const quickQuestion = contentKey(room.view(host.id).game.question);
    room.command(host.id, { type: "cancel", confirm: true });

    room.command(host.id, {
      type: "start",
      game: "finger",
      participants: [guest.id, third.id],
      judge: host.id,
      settings: { ...defaultSettings, partyQuestions: true, rounds: 1 },
    });
    const fingerQuestion = contentKey(room.view(host.id).game.question);
    assert.notEqual(fingerQuestion, quickQuestion);
    assert.ok(room.used.quiz.includes(quickQuestion));
    assert.ok(room.used.quiz.includes(fingerQuestion));
  } finally {
    store.close();
  }
});

test("alternating full and party quizzes complete 40 draws without a repeat per match", () => {
  const store = new Store(":memory:");
  try {
    const room = new Room(store, "test-host");
    const host = room.join("s-host", { name: "Host", hostCode: "test-host" });
    const guest = room.join("s-guest", { name: "Guest" });
    room.command(host.id, {
      type: "start", game: "quick", participants: [host.id, guest.id], judge: null,
      settings: { ...defaultSettings, rounds: 40 },
    });
    for (let n = 0; n < 16; n++) {
      const ctx = room.context();
      const quiz = new Quiz({
        ...ctx, settings: { ...ctx.settings, partyQuestions: n % 4 < 2 },
      });
      quiz.id = n % 2 ? "quick" : "finger";
      quiz.start();
      for (let i = 1; i < 40; i++) quiz.next();
      assert.equal(new Set(quiz.s.used).size, 40);
    }
  } finally {
    store.close();
  }
});

test("live answers and Thirty mirrors retain reviewed corrections", () => {
  for (const id of ["original-football-h-0", "original-clash-h-4", "original-football-h-7"]) {
    const q = imported.find((row: any) => row.id === id);
    assert.deepEqual(original[q.source.bank][q.category][q.source.index].slice(0, 2), [q.question, q.answer]);
  }
  assert.equal(coinBank.find(q => q.id === "coin-exp-62")?.answer, 2);
  assert.equal(partyQuiz.find(q => q.id === "party-exp-330")?.answer, "1727");
  assert.doesNotMatch(thirtyExpansion.knowledge.clash.easy[6].question, /الخصم/);
});

test("difficulty filters and shared Thirty expansion pools stay playable", () => {
  assert.ok(coinBank.filter((q) => q.easy).length >= 200);
  assert.ok(coinBank.filter((q) => !q.easy).length >= 150);
  assert.equal(new Set(partyBluff.map((q) => q.category)).size, 1);
  for (const difficulty of ["easy", "medium", "hard"] as const) {
    for (const category of ["general", "football", "clash"] as const) {
      assert.ok(thirtyExpansion.knowledge[category][difficulty].length >= 5);
      for (const item of thirtyExpansion.knowledge[category][difficulty]) {
        assert.ok(item.question && item.answer);
      }
      assert.ok(thirtyExpansion.auction[category][difficulty].length > 0);
      for (const item of thirtyExpansion.auction[category][difficulty]) {
        assert.ok(item.answers.length >= 3);
      }
    }
    assert.ok(thirtyExpansion.careers[difficulty].length > 0);
  }
  assert.ok(original.STAGES.length === 4);
  assert.ok(original.FOOTBALL_CAREERS.easy.length > 0);
});

test("players restored from SQLite keep expanded bank state and selection history", () => {
  const store = new Store(":memory:");
  try {
    const room = new Room(store, "test-host");
    const host = room.join("s-host", { name: "Host", hostCode: "test-host" });
    const guest = room.join("s-guest", { name: "Guest" });
    room.command(host.id, {
      type: "start",
      game: "quick",
      participants: [host.id, guest.id],
      judge: null,
      settings: { ...defaultSettings, partyQuestions: true, rounds: 5 },
    });
    const before = room.view(host.id).game;
    room.persist();
    const restored = new Room(store, "test-host");
    const view = restored.view(host.id);
    assert.equal(restored.paused, true);
    assert.equal(restored.match.game, "quick");
    assert.equal(view.game.question, before.question);
    assert.deepEqual(view.game.options, before.options);
    assert.deepEqual(restored.used.quiz, room.used.quiz);
    // A restored player can still resume and continue.
    restored.resume();
    assert.equal(restored.paused, false);
  } finally {
    store.close();
  }
});

test("mixed career options use weighted casual and uniform competitive selection", () => {
  assert.equal(defaultSettings.careerLevel, "mixed");
  const run = (settings: any = {}) => {
    const calls: any[] = [];
    const c: any = {
      participants: ["p0", "p1"],
      judge: null,
      host: () => "p0",
      settings: { ...defaultSettings, ...settings },
      now: () => 0,
      connected: () => true,
      finish: () => {},
      pick: (key: string, items: any[]) => {
        calls.push({ type: "pick", key, items });
        return items[0];
      },
      pickWeighted: (key: string, groups: any[]) => {
        calls.push({ type: "pickWeighted", key, groups });
        return groups.find((group) => group.items.length > 0)!.items[0];
      },
    };
    const game = new Career(c);
    game.start();
    return { game, calls };
  };

  const casual = run();
  assert.equal(casual.calls.length, 1);
  assert.equal(casual.calls[0].type, "pickWeighted");
  assert.equal(casual.calls[0].key, "career");
  assert.deepEqual(
    casual.calls[0].groups.map((group: any) => group.weight),
    CAREER_LEVELS.map((level) => CAREER_MIXED_CASUAL_WEIGHTS[level]),
  );
  assert.deepEqual(
    casual.calls[0].groups.map((group: any) => group.items.length),
    CAREER_LEVELS.map(
      (level) => careers.filter((card) => card.level === level).length,
    ),
  );
  casual.calls[0].groups.forEach((group: any, i: number) => {
    assert.ok(
      group.items.every((card: any) => card.level === CAREER_LEVELS[i]),
      CAREER_LEVELS[i],
    );
  });

  const competitive = run({ careerLevel: "mixedCompetitive" });
  assert.equal(competitive.calls[0].type, "pick");
  assert.equal(competitive.calls[0].items.length, careers.length);
  assert.equal(
    new Set(competitive.calls[0].items.map((card: any) => card.level)).size,
    4,
  );
  const alias = run({ careerLevel: "mixed-competitive" });
  assert.equal(alias.calls[0].type, "pick");
  assert.equal(alias.calls[0].items.length, careers.length);

  for (const level of CAREER_LEVELS) {
    const single = run({ careerLevel: level });
    assert.equal(single.calls[0].type, "pick");
    assert.equal(
      single.calls[0].items.length,
      careers.filter((card) => card.level === level).length,
    );
    assert.ok(
      single.calls[0].items.every((card: any) => card.level === level),
      level,
    );
  }
  assert.throws(() => run({ careerLevel: "unknown" }));
  assert.ok(
    (CAREER_LEVEL_VALUES as readonly string[]).includes("mixedCompetitive"),
  );
});

test("weighted casual selection follows 40/40/15/5 weights and redistributes empty tiers", () => {
  const cards: Record<string, string[]> = {
    easy: ["e1", "e2"],
    medium: ["m1", "m2"],
    hard: ["h1", "h2"],
    expert: ["x1", "x2"],
  };
  const groups = CAREER_LEVELS.map((level) => ({
    weight: CAREER_MIXED_CASUAL_WEIGHTS[level],
    items: cards[level],
  }));
  const pickAt = (
    draw: number,
    seen: string[] = [],
    pools: typeof groups = groups,
  ) => {
    let call = 0;
    return drawWeightedContent(pools, seen, (size) => {
      assert.ok(size > 0);
      return call++ === 0 ? draw : 0;
    }).selected;
  };
  assert.equal(pickAt(0), "e1");
  assert.equal(pickAt(39), "e1");
  assert.equal(pickAt(40), "m1");
  assert.equal(pickAt(79), "m1");
  assert.equal(pickAt(80), "h1");
  assert.equal(pickAt(94), "h1");
  assert.equal(pickAt(95), "x1");
  assert.equal(pickAt(99), "x1");

  // Exhausted easy history removes its weight and renormalizes the rest (40/15/5 => 60).
  assert.equal(pickAt(0, ["e1", "e2"]), "m1");
  assert.equal(pickAt(39, ["e1", "e2"]), "m1");
  assert.equal(pickAt(40, ["e1", "e2"]), "h1");
  assert.equal(pickAt(54, ["e1", "e2"]), "h1");
  assert.equal(pickAt(55, ["e1", "e2"]), "x1");
  assert.equal(pickAt(59, ["e1", "e2"]), "x1");

  // Empty/missing tiers are skipped safely.
  const withoutEasy = CAREER_LEVELS.map((level) => ({
    weight: CAREER_MIXED_CASUAL_WEIGHTS[level],
    items: level === "easy" ? [] : cards[level],
  }));
  assert.equal(pickAt(0, [], withoutEasy), "m1");
  assert.equal(pickAt(54, [], withoutEasy), "h1");
  assert.equal(pickAt(59, [], withoutEasy), "x1");
  assert.throws(
    () => drawWeightedContent([{ weight: 40, items: [] }], [], () => 0),
    /No eligible weighted content/,
  );
});

test("weighted casual selection matches the measured 40/40/15/5 distribution", () => {
  const groups = CAREER_LEVELS.map((level) => ({
    weight: CAREER_MIXED_CASUAL_WEIGHTS[level],
    items: Array.from({ length: 100 }, (_, i) => `${level}-${i}`),
  }));
  const random = seeded(0x5eed);
  const index = (size: number) => Math.floor(random() * size);
  const counts: Record<string, number> = {
    easy: 0,
    medium: 0,
    hard: 0,
    expert: 0,
  };
  const total = 10_000;
  for (let i = 0; i < total; i++) {
    const result = drawWeightedContent(groups, [], index);
    const level = result.selected.split("-")[0];
    counts[level]++;
  }
  assert.ok(counts.easy / total >= 0.385 && counts.easy / total <= 0.415, JSON.stringify(counts));
  assert.ok(counts.medium / total >= 0.385 && counts.medium / total <= 0.415, JSON.stringify(counts));
  assert.ok(counts.hard / total >= 0.135 && counts.hard / total <= 0.165, JSON.stringify(counts));
  assert.ok(counts.expert / total >= 0.04 && counts.expert / total <= 0.06, JSON.stringify(counts));
});

test("weighted casual selection avoids repeat exhaustion and stops drawing used easy cards", () => {
  const smallGroups = CAREER_LEVELS.map((level) => ({
    weight: CAREER_MIXED_CASUAL_WEIGHTS[level],
    items: [0, 1].map((n) => `${level}-${n}`),
  }));
  const random = seeded(0xc0ffee);
  const index = (size: number) => Math.floor(random() * size);
  let history: string[] = [];
  const picks: string[] = [];
  const exhausted: boolean[] = [];
  for (let i = 0; i < 12; i++) {
    const result = drawWeightedContent(smallGroups, history, index);
    picks.push(result.selected);
    history = result.history;
    exhausted.push(result.exhausted);
  }
  assert.equal(new Set(picks.slice(0, 8)).size, 8);
  assert.ok(exhausted.slice(0, 8).every((value) => value === false));
  assert.equal(exhausted[8], true);
  for (let i = 1; i < picks.length; i++)
    assert.notEqual(picks[i], picks[i - 1]);

  const groups = CAREER_LEVELS.map((level) => ({
    weight: CAREER_MIXED_CASUAL_WEIGHTS[level],
    items: careers.filter((card) => card.level === level),
  }));
  const easySeen = careers
    .filter((card) => card.level === "easy")
    .map((card) => contentKey(card));
  const randomReal = seeded(0xea5);
  const indexReal = (size: number) => Math.floor(randomReal() * size);
  let seen = easySeen;
  let last = "";
  const selected = new Set<string>();
  for (let i = 0; i < 400; i++) {
    const result = drawWeightedContent(groups, seen, indexReal);
    assert.equal(result.selected.level === "easy", false);
    assert.equal(result.exhausted, false);
    const key = contentKey(result.selected);
    assert.notEqual(key, last);
    last = key;
    selected.add(key);
    seen = result.history;
  }
  assert.equal(selected.size, 400);
});

test("career casual mixed preserves history across matches and SQLite restore", () => {
  const store = new Store(":memory:");
  try {
    const room = new Room(store, "test-host");
    const host = room.join("s-host", { name: "Host", hostCode: "test-host" });
    const guest = room.join("s-guest", { name: "Guest" });
    const drawFour = () => {
      room.command(host.id, {
        type: "start",
        game: "career",
        participants: [host.id, guest.id],
        judge: null,
        settings: { ...defaultSettings, rounds: 5 },
      });
      const game = room.game as any;
      assert.equal(game.s.used.length, 1);
      for (let i = 0; i < 3; i++) game.next();
      return [...game.s.used] as string[];
    };
    const first = drawFour();
    assert.equal(first.length, 4);
    room.command(host.id, { type: "cancel", confirm: true });
    assert.deepEqual(room.used.career, first.map(contentKey));

    const second = drawFour();
    assert.equal(new Set([...first, ...second]).size, 8);
    assert.equal(room.used.career.length, 8);
    const activeCard = (room.game as any).s.card.id;
    const activeHistory = [...room.used.career];
    room.persist();

    const restored = new Room(store, "test-host");
    assert.equal(restored.paused, true);
    assert.equal(restored.match?.game, "career");
    assert.deepEqual(restored.used.career, activeHistory);
    assert.equal((restored.game as any).s.card.id, activeCard);
    restored.resume();
    assert.equal(restored.paused, false);
  } finally {
    store.close();
  }
});

test("all 800 football careers are distinct and match Arabic/Latin answers", () => {
  assert.equal(careers.length, 800);
  assert.equal(new Set(careers.map((c) => c.id)).size, 800);
  assert.equal(new Set(careers.map((c) => contentKey(c.name))).size, 800);
  assert.equal(new Set(careers.map((c) => contentKey(c.ar))).size, 800);
  for (const card of careers) {
    assert.ok(matchesPlayer(card, card.name), card.name);
    assert.ok(matchesPlayer(card, card.ar), card.name);
    assert.match(card.ar, /[\u0621-\u064a]/u);
    assert.ok(card.clubs.length >= 3);
    assert.ok(card.clubs.every((club, i) => club.year <= 2026 && (!i || card.clubs[i - 1].year <= club.year)));
    assert.ok(!card.clubs.some((club, i) => i > 0 && club.club === card.clubs[i - 1].club));
  }
  // New entries beyond the original 500 are selectable in every expanded pool.
  assert.ok(careers.slice(500).length === 300);
  for (const level of ["easy", "medium", "hard", "expert"] as const) {
    assert.ok(careers.filter((c) => c.level === level).length >= 40);
  }
});
