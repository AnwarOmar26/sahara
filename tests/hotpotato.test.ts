import { test } from "node:test";
import assert from "node:assert/strict";
import { makeGame } from "../server/games/index.ts";
import { defaultSettings, type GameId } from "../shared/catalog.ts";
import type { Game } from "../server/games/base.ts";
import {
  HOTPOTATO_CHALLENGE_IDS,
  HOTPOTATO_DIFFICULTIES,
  generateHotpotatoChallenge,
  hotpotatoTypes,
  hotpotatoWordCategories,
  solveHotpotatoChallenge,
  validateHotpotatoAnswer,
} from "../server/games/hotpotatoChallenges.ts";
import {
  BOOM_MS,
  HotPotato,
  WRONG_COOLDOWN_MS,
  minimumHotpotatoHandoffBudget,
} from "../server/games/hotpotato.ts";
import { Store } from "../server/store.ts";
import { Room } from "../server/room.ts";

function lcg(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function fixture(
  n = 4,
  settings: any = {},
  connected: Record<string, boolean> = {},
  opts: {
    types?: string[];
    pick?: <T>(key: string, items: T[]) => T;
  } = {},
) {
  let now = 100_000;
  let result: any = null;
  const participants = Array.from({ length: n }, (_, i) => "p" + i);
  const counts: Record<string, number> = {};
  const c = {
    participants,
    judge: null,
    host: () => participants[0],
    settings: { ...defaultSettings, ...settings },
    now: () => now,
    pick: <T>(key: string, items: T[]) => {
      if (opts.pick) return opts.pick(key, items);
      if (key === "hotpotato:type" && opts.types && opts.types.length) {
        const index = counts[key] || 0;
        counts[key] = index + 1;
        const wanted = opts.types[index % opts.types.length];
        const found = items.find((item: any) => item.id === wanted);
        if (found) return found;
      }
      const index = counts[key] || 0;
      counts[key] = index + 1;
      return items[index % items.length];
    },
    pickWeighted: <T>(_key: string, groups: { weight: number; items: T[] }[]) =>
      groups.find((g) => g.items.length)?.items[0] as T,
    finish: (winners: string[], scores: any) => {
      result = { winners, scores };
    },
    connected: (id: string) => connected[id] !== false,
    setConnected: (id: string, value: boolean) => {
      connected[id] = value;
    },
  };
  const g = makeGame("hotpotato" as GameId, c as any) as HotPotato;
  g.start();
  return {
    g,
    c,
    participants,
    connected,
    advance: (ms: number) => {
      now += ms;
      return g.tick();
    },
    now: () => now,
    setNow: (value: number) => {
      now = value;
    },
    result: () => result,
    typePicks: () => counts["hotpotato:type"] || 0,
  };
}

function publicChallenge(g: HotPotato) {
  const holder = g.s.holder;
  const view = g.view(holder);
  assert.ok(view.challenge, "holder should see a challenge");
  return { view, challenge: view.challenge };
}

function solveCurrent(g: HotPotato, capturedSequence?: string[]) {
  const { challenge } = publicChallenge(g);
  return solveHotpotatoChallenge(challenge, { sequence: capturedSequence });
}

function answerHolder(
  f: ReturnType<typeof fixture>,
  answer?: any,
  id = f.g.s.holder,
) {
  const { challenge } = publicChallenge(f.g);
  const value = answer === undefined ? solveCurrent(f.g) : answer;
  f.g.action(id, {
    type: "answer",
    challengeId: challenge.id,
    answer: value,
  });
}

function validWrongAnswer(challenge: any, correct: any): any {
  const optionIds = (list: any[]) => list.map((item) => item.id);
  const pickOther = (ids: string[], current: any) => {
    const other = ids.find((id) => id !== current);
    if (other === undefined) throw new Error("no alternate option");
    return other;
  };
  switch (challenge.type) {
    case "colorMemory":
    case "buttonSequence": {
      const swapped = [...correct];
      const first = swapped[0];
      const other = swapped.findIndex((value) => value !== first);
      if (other < 0) throw new Error("sequence has no alternative");
      [swapped[0], swapped[other]] = [swapped[other], swapped[0]];
      return swapped;
    }
    case "numberSorting":
      return [...(challenge.items || [])]
        .sort((a: any, b: any) =>
          challenge.direction === "asc" ? a.value - b.value : b.value - a.value,
        )
        .map((item: any) => item.id)
        .reverse();
    case "selectParity": {
      const all = optionIds(challenge.numbers || []);
      const correctSet = new Set(correct);
      const missing = all.find((id) => !correctSet.has(id));
      if (missing) return [...correct, missing];
      return correct.slice(1);
    }
    case "colorInterference":
      return pickOther(optionIds(challenge.options || []), correct);
    case "oddShape":
      return pickOther(optionIds(challenge.items || []), correct);
    case "oppositeDirection":
      return pickOther(optionIds(challenge.options || []), correct);
    case "arithmeticComparison":
      return correct === "a" ? "b" : "a";
    case "visualPattern":
      return pickOther(optionIds(challenge.options || []), correct);
    case "unrelatedWord":
      return pickOther(optionIds(challenge.words || []), correct);
    case "arithmetic":
    case "numberSequence":
    case "counting":
      return pickOther(optionIds(challenge.options || []), correct);
    case "trueFalseArithmetic":
      return correct === "true" ? "false" : "true";
    case "reaction":
      return false;
    default:
      throw new Error(`unknown challenge type ${challenge.type}`);
  }
}

function wrongAnswer(challenge: any) {
  const correct = solveHotpotatoChallenge(challenge, {
    sequence: challenge.sequence,
  });
  return validWrongAnswer(challenge, correct);
}

function invalidAnswer(challenge: any) {
  switch (challenge.type) {
    case "colorMemory":
    case "buttonSequence":
    case "numberSorting":
      return [];
    case "selectParity":
      return [];
    case "reaction":
      return false;
    default:
      return "not-a-valid-option";
  }
}

// ---------------------------------------------------------------------------
// Interactive challenge generators and validation
// ---------------------------------------------------------------------------

test("hotpotato exposes 15 distinct interactive challenge mechanics", () => {
  assert.equal(hotpotatoTypes.length, 15);
  assert.deepEqual(
    hotpotatoTypes.map((t) => t.id),
    [...HOTPOTATO_CHALLENGE_IDS],
  );
  assert.deepEqual(HOTPOTATO_DIFFICULTIES, ["easy", "normal", "hard"]);
  const expected = [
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
  ];
  assert.deepEqual([...HOTPOTATO_CHALLENGE_IDS], expected);
  for (const type of hotpotatoTypes) {
    assert.ok(type.title.trim().length > 0);
    assert.match(type.title, /[\u0621-\u064a]/);
    assert.equal("build" in type, false, "challenges must not be verbal prompts");
  }
});

test("thousands of deterministic generator samples are solvable, unambiguous and difficulty-scaled", () => {
  let sampleCount = 0;
  const wordOwners = new Map<string, string>();
  for (const category of hotpotatoWordCategories) {
    for (const word of category.words) {
      assert.equal(
        wordOwners.has(word),
        false,
        `duplicate word across categories: ${word}`,
      );
      wordOwners.set(word, category.id);
    }
  }
  for (const type of HOTPOTATO_CHALLENGE_IDS) {
    for (const difficulty of HOTPOTATO_DIFFICULTIES) {
      for (let sample = 0; sample < 90; sample++) {
        const rng = lcg(
          (sample + 1) * 7919 +
            difficulty.length * 131 +
            type.length * 17 +
            type.charCodeAt(0),
        );
        const gen = generateHotpotatoChallenge(type, difficulty, rng);
        sampleCount++;
        assert.equal(gen.type, type);
        assert.match(gen.title, /[\u0621-\u064a]/);
        assert.match(gen.publicData.prompt, /[\u0621-\u064a]/);
        assert.match(gen.answerData.prompt, /[\u0621-\u064a]/);
        assert.equal("answerKey" in gen.publicData, false);
        assert.equal("answerKey" in gen.answerData, false);
        assert.equal(typeof gen.solutionLabel, "string");
        assert.ok(gen.solutionLabel.length > 0);
        // Correct answer solved from the public data alone.
        const challenge = { type: gen.type, ...gen.publicData };
        const answer = solveHotpotatoChallenge(challenge, {
          sequence: gen.publicData.sequence,
        });
        assert.equal(
          validateHotpotatoAnswer(
            type,
            gen.answerData,
            gen.answerKey,
            answer,
          ),
          "correct",
          `${type}/${difficulty} solver answer must validate`,
        );
        // A valid wrong answer is rejected as wrong, not invalid.
        if (type === "reaction") {
          assert.equal(
            validateHotpotatoAnswer(type, gen.answerData, gen.answerKey, false),
            "invalid",
          );
        } else {
          const wrong = validWrongAnswer(
            { type: gen.type, ...gen.answerData },
            answer,
          );
          assert.equal(
            validateHotpotatoAnswer(
              type,
              gen.answerData,
              gen.answerKey,
              wrong,
            ),
            "wrong",
            `${type}/${difficulty} valid wrong answer must be wrong`,
          );
        }
        // Incomplete or malformed payloads are invalid.
        assert.equal(
          validateHotpotatoAnswer(
            type,
            gen.answerData,
            gen.answerKey,
            invalidAnswer({ type: gen.type, ...gen.answerData }),
          ),
          "invalid",
          `${type}/${difficulty} incomplete answer must be invalid`,
        );
        assert.equal(
          validateHotpotatoAnswer(type, gen.answerData, gen.answerKey, undefined),
          "invalid",
        );
        // Solution uniqueness / clarity checks.
        switch (type) {
          case "arithmetic": {
            const opts = gen.publicData.options.map((o: any) => o.value);
            assert.equal(new Set(opts).size, opts.length);
            assert.ok(opts.includes(Number(gen.solutionLabel)));
            const expectedOptions =
              difficulty === "easy" ? 3 : 4;
            assert.equal(gen.publicData.options.length, expectedOptions);
            assert.equal(gen.publicData.expression.terms.length,
              difficulty === "hard" ? 3 : 2);
            assert.ok(
              opts.every((v: number) => Number.isInteger(v) && v >= 0 && v <= 120),
            );
            break;
          }
          case "numberSequence": {
            const shown = gen.publicData.shown;
            assert.equal(shown.length, difficulty === "easy" ? 4 : 5);
            const opts = gen.publicData.options.map((o: any) => o.value);
            assert.equal(new Set(opts).size, opts.length);
            assert.equal(gen.publicData.options.length, difficulty === "easy" ? 3 : 4);
            const diffs = shown.slice(1).map((n: number, i: number) => n - shown[i]);
            if (difficulty !== "hard") {
              assert.ok(diffs.every((d: number) => d === diffs[0]));
              assert.ok(diffs[0] > 0);
              if (difficulty === "easy") assert.ok(diffs[0] <= 5);
              else assert.ok(diffs[0] >= 3 && diffs[0] <= 9);
            } else {
              const second = diffs.slice(1).map((d: number, i: number) => d - diffs[i]);
              assert.ok(second.every((d: number) => d === second[0]));
              assert.ok(second[0] > 0);
            }
            break;
          }
          case "colorMemory": {
            const len = { easy: 3, normal: 4, hard: 5 }[difficulty]!;
            const pal = { easy: 4, normal: 5, hard: 6 }[difficulty]!;
            assert.equal(gen.publicData.sequence.length, len);
            assert.equal(gen.publicData.palette.length, pal);
            assert.equal(gen.initialStage, "show");
            assert.equal(gen.showMs, len * 400);
            assert.equal("sequence" in gen.answerData, false);
            assert.equal(new Set(gen.publicData.sequence).size >= 2, true);
            assert.equal(
              gen.publicData.sequence.every((id: string) =>
                gen.publicData.palette.some((c: any) => c.id === id),
              ),
              true,
            );
            // Answer key order is not accidentally present in answer data.
            assert.equal(JSON.stringify(gen.answerData).includes('"sequence"'), false);
            break;
          }
          case "colorInterference": {
            assert.equal(
              gen.publicData.options.length,
              { easy: 3, normal: 4, hard: 5 }[difficulty]!,
            );
            const opts = gen.publicData.options;
            assert.equal(new Set(opts.map((o: any) => o.id)).size, opts.length);
            const ink = opts.find((o: any) => o.hex === gen.publicData.inkHex);
            assert.ok(ink);
            const wordColor = opts.find((o: any) => o.name === gen.publicData.word);
            assert.ok(wordColor);
            assert.notEqual(wordColor.hex, ink.hex);
            break;
          }
          case "numberSorting": {
            const count = { easy: 3, normal: 4, hard: 5 }[difficulty]!;
            const items = gen.publicData.items;
            assert.equal(items.length, count);
            assert.equal(new Set(items.map((i: any) => i.value)).size, count);
            assert.equal(gen.solutionLabel.split("، ").length, count);
            if (difficulty === "easy") {
              assert.equal(gen.publicData.direction, "asc");
              assert.ok(items.every((i: any) => i.value >= 1 && i.value <= 20));
            } else if (difficulty === "hard") {
              assert.ok(items.every((i: any) => i.value >= 10 && i.value <= 99));
            }
            break;
          }
          case "oddShape": {
            const count = { easy: 4, normal: 6, hard: 9 }[difficulty]!;
            const columns = { easy: 2, normal: 3, hard: 3 }[difficulty]!;
            assert.equal(gen.publicData.items.length, count);
            assert.equal(gen.publicData.columns, columns);
            const counts = new Map<string, number>();
            for (const item of gen.publicData.items)
              counts.set(item.shape, (counts.get(item.shape) || 0) + 1);
            assert.equal(counts.size, 2);
            const frequencies = [...counts.values()].sort((a, b) => a - b);
            assert.deepEqual(frequencies, [1, count - 1]);
            break;
          }
          case "reaction": {
            assert.equal(gen.initialStage, "waiting");
            assert.ok(gen.waitMs! >= 900 && gen.waitMs! <= 2100);
            assert.equal(
              gen.reactionWindowMs,
              { easy: 2600, normal: 2000, hard: 1500 }[difficulty],
            );
            break;
          }
          case "oppositeDirection": {
            const count = difficulty === "hard" ? 8 : 4;
            assert.equal(gen.publicData.options.length, count);
            assert.equal(
              new Set(gen.publicData.options.map((o: any) => o.direction)).size,
              count,
            );
            if (difficulty === "easy")
              assert.ok(
                ["up", "down", "left", "right"].includes(gen.publicData.stimulus),
              );
            break;
          }
          case "arithmeticComparison": {
            assert.deepEqual(
              gen.publicData.options.map((o: any) => o.id),
              ["a", "b"],
            );
            if (difficulty === "hard") {
              assert.equal(gen.publicData.options[0].expression.terms.length, 3);
              assert.equal(gen.publicData.options[1].expression.terms.length, 3);
            }
            assert.ok(gen.solutionLabel.includes(">"));
            break;
          }
          case "counting": {
            const total = gen.publicData.items.length;
            if (difficulty === "easy") assert.ok(total >= 4 && total <= 7);
            else if (difficulty === "normal") assert.ok(total >= 7 && total <= 10);
            else assert.ok(total >= 10 && total <= 13);
            const targetCount = gen.publicData.items.filter(
              (s: string) => s === gen.publicData.target.id,
            ).length;
            assert.ok(targetCount >= 1 && targetCount < total);
            const opts = gen.publicData.options.map((o: any) => o.value);
            assert.equal(new Set(opts).size, opts.length);
            assert.ok(opts.includes(targetCount));
            assert.equal(
              gen.publicData.options.length,
              difficulty === "easy" ? 3 : 4,
            );
            break;
          }
          case "visualPattern": {
            const shown = gen.publicData.shown;
            const period = { easy: 2, normal: 3, hard: 4 }[difficulty]!;
            assert.equal(shown.length, { easy: 4, normal: 5, hard: 6 }[difficulty]);
            for (let i = 0; i < shown.length; i++)
              assert.equal(shown[i], shown[i % period]);
            for (let p = 1; p < period; p++) {
              const repeats = shown.every(
                (value: string, index: number) =>
                  index < p || value === shown[index % p],
              );
              assert.equal(repeats, false);
            }
            assert.equal(
              gen.publicData.options.length,
              { easy: 3, normal: 4, hard: 5 }[difficulty],
            );
            assert.equal(
              new Set(gen.publicData.options.map((o: any) => o.shape)).size,
              gen.publicData.options.length,
            );
            break;
          }
          case "buttonSequence": {
            const len = { easy: 3, normal: 4, hard: 5 }[difficulty]!;
            const buttons = { easy: 4, normal: 6, hard: 9 }[difficulty]!;
            assert.equal(gen.initialStage, "show");
            assert.equal(gen.showMs, len * 400);
            assert.equal(gen.publicData.length, len);
            assert.equal(gen.publicData.buttons.length, buttons);
            assert.equal(gen.publicData.sequence.length, len);
            assert.equal("sequence" in gen.answerData, false);
            assert.equal(new Set(gen.publicData.sequence).size >= 2, true);
            break;
          }
          case "trueFalseArithmetic": {
            assert.equal(gen.publicData.expression.terms.length,
              difficulty === "hard" ? 3 : 2);
            assert.deepEqual(
              gen.publicData.options.map((o: any) => o.id),
              ["true", "false"],
            );
            assert.ok(["true", "false"].includes(gen.answerKey));
            break;
          }
          case "selectParity": {
            const count = { easy: 4, normal: 6, hard: 8 }[difficulty]!;
            const numbers = gen.publicData.numbers;
            assert.equal(numbers.length, count);
            assert.equal(new Set(numbers.map((n: any) => n.value)).size, count);
            const targetCount = { easy: 2, normal: 3, hard: 4 }[difficulty]!;
            assert.equal(gen.answerKey.length, targetCount);
            for (const item of numbers) {
              const isEven = item.value % 2 === 0;
              assert.equal(
                gen.answerKey.includes(item.id),
                gen.publicData.parity === "even" ? isEven : !isEven,
              );
              if (difficulty === "easy")
                assert.ok(item.value >= 1 && item.value <= 20);
              if (difficulty === "hard")
                assert.ok(item.value >= 10 && item.value <= 99);
            }
            break;
          }
          case "unrelatedWord": {
            const count = { easy: 4, normal: 5, hard: 6 }[difficulty]!;
            const words = gen.publicData.words;
            assert.equal(words.length, count);
            assert.equal(new Set(words.map((w: any) => w.text)).size, count);
            const counts = new Map<string, number>();
            for (const w of words) {
              const owner = wordOwners.get(w.text);
              assert.ok(owner, `word missing from category bank: ${w.text}`);
              counts.set(owner!, (counts.get(owner!) || 0) + 1);
            }
            assert.equal(counts.size, 2);
            assert.deepEqual(
              [...counts.values()].sort((a, b) => a - b),
              [1, count - 1],
            );
            break;
          }
        }
      }
    }
  }
  assert.ok(sampleCount >= 3600, `expected thousands of samples, got ${sampleCount}`);
});

// ---------------------------------------------------------------------------
// Hidden fuse, interactive answering and fairness
// ---------------------------------------------------------------------------

test("hotpotato settings separate difficulty from fuse speed and accept 3–20 players", () => {
  assert.equal(defaultSettings.hotpotatoDifficulty, "normal");
  assert.equal(defaultSettings.hotpotatoLives, 3);
  assert.equal(defaultSettings.hotpotatoSpeed, "normal");
  assert.throws(() => fixture(2));
  assert.throws(() => fixture(21));
  for (const lives of [0, 4, 5, 2.5]) {
    assert.throws(() => fixture(3, { hotpotatoLives: lives }));
  }
  for (const difficulty of ["warp", "", "medium"]) {
    assert.throws(() => fixture(3, { hotpotatoDifficulty: difficulty }));
  }
  assert.throws(() => fixture(3, { hotpotatoSpeed: "warp" }));
  for (const lives of [1, 2, 3]) {
    const f = fixture(3, { hotpotatoLives: lives });
    assert.equal(f.g.s.livesSetting, lives);
    assert.equal(f.g.s.lives.p0, lives);
  }
  for (const difficulty of ["easy", "normal", "hard"]) {
    const f = fixture(3, {
      hotpotatoDifficulty: difficulty,
      hotpotatoSpeed: "fast",
    });
    assert.equal(f.g.s.difficulty, difficulty);
    assert.ok(
      f.g.s.deadline >= f.now() + 8_000 && f.g.s.deadline <= f.now() + 18_000,
    );
  }
  const calm = fixture(3, { hotpotatoSpeed: "calm", hotpotatoDifficulty: "hard" });
  assert.ok(
    calm.g.s.deadline >= calm.now() + 30_000 &&
      calm.g.s.deadline <= calm.now() + 55_000,
  );
  const max = fixture(20, { hotpotatoLives: 1 });
  assert.equal(Object.keys(max.g.s.lives).length, 20);
  assert.equal(max.g.s.phase, "play");
});

test("hotpotato requires interactive answers, rejects manual passes and hides timing and answers", () => {
  const f = fixture(4, {}, {}, { types: ["arithmetic", "numberSequence"] });
  const { g, participants, advance } = f;
  const holder = g.s.holder;
  const deadline = g.s.deadline;
  const challengeId = g.s.challengeId;
  assert.equal(g.s.phase, "play");
  assert.equal(g.s.holder, holder);
  assert.equal(g.s.stage, "answer");
  assert.ok(deadline > f.now());
  // Manual passing and target selection are gone.
  assert.throws(() =>
    g.action(participants[0], { type: "pass", target: participants[1] }),
  );
  assert.throws(() =>
    g.action(holder, {
      type: "pass",
      target: participants.find((p) => p !== holder),
    }),
  );
  assert.throws(() => g.action(holder, { type: "next" }));
  assert.throws(() => g.action(holder, { type: "finish" }));
  for (const viewer of [holder, participants[1], participants[0], null]) {
    const view: any = g.view(viewer);
    assert.equal("deadline" in view, false);
    assert.equal("stageUntil" in view, false);
    assert.equal("answerKey" in view, false);
    assert.equal("answerData" in view, false);
    assert.equal("passAt" in view, false);
    assert.equal("targets" in view, false);
    assert.equal(view.challenge.type, "arithmetic");
    assert.equal(view.challenge.id, challengeId);
    assert.equal("answer" in view.challenge, false);
    assert.equal("answerKey" in view.challenge, false);
    assert.equal("solution" in view.challenge, false);
    assert.equal(view.isHolder, viewer === holder);
  }
  const view = g.view(holder);
  const answer = solveHotpotatoView(view);
  // Wrong questions and incomplete answers are rejected without cooldown.
  const interaction = g.s.interaction;
  assert.throws(() =>
    g.action(holder, {
      type: "answer",
      challengeId,
      answer: "not-a-valid-option",
    }),
  );
  assert.equal(g.s.stage, "answer");
  assert.equal(g.s.interaction, interaction);
  assert.throws(() =>
    g.action(holder, { type: "answer", challengeId: "stale", answer }),
  );
  assert.throws(() =>
    g.action(participants[1], { type: "answer", challengeId, answer }),
  );
  assert.throws(() =>
    g.action(holder, { type: "answer", challengeId, answer: null }),
  );
  // Correct answer passes automatically; fuse deadline is unchanged.
  g.action(holder, { type: "answer", challengeId, answer });
  assert.equal(g.s.phase, "play");
  assert.notEqual(g.s.holder, holder);
  assert.notEqual(g.s.challengeId, challengeId);
  assert.equal(g.s.deadline, deadline);
  assert.ok(g.s.turn >= 2);
  // Previous holder / duplicate submission is stale and cannot pass again.
  const nextHolder = g.s.holder;
  assert.throws(() =>
    g.action(holder, { type: "answer", challengeId, answer }),
  );
  assert.equal(g.s.holder, nextHolder);
  assert.equal(g.s.deadline, deadline);
  // Passing never resets or extends the fuse across many correct passes.
  advance(1000);
  for (let i = 0; i < 6; i++) {
    const current = publicChallenge(g).challenge;
    const currentAnswer = solveCurrent(g);
    g.action(g.s.holder, {
      type: "answer",
      challengeId: current.id,
      answer: currentAnswer,
    });
    assert.equal(g.s.deadline, deadline);
  }
});

function solveHotpotatoView(view: any) {
  return solveHotpotatoChallenge(view.challenge);
}

test("wrong answers apply a cooldown while the hidden fuse keeps running", () => {
  const f = fixture(4, {}, {}, { types: ["arithmetic", "arithmetic"] });
  const { g, advance } = f;
  const holder = g.s.holder;
  const deadline = g.s.deadline;
  const challengeId = g.s.challengeId;
  const wrong = wrongAnswer(publicChallenge(g).challenge);
  g.action(holder, { type: "answer", challengeId, answer: wrong });
  assert.equal(g.s.phase, "play");
  assert.equal(g.s.holder, holder);
  assert.equal(g.s.stage, "cooldown");
  assert.equal(g.s.deadline, deadline);
  const view = g.view(holder);
  assert.equal(view.stage, "cooldown");
  assert.equal("deadline" in view, false);
  assert.ok(view.feedback);
  assert.equal(view.feedback.result, "wrong");
  assert.ok(view.feedback.correctLabel.length > 0);
  // Duplicate or stale answers during cooldown are rejected without state churn.
  const interaction = g.s.interaction;
  assert.throws(() =>
    g.action(holder, {
      type: "answer",
      challengeId,
      answer: wrongAnswer(publicChallenge(g).challenge),
    }),
  );
  assert.equal(g.s.interaction, interaction);
  // Not yet ready.
  advance(WRONG_COOLDOWN_MS - 1);
  assert.equal(g.tick(), false);
  assert.equal(g.s.stage, "cooldown");
  // Cooldown ends with a fresh challenge for the same holder, same fuse.
  assert.equal(advance(1), true);
  assert.equal(g.s.stage, "answer");
  assert.equal(g.s.holder, holder);
  assert.notEqual(g.s.challengeId, challengeId);
  assert.equal(g.s.deadline, deadline);
  // A wrong answer left to expire without tick keeps the fuse intact until explosion.
  const current = publicChallenge(g).challenge;
  g.action(holder, {
    type: "answer",
    challengeId: current.id,
    answer: wrongAnswer(current),
  });
  const remaining = deadline - f.now();
  advance(remaining);
  assert.equal(g.s.phase, "boom");
  assert.equal(g.s.lives[holder], 2);
  assert.equal(g.s.lastBoom.player, holder);
  assert.equal(g.s.history.length, 1);
});

test("memory challenges separate presentation and answer phases and hide the expected sequence", () => {
  for (const type of ["colorMemory", "buttonSequence"] as const) {
    const f = fixture(4, {}, {}, { types: [type, "arithmetic"] });
    const { g, advance } = f;
    const holder = g.s.holder;
    const challengeId = g.s.challengeId;
    assert.equal(g.s.stage, "show");
    const showView = g.view(holder);
    assert.equal(showView.challenge.type, type);
    assert.ok(Array.isArray(showView.challenge.sequence));
    const expected = [...showView.challenge.sequence];
    // Non-holders and display can see the presentation; answer key is never sent.
    assert.equal("answerKey" in showView, false);
    assert.equal("answerKey" in showView.challenge, false);
    // During presentation submissions are rejected.
    assert.throws(() =>
      g.action(holder, {
        type: "answer",
        challengeId,
        answer: expected,
      }),
    );
    assert.equal(g.s.stage, "show");
    const showMs = type === "colorMemory" ? expected.length * 400 : expected.length * 400;
    assert.equal(advance(showMs - 1), false);
    assert.equal(g.s.stage, "show");
    assert.equal(advance(1), true);
    assert.equal(g.s.stage, "answer");
    for (const viewer of [holder, f.participants[1], f.participants[0], null]) {
      const view: any = g.view(viewer);
      assert.equal(view.challenge.type, type);
      assert.equal(view.stage, "answer");
      assert.equal("sequence" in view.challenge, false);
      assert.equal("answerKey" in view, false);
      assert.equal("answerKey" in view.challenge, false);
    }
    const answerView = g.view(holder);
    const answer = solveHotpotatoChallenge(answerView.challenge, {
      sequence: expected,
    });
    assert.throws(() =>
      g.action(holder, {
        type: "answer",
        challengeId,
        answer: expected.slice(0, -1),
      }),
    );
    g.action(holder, {
      type: "answer",
      challengeId,
      answer,
    });
    assert.notEqual(g.s.holder, holder);
    assert.notEqual(g.s.challengeId, challengeId);
  }
});

test("reaction challenges reject premature responses and validate against server time only", () => {
  const f = fixture(4, {}, {}, { types: ["reaction", "arithmetic"] });
  const { g, advance } = f;
  const holder = g.s.holder;
  const challengeId = g.s.challengeId;
  const deadline = g.s.deadline;
  assert.equal(g.s.stage, "waiting");
  const waitMs = g.s.stageUntil - f.now();
  assert.ok(waitMs >= 900 && waitMs <= 2100);
  const interaction = g.s.interaction;
  assert.throws(() =>
    g.action(holder, {
      type: "answer",
      challengeId,
      answer: true,
    }),
  );
  assert.equal(g.s.stage, "waiting");
  assert.equal(g.s.interaction, interaction);
  assert.equal(g.s.deadline, deadline);
  // Client timestamps or extra fields are ignored.
  assert.equal(advance(waitMs - 1), false);
  assert.equal(g.s.stage, "waiting");
  assert.throws(() =>
    g.action(holder, {
      type: "answer",
      challengeId,
      answer: true,
      reactionMs: 1,
      clientTime: 0,
    }),
  );
  assert.equal(advance(1), true);
  assert.equal(g.s.stage, "go");
  assert.equal(g.s.deadline, deadline);
  assert.equal(g.view(holder).canAnswer, true);
  assert.throws(() =>
    g.action(holder, {
      type: "answer",
      challengeId,
      answer: false,
    }),
  );
  assert.equal(g.s.stage, "go");
  // Server-authoritative reaction pass. No client speed field is required.
  g.action(holder, { type: "answer", challengeId, answer: true });
  assert.notEqual(g.s.holder, holder);
  assert.equal(g.s.deadline, deadline);

  // Missing the authorized window becomes a cooldown, not a pass.
  const f2 = fixture(4, {}, {}, { types: ["reaction", "arithmetic"] });
  const holder2 = f2.g.s.holder;
  const id2 = f2.g.s.challengeId;
  assert.equal(f2.advance(f2.g.s.stageUntil - f2.now()), true);
  assert.equal(f2.g.s.stage, "go");
  assert.equal(f2.g.tick(), false);
  const window = f2.g.s.stageUntil - f2.now();
  assert.equal(f2.advance(window), true);
  assert.equal(f2.g.s.stage, "cooldown");
  assert.equal(f2.g.s.holder, holder2);
  assert.ok(f2.g.view(holder2).feedback);
  assert.equal(f2.g.view(holder2).feedback.result, "timeout");
  assert.throws(() =>
    f2.g.action(holder2, { type: "answer", challengeId: id2, answer: true }),
  );
});

test("near-expiry passing is blocked by the incoming challenge budget and simultaneous actions cannot double-resolve", () => {
  const arithmeticBudget = minimumHotpotatoHandoffBudget(
    generateHotpotatoChallenge("arithmetic", "normal"),
  );
  const f = fixture(4, {}, {}, { types: ["arithmetic", "arithmetic"] });
  const { g } = f;
  const holder = g.s.holder;
  // Exactly at the incoming challenge budget, a correct answer explodes in
  // hand instead of passing a doomed bomb.
  g.s.deadline = f.now() + arithmeticBudget;
  const challenge = publicChallenge(g).challenge;
  const answer = solveCurrent(g);
  g.action(holder, { type: "answer", challengeId: challenge.id, answer });
  assert.equal(g.s.phase, "boom");
  assert.equal(g.s.holder, holder);
  assert.equal(g.s.lives[holder], 2);
  assert.equal(g.s.lastBoom.player, holder);
  assert.equal(g.s.lastBoom.reason, "near_expiry");
  assert.equal(g.s.history.length, 1);
  // Just above the budget passes normally.
  const f2 = fixture(4, {}, {}, { types: ["arithmetic", "arithmetic"] });
  const holder2 = f2.g.s.holder;
  f2.g.s.deadline = f2.now() + arithmeticBudget + 1;
  const challenge2 = publicChallenge(f2.g).challenge;
  const answer2 = solveCurrent(f2.g);
  f2.g.action(holder2, {
    type: "answer",
    challengeId: challenge2.id,
    answer: answer2,
  });
  assert.equal(f2.g.s.phase, "play");
  assert.notEqual(f2.g.s.holder, holder2);
  assert.notEqual(f2.g.s.lives[holder2], 2);
  // Deadline is enforced inside the handler: expired answer explodes once and rejects.
  const f3 = fixture(4, {}, {}, { types: ["arithmetic", "arithmetic"] });
  const holder3 = f3.g.s.holder;
  const challenge3 = publicChallenge(f3.g).challenge;
  const answer3 = solveCurrent(f3.g);
  f3.advance(f3.g.s.deadline - f3.now());
  assert.throws(() =>
    f3.g.action(holder3, {
      type: "answer",
      challengeId: challenge3.id,
      answer: answer3,
    }),
  );
  assert.equal(f3.g.s.phase, "boom");
  assert.equal(f3.g.s.lives[holder3], 2);
  assert.equal(f3.g.s.history.length, 1);
  // Tick at the same expired deadline cannot deduct a second life.
  f3.g.tick();
  assert.equal(f3.g.s.lives[holder3], 2);
  assert.equal(f3.g.s.history.length, 1);
  // Two submissions for one challenge cannot create multiple passes.
  const f4 = fixture(4, {}, {}, { types: ["arithmetic", "arithmetic"] });
  const holder4 = f4.g.s.holder;
  const challenge4 = publicChallenge(f4.g).challenge;
  const answer4 = solveCurrent(f4.g);
  f4.g.action(holder4, {
    type: "answer",
    challengeId: challenge4.id,
    answer: answer4,
  });
  const newHolder = f4.g.s.holder;
  assert.throws(() =>
    f4.g.action(holder4, {
      type: "answer",
      challengeId: challenge4.id,
      answer: answer4,
    }),
  );
  assert.throws(() =>
    f4.g.action(newHolder, {
      type: "answer",
      challengeId: challenge4.id,
      answer: answer4,
    }),
  );
  assert.equal(f4.g.s.holder, newHolder);
  assert.equal(f4.g.s.turn, 2);
  assert.equal(f4.g.s.history.length, 0);
});

test("recipient selection is fair among connected surviving players and skips disconnected recipients", () => {
  const connected: Record<string, boolean> = {};
  const f = fixture(5, {}, connected, {
    pick: (_key, items) => items[0],
  });
  const { g } = f;
  const recipients: string[] = [g.s.holder];
  assert.equal(g.s.holder, "p0");
  for (let i = 0; i < 9; i++) {
    const challenge = publicChallenge(g).challenge;
    const answer = solveCurrent(g);
    g.action(g.s.holder, {
      type: "answer",
      challengeId: challenge.id,
      answer,
    });
    recipients.push(g.s.holder);
  }
  // Every full cycle of five players must give each player the bomb once.
  assert.equal(new Set(recipients.slice(0, 5)).size, 5);
  assert.equal(new Set(recipients.slice(5, 10)).size, 5);
  for (const p of f.participants) {
    assert.ok(Math.abs((g.s.received[p] || 0) - 2) <= 1);
  }
  // Disconnecting a player prevents receiving; reconnecting gives them priority.
  f.c.setConnected("p2", false);
  let reached: string[] = [];
  for (let i = 0; i < 8; i++) {
    const challenge = publicChallenge(g).challenge;
    const answer = solveCurrent(g);
    g.action(g.s.holder, {
      type: "answer",
      challengeId: challenge.id,
      answer,
    });
    reached.push(g.s.holder);
    assert.notEqual(g.s.holder, "p2");
  }
  assert.equal(reached.includes("p2"), false);
  f.c.setConnected("p2", true);
  for (let i = 0; i < 5 && g.s.holder !== "p2"; i++) {
    const challenge = publicChallenge(g).challenge;
    const answer = solveCurrent(g);
    g.action(g.s.holder, {
      type: "answer",
      challengeId: challenge.id,
      answer,
    });
  }
  assert.equal(g.s.holder, "p2");
});

test("disconnected holders auto-pass fairly with the fuse unchanged, or explode near expiry", () => {
  const connected: Record<string, boolean> = {};
  const f = fixture(4, {}, connected, { types: ["arithmetic", "arithmetic"] });
  const { g } = f;
  const deadline = g.s.deadline;
  const oldHolder = g.s.holder;
  f.c.setConnected(oldHolder, false);
  assert.equal(g.tick(), true);
  assert.notEqual(g.s.holder, oldHolder);
  assert.equal(g.s.phase, "play");
  assert.equal(g.s.deadline, deadline);
  assert.equal(g.s.lives[oldHolder], 3);
  // Disconnected players are never chosen as recipients.
  f.c.setConnected(g.s.holder, false);
  assert.equal(g.tick(), true);
  assert.ok(connected[g.s.holder] !== false);
  // If everyone else is disconnected near expiry, the bomb stays put and explodes.
  const f2 = fixture(3, {}, { p0: false, p1: false, p2: false });
  const holder2 = f2.g.s.holder;
  f2.g.s.deadline = f2.now() + 1000;
  f2.advance(1000);
  assert.equal(f2.g.s.phase, "boom");
  assert.equal(f2.g.s.lives[holder2], 2);
  // Near-expiry holder disconnect does not transfer a doomed bomb.
  const f3 = fixture(4, {}, {}, { types: ["arithmetic", "arithmetic"] });
  const holder3 = f3.g.s.holder;
  f3.c.setConnected(holder3, false);
  const arithmeticBudget = minimumHotpotatoHandoffBudget(
    generateHotpotatoChallenge("arithmetic", "normal"),
  );
  f3.g.s.deadline = f3.now() + arithmeticBudget;
  assert.equal(f3.g.tick(), false);
  f3.advance(arithmeticBudget);
  assert.equal(f3.g.s.phase, "boom");
  assert.equal(f3.g.s.lives[holder3], 2);
});

test("late memory and reaction handoffs respect incoming challenge budgets without rerolling", () => {
  // Memory: 4000ms would have passed the old fixed 3000ms guard, but a hard
  // colour-memory candidate needs presentation + 5-item recall + response.
  const memory = fixture(
    4,
    { hotpotatoDifficulty: "hard" },
    {},
    { types: ["arithmetic", "colorMemory", "buttonSequence"] },
  );
  const memHolder = memory.g.s.holder;
  const memChallenge = publicChallenge(memory.g).challenge;
  memory.g.s.deadline = memory.now() + 4000;
  memory.g.action(memHolder, {
    type: "answer",
    challengeId: memChallenge.id,
    answer: solveCurrent(memory.g),
  });
  assert.equal(memory.g.s.phase, "boom");
  assert.equal(memory.g.s.holder, memHolder);
  assert.equal(memory.g.s.lives[memHolder], 2);
  assert.equal(memory.g.s.lastBoom.reason, "near_expiry");
  // Candidate was generated exactly once (initial + one candidate), then
  // discarded; no reroll while the bomb exploded.
  assert.equal(memory.typePicks(), 2);

  // Reaction: 3100ms would have passed the old guard, but even the shortest
  // waiting period + reaction time + network allowance is at least 3200ms.
  const reaction = fixture(
    4,
    { hotpotatoDifficulty: "hard" },
    {},
    { types: ["arithmetic", "reaction", "arithmetic"] },
  );
  const reactHolder = reaction.g.s.holder;
  const reactChallenge = publicChallenge(reaction.g).challenge;
  reaction.g.s.deadline = reaction.now() + 3100;
  reaction.g.action(reactHolder, {
    type: "answer",
    challengeId: reactChallenge.id,
    answer: solveCurrent(reaction.g),
  });
  assert.equal(reaction.g.s.phase, "boom");
  assert.equal(reaction.g.s.holder, reactHolder);
  assert.equal(reaction.g.s.lives[reactHolder], 2);
  assert.equal(reaction.g.s.lastBoom.reason, "near_expiry");
  assert.equal(reaction.typePicks(), 2);

  // A fair memory handoff keeps the fuse unchanged and adopts the generated
  // candidate, showing the sequence only to the new holder.
  const fair = fixture(
    4,
    { hotpotatoDifficulty: "hard" },
    {},
    { types: ["arithmetic", "colorMemory", "buttonSequence"] },
  );
  const deadline = fair.g.s.deadline;
  const oldHolder = fair.g.s.holder;
  const oldChallenge = publicChallenge(fair.g).challenge;
  const candidate = generateHotpotatoChallenge("colorMemory", "hard");
  const required = minimumHotpotatoHandoffBudget(candidate);
  fair.g.s.deadline = fair.now() + required + 1000;
  const fairDeadline = fair.g.s.deadline;
  fair.g.action(oldHolder, {
    type: "answer",
    challengeId: oldChallenge.id,
    answer: solveCurrent(fair.g),
  });
  assert.equal(fair.g.s.phase, "play");
  assert.notEqual(fair.g.s.holder, oldHolder);
  assert.equal(fair.g.s.stage, "show");
  assert.equal(fair.g.s.deadline, fairDeadline);
  assert.notEqual(fair.g.s.deadline, deadline);
  assert.equal(fair.typePicks(), 2);
  const newHolder = fair.g.s.holder;
  const holderView = fair.g.view(newHolder) as any;
  assert.ok(Array.isArray(holderView.challenge.sequence));
  assert.equal(holderView.challenge.sequence.length, 5);
  assert.equal("sequenceHidden" in holderView.challenge, false);
  for (const viewer of [...fair.participants, null]) {
    if (viewer === newHolder) continue;
    const otherView = fair.g.view(viewer) as any;
    assert.equal("sequence" in otherView.challenge, false);
    assert.equal(otherView.challenge.sequenceHidden, true);
    assert.equal(otherView.challenge.progress.total, 5);
    assert.equal(
      JSON.stringify(otherView.challenge).includes('"sequence"'),
      false,
    );
    assert.equal(JSON.stringify(otherView).includes("answerKey"), false);
  }
  // Old holder and other players cannot submit for the new presentation.
  assert.throws(() =>
    fair.g.action(newHolder, {
      type: "answer",
      challengeId: holderView.challenge.id,
      answer: ["red"],
    }),
  );

  // Keypad/button presentation has the same holder-only sequence privacy.
  const keypad = fixture(
    4,
    { hotpotatoDifficulty: "hard" },
    {},
    { types: ["arithmetic", "buttonSequence"] },
  );
  const keypadOld = keypad.g.s.holder;
  const keypadChallenge = publicChallenge(keypad.g).challenge;
  const keypadCandidate = generateHotpotatoChallenge("buttonSequence", "hard");
  keypad.g.s.deadline =
    keypad.now() + minimumHotpotatoHandoffBudget(keypadCandidate) + 1000;
  keypad.g.action(keypadOld, {
    type: "answer",
    challengeId: keypadChallenge.id,
    answer: solveCurrent(keypad.g),
  });
  assert.equal(keypad.g.s.stage, "show");
  const keypadHolder = keypad.g.s.holder;
  assert.notEqual(keypadHolder, keypadOld);
  const keypadHolderView = keypad.g.view(keypadHolder) as any;
  assert.equal(Array.isArray(keypadHolderView.challenge.sequence), true);
  for (const viewer of [...keypad.participants, null]) {
    if (viewer === keypadHolder) continue;
    const hidden = keypad.g.view(viewer) as any;
    assert.equal("sequence" in hidden.challenge, false);
    assert.equal(hidden.challenge.sequenceHidden, true);
    assert.equal(hidden.challenge.progress.total, 5);
    assert.equal(
      JSON.stringify(hidden.challenge).includes('"sequence"'),
      false,
    );
  }
});

test("disconnect handoffs use one candidate and bounded fairness checks without extending the fuse", () => {
  // Late memory candidate: above the old 3000ms guard but below budget.
  const late = fixture(
    4,
    { hotpotatoDifficulty: "hard" },
    {},
    { types: ["arithmetic", "colorMemory", "buttonSequence"] },
  );
  const holder = late.g.s.holder;
  late.c.setConnected(holder, false);
  late.g.s.deadline = late.now() + 4000;
  const fuse = late.g.s.deadline;
  assert.equal(late.g.tick(), false);
  assert.equal(late.g.s.holder, holder);
  assert.equal(late.g.s.phase, "play");
  assert.equal(late.g.s.deadline, fuse);
  assert.equal(late.typePicks(), 2);
  // Later ticks do not reroll another candidate for the same challenge.
  assert.equal(late.g.tick(), false);
  assert.equal(late.typePicks(), 2);
  late.advance(4000);
  assert.equal(late.g.s.phase, "boom");
  assert.equal(late.g.s.lives[holder], 2);
  assert.equal(late.g.s.lastBoom.reason, "fuse");

  // Fair disconnect handoff adopts the single generated candidate and keeps
  // the original fuse unchanged.
  const fair = fixture(
    4,
    { hotpotatoDifficulty: "hard" },
    {},
    { types: ["arithmetic", "colorMemory", "buttonSequence"] },
  );
  const deadline = fair.g.s.deadline;
  const old = fair.g.s.holder;
  fair.c.setConnected(old, false);
  assert.equal(fair.g.tick(), true);
  assert.notEqual(fair.g.s.holder, old);
  assert.equal(fair.g.s.deadline, deadline);
  assert.equal(fair.g.s.stage, "show");
  assert.equal(fair.typePicks(), 2);
  const newHolder = fair.g.s.holder;
  const otherView = fair.g.view(old) as any;
  assert.equal("sequence" in otherView.challenge, false);
  assert.ok(Array.isArray((fair.g.view(newHolder) as any).challenge.sequence));
});

test("elimination, boom transition, last-survivor reveal and exactly-once finish scoring", () => {
  const f = fixture(3, { hotpotatoLives: 1 }, {}, { types: ["arithmetic"] });
  const { g, advance, result, participants } = f;
  g.s.deadline = f.now() + 1000;
  advance(1000);
  assert.equal(g.s.phase, "boom");
  assert.equal(g.s.lives.p0, 0);
  assert.equal(g.s.lastBoom.eliminated, true);
  assert.equal(g.s.lastBoom.player, "p0");
  const boomDeadline = g.s.deadline;
  assert.equal(boomDeadline, f.now() + BOOM_MS);
  for (const viewer of ["p0", "p1", null]) {
    const view: any = g.view(viewer);
    assert.equal("deadline" in view, false);
    assert.equal(view.phase, "boom");
    assert.equal(view.lastBoom.player, "p0");
    assert.equal(JSON.stringify(view).includes("deadline"), false);
  }
  assert.throws(() => g.action("p1", { type: "next" }));
  assert.throws(() => g.action("p0", { type: "answer", challengeId: "x", answer: 1 }));
  advance(BOOM_MS - 1);
  assert.equal(g.s.phase, "boom");
  advance(1);
  assert.equal(g.s.phase, "play");
  assert.equal(g.s.round, 2);
  assert.equal(g.s.holder, "p1");
  assert.notEqual(g.s.holder, "p0");
  assert.equal(g.s.lastBoom, g.s.history[0]);
  assert.equal("lastBoom" in g.view("p1"), false);
  // Host can skip boom wait.
  const f2 = fixture(3, { hotpotatoLives: 1 }, {}, { types: ["arithmetic"] });
  f2.g.s.deadline = f2.now() + 1000;
  f2.advance(1000);
  f2.g.action("p0", { type: "next" });
  assert.equal(f2.g.s.phase, "play");
  assert.equal(f2.g.s.round, 2);
  f2.g.s.deadline = f2.now() + 1000;
  f2.advance(1000);
  assert.equal(f2.g.s.phase, "reveal");
  assert.equal(f2.g.s.lives.p1, 0);
  assert.equal(f2.g.s.winner, "p2");
  assert.equal(f2.g.s.scores.p2, 1);
  assert.equal(f2.g.s.scores.p1, 0);
  assert.equal(g.view(null).winner, undefined);
  assert.equal(f2.g.view("p2").winner, "p2");
  assert.equal("deadline" in f2.g.view("p2"), false);
  assert.throws(() => f2.g.action("p1", { type: "finish" }));
  assert.throws(() => f2.g.action("p2", { type: "next" }));
  assert.equal(result(), null);
  f2.g.action("p0", { type: "finish" });
  assert.deepEqual(f2.result(), {
    winners: ["p2"],
    scores: { p0: 0, p1: 0, p2: 1 },
  });
  assert.throws(() => f2.g.action("p0", { type: "finish" }));
  assert.throws(() => f2.g.action("p0", { type: "answer", challengeId: "x", answer: 1 }));
  assert.equal(participants.length, 3);
});

// ---------------------------------------------------------------------------
// Pause, resume, recovery, Room integration and privacy
// ---------------------------------------------------------------------------

function advanceToAnswer(g: HotPotato, now: () => number) {
  const view = g.view(g.s.holder);
  if (g.s.stage === "show") {
    const wait = g.s.stageUntil - now();
    if (wait > 0) {
      // Caller controls time; this helper is used only with direct engine tests.
    }
    g.s.stageUntil = now();
    g.tick();
  } else if (g.s.stage === "waiting") {
    g.s.stageUntil = now();
    g.tick();
  }
}

function forceRoomChallengeType(room: Room, type: string) {
  const original = room.context.bind(room);
  room.context = ((match?: any) => {
    const ctx: any = original(match);
    const pick = ctx.pick;
    ctx.pick = (key: string, items: any[]) => {
      if (key === "hotpotato:type") {
        const found = items.find((item: any) => item.id === type);
        if (found) return found;
      }
      return pick(key, items);
    };
    return ctx;
  }) as any;
}

test("disconnected holder during presentation auto-passes with a fresh challenge and the same fuse", () => {
  const f = fixture(4, {}, {}, { types: ["colorMemory", "colorMemory"] });
  const { g } = f;
  const holder = g.s.holder;
  const challengeId = g.s.challengeId;
  const deadline = g.s.deadline;
  assert.equal(g.s.stage, "show");
  f.c.setConnected(holder, false);
  assert.equal(g.tick(), true);
  assert.notEqual(g.s.holder, holder);
  assert.equal(g.s.phase, "play");
  assert.equal(g.s.stage, "show");
  assert.notEqual(g.s.challengeId, challengeId);
  assert.equal(g.s.deadline, deadline);
  assert.equal(g.s.lives[holder], 3);
  assert.equal(g.view(holder).isHolder, false);
  assert.throws(() =>
    g.action(holder, {
      type: "answer",
      challengeId,
      answer: [...g.s.answerKey],
    }),
  );
});

test("Room validates hotpotato settings, hides fuse/answers and supports 3 and 20 players", () => {
  const store = new Store(":memory:");
  try {
    const room = new Room(store, "hot-host");
    const host = room.join("s1", { name: "Host", hostCode: "hot-host" });
    const ids = [host.id];
    for (let i = 0; i < 2; i++)
      ids.push(room.join("s" + (i + 2), { name: "P" + i }).id);
    const base = {
      type: "start",
      game: "hotpotato",
      participants: ids,
      judge: null,
    };
    for (const settings of [
      { ...defaultSettings, hotpotatoLives: 4 },
      { ...defaultSettings, hotpotatoLives: 5 },
      { ...defaultSettings, hotpotatoLives: 0 },
      { ...defaultSettings, hotpotatoDifficulty: "medium" },
      { ...defaultSettings, hotpotatoSpeed: "warp" },
    ]) {
      assert.throws(() => room.command(host.id, { ...base, settings }));
    }
    room.command(host.id, {
      ...base,
      settings: {
        ...defaultSettings,
        hotpotatoLives: 2,
        hotpotatoDifficulty: "hard",
        hotpotatoSpeed: "fast",
      },
    });
    const view = room.view(host.id);
    assert.equal(view.game.phase, "play");
    assert.equal("deadline" in view.game, false);
    assert.equal("deadline" in room.view(null).game, false);
    assert.equal(JSON.stringify(room.view(null)).includes("answerKey"), false);
    // Hidden fuse remains absent from every player and display view.
    for (const id of ids) {
      const v: any = room.view(id);
      assert.equal("deadline" in v.game, false);
      assert.equal("answerKey" in v.game, false);
    }
  } finally {
    store.close();
  }
});

test("Room pause, resume and SQLite recovery preserve hidden fuse, cooldown and challenge phase durations", () => {
  const store = new Store(":memory:");
  try {
    const room = new Room(store, "hot-host");
    let now = 100_000;
    room.now = () => now;
    const host = room.join("s0", { name: "Host", hostCode: "hot-host" });
    const ids = [host.id];
    for (let i = 0; i < 3; i++)
      ids.push(room.join("s" + (i + 1), { name: "P" + i }).id);
    forceRoomChallengeType(room, "arithmetic");
    room.command(host.id, {
      type: "start",
      game: "hotpotato",
      participants: ids,
      judge: null,
      settings: {
        ...defaultSettings,
        hotpotatoLives: 2,
        hotpotatoDifficulty: "easy",
        hotpotatoSpeed: "fast",
      },
    });
    const matchId = room.match.id;
    const holder = room.game!.s.holder;
    const initialChallengeId = room.game!.s.challengeId;
    const challenge = room.game!.s.challenge;
    const answerKey = room.game!.s.answerKey;
    // Make a wrong submission to enter cooldown.
    let wrong: any = null;
    const opts = (challenge.options || challenge.words || challenge.items || []) as any[];
    if (opts.length) {
      wrong = opts.find((o: any) => o.id !== answerKey)?.id;
    }
    if (!wrong) wrong = "not-valid"; // reaction/arithmetic should have options
    if (wrong === "not-valid") {
      // This test forces arithmetic; ensure a valid wrong option exists.
      wrong = opts.find((o: any) => o.id !== answerKey)?.id;
    }
    assert.ok(wrong);
    room.command(holder, {
      type: "answer",
      challengeId: room.game!.s.challengeId,
      answer: wrong,
      matchId,
      key: room.key(),
    });
    assert.equal(room.game!.s.stage, "cooldown");
    const fuseRemainingAtCooldown = room.game!.s.deadline! - now;
    const cooldownRemaining = room.game!.s.stageUntil! - now;
    // Pause freezes fuse and cooldown.
    room.command(host.id, { type: "pause" });
    assert.equal(room.paused, true);
    assert.equal(room.game!.s.deadline, null);
    const pausedDeadline = room.game!.s.deadline;
    assert.equal(pausedDeadline, null);
    const beforeReload = room.remaining;
    assert.equal(beforeReload, fuseRemainingAtCooldown);
    assert.equal(room.game!.s.stageRemaining, cooldownRemaining);
    now += 60_000;
    room.persist();
    const restored = new Room(store, "hot-host");
    restored.now = () => now;
    assert.equal(restored.paused, true);
    assert.equal("deadline" in restored.view(holder).game, false);
    assert.equal("answerKey" in restored.view(holder).game, false);
    assert.equal(restored.remaining, fuseRemainingAtCooldown);
    assert.equal(restored.game!.s.stageRemaining, cooldownRemaining);
    restored.resume();
    assert.equal(restored.paused, false);
    assert.equal(restored.game!.s.deadline, now + fuseRemainingAtCooldown);
    assert.equal(restored.game!.s.stageUntil, now + cooldownRemaining);
    // Repeated pause/resume never extends the remaining fuse.
    const remainingBefore = restored.game!.s.deadline! - now;
    restored.command(restored.match!.participants[0], { type: "pause" });
    now += 30_000;
    restored.resume();
    const expectedDeadline = now + remainingBefore;
    assert.equal(restored.game!.s.deadline, expectedDeadline);
    // Cooldown finishes at the preserved remaining duration, not earlier.
    now += cooldownRemaining - 1;
    restored.tick();
    assert.equal(restored.game!.s.stage, "cooldown");
    now += 1;
    restored.tick();
    assert.notEqual(restored.game!.s.stage, "cooldown");
    assert.notEqual(restored.game!.s.challengeId, initialChallengeId);
    assert.equal(restored.game!.s.holder, holder);
    assert.equal(restored.game!.s.deadline, expectedDeadline);
    // Fuse explodes at the preserved remaining fuse time.
    now = expectedDeadline - 1;
    restored.tick();
    assert.equal(restored.game!.s.phase, "play");
    now = expectedDeadline;
    restored.tick();
    assert.equal(restored.game!.s.phase, "boom");
    assert.equal(restored.game!.s.lives[holder], 1);
    assert.equal("deadline" in restored.view(holder).game, false);
  } finally {
    store.close();
  }
});

test("Room recovery preserves memory show phase and strips sequence in the answer phase", () => {
  const store = new Store(":memory:");
  try {
    const room = new Room(store, "hot-host");
    let now = 200_000;
    room.now = () => now;
    const players = [
      room.join("s0", { name: "Host", hostCode: "hot-host" }),
    ];
    for (let i = 0; i < 2; i++)
      players.push(room.join("s" + (i + 1), { name: "P" + i }));
    const host = players[0];
    const ids = players.map((player) => player.id);
    forceRoomChallengeType(room, "colorMemory");
    room.command(host.id, {
      type: "start",
      game: "hotpotato",
      participants: ids,
      judge: null,
      settings: {
        ...defaultSettings,
        hotpotatoLives: 2,
        hotpotatoDifficulty: "easy",
        hotpotatoSpeed: "calm",
      },
    });
    const holder = room.game!.s.holder;
    assert.equal(room.game!.s.stage, "show");
    const sequence = [...room.game!.s.challenge.sequence];
    const showRemaining = room.game!.s.stageUntil - now;
    room.persist();
    now += 15_000;
    const restored = new Room(store, "hot-host");
    restored.now = () => now;
    assert.equal(restored.paused, true);
    assert.equal(restored.game!.s.stage, "show");
    assert.equal(restored.game!.s.stageRemaining, showRemaining);
    // Reconnect players after the server restart/recovery.
    for (let i = 0; i < players.length; i++)
      restored.join("reconnected-" + i, { credential: players[i].credential });
    // Presentation sequence is still visible while frozen in show phase.
    assert.deepEqual(restored.view(holder).game.challenge.sequence, sequence);
    assert.equal("answerKey" in restored.view(holder).game, false);
    restored.resume();
    now += showRemaining - 1;
    restored.tick();
    assert.equal(restored.game!.s.stage, "show");
    now += 1;
    restored.tick();
    assert.equal(restored.game!.s.stage, "answer");
    for (const viewer of [...ids, null]) {
      const view: any = restored.view(viewer).game;
      assert.equal(view.challenge.stage, "answer");
      assert.equal("sequence" in view.challenge, false);
      assert.equal("answerKey" in view, false);
      assert.equal(JSON.stringify(view).includes("answerKey"), false);
    }
    // Fuse remaining was preserved across recovery too.
    const fuseRemaining = restored.game!.s.deadline! - now;
    assert.ok(fuseRemaining > 0 && fuseRemaining < 55_000);
    const answer = solveHotpotatoChallenge(restored.view(holder).game.challenge, {
      sequence,
    });
    restored.command(holder, {
      type: "answer",
      challengeId: restored.game!.s.challengeId,
      answer,
      matchId: restored.match!.id,
      key: restored.key(),
    });
    assert.notEqual(restored.game!.s.holder, holder);
    assert.equal(restored.game!.s.deadline, now + fuseRemaining);
  } finally {
    store.close();
  }
});

test("Room supports 3 and 20 players end to end within the supported range", () => {
  for (const count of [3, 20]) {
    const store = new Store(":memory:");
    try {
      const room = new Room(store, "hot-host");
      const host = room.join("s0", { name: "Host", hostCode: "hot-host" });
      const players = [host];
      for (let i = 1; i < count; i++)
        players.push(room.join("s" + i, { name: "P" + i }));
      const ids = players.map((player) => player.id);
      room.command(host.id, {
        type: "start",
        game: "hotpotato",
        participants: ids,
        judge: null,
        settings: {
          ...defaultSettings,
          hotpotatoLives: 1,
          hotpotatoDifficulty: "easy",
          hotpotatoSpeed: "fast",
        },
      });
      const view = room.view(host.id);
      assert.equal(view.game.phase, "play");
      assert.equal(view.match.participants.length, count);
      assert.equal(Object.keys(view.game.lives).length, count);
      assert.equal(view.game.livesSetting, 1);
      assert.equal("deadline" in view.game, false);
      assert.equal("deadline" in room.view(null).game, false);
      assert.equal(JSON.stringify(room.view(null)).includes("answerKey"), false);
      room.command(host.id, {
        type: "cancel",
        confirm: true,
        matchId: room.match!.id,
        key: room.key(),
      });
      assert.equal(room.match, null);
      assert.equal(room.lastResult.cancelled, true);
    } finally {
      store.close();
    }
  }
});

test("Room pause, resume and SQLite recovery preserve reaction waiting and go-window durations", () => {
  const store = new Store(":memory:");
  try {
    const room = new Room(store, "hot-host");
    let now = 400_000;
    room.now = () => now;
    const players = [room.join("s0", { name: "Host", hostCode: "hot-host" })];
    for (let i = 1; i < 3; i++)
      players.push(room.join("s" + i, { name: "P" + i }));
    const host = players[0];
    const ids = players.map((player) => player.id);
    forceRoomChallengeType(room, "reaction");
    room.command(host.id, {
      type: "start",
      game: "hotpotato",
      participants: ids,
      judge: null,
      settings: {
        ...defaultSettings,
        hotpotatoLives: 2,
        hotpotatoDifficulty: "hard",
        hotpotatoSpeed: "calm",
      },
    });
    const holder = room.game!.s.holder;
    const fuseDeadline = room.game!.s.deadline;
    assert.equal(room.game!.s.stage, "waiting");
    const waitRemaining = room.game!.s.stageUntil - now;
    assert.ok(waitRemaining >= 900 && waitRemaining <= 2100);
    room.command(host.id, { type: "pause" });
    assert.equal(room.game!.s.stageRemaining, waitRemaining);
    room.persist();
    now += 25_000;
    const restored = new Room(store, "hot-host");
    restored.now = () => now;
    assert.equal(restored.paused, true);
    assert.equal(restored.game!.s.stage, "waiting");
    assert.equal(restored.game!.s.stageRemaining, waitRemaining);
    assert.equal(restored.remaining, fuseDeadline - 400_000);
    restored.resume();
    const restoredFuseDeadline = now + (fuseDeadline - 400_000);
    assert.equal(restored.game!.s.deadline, restoredFuseDeadline);
    assert.equal(restored.game!.s.stageUntil, now + waitRemaining);
    now += waitRemaining - 1;
    restored.tick();
    assert.equal(restored.game!.s.stage, "waiting");
    now += 1;
    restored.tick();
    assert.equal(restored.game!.s.stage, "go");
    // Hard reaction window is 1500ms; pause/resume preserves the exact window.
    const windowRemaining = restored.game!.s.stageUntil - now;
    assert.equal(windowRemaining, 1500);
    restored.command(host.id, { type: "pause" });
    assert.equal(restored.game!.s.stageRemaining, windowRemaining);
    now += 90_000;
    restored.resume();
    const expectedFuseDeadline = restoredFuseDeadline + 90_000;
    assert.equal(restored.game!.s.deadline, expectedFuseDeadline);
    assert.equal(restored.game!.s.stageUntil, now + windowRemaining);
    now += windowRemaining - 1;
    restored.tick();
    assert.equal(restored.game!.s.stage, "go");
    now += 1;
    restored.tick();
    assert.equal(restored.game!.s.stage, "cooldown");
    assert.equal(restored.game!.s.holder, holder);
    assert.equal(restored.game!.s.deadline, expectedFuseDeadline);
    assert.equal(
      "deadline" in restored.view(holder).game,
      false,
    );
  } finally {
    store.close();
  }
});

test("Room persists an explosion resolved inside an expired answer handler and broadcasts it", () => {
  const store = new Store(":memory:");
  try {
    const room = new Room(store, "hot-host");
    let now = 500_000;
    room.now = () => now;
    const players = [room.join("s0", { name: "Host", hostCode: "hot-host" })];
    for (let i = 1; i < 3; i++)
      players.push(room.join("s" + i, { name: "P" + i }));
    const host = players[0];
    const ids = players.map((player) => player.id);
    forceRoomChallengeType(room, "arithmetic");
    room.command(host.id, {
      type: "start",
      game: "hotpotato",
      participants: ids,
      judge: null,
      settings: {
        ...defaultSettings,
        hotpotatoLives: 2,
        hotpotatoDifficulty: "easy",
        hotpotatoSpeed: "fast",
      },
    });
    const matchId = room.match!.id;
    const holder = room.game!.s.holder;
    const challengeId = room.game!.s.challengeId;
    const answer = room.game!.s.answerKey;
    const key = room.key();
    let broadcasts = 0;
    room.onChange = () => {
      broadcasts++;
    };
    now = room.game!.s.deadline;
    assert.throws(() =>
      room.command(holder, {
        type: "answer",
        challengeId,
        answer,
        matchId,
        key,
      }),
    );
    assert.equal(room.game!.s.phase, "boom");
    assert.equal(room.game!.s.lives[holder], 1);
    assert.equal(room.game!.s.history.length, 1);
    assert.equal(broadcasts, 1);
    const saved = store.load();
    assert.equal(saved.game.phase, "boom");
    assert.equal(saved.game.lives[holder], 1);
    assert.equal(saved.game.history.length, 1);
    now += BOOM_MS;
    room.tick();
    assert.equal(room.game!.s.phase, "play");
  } finally {
    store.close();
  }
});

test("Room supports interaction-key stale rejection, disconnects, cancellation and exactly-once rewards", () => {
  const store = new Store(":memory:");
  try {
    const room = new Room(store, "hot-host");
    let now = 300_000;
    room.now = () => now;
    const host = room.join("s0", { name: "Host", hostCode: "hot-host" });
    const players = [host];
    for (let i = 1; i < 3; i++)
      players.push(room.join("s" + i, { name: "P" + i }));
    const ids = players.map((p) => p.id);
    forceRoomChallengeType(room, "arithmetic");
    room.command(host.id, {
      type: "start",
      game: "hotpotato",
      participants: ids,
      judge: null,
      settings: {
        ...defaultSettings,
        hotpotatoLives: 1,
        hotpotatoDifficulty: "easy",
        hotpotatoSpeed: "fast",
      },
    });
    const matchId = room.match.id;
    const holderId = room.game!.s.holder;
    const holderSocket = room.connections.get(holderId)!;
    // Wrong key rejected.
    assert.throws(() =>
      room.command(holderId, {
        type: "answer",
        challengeId: room.game!.s.challengeId,
        answer: room.game!.s.answerKey,
        matchId,
        key: "stale",
      }),
    );
    // Disconnect holder: Room does not pause; tick auto-passes fairly.
    const fuseBefore = room.game!.s.deadline;
    room.disconnect(holderId, holderSocket);
    room.tick();
    assert.equal(room.paused, false);
    assert.notEqual(room.game!.s.holder, holderId);
    assert.equal(room.game!.s.deadline, fuseBefore);
    // Reconnect holder via credential.
    const rejoined = room.join("reconnected", { credential: players.find((p) => p.id === holderId)!.credential });
    assert.equal(rejoined.id, holderId);
    assert.equal(room.connected(holderId), true);
    // Cancel: zero rewards, no winner.
    const pointsBefore = ids.map((id) => store.points(id));
    room.command(host.id, {
      type: "cancel",
      confirm: true,
      matchId,
      key: room.key(),
    });
    assert.equal(room.match, null);
    assert.equal(room.lastResult.cancelled, true);
    assert.deepEqual(room.lastResult.winners, []);
    assert.deepEqual(ids.map((id) => store.points(id)), pointsBefore);

    // Start a second match, finish it legally and verify exactly-once reward.
    forceRoomChallengeType(room, "arithmetic");
    room.command(host.id, {
      type: "start",
      game: "hotpotato",
      participants: ids,
      judge: null,
      settings: {
        ...defaultSettings,
        hotpotatoLives: 1,
        hotpotatoDifficulty: "easy",
        hotpotatoSpeed: "fast",
      },
    });
    const matchId2 = room.match!.id;
    // Explode holders until one survivor remains; use host next to skip booms.
    let guard = 0;
    while (room.match && guard++ < 12) {
      if (room.game!.s.phase === "play") {
        room.game!.s.deadline = now + 1;
        now += 1;
        room.tick();
      } else if (room.game!.s.phase === "boom") {
        room.command(host.id, {
          type: "next",
          matchId: matchId2,
          key: room.key(),
        });
      } else if (room.game!.s.phase === "reveal") {
        break;
      }
    }
    assert.equal(room.game!.s.phase, "reveal");
    const winner = room.game!.s.winner;
    assert.ok(winner);
    room.command(host.id, {
      type: "finish",
      matchId: matchId2,
      key: room.key(),
    });
    assert.equal(room.match, null);
    assert.deepEqual(room.lastResult.winners, [winner]);
    assert.equal(store.points(winner), 1);
    for (const id of ids) if (id !== winner) assert.equal(store.points(id), 0);
    // Duplicate finish / lobby command cannot grant another point.
    assert.throws(() =>
      room.command(host.id, { type: "finish", matchId: matchId2, key: "" }),
    );
    assert.equal(store.points(winner), 1);
  } finally {
    store.close();
  }
});
