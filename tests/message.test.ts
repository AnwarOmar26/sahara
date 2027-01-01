import { test } from "node:test";
import assert from "node:assert/strict";
import { makeGame } from "../server/games/index.ts";
import { defaultSettings, type GameId } from "../shared/catalog.ts";
import type { Game } from "../server/games/base.ts";
import { messageBank } from "../server/banks.ts";
import { drawContent, contentKey } from "../server/content.ts";
import {
  MESSAGE_FINAL_MS,
  MESSAGE_READY_MS,
  MESSAGE_REVEAL_MS,
  Message,
  messageKeywordKey,
} from "../server/games/message.ts";
import { Store } from "../server/store.ts";
import { Room } from "../server/room.ts";
import { ViewStream } from "../shared/sync.ts";

const SEQUENCES = (() => {
  const out: string[] = [];
  for (let a = 1; a <= 4; a++)
    for (let b = 1; b <= 4; b++)
      if (b !== a)
        for (let c = 1; c <= 4; c++)
          if (c !== a && c !== b) out.push(`${a}${b}${c}`);
  return out;
})();

const NUMBER_WORDS = [
  "واحد",
  "واحده",
  "اثنين",
  "اثنان",
  "تنين",
  "تنتين",
  "ثلاثه",
  "ثلاث",
  "تلاته",
  "تلات",
  "اربعه",
  "اربع",
];

const CLUE_CANDIDATES = [
  "لمحة بعيدة",
  "إشارة غامضة",
  "علامة واضحة",
  "صدى قديم",
  "ظل خفيف",
  "نسمة باردة",
  "لون داكن",
  "صوت هادئ",
  "حركة بطيئة",
  "رائحة غريبة",
];

function safeClues(keywords: any[], count = 3): string[] {
  const safe = CLUE_CANDIDATES.filter((clue) => {
    const ck = messageKeywordKey(clue);
    if (/[0-9٠-٩]/.test(clue)) return false;
    if (NUMBER_WORDS.some((word) => ck.includes(word))) return false;
    return keywords.every((keyword) => {
      const kk = messageKeywordKey(keyword.word);
      if (ck.includes(kk) || kk.includes(ck)) return false;
      const tokens = keyword.word
        .split(/\s+/)
        .map(messageKeywordKey)
        .filter((token: string) => token.length >= 2);
      return tokens.every((token: string) => !ck.includes(token));
    });
  });
  if (safe.length < count)
    throw new Error("test clue candidates collided with drawn keywords");
  return safe.slice(0, count);
}

function fixture(
  n = 4,
  settings: any = {},
  connected: Record<string, boolean> = {},
  opts: {
    host?: string;
    pick?: <T>(key: string, items: T[]) => T;
    ready?: boolean;
  } = {},
) {
  let now = 100_000;
  let result: any = null;
  let finishCalls = 0;
  const participants = Array.from({ length: n }, (_, i) => "p" + i);
  const hostId = opts.host ?? participants[0];
  const c = {
    participants,
    judge: null,
    host: () => hostId,
    settings: { ...defaultSettings, rounds: 2, seconds: 20, ...settings },
    now: () => now,
    pick: <T>(key: string, items: T[]) => {
      if (opts.pick) return opts.pick(key, items);
      return items[0];
    },
    pickWeighted: <T>(_key: string, groups: { weight: number; items: T[] }[]) =>
      groups.find((g) => g.items.length)?.items[0] as T,
    finish: (winners: string[], scores: any) => {
      finishCalls++;
      result = { winners, scores };
    },
    connected: (id: string) => connected[id] !== false,
    setConnected: (id: string, value: boolean) => {
      connected[id] = value;
    },
  };
  const g = makeGame("message" as GameId, c as any) as Message;
  g.start();
  if (opts.ready !== false && g.s.phase === "msgReady") {
    g.action(hostId, { type: "skipReady" });
  }
  return {
    g,
    c,
    participants,
    connected,
    hostId,
    advance: (ms: number) => {
      now += ms;
      return g.tick();
    },
    now: () => now,
    setNow: (value: number) => {
      now = value;
    },
    result: () => result,
    finishCalls: () => finishCalls,
  };
}

function seqPicker(sequence: number[]) {
  const code = sequence.join("");
  return <T>(key: string, items: T[]) => {
    if (key === "message:sequence") {
      const found = items.find((item) => item === code);
      assert.ok(found !== undefined, "sequence code must be offered");
      return found as T;
    }
    return items[0];
  };
}

function activeGuesser(g: Message) {
  const guesser = g.s.teams[g.s.activeTeam].find(
    (player: string) =>
      player !== g.s.sender && g.c.connected(player),
  );
  assert.ok(guesser, "expected a connected active-team guesser");
  return guesser;
}

function interceptor(g: Message) {
  const player = g.s.teams[1 - g.s.activeTeam].find((id: string) =>
    g.c.connected(id),
  );
  assert.ok(player, "expected a connected opponent");
  return player;
}

function wrongSequence(actual: number[]) {
  return [actual[1], actual[0], actual[2]];
}

function submitClues(
  g: Message,
  sender = g.s.sender!,
  clues?: string[],
) {
  const value =
    clues ?? safeClues(g.s.teamKeywords[g.s.activeTeam], 3);
  g.action(sender, {
    type: "clue",
    transmissionId: g.s.transmissionId,
    clues: value,
  });
}

function sendGuess(
  g: Message,
  player: string,
  sequence: number[],
) {
  g.action(player, {
    type: "guess",
    transmissionId: g.s.transmissionId,
    sequence,
  });
}

function sendIntercept(
  g: Message,
  player: string,
  sequence: number[],
) {
  g.action(player, {
    type: "intercept",
    transmissionId: g.s.transmissionId,
    sequence,
  });
}

function skipReveal(g: Message, hostId = "p0") {
  assert.equal(g.s.phase, "msgReveal");
  g.action(hostId, { type: "next" });
}

function finishMatch(g: Message, hostId = "p0") {
  assert.equal(g.s.phase, "msgFinished");
  g.action(hostId, { type: "finish" });
}

function playTransmission(
  g: Message,
  hostId: string,
  opts: {
    activeCorrect: boolean;
    interceptCorrect?: boolean;
    submitIntercept?: boolean;
    clues?: string[];
    skip?: boolean;
  },
) {
  submitClues(g, g.s.sender!, opts.clues);
  const actual = [...g.s.sequence];
  const guesser = activeGuesser(g);
  const activeGuess = opts.activeCorrect ? actual : wrongSequence(actual);
  sendGuess(g, guesser, activeGuess);
  if (g.s.protectedTransmission) {
    assert.equal(g.s.phase, "msgReveal");
  } else if (opts.submitIntercept !== false) {
    const opponent = interceptor(g);
    const interceptGuess = opts.interceptCorrect
      ? actual
      : wrongSequence(actual);
    sendIntercept(g, opponent, interceptGuess);
  }
  assert.equal(g.s.phase, "msgReveal");
  if (opts.skip !== false) skipReveal(g, hostId);
}

function playCompleteTeam1WinMatch(
  g: Message,
  hostId: string,
) {
  // Round 1 is protected for both teams: team0 fails, team1 succeeds.
  playTransmission(g, hostId, { activeCorrect: false });
  playTransmission(g, hostId, { activeCorrect: true });
  // Round 2 starts with team1. Team1 succeeds, then team0 fails again.
  playTransmission(g, hostId, {
    activeCorrect: true,
    interceptCorrect: false,
  });
  playTransmission(g, hostId, {
    activeCorrect: false,
    interceptCorrect: false,
  });
}

// ---------------------------------------------------------------------------
// Content
// ---------------------------------------------------------------------------

test("message keyword bank stays reviewed, unique under obvious-variant normalization, and clean", () => {
  assert.equal(messageBank.length, 916);
  assert.equal(new Set(messageBank.map((item) => item.id)).size, 916);
  const keys = new Set<string>();
  for (const item of messageBank) {
    assert.match(item.word, /^[\u0600-\u06FF\s]+$/);
    assert.ok(item.word.length >= 2 && item.word.length <= 20);
    assert.equal(/\s{2,}/.test(item.word), false);
    const key = messageKeywordKey(item.word);
    assert.ok(key.length >= 2, `empty normalized key for ${item.word}`);
    assert.equal(keys.has(key), false, `duplicate normalized keyword: ${item.word}`);
    keys.add(key);
  }
  // Obvious odd/ambiguous entries were replaced with familiar words.
  assert.equal(messageBank.some((item) => item.word === "إخطبوطية"), false);
  assert.equal(messageBank.some((item) => item.word === "سوس"), false);
  assert.ok(messageBank.some((item) => item.word === "فأر"));
  assert.ok(messageBank.some((item) => item.word === "تونة"));
});

test("message content selection draws eight distinct keywords per match and renews after exhaustion", () => {
  const seen: string[] = [];
  let cursor = 0;
  const random = () => {
    cursor = (Math.imul(cursor || 1, 1103515245) + 12345) >>> 0;
    return cursor / 0x100000000;
  };
  const seenWords = new Set<string>();
  const drawnWords: string[] = [];
  let drawIndex = 0;
  for (let match = 0; match < 116; match++) {
    const pickedInMatch: string[] = [];
    const context: any = {
      participants: ["p0", "p1", "p2", "p3"],
      judge: null,
      host: () => "p0",
      settings: { ...defaultSettings, rounds: 2, seconds: 20 },
      now: () => 100_000 + match * 1000,
      pick: (key: string, items: any[]) => {
        if (key === "message:sequence") return items[0];
        const { selected, history } = drawContent(
          items,
          seen,
          (size) => Math.floor(random() * size),
        );
        seen.length = 0;
        seen.push(...history);
        return selected;
      },
      pickWeighted: (_key: string, groups: any[]) =>
        groups.find((group) => group.items.length)?.items[0],
      finish: () => {},
      connected: () => true,
    };
    const game = makeGame("message" as GameId, context) as Message;
    game.start();
    const words = [
      ...game.s.teamKeywords[0],
      ...game.s.teamKeywords[1],
    ].map((item: any) => item.word);
    assert.equal(words.length, 8);
    assert.equal(new Set(words.map(messageKeywordKey)).size, 8);
    for (const word of words) {
      const key = contentKey(word);
      if (seenWords.has(key)) {
        // Repeats are only expected after the 916-word bank is exhausted.
        assert.ok(drawIndex >= 916, "keyword repeated before bank exhaustion");
      }
      seenWords.add(key);
      drawnWords.push(word);
      pickedInMatch.push(word);
      drawIndex++;
    }
    assert.equal(new Set(pickedInMatch).size, 8);
  }
  assert.equal(drawIndex, 928);
  assert.equal(new Set(drawnWords).size, 916);
});

// ---------------------------------------------------------------------------
// Core setup, privacy and clues
// ---------------------------------------------------------------------------

test("message supports 4–20 players with balanced teams including odd counts and four fixed private numbered keywords", () => {
  for (const count of [4, 5, 6, 20]) {
    const f = fixture(count, { rounds: 3 });
    const { g } = f;
    assert.equal(g.s.teams[0].length + g.s.teams[1].length, count);
    assert.ok(Math.abs(g.s.teams[0].length - g.s.teams[1].length) <= 1);
    for (const team of [0, 1]) {
      const keywords = g.s.teamKeywords[team];
      assert.equal(keywords.length, 4);
      assert.deepEqual(
        keywords.map((item: any) => item.number),
        [1, 2, 3, 4],
      );
      assert.equal(
        new Set(keywords.map((item: any) => messageKeywordKey(item.word))).size,
        4,
      );
    }
    const all = [
      ...g.s.teamKeywords[0],
      ...g.s.teamKeywords[1],
    ].map((item: any) => messageKeywordKey(item.word));
    assert.equal(new Set(all).size, 8);
    const fixedKeywords = JSON.stringify(g.s.teamKeywords);
    const sender = g.s.sender;
    const senderView = g.view(sender);
    assert.deepEqual(senderView.myTeamKeywords, g.s.teamKeywords[g.s.activeTeam]);
    assert.equal(senderView.role, "sender");
    assert.deepEqual(senderView.sequence, g.s.sequence);
    for (const player of f.participants) {
      const view = g.view(player);
      const team = g.s.teams[0].includes(player) ? 0 : 1;
      assert.deepEqual(view.myTeamKeywords, g.s.teamKeywords[team]);
      assert.equal("teamKeywords" in view, false);
      if (player !== sender) {
        assert.equal("sequence" in view, false);
        const otherTeamKeywords = g.s.teamKeywords[1 - team].map(
          (item: any) => item.word,
        );
        for (const word of otherTeamKeywords)
          assert.equal(JSON.stringify(view).includes(word), false);
      }
    }
    const display = g.view(null);
    assert.equal("myTeamKeywords" in display, false);
    assert.equal("sequence" in display, false);
    assert.equal("teamKeywords" in display, false);
    // Keywords stay identical through transmissions and reveal.
    playTransmission(g, f.hostId, { activeCorrect: true });
    assert.equal(JSON.stringify(g.s.teamKeywords), fixedKeywords);
    assert.equal(g.s.phase, "msgClue");
    assert.equal(g.s.round, 1);
    assert.equal(g.s.slot, 1);
  }
  assert.throws(() => fixture(3));
  assert.throws(() => fixture(21));
  assert.throws(() => fixture(4, { rounds: 0 }));
  assert.throws(() => fixture(4, { rounds: 21 }));
  assert.throws(() => fixture(4, { rounds: 2.5 }));
  assert.throws(() => fixture(4, { seconds: 9 }));
  assert.throws(() => fixture(4, { seconds: 121 }));
  assert.equal(fixture(4, { rounds: 1, seconds: 10 }).g.s.rounds, 1);
  assert.equal(fixture(4, { rounds: 3, seconds: 120 }).g.s.rounds, 3);
});

test("message readiness starts before the live clue timer, supports skip and bounded timeout", () => {
  const f = fixture(4, { rounds: 2, seconds: 20 }, {}, {
    ready: false,
    pick: seqPicker([2, 4, 1]),
  });
  const { g } = f;
  assert.equal(g.s.phase, "msgReady");
  assert.equal(g.s.deadline, f.now() + MESSAGE_READY_MS);
  assert.equal(g.s.transmissionId, null);
  assert.equal(g.s.transmissionSeq, 0);
  assert.equal(g.s.sender, null);
  assert.equal(g.s.sequence, null);
  for (const viewer of [...f.participants, null]) {
    const view: any = g.view(viewer);
    assert.equal(view.phase, "msgReady");
    assert.equal(view.deadline, f.now() + MESSAGE_READY_MS);
    assert.equal(view.readyTotal, 4);
    assert.equal(view.readyCount, 0);
    assert.equal("sequence" in view, false);
    assert.equal("canClue" in view, false);
  }
  const sender0 = g.view(f.hostId) as any;
  assert.equal(sender0.canReady, true);
  assert.equal(sender0.canSkipReady, true);
  assert.equal((g.view(f.participants[1]) as any).canSkipReady, false);
  assert.equal((g.view(null) as any).canReady, false);
  assert.equal((g.view(null) as any).canSkipReady, false);
  // Only the host may skip readiness; players cannot mark someone else ready.
  assert.throws(() => g.action(f.participants[1], { type: "skipReady" }));
  assert.throws(() =>
    g.action("observer", { type: "skipReady" }),
  );
  // Every participant ready starts the first clue phase immediately.
  for (const p of f.participants.slice(0, -1)) {
    g.action(p, { type: "ready" });
    assert.equal(g.s.phase, "msgReady");
  }
  assert.throws(() => g.action(f.participants[0], { type: "ready" }));
  g.action(f.participants[f.participants.length - 1], { type: "ready" });
  assert.equal(g.s.phase, "msgClue");
  assert.equal(g.s.transmissionSeq, 1);
  assert.equal(g.s.transmissionId, "t1");
  assert.ok(g.s.sender);
  assert.equal(g.s.deadline, f.now() + 20_000);
  assert.throws(() => g.action(f.participants[0], { type: "ready" }));

  // Host skip starts instantly, including with a nonparticipant host.
  const skipped = fixture(4, { rounds: 2, seconds: 20 }, {}, {
    host: "observer",
    ready: false,
    pick: seqPicker([2, 4, 1]),
  });
  assert.equal(skipped.g.s.phase, "msgReady");
  skipped.g.action("observer", { type: "skipReady" });
  assert.equal(skipped.g.s.phase, "msgClue");
  assert.equal(skipped.g.s.deadline, skipped.now() + 20_000);

  // Readiness is bounded by its own deadline and auto-starts the match.
  const timed = fixture(4, { rounds: 2, seconds: 20 }, {}, {
    ready: false,
    pick: seqPicker([1, 2, 3]),
  });
  assert.equal(timed.advance(MESSAGE_READY_MS - 1), false);
  assert.equal(timed.g.s.phase, "msgReady");
  assert.equal(timed.advance(1), true);
  assert.equal(timed.g.s.phase, "msgClue");
  assert.equal(timed.g.s.deadline, timed.now() + 20_000);
  assert.equal(timed.g.s.transmissionSeq, 1);
  assert.throws(() => timed.g.action("p0", { type: "ready" }));
  assert.equal(timed.g.s.phase, "msgClue");

  // A disconnected participant cannot hold readiness open past the bound.
  const connected: Record<string, boolean> = { p3: false };
  const partial = fixture(4, { rounds: 2, seconds: 20 }, connected, {
    ready: false,
    pick: seqPicker([1, 2, 3]),
  });
  for (const p of ["p0", "p1", "p2"]) partial.g.action(p, { type: "ready" });
  assert.equal(partial.g.s.phase, "msgReady");
  assert.equal(partial.advance(MESSAGE_READY_MS), true);
  assert.equal(partial.g.s.phase, "msgClue");
});

test("message host participation and display views grant no extra private or secret information", () => {
  const f = fixture(4, { rounds: 2 }, {}, { host: "observer" });
  const { g } = f;
  assert.equal(f.participants.includes("observer"), false);
  const operatorView = g.view("observer");
  assert.equal(operatorView.role, "spectator");
  assert.equal("myTeamKeywords" in operatorView, false);
  assert.equal("sequence" in operatorView, false);
  for (const team of [0, 1]) {
    for (const item of g.s.teamKeywords[team])
      assert.equal(JSON.stringify(operatorView).includes(item.word), false);
  }
  // Host as a participant sees exactly their own team's board and sender role.
  const participantHost = fixture(4, { rounds: 2 });
  const hostView = participantHost.g.view(participantHost.hostId);
  assert.equal(hostView.role, "sender");
  assert.deepEqual(
    hostView.myTeamKeywords,
    participantHost.g.s.teamKeywords[0],
  );
  assert.equal("teamKeywords" in hostView, false);
  // Host cannot skip clue or guess phases, only reveal/finalize.
  assert.throws(() =>
    participantHost.g.action(participantHost.hostId, { type: "next" }),
  );
  submitClues(participantHost.g);
  assert.throws(() =>
    participantHost.g.action(participantHost.hostId, { type: "next" }),
  );
});

test("message clue validation rejects secret words, variants, numbers and malformed input", () => {
  const f = fixture(4);
  const { g } = f;
  const sender = g.s.sender!;
  const keywords = g.s.teamKeywords[0];
  const valid = safeClues(keywords, 3);
  const firstKeyword = keywords[0].word;
  const digitVariant = keywords.find((item: any) => item.word.includes("ة"));
  const hamzaVariant = keywords.find((item: any) => /[أإآ]/.test(item.word));
  const invalidPayloads: any[] = [
    undefined,
    "not-array",
    [valid[0], valid[1]],
    [valid[0], valid[1], valid[2], valid[0]],
    [valid[0], valid[1], 42],
    [valid[0], valid[1], " "],
    [valid[0], valid[1], "أ"],
    [valid[0], valid[1], "ب".repeat(61)],
    [valid[0], valid[1], "!!!"],
    [valid[0], valid[1], firstKeyword],
    [valid[0], valid[1], `شي ${firstKeyword}`],
    [valid[0], valid[1], `${firstKeyword.slice(0, 2)}`],
    [valid[0], valid[1], `${firstKeyword}${firstKeyword[0]}`],
    [valid[0], valid[1], "تلميح 1"],
    [valid[0], valid[1], "تلميح ٢"],
    [valid[0], valid[1], "شي واحد"],
    [valid[0], valid[1], "شي اثنين"],
    [valid[0], valid[1], "شي ثلاثة"],
    [valid[0], valid[1], "شي أربعة"],
  ];
  if (digitVariant) {
    const replaced = digitVariant.word.replace("ة", "ه");
    invalidPayloads.push([valid[0], valid[1], replaced]);
  }
  if (hamzaVariant) {
    const replaced = hamzaVariant.word.replace(/[أإآ]/, "ا");
    invalidPayloads.push([valid[0], valid[1], replaced]);
  }
  // Repeated-letter elongation variant of the first keyword.
  invalidPayloads.push([
    valid[0],
    valid[1],
    firstKeyword[0] + firstKeyword[1].repeat(2) + firstKeyword.slice(2),
  ]);
  const interaction = g.s.interaction;
  for (const clues of invalidPayloads) {
    assert.throws(
      () =>
        g.action(sender, {
          type: "clue",
          transmissionId: g.s.transmissionId,
          clues,
        }),
      `expected rejection for ${JSON.stringify(clues)}`,
    );
    assert.equal(g.s.phase, "msgClue");
    assert.equal(g.s.clues, null);
    assert.equal(g.s.interaction, interaction);
  }
  // Non-sender / unauthorized / stale actions are rejected.
  assert.throws(() =>
    g.action(activeGuesser(g), {
      type: "clue",
      transmissionId: g.s.transmissionId,
      clues: valid,
    }),
  );
  assert.throws(() =>
    g.action(sender, {
      type: "clue",
      transmissionId: "stale-transmission",
      clues: valid,
    }),
  );
  submitClues(g, sender, valid);
  assert.equal(g.s.phase, "msgGuess");
  assert.deepEqual(g.s.clues, valid);
  assert.equal(g.s.deadline, f.now() + 20_000);
  for (const viewer of [sender, activeGuesser(g), interceptor(g), null]) {
    const view: any = g.view(viewer);
    assert.deepEqual(view.clues, valid);
  }
  // Opponents and display still never receive the active team keywords.
  for (const viewer of [interceptor(g), null]) {
    const serialized = JSON.stringify(g.view(viewer));
    for (const keyword of keywords)
      assert.equal(serialized.includes(keyword.word), false);
  }
  assert.equal("sequence" in g.view(activeGuesser(g)), false);
  assert.equal("sequence" in g.view(interceptor(g)), false);
  assert.equal("sequence" in g.view(null), false);
  assert.deepEqual(g.view(sender).sequence, g.s.sequence);
});

// ---------------------------------------------------------------------------
// Fair sender rotation and transmission protection
// ---------------------------------------------------------------------------

test("message sender rotation is fair across connected teammates and replaces disconnected senders", () => {
  const f = fixture(6, { rounds: 3 }, {}, {
    pick: seqPicker([1, 2, 3]),
  });
  const { g } = f;
  const senders: Record<number, string[]> = { 0: [], 1: [] };
  for (let transmission = 0; transmission < 6; transmission++) {
    assert.equal(g.s.phase, "msgClue");
    senders[g.s.activeTeam].push(g.s.sender!);
    playTransmission(g, f.hostId, { activeCorrect: true });
  }
  // Each team has 3 members and 3 transmissions: each teammate sends once.
  assert.deepEqual(senders[0], ["p0", "p2", "p4"]);
  assert.deepEqual(senders[1], ["p1", "p3", "p5"]);
  assert.equal(g.s.phase, "msgFinished");

  // Disconnected teammate is skipped; reconnecting gives them priority.
  const connected: Record<string, boolean> = {};
  const f2 = fixture(6, { rounds: 3 }, connected, {
    pick: seqPicker([1, 2, 3]),
  });
  assert.equal(f2.g.s.sender, "p0");
  f2.c.setConnected("p2", false);
  playTransmission(f2.g, f2.hostId, { activeCorrect: true });
  playTransmission(f2.g, f2.hostId, { activeCorrect: true });
  // Round 2: team1 first then team0, team0 skips p2 and picks p4.
  assert.equal(f2.g.s.sender, "p3");
  playTransmission(f2.g, f2.hostId, { activeCorrect: true });
  assert.equal(f2.g.s.sender, "p4");
  playTransmission(f2.g, f2.hostId, { activeCorrect: true, skip: false });
  f2.c.setConnected("p2", true);
  skipReveal(f2.g, f2.hostId);
  // Round 3 starts with team0; p2 has never sent and gets priority.
  assert.equal(f2.g.s.sender, "p2");

  // Sender disconnect during clue phase is replaced by the next connected teammate.
  const f3 = fixture(6, { rounds: 2 }, {}, {
    pick: seqPicker([2, 4, 1]),
  });
  const { g: g3 } = f3;
  const originalSender = g3.s.sender!;
  const sequence = [...g3.s.sequence];
  const transmissionId = g3.s.transmissionId;
  f3.c.setConnected(originalSender, false);
  assert.equal(g3.tick(), true);
  assert.equal(g3.s.sender, "p2");
  assert.equal(g3.s.transmissionId, transmissionId);
  assert.deepEqual(g3.s.sequence, sequence);
  assert.equal("sequence" in g3.view(originalSender), false);
  assert.deepEqual(g3.view("p2").sequence, sequence);
  assert.equal(g3.view("p2").canClue, true);
  submitClues(g3, "p2");
  assert.equal(g3.s.phase, "msgGuess");
});

test("message absent senders reconnect cleanly or time out as failed without deadlock", () => {
  const connected: Record<string, boolean> = {
    p0: false,
    p2: false,
    p4: false,
  };
  const f = fixture(5, { rounds: 2, seconds: 30 }, connected, {
    pick: seqPicker([1, 2, 3]),
  });
  const { g } = f;
  assert.equal(g.s.activeTeam, 0);
  assert.equal(g.s.sender, null);
  for (const viewer of f.participants.concat([null as any]))
    assert.equal("sequence" in g.view(viewer), false);
  f.c.setConnected("p2", true);
  assert.equal(g.tick(), true);
  assert.equal(g.s.sender, "p2");
  assert.deepEqual(g.view("p2").sequence, g.s.sequence);
  submitClues(g, "p2");
  assert.equal(g.s.phase, "msgGuess");
  // All active non-sender teammates are disconnected; active guess times out.
  f.c.setConnected("p4", false);
  f.c.setConnected("p2", false);
  assert.equal(f.advance(29_999), false);
  assert.equal(g.s.phase, "msgGuess");
  assert.equal(f.advance(1), true);
  assert.equal(g.s.phase, "msgReveal");
  assert.equal(g.s.reveal.activeGuess, null);
  assert.equal(g.s.reveal.interceptGuess, null);
  assert.equal(g.s.reveal.failedTransmission, true);
  assert.deepEqual(g.s.failedTransmissions, [1, 0]);
  assert.equal(g.s.history.length, 1);
});

test("first transmission from each team is protected against interception and reveals history", () => {
  const f = fixture(4, { rounds: 2 }, {}, {
    pick: seqPicker([2, 4, 1]),
  });
  const { g } = f;
  // Team 0 first transmission.
  assert.equal(g.s.activeTeam, 0);
  assert.equal(g.s.sender, "p0");
  assert.equal(g.s.protectedTransmission, true);
  assert.equal(g.view(interceptor(g)).protectedTransmission, true);
  submitClues(g);
  assert.equal(g.s.phase, "msgGuess");
  // Opponent interception is disabled/rejected on protected transmission.
  assert.equal(g.view(interceptor(g)).canIntercept, false);
  assert.throws(() =>
    sendIntercept(g, interceptor(g), [2, 4, 1]),
  );
  assert.equal(g.s.interceptGuess, null);
  assert.equal(g.s.phase, "msgGuess");
  const actual = [...g.s.sequence];
  assert.deepEqual(actual, [2, 4, 1]);
  // Active team can still guess; protected transmission resolves immediately.
  sendGuess(g, activeGuesser(g), wrongSequence(actual));
  assert.equal(g.s.phase, "msgReveal");
  const reveal = g.view("p1");
  assert.deepEqual(reveal.reveal.actualSequence, actual);
  assert.equal(reveal.reveal.protected, true);
  assert.deepEqual(reveal.reveal.activeGuess, wrongSequence(actual));
  assert.equal(reveal.reveal.interceptGuess, null);
  assert.equal(reveal.reveal.activeSuccess, false);
  assert.equal(reveal.reveal.intercepted, false);
  assert.equal(reveal.reveal.failedTransmission, true);
  assert.equal(reveal.reveal.clues.length, 3);
  assert.deepEqual(g.s.failedTransmissions, [1, 0]);
  assert.deepEqual(g.s.interceptions, [0, 0]);
  assert.equal(g.s.history.length, 1);
  assert.deepEqual(reveal.history[0], reveal.reveal);
  assert.equal(g.view(null).reveal.protected, true);
  skipReveal(g, f.hostId);
  // Team 1 first transmission is protected too.
  assert.equal(g.s.activeTeam, 1);
  assert.equal(g.s.sender, "p1");
  assert.equal(g.s.protectedTransmission, true);
  submitClues(g);
  assert.throws(() => sendIntercept(g, interceptor(g), actual));
  sendGuess(g, activeGuesser(g), [...g.s.sequence]);
  assert.equal(g.s.phase, "msgReveal");
  assert.equal(g.view("p0").reveal.activeSuccess, true);
  assert.equal(g.s.interceptions[0], 0);
  assert.deepEqual(g.s.successfulTransmissions, [0, 1]);
  skipReveal(g, f.hostId);
  // Round 2 starts with team 1; its second transmission is not protected.
  assert.equal(g.s.round, 2);
  assert.equal(g.s.slot, 0);
  assert.equal(g.s.activeTeam, 1);
  assert.equal(g.s.protectedTransmission, false);
  submitClues(g);
  assert.equal(g.view(interceptor(g)).canIntercept, true);
});

// ---------------------------------------------------------------------------
// Guesses, interception, victory and tie rules
// ---------------------------------------------------------------------------

test("message guesses stay private until both submissions resolve, with invalid and duplicate actions rejected", () => {
  const f = fixture(6, { rounds: 2 }, {}, {
    pick: seqPicker([1, 2, 3]),
  });
  const { g } = f;
  // Round 1 protected correct for both teams.
  playTransmission(g, f.hostId, { activeCorrect: true });
  playTransmission(g, f.hostId, { activeCorrect: true });
  // Round 2 starts with team 1; this is its second (unprotected) transmission.
  assert.equal(g.s.activeTeam, 1);
  assert.equal(g.s.protectedTransmission, false);
  const sender = g.s.sender!;
  const active = activeGuesser(g);
  const opponent = interceptor(g);
  submitClues(g);
  assert.equal(g.s.phase, "msgGuess");
  assert.equal(g.view(sender).canGuess, false);
  assert.equal(g.view(active).canGuess, true);
  assert.equal(g.view(opponent).canIntercept, true);
  assert.equal(g.view(active).canIntercept, false);
  assert.equal(g.view(sender).canIntercept, false);
  assert.equal(g.view(null).canGuess, false);
  assert.equal(g.view(null).canIntercept, false);
  const interaction = g.s.interaction;
  for (const bad of [
    null,
    [1, 2],
    [1, 2, 3, 4],
    [1, 1, 2],
    [1, 2, 5],
    [0, 2, 3],
    [1, 2, "3"],
    [1, 2, 2.5],
  ]) {
    assert.throws(() => sendGuess(g, active, bad as any));
    assert.throws(() => sendIntercept(g, opponent, bad as any));
    assert.equal(g.s.phase, "msgGuess");
    assert.equal(g.s.interaction, interaction);
    assert.equal(g.s.activeGuess, null);
    assert.equal(g.s.interceptGuess, null);
  }
  assert.throws(() => sendGuess(g, sender, [1, 2, 3]));
  assert.throws(() => sendGuess(g, opponent, [1, 2, 3]));
  assert.throws(() => sendIntercept(g, sender, [1, 2, 3]));
  assert.throws(() => sendIntercept(g, active, [1, 2, 3]));
  assert.throws(() =>
    g.action(active, {
      type: "guess",
      transmissionId: "stale",
      sequence: [1, 2, 3],
    }),
  );
  // Active team submits its agreed sequence first: phase remains private/open.
  const actual = [...g.s.sequence];
  sendGuess(g, active, actual);
  assert.equal(g.s.phase, "msgGuess");
  assert.equal(g.s.activeGuessBy, active);
  assert.equal(g.s.interceptGuess, null);
  for (const viewer of [sender, active, opponent, interceptor(g), null]) {
    const view: any = g.view(viewer);
    assert.equal(view.activeGuessSubmitted, true);
    assert.equal(view.interceptGuessSubmitted, false);
    assert.equal("activeGuess" in view, false);
    assert.equal("interceptGuess" in view, false);
    assert.equal("guesses" in view, false);
    if (viewer !== sender) {
      assert.equal("sequence" in view, false);
      assert.equal("actualSequence" in view, false);
      assert.equal("reveal" in view, false);
    }
  }
  assert.equal(g.view(active).youSubmitted, true);
  assert.equal(g.view(opponent).youSubmitted, false);
  // Duplicate/other active team guesses are rejected, including active teammate.
  const otherActive = g.s.teams[1].find(
    (player: string) => player !== sender && player !== active,
  );
  assert.ok(otherActive);
  assert.throws(() => sendGuess(g, active, actual));
  assert.throws(() => sendGuess(g, otherActive, actual));
  // Opponent submits independently: reveal exposes both guesses and actual sequence.
  const intercept = wrongSequence(actual);
  sendIntercept(g, opponent, intercept);
  assert.equal(g.s.phase, "msgReveal");
  const reveal = g.view("p0");
  assert.deepEqual(reveal.reveal.actualSequence, actual);
  assert.deepEqual(reveal.reveal.activeGuess, actual);
  assert.deepEqual(reveal.reveal.interceptGuess, intercept);
  assert.equal(reveal.reveal.activeSuccess, true);
  assert.equal(reveal.reveal.intercepted, false);
  assert.equal(reveal.reveal.failedTransmission, false);
  assert.deepEqual(g.s.successfulTransmissions, [1, 2]);
  assert.deepEqual(g.s.failedTransmissions, [0, 0]);
  assert.deepEqual(g.s.interceptions, [0, 0]);
  assert.equal(g.s.history.length, 3);
  assert.throws(() => sendGuess(g, active, actual));
  assert.throws(() => sendIntercept(g, opponent, actual));

  // Reverse simultaneous order: interception first, active guess second.
  const reverse = fixture(4, { rounds: 2 }, {}, {
    pick: seqPicker([3, 1, 4]),
  });
  const { g: gr } = reverse;
  playTransmission(gr, reverse.hostId, { activeCorrect: true });
  playTransmission(gr, reverse.hostId, { activeCorrect: true });
  assert.equal(gr.s.activeTeam, 1);
  assert.equal(gr.s.protectedTransmission, false);
  submitClues(gr);
  const opponentR = interceptor(gr);
  const activeR = activeGuesser(gr);
  const actualR = [...gr.s.sequence];
  sendIntercept(gr, opponentR, actualR);
  assert.equal(gr.s.phase, "msgGuess");
  assert.equal(gr.s.interceptGuessBy, opponentR);
  assert.equal("interceptGuess" in gr.view(activeR), false);
  sendGuess(gr, activeR, wrongSequence(actualR));
  assert.equal(gr.s.phase, "msgReveal");
  assert.equal(gr.s.reveal.intercepted, true);
  assert.equal(gr.s.reveal.activeSuccess, false);
  assert.deepEqual(gr.s.interceptions, [1, 0]);
  assert.deepEqual(gr.s.failedTransmissions, [0, 1]);
  assert.deepEqual(gr.s.reveal.interceptGuess, actualR);
  assert.deepEqual(gr.s.reveal.activeGuess, wrongSequence(actualR));
});

test("successful interception increments the opponent counter and both active failure rules resolve only after a paired round", () => {
  const f = fixture(4, { rounds: 3 }, {}, {
    pick: seqPicker([1, 2, 3]),
  });
  const { g } = f;
  // Round 1 protected: team0 fails, team1 fails.
  playTransmission(g, f.hostId, { activeCorrect: false });
  playTransmission(g, f.hostId, { activeCorrect: false });
  assert.deepEqual(g.s.failedTransmissions, [1, 1]);
  assert.equal(g.s.phase, "msgClue");
  assert.equal(g.s.round, 2);
  // Round 2 starts with team1. It fails again (second failure -> would qualify team0),
  // but the paired round is not complete until team0 also transmits.
  assert.equal(g.s.activeTeam, 1);
  submitClues(g);
  const actual = [...g.s.sequence];
  sendGuess(g, activeGuesser(g), wrongSequence(actual));
  sendIntercept(g, interceptor(g), wrongSequence(actual));
  assert.equal(g.s.phase, "msgReveal");
  assert.deepEqual(g.s.failedTransmissions, [1, 2]);
  // Mid-round outcome is not computed: the paired round is not complete.
  assert.equal(g.s.matchOutcome, null);
  skipReveal(g, f.hostId);
  assert.equal(g.s.phase, "msgClue");
  assert.equal(g.s.round, 2);
  assert.equal(g.s.slot, 1);
  assert.equal(g.s.activeTeam, 0);
  // Team0 succeeds in its equal paired-round transmission; round completes.
  submitClues(g);
  sendGuess(g, activeGuesser(g), [...g.s.sequence]);
  sendIntercept(g, interceptor(g), wrongSequence(g.s.sequence));
  assert.equal(g.s.phase, "msgReveal");
  assert.deepEqual(g.s.failedTransmissions, [1, 2]);
  skipReveal(g, f.hostId);
  assert.equal(g.s.phase, "msgFinished");
  assert.deepEqual(g.s.winnerTeams, [0]);
  assert.deepEqual(g.s.winners, ["p0", "p2"]);
  assert.deepEqual(g.s.scores, { p0: 1, p1: 0, p2: 1, p3: 0 });
  const finalView = g.view("p1");
  assert.deepEqual(finalView.teamKeywords, g.s.teamKeywords);
  assert.equal(finalView.outcomeReason, "threshold");
  assert.throws(() => finishMatch(g, "p1"));
  finishMatch(g, f.hostId);
  assert.deepEqual(f.result().winners, ["p0", "p2"]);
  assert.equal(f.finishCalls(), 1);

  // Two successful interceptions win for the intercepting team, after a complete round.
  const f2 = fixture(4, { rounds: 4 }, {}, {
    pick: seqPicker([2, 4, 1]),
  });
  const { g: g2 } = f2;
  // Round 1 protected: both teams succeed.
  playTransmission(g2, f2.hostId, { activeCorrect: true });
  playTransmission(g2, f2.hostId, { activeCorrect: true });
  // Round 2: team1 first, then team0; both intercept correctly, both active succeed.
  playTransmission(g2, f2.hostId, {
    activeCorrect: true,
    interceptCorrect: true,
  });
  playTransmission(g2, f2.hostId, {
    activeCorrect: true,
    interceptCorrect: true,
  });
  assert.deepEqual(g2.s.interceptions, [1, 1]);
  assert.deepEqual(g2.s.successfulTransmissions, [2, 2]);
  // Round 3 starts team0; team1 intercepts correctly (second interception).
  assert.equal(g2.s.activeTeam, 0);
  submitClues(g2);
  sendGuess(g2, activeGuesser(g2), [...g2.s.sequence]);
  sendIntercept(g2, interceptor(g2), [...g2.s.sequence]);
  assert.equal(g2.s.phase, "msgReveal");
  assert.deepEqual(g2.s.interceptions, [1, 2]);
  // Mid-round victory is not resolved until team1 also transmits.
  assert.equal(g2.s.matchOutcome, null);
  skipReveal(g2, f2.hostId);
  assert.equal(g2.s.phase, "msgClue");
  assert.equal(g2.s.round, 3);
  assert.equal(g2.s.slot, 1);
  assert.equal(g2.s.activeTeam, 1);
  submitClues(g2);
  sendGuess(g2, activeGuesser(g2), [...g2.s.sequence]);
  sendIntercept(g2, interceptor(g2), wrongSequence(g2.s.sequence));
  skipReveal(g2, f2.hostId);
  assert.equal(g2.s.phase, "msgFinished");
  assert.deepEqual(g2.s.winnerTeams, [1]);
  assert.deepEqual(g2.s.winners, ["p1", "p3"]);
  assert.equal(g2.view("p1").outcomeReason, "threshold");
  finishMatch(g2, f2.hostId);
  assert.deepEqual(f2.result().winners, ["p1", "p3"]);
  assert.equal(f2.finishCalls(), 1);
});

test("max rounds and simultaneous thresholds use deterministic fair ranking and shared wins, never host selection", () => {
  // One paired round, both protected guesses correct -> exact shared tie.
  const shared = fixture(4, { rounds: 1 }, {}, {
    pick: seqPicker([1, 2, 3]),
  });
  playTransmission(shared.g, shared.hostId, { activeCorrect: true });
  playTransmission(shared.g, shared.hostId, { activeCorrect: true });
  assert.equal(shared.g.s.phase, "msgFinished");
  assert.deepEqual(shared.g.s.winnerTeams, [0, 1]);
  assert.equal(shared.g.view(null).outcomeReason, "shared_max_rounds_tie");
  assert.deepEqual(shared.g.s.winners, shared.participants);
  assert.deepEqual(shared.g.s.scores, { p0: 1, p1: 1, p2: 1, p3: 1 });
  finishMatch(shared.g, shared.hostId);
  assert.equal(shared.finishCalls(), 1);
  assert.deepEqual(shared.result().winners, shared.participants);

  // One paired round, team0 succeeds and team1 fails -> deterministic ranking.
  const ranked = fixture(4, { rounds: 1 }, {}, {
    pick: seqPicker([1, 2, 3]),
  });
  playTransmission(ranked.g, ranked.hostId, { activeCorrect: true });
  playTransmission(ranked.g, ranked.hostId, { activeCorrect: false });
  assert.equal(ranked.g.s.phase, "msgFinished");
  assert.deepEqual(ranked.g.s.winnerTeams, [0]);
  assert.equal(ranked.g.view("p0").outcomeReason, "max_rounds_tiebreak");
  assert.deepEqual(ranked.g.s.winners, ["p0", "p2"]);
  finishMatch(ranked.g, ranked.hostId);
  assert.deepEqual(ranked.result().winners, ["p0", "p2"]);

  // Both teams qualify simultaneously via two interceptions each -> exact shared threshold win.
  const thresholdTie = fixture(4, { rounds: 3 }, {}, {
    pick: seqPicker([1, 2, 3]),
  });
  const { g } = thresholdTie;
  playTransmission(g, thresholdTie.hostId, { activeCorrect: true });
  playTransmission(g, thresholdTie.hostId, { activeCorrect: true });
  playTransmission(g, thresholdTie.hostId, {
    activeCorrect: true,
    interceptCorrect: true,
  });
  playTransmission(g, thresholdTie.hostId, {
    activeCorrect: true,
    interceptCorrect: true,
  });
  assert.deepEqual(g.s.interceptions, [1, 1]);
  playTransmission(g, thresholdTie.hostId, {
    activeCorrect: true,
    interceptCorrect: true,
  });
  assert.deepEqual(g.s.interceptions, [1, 2]);
  // Still in the complete paired round; team1 must also transmit.
  assert.equal(g.s.phase, "msgClue");
  assert.equal(g.s.round, 3);
  assert.equal(g.s.slot, 1);
  assert.equal(g.s.activeTeam, 1);
  playTransmission(g, thresholdTie.hostId, {
    activeCorrect: true,
    interceptCorrect: true,
  });
  assert.deepEqual(g.s.interceptions, [2, 2]);
  assert.deepEqual(g.s.failedTransmissions, [0, 0]);
  assert.equal(g.s.phase, "msgFinished");
  assert.deepEqual(g.s.winnerTeams, [0, 1]);
  assert.equal(g.view("p0").outcomeReason, "shared_threshold");
  assert.deepEqual(g.s.winners, thresholdTie.participants);
  finishMatch(g, thresholdTie.hostId);
  assert.deepEqual(thresholdTie.result().winners, thresholdTie.participants);

  // Both qualify via threshold in the same paired round, but ranking splits the tie.
  const thresholdRanked = fixture(4, { rounds: 4 }, {}, {
    pick: seqPicker([2, 3, 1]),
  });
  const { g: g3 } = thresholdRanked;
  playTransmission(g3, thresholdRanked.hostId, { activeCorrect: false });
  playTransmission(g3, thresholdRanked.hostId, { activeCorrect: true });
  playTransmission(g3, thresholdRanked.hostId, {
    activeCorrect: true,
    interceptCorrect: true,
  });
  playTransmission(g3, thresholdRanked.hostId, {
    activeCorrect: true,
    interceptCorrect: true,
  });
  playTransmission(g3, thresholdRanked.hostId, {
    activeCorrect: true,
    interceptCorrect: true,
  });
  playTransmission(g3, thresholdRanked.hostId, {
    activeCorrect: true,
    interceptCorrect: true,
  });
  assert.equal(g3.s.phase, "msgFinished");
  assert.deepEqual(g3.s.interceptions, [2, 2]);
  assert.deepEqual(g3.s.failedTransmissions, [1, 0]);
  assert.deepEqual(g3.s.winnerTeams, [1]);
  assert.equal(g3.view("p1").outcomeReason, "threshold_tiebreak");
  finishMatch(g3, thresholdRanked.hostId);
  assert.deepEqual(thresholdRanked.result().winners, ["p1", "p3"]);
});

// ---------------------------------------------------------------------------
// Complete player-count matches and content/edge cases
// ---------------------------------------------------------------------------

test("complete message matches finish for 4, 5, 6, 10 and 20 players", () => {
  for (const count of [4, 5, 6, 10, 20]) {
    const f = fixture(count, { rounds: 2, seconds: 20 }, {}, {
      pick: seqPicker([3, 1, 4]),
    });
    const { g } = f;
    assert.equal(g.s.teams[0].length + g.s.teams[1].length, count);
    assert.ok(Math.abs(g.s.teams[0].length - g.s.teams[1].length) <= 1);
    playCompleteTeam1WinMatch(g, f.hostId);
    assert.equal(g.s.phase, "msgFinished");
    assert.deepEqual(g.s.winnerTeams, [1]);
    const expectedWinners = g.s.teams[1];
    assert.deepEqual(g.s.winners, expectedWinners);
    assert.equal(g.s.winners.length, Math.floor(count / 2));
    for (const player of f.participants) {
      assert.equal(
        g.s.scores[player],
        expectedWinners.includes(player) ? 1 : 0,
      );
    }
    assert.equal(g.s.history.length, 4);
    assert.deepEqual(g.s.failedTransmissions, [2, 0]);
    assert.deepEqual(g.s.successfulTransmissions, [0, 2]);
    assert.deepEqual(g.s.interceptions, [0, 0]);
    // Keywords are still eight distinct fixed words across both teams.
    const allKeywords = [
      ...g.s.teamKeywords[0],
      ...g.s.teamKeywords[1],
    ].map((item: any) => messageKeywordKey(item.word));
    assert.equal(new Set(allKeywords).size, 8);
    finishMatch(g, f.hostId);
    assert.equal(f.finishCalls(), 1);
    assert.deepEqual(f.result().winners, expectedWinners);
  }
});

test("timeouts, missing clues, disconnected guessers, reconnection and auto transitions avoid deadlocks", () => {
  // Missing clues timeout directly becomes a failed transmission and reveal.
  const f = fixture(4, { rounds: 2, seconds: 10 }, {}, {
    pick: seqPicker([1, 2, 3]),
  });
  const { g } = f;
  assert.equal(f.advance(9_999), false);
  assert.equal(g.s.phase, "msgClue");
  assert.equal(f.advance(1), true);
  assert.equal(g.s.phase, "msgReveal");
  assert.equal(g.s.reveal.clues, null);
  assert.deepEqual(g.s.reveal.actualSequence, [1, 2, 3]);
  assert.equal(g.s.reveal.activeGuess, null);
  assert.equal(g.s.reveal.interceptGuess, null);
  assert.equal(g.s.reveal.failedTransmission, true);
  assert.deepEqual(g.s.failedTransmissions, [1, 0]);
  assert.equal(g.s.history.length, 1);
  assert.equal(g.s.deadline, f.now() + MESSAGE_REVEAL_MS);
  // Reveal auto-advances without host input.
  assert.equal(f.advance(MESSAGE_REVEAL_MS), true);
  assert.equal(g.s.phase, "msgClue");
  assert.equal(g.s.round, 1);
  assert.equal(g.s.slot, 1);
  assert.equal(g.s.activeTeam, 1);
  assert.equal(g.s.protectedTransmission, true);

  // Guess timeout resolves with partial submissions, without waiting forever.
  const f3 = fixture(4, { rounds: 2, seconds: 10 }, {}, {
    pick: seqPicker([4, 2, 1]),
  });
  const { g: g3 } = f3;
  playTransmission(g3, f3.hostId, { activeCorrect: true });
  playTransmission(g3, f3.hostId, { activeCorrect: true });
  assert.equal(g3.s.round, 2);
  assert.equal(g3.s.activeTeam, 1);
  assert.equal(g3.s.protectedTransmission, false);
  submitClues(g3);
  sendGuess(g3, activeGuesser(g3), [...g3.s.sequence]);
  assert.equal(g3.s.phase, "msgGuess");
  assert.equal(f3.advance(9_999), false);
  assert.equal(f3.advance(1), true);
  assert.equal(g3.s.phase, "msgReveal");
  assert.deepEqual(g3.s.reveal.activeGuess, [4, 2, 1]);
  assert.equal(g3.s.reveal.interceptGuess, null);
  assert.equal(g3.s.reveal.activeSuccess, true);
  assert.equal(g3.s.reveal.intercepted, false);
  assert.equal(g3.s.reveal.failedTransmission, false);

  // Auto finalization happens once at the final results deadline; host can finish early.
  const f4 = fixture(4, { rounds: 1 }, {}, {
    pick: seqPicker([1, 2, 3]),
  });
  playTransmission(f4.g, f4.hostId, { activeCorrect: true });
  playTransmission(f4.g, f4.hostId, { activeCorrect: true, skip: false });
  assert.equal(f4.g.s.phase, "msgReveal");
  assert.equal(f4.advance(MESSAGE_REVEAL_MS), true);
  assert.equal(f4.g.s.phase, "msgFinished");
  assert.equal(f4.finishCalls(), 0);
  assert.equal(f4.advance(MESSAGE_FINAL_MS - 1), false);
  assert.equal(f4.finishCalls(), 0);
  assert.equal(f4.advance(1), true);
  assert.equal(f4.finishCalls(), 1);
  assert.deepEqual(f4.result().winners, f4.participants);
  assert.equal(f4.advance(10_000), false);
  assert.equal(f4.finishCalls(), 1);

  // Disconnected teammate does not block another connected teammate; reconnection
  // restores the ability to intercept before reveal.
  const connected: Record<string, boolean> = {};
  const f5 = fixture(5, { rounds: 2, seconds: 10 }, connected, {
    pick: seqPicker([2, 3, 4]),
  });
  const { g: g5 } = f5;
  submitClues(g5);
  f5.c.setConnected("p2", false); // team0 teammate disconnected, p4 still connected
  assert.equal(g5.view("p2").canGuess, false);
  assert.equal(g5.view("p4").canGuess, true);
  // Round 1 is protected, so team0 guess resolves; team1 transmission is protected too.
  sendGuess(g5, "p4", [...g5.s.sequence]);
  assert.equal(g5.s.phase, "msgReveal");
  skipReveal(g5, f5.hostId);
  playTransmission(g5, f5.hostId, { activeCorrect: true });
  // Round 2 starts team1, unprotected. Disconnect one opponent, reconnect before act.
  assert.equal(g5.s.round, 2);
  assert.equal(g5.s.activeTeam, 1);
  assert.equal(g5.s.protectedTransmission, false);
  submitClues(g5);
  // team1 = p1,p3; sender p3, guesser p1; team0 = p0,p2,p4.
  assert.equal(g5.s.sender, "p3");
  const guesser = activeGuesser(g5);
  const opponent = interceptor(g5);
  f5.c.setConnected(opponent, false);
  assert.equal(g5.view(opponent).canIntercept, false);
  f5.c.setConnected(opponent, true);
  assert.equal(g5.view(opponent).canIntercept, true);
  sendGuess(g5, guesser, [...g5.s.sequence]);
  assert.equal(g5.s.phase, "msgGuess");
  sendIntercept(g5, opponent, [...g5.s.sequence]);
  assert.equal(g5.s.phase, "msgReveal");
  assert.equal(g5.s.reveal.intercepted, true);
  assert.deepEqual(g5.s.interceptions, [1, 0]);
});

// ---------------------------------------------------------------------------
// Room integration, privacy snapshots/patches, pause/recovery/rewards
// ---------------------------------------------------------------------------

test("message Room enforces settings, unique keys, stale/deadline actions, privacy and SQLite pause/recovery", () => {
  const store = new Store(":memory:");
  try {
    const room = new Room(store, "msg-host");
    let now = 200_000;
    room.now = () => now;
    const joins = [room.join("s0", { name: "Host", hostCode: "msg-host" })];
    for (let i = 1; i < 5; i++)
      joins.push(room.join("s" + i, { name: "P" + i }));
    const ids = joins.map((join) => join.id);
    const base = {
      type: "start",
      game: "message",
      participants: ids,
      judge: null,
    };
    for (const settings of [
      { ...defaultSettings, rounds: 0, seconds: 30 },
      { ...defaultSettings, rounds: 21, seconds: 30 },
      { ...defaultSettings, rounds: 2.5, seconds: 30 },
      { ...defaultSettings, rounds: 2, seconds: 9 },
      { ...defaultSettings, rounds: 2, seconds: 121 },
    ]) {
      assert.throws(() => room.command(joins[0].id, { ...base, settings }));
    }
    assert.throws(() =>
      room.command(joins[0].id, {
        ...base,
        participants: ids.slice(0, 3),
        settings: { ...defaultSettings, rounds: 2, seconds: 30 },
      }),
    );
    room.command(joins[0].id, {
      ...base,
      settings: { ...defaultSettings, rounds: 3, seconds: 30 },
    });
    assert.equal(room.game!.s.phase, "msgReady");
    room.command(joins[0].id, {
      type: "skipReady",
      matchId: room.match!.id,
      key: room.key(),
    });
    // 5 players are accepted with balanced 3/2 teams.
    assert.equal(room.game!.s.teams[0].length, 3);
    assert.equal(room.game!.s.teams[1].length, 2);
    assert.equal(room.game!.s.rounds, 3);
    const senderId = room.game!.s.sender as string;
    const senderJoin = joins.find((join) => join.id === senderId)!;
    const activeTeam = room.game!.s.activeTeam as number;
    const opponentId = room.game!.s.teams[1 - activeTeam][0] as string;
    const senderView: any = room.view(senderId).game;
    assert.deepEqual(senderView.sequence, room.game!.s.sequence);
    const keywordLeak = room.game!.s.teamKeywords[activeTeam].map(
      (item: any) => item.word,
    );
    for (const id of [opponentId, null] as const) {
      const view: any = room.view(id).game;
      assert.equal("sequence" in view, false);
      const serialized = JSON.stringify(view);
      for (const word of keywordLeak)
        assert.equal(serialized.includes(word), false);
    }
    assert.equal(
      "sequence" in room.view(room.game!.s.teams[activeTeam][1]).game,
      false,
    );
    assert.equal(room.game!.s.teams[0].length + room.game!.s.teams[1].length, 5);

    // Keys are unique per transmission/action; stale Room keys and stale
    // transmission identifiers are rejected without mutation.
    const matchId = room.match!.id;
    const txId = room.game!.s.transmissionId;
    const keyBefore = room.key();
    const clues = safeClues(room.game!.s.teamKeywords[activeTeam], 3);
    assert.throws(() =>
      room.command(senderId, {
        type: "clue",
        matchId,
        key: "stale-key",
        transmissionId: txId,
        clues,
      }),
    );
    assert.throws(() =>
      room.command(senderId, {
        type: "clue",
        matchId,
        key: room.key(),
        transmissionId: "stale-transmission",
        clues,
      }),
    );
    assert.equal(room.game!.s.phase, "msgClue");
    room.command(senderId, {
      type: "clue",
      matchId,
      key: room.key(),
      transmissionId: txId,
      clues,
    });
    assert.equal(room.game!.s.phase, "msgGuess");
    assert.notEqual(room.key(), keyBefore);
    const keyAfterClue = room.key();
    assert.ok(keyAfterClue.length > 0);
    const guesser = room.game!.s.teams[activeTeam].find(
      (id: string) => id !== senderId && room.connected(id),
    )!;
    const actual = [...room.game!.s.sequence];
    // Submission one of two on a protected transmission resolves immediately;
    // use a fresh non-protected match path via Room recovery test instead.
    // Before guess, pause in guess phase and verify secrets stay private in SQLite.
    room.pause("test");
    assert.equal(room.paused, true);
    const remainingAtPause = room.remaining;
    assert.ok(remainingAtPause && remainingAtPause > 0);
    const snapshot = JSON.stringify(room.game!.s.teamKeywords);
    now += 60_000;
    room.persist();
    const restored = new Room(store, "msg-host");
    restored.now = () => now;
    assert.equal(restored.paused, true);
    assert.equal(restored.remaining, remainingAtPause);
    assert.equal(restored.game!.s.phase, "msgGuess");
    assert.equal(restored.game!.s.transmissionId, txId);
    assert.equal(JSON.stringify(restored.game!.s.teamKeywords), snapshot);
    assert.deepEqual(restored.game!.s.clues, clues);
    const restoredSender = restored.view(senderId).game;
    assert.deepEqual(restoredSender.sequence, actual);
    assert.equal(
      restored.view(restored.game!.s.teams[activeTeam][1]).game.sequence,
      undefined,
    );
    for (const id of [opponentId, null] as const) {
      const serialized = JSON.stringify(restored.view(id));
      for (const word of keywordLeak)
        assert.equal(serialized.includes(word), false);
    }
    // Reconnect participants so guesses can act after restart.
    for (let i = 0; i < joins.length; i++)
      restored.join("reconnected-" + i, { credential: joins[i].credential });
    restored.resume();
    assert.equal(restored.paused, false);
    assert.equal(restored.game!.s.deadline, now + remainingAtPause);
    now += remainingAtPause - 1;
    restored.tick();
    assert.equal(restored.game!.s.phase, "msgGuess");
    // Protected first transmission active guess resolves; opponent cannot intercept.
    const restoredGuesser = restored.game!.s.teams[activeTeam].find(
      (id: string) => id !== senderId,
    )!;
    restored.command(restoredGuesser, {
      type: "guess",
      matchId: restored.match!.id,
      key: restored.key(),
      transmissionId: txId,
      sequence: actual,
    });
    assert.equal(restored.game!.s.phase, "msgReveal");
    assert.notEqual(restored.key(), keyAfterClue);

    // Expired clue handler in a fresh Room resolves missing clues and persists it.
    const store2 = new Store(":memory:");
    try {
      const room2 = new Room(store2, "msg-host");
      let clock = 300_000;
      room2.now = () => clock;
      const host2 = room2.join("s0", { name: "Host", hostCode: "msg-host" });
      const p2 = room2.join("s1", { name: "P1" });
      const p3 = room2.join("s2", { name: "P2" });
      const p4 = room2.join("s3", { name: "P3" });
      room2.command(host2.id, {
        type: "start",
        game: "message",
        participants: [host2.id, p2.id, p3.id, p4.id],
        judge: null,
        settings: { ...defaultSettings, rounds: 2, seconds: 10 },
      });
      room2.command(host2.id, {
        type: "skipReady",
        matchId: room2.match!.id,
        key: room2.key(),
      });
      const tx = room2.game!.s.transmissionId;
      const sender = room2.game!.s.sender;
      const key = room2.key();
      let broadcasts = 0;
      room2.onChange = () => {
        broadcasts++;
      };
      clock = room2.game!.s.deadline!;
      assert.throws(() =>
        room2.command(sender, {
          type: "clue",
          matchId: room2.match!.id,
          key,
          transmissionId: tx,
          clues: safeClues(
            room2.game!.s.teamKeywords[room2.game!.s.activeTeam],
            3,
          ),
        }),
      );
      assert.equal(room2.game!.s.phase, "msgReveal");
      assert.deepEqual(room2.game!.s.failedTransmissions, [1, 0]);
      assert.equal(room2.game!.s.history.length, 1);
      assert.equal(broadcasts, 1);
      const saved = store2.load();
      assert.equal(saved.game.phase, "msgReveal");
      assert.equal(saved.game.history.length, 1);
    } finally {
      store2.close();
    }
  } finally {
    store.close();
  }
});

test("message Room supports reconnection, cancellation, exactly-once rewards and auto-finalization", () => {
  const store = new Store(":memory:");
  try {
    const room = new Room(store, "msg-host");
    let now = 400_000;
    room.now = () => now;
    const joins = [room.join("s0", { name: "Host", hostCode: "msg-host" })];
    for (let i = 1; i < 5; i++)
      joins.push(room.join("s" + i, { name: "P" + i }));
    const ids = joins.map((join) => join.id);
    room.command(joins[0].id, {
      type: "start",
      game: "message",
      participants: ids,
      judge: null,
      settings: { ...defaultSettings, rounds: 2, seconds: 30 },
    });
    const matchId = room.match!.id;
    room.command(joins[0].id, {
      type: "skipReady",
      matchId,
      key: room.key(),
    });
    const teams = room.game!.s.teams.map((team: string[]) => [...team]);
    const firstSender = room.game!.s.sender as string;
    const active = room.game!.s.activeTeam as number;
    room.command(firstSender, {
      type: "clue",
      matchId,
      key: room.key(),
      transmissionId: room.game!.s.transmissionId,
      clues: safeClues(room.game!.s.teamKeywords[active], 3),
    });
    assert.equal(room.game!.s.phase, "msgGuess");
    // Disconnect a guesser and reconnect via credential before acting.
    const teammate = teams[active].find((id: string) => id !== firstSender)!;
    const teammateJoin = joins.find((join) => join.id === teammate)!;
    const teammateSocket = room.connections.get(teammate)!;
    room.disconnect(teammate, teammateSocket);
    assert.equal(room.view(teammate).game.canGuess, false);
    const rejoined = room.join("rejoin-socket", {
      credential: teammateJoin.credential,
    });
    assert.equal(rejoined.id, teammate);
    assert.equal(room.view(teammate).game.canGuess, true);
    // Cancel a first match: zero rewards.
    const pointsBefore = ids.map((id) => store.points(id));
    room.command(joins[0].id, {
      type: "cancel",
      confirm: true,
      matchId,
      key: room.key(),
    });
    assert.equal(room.match, null);
    assert.equal(room.lastResult.cancelled, true);
    assert.deepEqual(room.lastResult.winners, []);
    assert.deepEqual(ids.map((id) => store.points(id)), pointsBefore);

    // Start a rounds=1 match. Both protected guesses fail -> exact shared win.
    room.command(joins[0].id, {
      type: "start",
      game: "message",
      participants: ids,
      judge: null,
      settings: { ...defaultSettings, rounds: 1, seconds: 30 },
    });
    room.command(joins[0].id, {
      type: "skipReady",
      matchId: room.match!.id,
      key: room.key(),
    });
    function roomPlay() {
      const g = room.game!;
      const sender = g.s.sender as string;
      const tx = g.s.transmissionId;
      room.command(sender, {
        type: "clue",
        matchId: room.match!.id,
        key: room.key(),
        transmissionId: tx,
        clues: safeClues(g.s.teamKeywords[g.s.activeTeam], 3),
      });
      const guesser = g.s.teams[g.s.activeTeam].find(
        (id: string) => id !== sender,
      )!;
      const actual = [...g.s.sequence];
      room.command(guesser, {
        type: "guess",
        matchId: room.match!.id,
        key: room.key(),
        transmissionId: tx,
        sequence: actual,
      });
      assert.equal(g.s.phase, "msgReveal");
      room.command(joins[0].id, {
        type: "next",
        matchId: room.match!.id,
        key: room.key(),
      });
    }
    roomPlay();
    roomPlay();
    assert.equal(room.game!.s.phase, "msgFinished");
    assert.deepEqual(room.game!.s.winnerTeams, [0, 1]);
    room.command(joins[0].id, {
      type: "finish",
      matchId: room.match!.id,
      key: room.key(),
    });
    assert.equal(room.match, null);
    assert.deepEqual(room.lastResult.winners.sort(), [...ids].sort());
    for (const id of ids) assert.equal(store.points(id), 1);
    assert.throws(() =>
      room.command(joins[0].id, { type: "finish", matchId, key: "" }),
    );
    assert.equal(store.points(ids[0]), 1);

    // Auto-finalization at final deadline awards once, with no host action.
    room.command(joins[0].id, {
      type: "start",
      game: "message",
      participants: ids,
      judge: null,
      settings: { ...defaultSettings, rounds: 1, seconds: 30 },
    });
    room.command(joins[0].id, {
      type: "skipReady",
      matchId: room.match!.id,
      key: room.key(),
    });
    roomPlay();
    roomPlay();
    assert.equal(room.game!.s.phase, "msgFinished");
    now += MESSAGE_FINAL_MS;
    room.tick();
    assert.equal(room.match, null);
    assert.deepEqual(room.lastResult.winners.sort(), [...ids].sort());
    for (const id of ids) assert.equal(store.points(id), 2);
    room.tick();
    assert.equal(store.points(ids[0]), 2);
  } finally {
    store.close();
  }
});

test("message views and delta patches never leak opponents' keywords, secret sequences or unrevealed guesses", () => {
  const f = fixture(4, { rounds: 2 }, {}, {
    pick: seqPicker([2, 4, 1]),
  });
  const { g } = f;
  const viewers: Array<string | null> = ["p0", "p1", "p2", "p3", null];
  const streams = new Map<any, ViewStream>();
  const frames = new Map<any, string[]>();
  for (const viewer of viewers) {
    streams.set(viewer, new ViewStream());
    frames.set(viewer, []);
  }
  const capture = (label: string) => {
    for (const viewer of viewers) {
      const frame = streams.get(viewer)!.next(g.view(viewer));
      if (frame)
        frames.get(viewer)!.push(label + ":" + JSON.stringify(frame));
    }
  };
  const serialized = (viewer: string | null) =>
    frames.get(viewer)!.join("\n");
  const forbiddenUntilReveal = [
    "activeGuess",
    "interceptGuess",
    "actualSequence",
    "reveal",
  ];
  const checkNoKeys = (viewer: string | null, keys: string[]) => {
    for (const line of frames.get(viewer)!) {
      const payload = line.slice(line.indexOf(":") + 1);
      for (const key of keys)
        assert.equal(
          payload.includes(`"${key}"`),
          false,
          `${viewer} frame leaked ${key}: ${line}`,
        );
    }
  };
  const assertOpponentKeywordsAbsent = (
    viewer: string | null,
    allowedTeams: number[],
  ) => {
    const serializedFrames = serialized(viewer);
    for (const team of [0, 1]) {
      if (allowedTeams.includes(team)) continue;
      for (const keyword of g.s.teamKeywords[team]) {
        assert.equal(
          serializedFrames.includes(keyword.word),
          false,
          `${viewer} saw private team ${team} keyword ${keyword.word}`,
        );
      }
    }
  };
  // Initial clue phase.
  capture("start");
  assertOpponentKeywordsAbsent("p0", [0]);
  assertOpponentKeywordsAbsent("p2", [0]);
  assertOpponentKeywordsAbsent("p1", [1]);
  assertOpponentKeywordsAbsent("p3", [1]);
  assertOpponentKeywordsAbsent(null, []);
  // Sender p0 has sequence; p2/opponents/display never have sequence.
  assert.ok(JSON.stringify(g.view("p0")).includes('"sequence"'));
  for (const viewer of ["p2", "p1", "p3", null] as const) {
    assert.equal(JSON.stringify(g.view(viewer)).includes('"sequence"'), false);
    checkNoKeys(viewer, ["sequence"]);
  }
  // Clues submitted -> guess phase.
  submitClues(g);
  capture("guess");
  for (const viewer of ["p2", "p1", "p3", null] as const)
    assert.equal(serialized(viewer).includes('"sequence"'), false);
  for (const viewer of ["p1", "p3", null] as const)
    assertOpponentKeywordsAbsent(viewer, viewer === null ? [] : [1]);
  assertOpponentKeywordsAbsent("p2", [0]);
  // Active guess submitted (protected resolves immediately -> reveal). Capture.
  const actual = [...g.s.sequence];
  sendGuess(g, "p2", wrongSequence(actual));
  capture("reveal-protected");
  // Reveal exposes actual sequence/guess to all, but not private keywords.
  assert.ok(JSON.stringify(g.view("p1")).includes('"actualSequence"'));
  assert.ok(JSON.stringify(g.view(null)).includes('"activeGuess"'));
  assertOpponentKeywordsAbsent("p1", [1]);
  assertOpponentKeywordsAbsent("p2", [0]);
  assertOpponentKeywordsAbsent(null, []);
  // Next transmission (team1 protected) then round 2 unprotected team1->team0...
  // Reach a non-protected guess where active guess is submitted alone.
  skipReveal(g, f.hostId);
  capture("clue-team1");
  submitClues(g);
  capture("guess-team1");
  sendGuess(g, activeGuesser(g), [...g.s.sequence]);
  capture("reveal-team1");
  skipReveal(g, f.hostId);
  // Round 2 slot 0: team1 (or whichever) unprotected. Submit clues + only active guess.
  capture("clue-round2");
  assert.equal(g.s.protectedTransmission, false);
  submitClues(g);
  capture("guess-round2");
  const active = activeGuesser(g);
  const actual2 = [...g.s.sequence];
  const frameCountsBeforePrivate = new Map(
    viewers.map((viewer) => [viewer, frames.get(viewer)!.length]),
  );
  sendGuess(g, active, actual2);
  capture("active-guess-private");
  // No unrevealed guess values or actual sequence keys leaked in new patches.
  for (const viewer of viewers) {
    const start = frameCountsBeforePrivate.get(viewer)!;
    const recent = frames
      .get(viewer)!
      .slice(start)
      .map((line) => line.slice(line.indexOf(":") + 1));
    for (const key of ["activeGuess", "interceptGuess", "actualSequence"]) {
      assert.equal(
        recent.some((payload) => payload.includes(`"${key}"`)),
        false,
        `${viewer} leaked ${key} before reveal`,
      );
    }
  }
  // The active team/opponent still cannot see each other's keywords.
  assertOpponentKeywordsAbsent("p1", [1]);
  assertOpponentKeywordsAbsent("p0", [0]);
  assertOpponentKeywordsAbsent(null, []);
  // Submit intercept -> reveal with both guesses.
  sendIntercept(g, interceptor(g), wrongSequence(actual2));
  capture("reveal-round2");
  assert.ok(serialized("p0").includes('"interceptGuess"'));
  // Finish the match quickly and capture final reveal of both keyword boards.
  skipReveal(g, f.hostId);
  while (g.s.phase !== "msgFinished") {
    if (g.s.phase === "msgClue") {
      playTransmission(g, f.hostId, { activeCorrect: true });
    } else if (g.s.phase === "msgReveal") {
      skipReveal(g, f.hostId);
    } else {
      capture("other");
      break;
    }
  }
  capture("finished");
  for (const viewer of viewers) {
    const finalView: any = g.view(viewer);
    assert.deepEqual(finalView.teamKeywords, g.s.teamKeywords);
    assert.equal(serialized(viewer).includes(g.s.teamKeywords[0][0].word), true);
    assert.equal(serialized(viewer).includes(g.s.teamKeywords[1][0].word), true);
  }
  // Ensure private keywords were never present in opponent/display frames
  // before the final finished frame.
  for (const viewer of ["p1", null] as const) {
    const lines = frames.get(viewer)!;
    const beforeFinal = lines.slice(0, -1).map((line) =>
      line.slice(line.indexOf(":") + 1),
    );
    for (const keyword of g.s.teamKeywords[0]) {
      assert.equal(
        beforeFinal.some((payload) => payload.includes(keyword.word)),
        false,
      );
    }
  }
});
