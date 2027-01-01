import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { makeGame } from "../server/games/index.ts";
import { defaultSettings, type GameId } from "../shared/catalog.ts";
import { speedPoints } from "../server/games/quiz.ts";
import {
  original,
  curated,
  baraBank,
  baraOriginalBank,
  artistWords,
  prompts,
} from "../server/banks.ts";
import type { Game } from "../server/games/base.ts";
import { imported, coinBank, partyQuiz } from "../server/banks.ts";
import { careers } from "../server/banks.ts";
import { matchesPlayer } from "../server/games/career.ts";

test("career bank has 800 distinct playable names with Arabic and Latin answers", () => {
  assert.equal(new Set(careers.map((q) => q.name)).size, 800);
  assert.equal(new Set(careers.map((q) => q.id)).size, 800);
  for (const card of careers) {
    assert.ok(matchesPlayer(card, card.ar) && matchesPlayer(card, card.name));
    assert.match(card.ar, /\p{Script=Arabic}/u);
    assert.ok(
      card.clubs.length >= 3 &&
        card.clubs.every(
          (c, i) => c.year <= 2026 && (!i || card.clubs[i - 1].year <= c.year),
        ),
      card.name,
    );
  }
  for (const careerLevel of [
    "easy",
    "medium",
    "hard",
    "expert",
    "mixed",
    "mixedCompetitive",
  ]) {
    const { g } = fixture("career", 4, {
      careerLevel,
      rounds: 40,
    });
    for (let i = 0; i < 40; i++) {
      g.action("p1", { type: "guess", text: g.s.card.name });
      g.action("p0", { type: "next" });
    }
    assert.equal(new Set(g.s.used).size, 40);
  }
});
test("career clues are progressive and private, and teammates share attempts, hints and wins", () => {
  const { g, advance, result } = fixture("career", 4, {
    careerTeams: true,
    rounds: 1,
  });
  assert.equal(g.view(null).clubs.length, 1);
  assert.equal(g.view(null).clubs[0].year, 2004);
  assert.equal(g.view(null).answer, undefined);
  g.action("p2", { type: "hint", hint: "born" });
  assert.equal(g.view("p0").hints.born, 1987);
  assert.deepEqual(g.view("p1").hints, {});
  assert.throws(() => g.action("p0", { type: "hint", hint: "born" }));
  g.action("p2", { type: "guess", text: "غلط" });
  assert.throws(() => g.action("p0", { type: "guess", text: "Messi" }));
  advance(5000);
  assert.equal(g.view(null).clubs.length, 2);
  g.action("p2", { type: "guess", text: "مِيسّي" });
  assert.equal(g.s.scores.p0, 350);
  assert.equal(g.view(null).answer.name, "Lionel Messi");
  g.action("p0", { type: "next" });
  assert.deepEqual(result().winners, ["p0", "p2"]);
});
test("career judge replaces a repeat without spending a round or carrying over penalties", () => {
  const { g, advance } = fixture("career", 4, {
    careerMode: "buzz",
    rounds: 2,
  });
  const swap = { type: "replacePlayer" };
  assert.throws(() => g.action("p1", swap));
  g.action("p0", { type: "buzz" });
  assert.throws(() => g.action("judge", swap));
  g.action("judge", { type: "judge", correct: true });
  assert.throws(() => g.action("judge", swap));
  g.action("judge", { type: "next" });
  const prior = { ...g.s.scores };
  g.action("p1", { type: "hint", hint: "country" });
  g.action("p0", { type: "buzz" });
  g.action("judge", { type: "judge", correct: false });
  advance(1000);
  const deadline = g.s.deadline;
  g.action("judge", swap);
  assert.equal(g.s.round, 2);
  assert.equal(g.s.step, 1);
  assert.equal(g.s.deadline, deadline + 1000);
  assert.deepEqual(g.s.scores, prior);
  assert.deepEqual(g.s.hints, {});
  assert.deepEqual(g.s.blocked, []);
  assert.equal(new Set(g.s.used).size, 3);
  assert.equal(g.view("p1").answer, undefined);
});
test("career buzzer locks, blocks the wrong player and resumes remaining clue time", () => {
  const { g, advance } = fixture("career", 4, {
    careerMode: "buzz",
    careerReverse: true,
  });
  assert.equal(g.view("judge").answer.ar, "ميسي");
  assert.equal(g.view("p1").answer, undefined);
  assert.equal(g.view("p1").clubs[0].year, 2023);
  advance(2000);
  g.action("p0", { type: "buzz" });
  assert.throws(() => g.action("p1", { type: "buzz" }));
  assert.throws(() => g.action("p1", { type: "judge", correct: true }));
  advance(10000);
  assert.equal(g.s.scores.p0, -50);
  assert.throws(() => g.action("p0", { type: "buzz" }));
  advance(3000);
  g.action("p0", { type: "buzz" });
  g.action("judge", { type: "judge", correct: true });
  assert.equal(g.s.scores.p0, 350);
});
test("career buzzer deducts once per wrong side even when the last miss advances the clue", () => {
  const { g } = fixture("career", 4, { careerMode: "buzz", careerTeams: true });
  for (const id of ["p2", "p3"]) {
    g.action(id, { type: "buzz" });
    g.action("judge", { type: "judge", correct: false });
    assert.throws(() => g.action("judge", { type: "judge", correct: false }));
  }
  assert.equal(g.s.step, 2);
  assert.deepEqual(g.s.scores, { p0: -50, p1: -50, p2: -50, p3: -50 });
});
test("long careers show each dated club individually and judge can advance only at final clue", () => {
  const { g, advance } = fixture("career", 4, {
    careerMode: "buzz",
    rounds: 2,
  });
  const card = careers.find((c) => c.clubs.length > 7)!;
  g.s.used = [card.id];
  Object.assign(g.s, { card, clubs: card.clubs, steps: card.clubs.length });
  for (let i = 1; i <= card.clubs.length; i++) {
    for (const id of [null, "p1", "judge"]) {
      const v = g.view(id);
      assert.deepEqual(v.clubs, card.clubs.slice(0, i));
      assert.ok(v.points >= 100);
    }
    if (i < card.clubs.length) {
      assert.throws(() => g.action("judge", { type: "next" }));
      advance(5000);
    }
  }
  assert.throws(() => g.action("p0", { type: "next" }));
  g.action("p1", { type: "buzz" });
  assert.throws(() => g.action("judge", { type: "next" }));
  g.action("judge", { type: "judge", correct: false });
  g.action("judge", { type: "next" });
  assert.equal(g.s.round, 2);
  assert.equal(g.view(null).clubs.length, 1);
  assert.deepEqual(g.s.scores, { p0: 0, p1: -50, p2: 0, p3: 0 });
});
test("early career win replays one club per tick without changing the award", () => {
  const { g, advance } = fixture("career");
  g.action("p1", { type: "guess", text: "Messi" });
  assert.equal(g.view(null).clubs.length, 1);
  advance(700);
  assert.equal(g.view(null).clubs.length, 2);
  advance(700);
  assert.equal(g.view(null).clubs.length, 3);
  assert.equal(g.s.deadline, null);
  assert.equal(g.s.scores.p1, 500);
});
test("career stakes stay hidden and settle once at the multiplier locked on submission", () => {
  const { g, advance } = fixture("career", 2, { careerMode: "bet" });
  const a = { type: "guess", amount: 100, text: "Messi" };
  assert.throws(() => g.action("p0", { ...a, amount: 501 }));
  g.action("p0", a);
  assert.throws(() => g.action("p0", a));
  assert.equal(g.view(null).bets, undefined);
  assert.equal(g.s.scores.p0, 1000);
  advance(5000);
  g.action("p1", { ...a, text: "Ronaldo" });
  assert.deepEqual(g.s.scores, { p0: 1500, p1: 900 });
  assert.throws(() => g.action("p1", a));
});

test("live Clash corrections agree across buzzer and Thirty pools", () => {
  for (const [id, answer] of [
    ["original-clash-q-18", "Hog Rider"],
    ["original-clash-h-18", "Little Prince"],
    ["original-clash-h-6", "Monk"],
  ]) {
    const q = imported.find((item: any) => item.id === id);
    assert.ok(q.answer.includes(answer));
    assert.deepEqual(
      original[q.source.bank].clash[q.source.index].slice(0, 2),
      [q.question, q.answer],
    );
  }
});

test("coin calculations match independent arithmetic through the actual reveal and scoring", () => {
  const months = Array.from({ length: 12 }, (_, i) =>
    new Date(2024, i + 1, 0).getDate(),
  );
  const expected = {
    9: 20 * 19,
    11: 8 ** 2,
    12: (7 * 8) / 2,
    15: 6 * 3 ** 2,
    44: [..."لبنان"].length,
    57: 90 + 2 * 15,
    59: 5 + 5,
    61: 4 * 12,
    72: 2.25 * 60,
    78: 52 / 4,
    79: 1 + 2 + 3 + 4 + 5 + 6,
    88: 3 ** 2,
    89: 16 * 2,
    90: 2.5 * 12,
    91: 1.5 * 12,
    92: 1000 / 4,
    93: 15 / 5,
    94: 3 * 8 - 5,
    95: 1.5 * 1000,
    96: 90 / 6,
    97: (8 + 1) * 2,
    98: months.filter((days) => days === 31).length,
    100: 9 * 60 + 15 - (7 * 60 + 40),
    103: 1_000_000 / 50_000,
    104: 60 + 45,
    105: months[1],
  };
  for (const [id, answer] of Object.entries(expected)) {
    const { g } = fixture("coins", 3);
    g.s.card = coinBank.find((q) => q.id === "coin-" + id);
    assert.equal(g.view(null).calculation, undefined);
    assert.equal(g.view("p0").explanation, undefined);
    for (const [i, value] of [answer, answer + 1, answer - 1].entries())
      g.action("p" + i, { type: "estimate", value });
    g.action("p0", { type: "wager", value: answer + 1, amount: 150 });
    g.action("p1", { type: "wager", value: answer, amount: 500 });
    g.action("p2", { type: "wager", value: answer, amount: 0 });
    for (const user of [null, "p0", "p1", "p2"]) {
      const view = g.view(user);
      assert.equal(view.answer, answer, view.question);
      if (id === "9") {
        assert.match(view.question, /بكلّ الدوري/);
        assert.match(view.explanation, /٣٨ مباراة/);
        assert.equal(view.calculation, "20 × 38 ÷ 2 = 380");
      }
      assert.deepEqual(view.closest, [answer]);
      assert.deepEqual(view.scores, { p0: 950, p1: 1500, p2: 1000 });
    }
  }
});

test("coins distinguishes the actual answer from two equally close winning wagers", () => {
  const { g } = fixture("coins");
  g.s.card = coinBank.find((q) => q.id === "coin-100");
  for (const [i, value] of [94, 96, 100, 90].entries())
    g.action("p" + i, { type: "estimate", value });
  assert.equal(g.view(null).answer, undefined);
  for (const [i, value] of [96, 94, 90, 100].entries())
    g.action("p" + i, { type: "wager", value, amount: 50 });
  assert.equal(g.view(null).answer, 95);
  assert.deepEqual(g.view(null).closest, [94, 96]);
  assert.deepEqual(g.s.scores, { p0: 1150, p1: 1150, p2: 950, p3: 950 });
});

test("quick scores the visible correct choice after shuffling and reveals that same text", () => {
  const { g } = fixture("quick", 4, { rounds: 40 });
  for (let round = 1; round <= 40; round++) {
    const { question, options } = g.view("p0");
    const correct = partyQuiz.find((q: any) => q.question === question).answer;
    const before = { ...g.s.scores };
    for (let i = 0; i < 4; i++)
      g.action("p" + i, { type: "answer", option: i });
    assert.equal(g.view(null).answer, correct);
    for (let i = 0; i < 4; i++)
      assert.equal(
        g.s.scores["p" + i] - before["p" + i],
        options[i] === correct ? 1000 : 0,
      );
    if (round < 40) g.action(g.c.host(), { type: "next" });
  }
});

test("Thirty team representation awards every member of the winning team", () => {
  const { g, result } = fixture("thirty", 4);
  g.s.winningTeam = 0;
  g.s.phase = "result";
  g.action("judge", { type: "finish" });
  assert.deepEqual(result().winners, ["p0", "p2"]);
});
function fixture(game: GameId, n = 4, settings: any = {}) {
  let now = 100000;
  let result: any = null;
  const participants = Array.from({ length: n }, (_, i) => "p" + i);
  const c = {
    participants,
    judge: "judge",
    host: () => participants[0],
    settings: { ...defaultSettings, ...settings },
    now: () => now,
    pick: <T>(_key: string, items: T[]) => items[0],
    pickWeighted: <T>(
      _key: string,
      groups: { weight: number; items: T[] }[],
    ) => groups.find((group) => group.items.length > 0)!.items[0],
    finish: (winners: string[], scores: any) => {
      result = { winners, scores };
    },
    connected: () => true,
  };
  const g = makeGame(game, c) as Game & {
    speaker: () => string;
    eligible: () => string[];
    alive: () => string[];
  };
  g.start();
  return {
    g,
    c,
    participants,
    result: () => result,
    advance: (ms: number) => {
      now += ms;
      g.tick();
    },
  };
}
test("all original files hash-match import manifest; complete banks retained", () => {
  const manifest = JSON.parse(
    fs.readFileSync("data/import-manifest.json", "utf8"),
  );
  for (const src of manifest.sources)
    assert.equal(
      createHash("sha256").update(fs.readFileSync(src.file)).digest("hex"),
      src.sha256,
    );
  assert.equal(manifest.quizQuestions, 357);
  assert.equal(
    baraOriginalBank.reduce((n, t) => n + t.items.length, 0),
    671,
  );
  assert.equal(baraOriginalBank.length, 10);
  assert.ok(baraBank.length > 10);
  assert.ok(baraBank.reduce((n, t) => n + t.items.length, 0) > 671);
  assert.equal(original.STAGES.length, 4);
  assert.ok(original.A.football.length > 100);
});
test("MCQ bank has all nine categories, exactly four unique options and one truth", () => {
  assert.equal(new Set(curated.map((q: any) => q.category)).size, 9);
  for (const q of [...curated, ...partyQuiz]) {
    assert.equal(q.options.length, 4);
    assert.equal(new Set(q.options).size, 4);
    assert.equal(q.options.filter((o: string) => o === q.answer).length, 1);
  }
});
test("speed intervals have exact non-overlapping server boundaries", () => {
  for (const [t, expected] of [
    [0, 1000],
    [1999, 1000],
    [2000, 800],
    [3999, 800],
    [4000, 600],
    [6000, 400],
    [8000, 200],
    [9999, 200],
    [10000, 0],
    [-1, 0],
  ])
    assert.equal(speedPoints(t, 10000), expected);
  assert.equal(speedPoints(8000, 20000), 600);
});
test("quick quiz rejects duplicate, spectator and expired answers; rewards correct server timing", () => {
  const { g, advance } = fixture("quick");
  const answer = g.s.q.options.indexOf(g.s.q.answer);
  g.action("p0", { type: "answer", option: answer });
  assert.equal(g.s.scores.p0, 1000);
  assert.throws(() => g.action("p0", { type: "answer", option: answer }));
  assert.throws(() => g.action("watcher", { type: "answer", option: answer }));
  advance(10001);
  assert.equal(g.s.phase, "reveal");
  assert.throws(() => g.action("p1", { type: "answer", option: answer }));
  assert.equal(g.view(null).answer, g.s.q.answer);
});
test("party and full modes support 40 questions without repeats", () => {
  for (const game of ["finger", "quick", "bluff", "coins"] as const) {
    for (const partyQuestions of [true, false]) {
      const { g } = fixture(game, 4, { rounds: 40, partyQuestions });
      const questions = new Set();
      for (let round = 1; round <= 40; round++) {
        const card = g.s.card ?? g.s.q;
        if (partyQuestions) {
          if (game === "coins") assert.equal(card.easy, true);
          else if (game === "bluff") assert.equal(card.category, "party");
          else assert.ok(partyQuiz.some((q) => q.id === card.id));
        }
        questions.add(card.question);
        g.timeout();
        if (game === "bluff") g.timeout();
        if (round < 40) g.action("p0", { type: "next" });
      }
      assert.equal(questions.size, 40);
    }
  }
});
test("quiz cycles all categories, avoids repeats and hides answers before reveal", () => {
  const { g } = fixture("quick", 2, { rounds: 10, partyQuestions: false });
  const seen = new Set(),
    categories = new Set();
  for (let i = 0; i < 9; i++) {
    assert.equal(g.view(null).answer, undefined);
    assert.equal(g.view("p0").answer, undefined);
    assert.ok(!seen.has(g.s.q.question));
    seen.add(g.s.q.question);
    categories.add(g.s.q.category);
    g.timeout();
    g.action("p0", { type: "next" });
  }
  assert.equal(categories.size, 9);
});
test("only the finger judge receives the question even during answer and reveal", () => {
  const { g } = fixture("finger");
  const verify = () => {
    assert.equal(g.view("judge").question, g.s.q.question);
    for (const id of ["p0", "p1", "spectator", null]) {
      assert.equal(g.view(id).question, undefined);
      assert.equal(g.view(id).category, undefined);
    }
  };
  verify();
  g.action("p1", { type: "buzz" });
  verify();
  g.action("judge", { type: "judge", correct: true });
  verify();
  assert.equal(g.view(null).answer, g.s.q.answer);
  const quick = fixture("quick").g;
  assert.equal(quick.view(null).question, quick.s.q.question);
  assert.equal(quick.view(null).answer, undefined);
});
test("buzzer arrival locks on first action; wrong answer blocks same player and judge is protected", () => {
  const { g } = fixture("finger");
  g.action("p1", { type: "buzz" });
  assert.throws(() => g.action("p2", { type: "buzz" }));
  assert.equal(g.s.buzz, "p1");
  assert.throws(() => g.action("p0", { type: "judge", correct: true }));
  assert.equal(g.view(null).answer, undefined);
  assert.ok(g.view("judge").answer);
  g.action("judge", { type: "judge", correct: false });
  assert.throws(() => g.action("p1", { type: "buzz" }));
  g.action("p2", { type: "buzz" });
  g.action("judge", { type: "judge", correct: true });
  assert.equal(g.s.scores.p2, 100);
});
test("bluff merges duplicate lies, blocks own vote and awards every coauthor fairly", () => {
  const { g } = fixture("bluff");
  for (const p of ["p0", "p1"])
    g.action(p, { type: "fake", text: "جواب مشترك" });
  g.action("p2", { type: "fake", text: "جواب آخر" });
  g.action("p3", { type: "fake", text: "جواب ثالث" });
  assert.equal(g.s.phase, "vote");
  const fake = g.s.options.find((o: any) => o.owners.includes("p0"));
  assert.equal(fake.owners.length, 2);
  assert.throws(() => g.action("p1", { type: "vote", target: fake.id }));
  const publicData = JSON.stringify(g.view(null));
  assert.ok(!publicData.includes("owners"));
  assert.equal(g.view(null).answer, undefined);
  const truth = g.s.options.find((o: any) => o.truth);
  g.action("p0", { type: "vote", target: truth.id });
  g.action("p1", { type: "vote", target: truth.id });
  g.action("p2", { type: "vote", target: fake.id });
  g.action("p3", { type: "vote", target: fake.id });
  assert.equal(g.s.scores.p0, 200);
  assert.equal(g.s.scores.p1, 200);
  assert.equal(g.s.scores.p2, 0);
});
test("coins rotates five categories without repeats across 40 rounds", () => {
  const { g } = fixture("coins", 4, { rounds: 40 });
  const questions = new Set<string>();
  for (let block = 0; block < 8; block++) {
    const categories = new Set<string>();
    for (let i = 0; i < 5; i++) {
      const card = g.s.card;
      assert.ok(Number.isSafeInteger(card.answer) && card.answer >= 0);
      categories.add(card.category);
      questions.add(card.question);
      g.timeout();
      if (g.s.round < 40) g.action(g.c.host(), { type: "next" });
    }
    assert.equal(categories.size, 5);
  }
  assert.equal(questions.size, 40);
});
test("classic accepts streamed chunks of one stroke, forbids undo and advances on timeout", () => {
  const { g, advance } = fixture("artist");
  const player = g.s.order[0];
  const stroke = (strokeId: string) =>
    g.action(player, { type: "stroke", strokeId, points: [[0.2, 0.3]] });
  stroke("line");
  stroke("line");
  assert.throws(() => stroke("second"));
  assert.throws(() => g.action(player, { type: "undo" }));
  assert.equal(g.s.strokes[0].points.length, 2);
  g.action(player, { type: "endTurn" });
  assert.equal(g.s.turn, 1);
  advance(10001);
  assert.equal(g.s.turn, 2);
});
test("fake artist authorizes turns, immutable owners, multiple undo and unchanged deadline", () => {
  const { g, advance } = fixture("artist", 4, { artistMode: "free" });
  const p = g.s.order[0],
    other = g.s.order[1],
    deadline = g.s.deadline;
  assert.equal(g.view(g.s.fake).word, undefined);
  assert.equal(g.view(null).word, undefined);
  assert.throws(() =>
    g.action(other, {
      type: "stroke",
      strokeId: "forged",
      points: [[0.1, 0.2]],
    }),
  );
  g.action(p, {
    type: "stroke",
    strokeId: "one",
    points: [
      [0.1, 0.2],
      [0.3, 0.4],
    ],
  });
  g.action(p, { type: "stroke", strokeId: "two", points: [[0.4, 0.2]] });
  g.action(p, { type: "undo" });
  g.action(p, { type: "undo" });
  assert.equal(g.s.strokes.length, 0);
  assert.equal(g.s.deadline, deadline);
  g.action(p, { type: "endTurn" });
  assert.equal(g.s.turn, 1);
  assert.throws(() =>
    g.action(other, { type: "stroke", strokeId: "bad", points: [[9, 0.2]] }),
  );
  advance(10000);
  assert.equal(g.s.turn, 2);
});
test("fake artist revotes tied candidates and allows fake to steal with correct guess", () => {
  const { g, result } = fixture("artist");
  g.s.phase = "vote";
  g.timer(45);
  const ps = g.c.participants;
  for (let i = 0; i < 4; i++)
    g.action(ps[i], { type: "vote", target: ps[(i + 1) % 4] });
  assert.equal(g.s.phase, "revote");
  assert.equal(g.s.candidates.length, 4);
  g.action("p0", { type: "reopen" });
  const fake = g.s.fake;
  for (const p of ps)
    g.action(p, {
      type: "vote",
      target: p === fake ? ps.find((x) => x !== fake) : fake,
    });
  assert.equal(g.s.phase, "guess");
  assert.equal(g.s.accused, fake);
  g.action(fake, { type: "guess", text: g.s.word });
  assert.equal(g.s.phase, "reveal");
  g.action("p0", { type: "finish" });
  assert.deepEqual(result().winners, [fake]);
  assert.equal(g.s.scores[fake], 3);
});
test("fake artist unidentified wins; caught with wrong guess loses to every real artist", () => {
  for (const caught of [false, true]) {
    const { g, result } = fixture("artist");
    g.s.phase = "vote";
    g.timer(45);
    const fake = g.s.fake,
      target = caught ? fake : g.c.participants.find((p) => p !== fake)!;
    for (const p of g.c.participants)
      g.action(p, {
        type: "vote",
        target:
          p === target ? g.c.participants.find((x) => x !== target) : target,
      });
    if (caught) g.action(fake, { type: "guess", text: "غلط" });
    g.action("p0", { type: "finish" });
    assert.deepEqual(
      result().winners,
      caught ? g.c.participants.filter((p) => p !== fake) : [fake],
    );
  }
});
test("telephone runs private simultaneous chains and timed placeholders; reveal is incremental", () => {
  const { g, advance } = fixture("telephone", 3);
  assert.equal(g.view(null).previous, undefined);
  assert.notEqual(g.view("p0").previous.text, undefined);
  for (const p of g.c.participants)
    g.action(p, {
      type: "submit",
      strokes: [
        {
          points: [
            [0.1, 0.2],
            [0.4, 0.5],
          ],
        },
      ],
    });
  assert.equal(g.s.phase, "guess");
  assert.equal(g.view("p0").previous.type, "drawing");
  assert.equal(g.view(null).reveal, undefined);
  g.action("p0", { type: "submit", text: "تخمين" });
  assert.throws(() => g.action("p0", { type: "submit", text: "ثاني" }));
  advance(30000);
  assert.equal(g.s.phase, "draw");
  advance(60000);
  assert.equal(g.s.phase, "reveal");
  assert.equal(g.view(null).reveal.steps.length, 1);
  g.action("p0", { type: "revealNext" });
  assert.equal(g.view(null).reveal.steps.length, 2);
});
test("taboo private word, balanced teams and full team victories", () => {
  const { g, advance, result } = fixture("taboo", 4, { turns: 2, seconds: 3 });
  g.action("p0", { type: "next" });
  const speaker = g.speaker?.() || g.s.teams[0][0];
  assert.ok(g.view(speaker).card);
  assert.equal(g.view(null).card, undefined);
  assert.equal(g.view("p1").role, "monitor");
  assert.equal(g.view("p1").card, g.view(speaker).card);
  assert.equal(g.view("p2").card, undefined);
  assert.throws(() => g.action(g.s.teams[0][1], { type: "correct" }));
  g.action(speaker, { type: "correct" });
  assert.equal(g.s.teamScores[0], 1);
  advance(3000);
  g.action("p0", { type: "next" });
  assert.equal(g.view("p3").role, "guesser");
  assert.equal(g.view("p3").card, undefined);
  assert.equal(g.view("p2").role, "monitor");
  assert.ok(g.view("p2").card);
  g.action("p2", { type: "violation" });
  assert.deepEqual(g.s.teamScores, [1, -1]);
  advance(3000);
  assert.deepEqual(result().winners, g.s.teams[0]);
});
test("Bara sequential eliminations and final spy guesses preserve original scores", () => {
  const { g } = fixture("bara", 5, { spies: 2 });
  assert.equal(g.view(null).word, undefined);
  for (const spy of g.s.spies) assert.equal(g.view(spy).word, undefined);
  g.action("p0", { type: "openVote" });
  const spy1 = g.s.spies[0],
    spy2 = g.s.spies[1];
  for (const p of g.eligible()) g.action(p, { type: "vote", target: spy1 });
  assert.equal(g.s.phase, "voteResult");
  g.action("p0", { type: "next" });
  assert.equal(g.s.phase, "vote");
  assert.throws(() => g.action(spy1, { type: "vote", target: spy2 }));
  for (const p of g.eligible()) g.action(p, { type: "vote", target: spy2 });
  g.action("p0", { type: "next" });
  assert.equal(g.s.phase, "guess");
  g.action(spy1, { type: "guess", option: g.s.options.indexOf(g.s.word) });
  g.action(spy2, {
    type: "guess",
    option: (g.s.options.indexOf(g.s.word) + 1) % 4,
  });
  for (const p of g.c.participants)
    assert.equal(g.s.scores[p], p === spy2 ? 0 : 1);
});
test("Bara ties require revote, not arbitrary elimination", () => {
  const { g } = fixture("bara", 3);
  g.action("p0", { type: "openVote" });
  for (let i = 0; i < 3; i++)
    g.action("p" + i, { type: "vote", target: "p" + i });
  assert.equal(g.s.phase, "voteTie");
  assert.equal(g.s.out.length, 0);
  g.action("p0", { type: "revote" });
  assert.deepEqual(g.s.votes, {});
});
test("Mafia roles isolated, setup validated and first night has no actions", () => {
  assert.throws(() => fixture("mafia", 4));
  const { g } = fixture("mafia", 6);
  assert.equal(g.s.phase, "intro");
  assert.equal(g.view(null).roles, undefined);
  assert.equal(g.view("p0").roles, undefined);
  assert.ok(g.view("judge").roles);
  assert.throws(() => g.action("p0", { type: "day" }));
  assert.throws(() => g.action("judge", { type: "resolveNight", kill: "p0" }));
  g.action("judge", { type: "day" });
  assert.equal(g.s.phase, "day");
});
test("Mafia mayor votes triple exactly once; ties support repeat and skip", () => {
  const { g } = fixture("mafia", 6);
  g.action("judge", { type: "day" });
  g.action("judge", { type: "openVote" });
  for (const p of g.alive())
    g.action("judge", { type: "count", target: p, delta: 1 });
  g.action("judge", { type: "tally", useMayor: false });
  assert.equal(g.s.leaders.length, 6);
  g.action("judge", { type: "revote" });
  assert.equal(g.s.phase, "vote");
  for (const p of g.alive())
    g.action("judge", { type: "count", target: p, delta: 1 });
  g.action("judge", { type: "tally", useMayor: true, target: "p0" });
  assert.equal(g.s.counts.p0, 3);
  assert.equal(g.s.mayorUsed, true);
  g.action("judge", { type: "eliminate" });
  assert.equal(g.s.roles.p0.alive, false);
  assert.ok(!JSON.stringify(g.view(null)).includes("killer"));
});
test("Mafia doctor protects mafia and sniper targets and killer succession stays private", () => {
  const { g } = fixture("mafia", 7);
  g.s.phase = "night";
  const killer = g.alive().find((p) => g.s.roles[p].killer)!;
  const town = g
    .alive()
    .find(
      (p) => g.s.roles[p].team === "town" && g.s.roles[p].role !== "vigilante",
    )!;
  g.action("judge", {
    type: "resolveNight",
    kill: town,
    save: town,
    shot: killer,
  });
  assert.equal(g.s.roles[town].alive, true);
  assert.equal(g.s.roles[killer].alive, false);
  assert.equal(g.s.shotsLeft, 0);
  assert.equal(g.alive().filter((p) => g.s.roles[p].killer).length, 1);
  assert.equal(g.view(null).roles, undefined);
  assert.ok(!JSON.stringify(g.s.announcements).includes("القاتل الجديد"));
});
test("Thirty original scoring, open bids, compensations and golden winner", () => {
  const { g, result } = fixture("thirty", 2, {
    know: 1,
    auction: 1,
    buzzer: 1,
    comeback: 1,
    seconds: 30,
  });
  g.action("judge", { type: "draw" });
  assert.equal(g.s.timerLeft, 5);
  g.action("judge", { type: "judge", correct: true });
  assert.equal(g.s.teamScores[0], 10);
  assert.equal(g.s.stage, 1);
  g.action("judge", { type: "draw" });
  assert.ok(g.s.q.answer.length >= 8);
  g.action("p0", { type: "bid", amount: 2 });
  assert.throws(() => g.action("p0", { type: "bid", amount: 3 }));
  g.action("p1", { type: "pass" });
  g.action("judge", { type: "judge", correct: false });
  assert.equal(g.s.teamScores[1], 10);
  assert.equal(g.s.stage, 2);
  g.action("judge", { type: "draw" });
  assert.equal(g.view(null).question, undefined);
  assert.ok(g.view("judge").question);
  g.action("p0", { type: "buzz" });
  assert.throws(() => g.action("p1", { type: "buzz" }));
  g.action("judge", { type: "judge", correct: false });
  assert.equal(g.s.buzzTeam, 1);
  g.action("judge", { type: "judge", correct: false });
  assert.equal(g.s.stage, 3);
  g.action("judge", { type: "draw" });
  assert.ok(g.s.q.text.includes("مسيرته"));
  g.action("judge", { type: "judge", correct: false });
  assert.equal(g.s.phase, "comebackSteal");
  g.action("judge", { type: "judge", correct: false });
  assert.equal(g.s.stage, 4);
  g.action("judge", { type: "draw" });
  g.action("p1", { type: "buzz" });
  g.action("judge", { type: "judge", correct: true });
  assert.equal(result(), null);
  assert.equal(g.s.phase, "result");
  g.action("judge", { type: "finish" });
  assert.deepEqual(result().winners, ["p1"]);
});
test("Thirty undo restores score and question before official completion", () => {
  const { g } = fixture("thirty", 2);
  g.action("judge", { type: "draw" });
  const q = g.s.q;
  g.action("judge", { type: "judge", correct: true });
  g.action("judge", { type: "undo" });
  assert.equal(g.s.teamScores[0], 0);
  assert.deepEqual(g.s.q, q);
  assert.equal(g.s.phase, "question");
});

test("drawing games use independent, unique Arabic banks", () => {
  for (const [bank, min] of [
    [artistWords, 400],
    [prompts, 400],
  ] as const) {
    assert.ok(bank.length >= min);
    assert.equal(new Set(bank).size, bank.length);
    assert.ok(
      bank.every(
        (item) => item.trim() === item && /[\u0621-\u064a]/.test(item),
      ),
    );
  }
  assert.equal(fixture("artist").g.s.word, artistWords[0]);
  assert.equal(fixture("telephone").g.s.chains[0].steps[0].text, prompts[0]);
});
