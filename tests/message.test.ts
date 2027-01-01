import { test } from "node:test";
import assert from "node:assert/strict";
import { makeGame } from "../server/games/index.ts";
import { defaultSettings, type GameId } from "../shared/catalog.ts";
import type { Game } from "../server/games/base.ts";
import { messageBank } from "../server/banks.ts";
import { Store } from "../server/store.ts";
import { Room } from "../server/room.ts";

function fixture(n = 4, settings: any = {}) {
  let now = 100_000;
  let result: any = null;
  let finishCalls = 0;
  const participants = Array.from({ length: n }, (_, i) => "p" + i);
  const c = {
    participants,
    judge: null,
    host: () => participants[0],
    settings: { ...defaultSettings, rounds: 2, seconds: 20, ...settings },
    now: () => now,
    pick: <T>(_key: string, items: T[]) => items[0],
    pickWeighted: <T>(_key: string, groups: { weight: number; items: T[] }[]) =>
      groups.find((g) => g.items.length)?.items[0] as T,
    finish: (winners: string[], scores: any) => {
      finishCalls++;
      result = { winners, scores };
    },
    connected: () => true,
  };
  const g = makeGame("message" as GameId, c as any) as Game;
  g.start();
  return {
    g,
    c,
    participants,
    advance: (ms: number) => {
      now += ms;
      return g.tick();
    },
    now: () => now,
    result: () => result,
    finishCalls: () => finishCalls,
  };
}

test("message starts with alternating teams, private keyword for the sender only, and clue rules", () => {
  assert.ok(messageBank.length >= 500);
  assert.equal(new Set(messageBank.map((w) => w.id)).size, messageBank.length);
  const f = fixture(4);
  const { g } = f;
  assert.equal(g.s.phase, "msgClue");
  assert.deepEqual(g.s.teams, [["p0", "p2"], ["p1", "p3"]]);
  assert.equal(g.s.activeTeam, 0);
  assert.equal(g.s.sender, "p0");
  assert.equal(g.s.round, 1);
  assert.equal(g.s.keyword, messageBank[0].word);
  assert.equal(g.s.deadline, f.now() + 20_000);
  const sender = g.view("p0");
  assert.equal(sender.role, "sender");
  assert.equal(sender.canClue, true);
  assert.equal(sender.keyword, g.s.keyword);
  for (const [viewer, role] of [
    ["p2", "receiver"],
    ["p1", "interceptor"],
    ["p3", "interceptor"],
  ] as const) {
    const v = g.view(viewer);
    assert.equal(v.role, role);
    assert.equal(v.canClue, false);
    assert.equal("keyword" in v, false);
    assert.equal(JSON.stringify(v).includes(g.s.keyword), false);
    assert.equal("clue" in v, false);
  }
  const display = g.view(null);
  assert.equal(display.role, "spectator");
  assert.equal(display.canClue, false);
  assert.equal("keyword" in display, false);
  assert.equal(JSON.stringify(display).includes(g.s.keyword), false);

  assert.throws(() => g.action("p1", { type: "clue", text: "تلميح" }));
  assert.throws(() => g.action("p2", { type: "clue", text: "تلميح" }));
  assert.throws(() => g.action("p0", { type: "clue", text: " " }));
  assert.throws(() => g.action("p0", { type: "clue", text: "ز" }));
  assert.throws(() =>
    g.action("p0", { type: "clue", text: "كلمة تانية زيادة" }),
  );
  assert.throws(() => g.action("p0", { type: "clue", text: g.s.keyword }));
  assert.throws(() =>
    g.action("p0", { type: "clue", text: "ال" + g.s.keyword }),
  );
  assert.throws(() => g.action("p0", { type: "guess", text: "قهوة" }));
  g.action("p0", { type: "clue", text: "ساخنة" });
  assert.equal(g.s.phase, "msgGuess");
  assert.equal(g.s.clue, "ساخنة");
  assert.equal(g.s.deadline, f.now() + 20_000);
  assert.equal(g.view("p2").canGuess, true);
  assert.equal(g.view("p1").canGuess, true);
  assert.equal(g.view("p3").canGuess, true);
  assert.equal(g.view("p0").canGuess, false);
  assert.equal(g.view("p0").keyword, g.s.keyword);
  assert.equal(g.view(null).canGuess, false);
  for (const viewer of ["p1", "p2", "p3", null]) {
    const v = g.view(viewer);
    assert.equal("keyword" in v, false);
    assert.equal(v.clue, "ساخنة");
    assert.equal(JSON.stringify(v).includes(g.s.keyword), false);
  }
});

test("message interception steals with 3 points and active decode earns 2, hiding guesses until reveal", () => {
  const f = fixture(4);
  const { g } = f;
  g.action("p0", { type: "clue", text: "ساخنة" });
  assert.throws(() => g.action("p0", { type: "guess", text: g.s.keyword }));
  assert.throws(() => g.action("p2", { type: "guess", text: " " }));
  g.action("p2", { type: "guess", text: "شاي" });
  assert.equal(g.s.phase, "msgGuess");
  assert.equal(g.view("p2").guessed, true);
  assert.equal(g.view("p2").canGuess, false);
  assert.equal(g.view("p1").guessesReceived, 1);
  assert.equal(
    JSON.stringify(g.view("p1")).includes("شاي"),
    false,
  );
  assert.throws(() => g.action("p2", { type: "guess", text: g.s.keyword }));
  g.action("p3", { type: "guess", text: g.s.keyword });
  assert.equal(g.s.phase, "msgReveal");
  assert.equal(g.s.roundWinner, "interceptor");
  assert.equal(g.s.solvedRole, "interceptor");
  assert.equal(g.s.solvedBy, "p3");
  assert.equal(g.s.roundPoints, 3);
  assert.deepEqual(g.s.teamScores, [0, 3]);
  assert.deepEqual(g.s.scores, { p0: 0, p1: 3, p2: 0, p3: 3 });
  const reveal = g.view("p0");
  assert.equal(reveal.keyword, g.s.keyword);
  assert.equal(reveal.clue, "ساخنة");
  assert.equal("deadline" in reveal, false);
  assert.deepEqual(reveal.guesses, [
    { player: "p2", text: "شاي", correct: false },
    { player: "p3", text: g.s.keyword, correct: true },
  ]);
  assert.throws(() => g.action("p1", { type: "next" }));
  g.action("p0", { type: "next" });
  assert.equal(g.s.phase, "msgClue");
  assert.equal(g.s.round, 2);
  assert.equal(g.s.activeTeam, 1);
  assert.equal(g.s.sender, "p1");
  assert.notEqual(g.s.keyword, messageBank[0].word);
  assert.equal((g.s.keyword as string).length > 0, true);

  // Active-team decode scores 2 points for the broadcasting team.
  const decode = fixture(4);
  decode.g.action("p0", { type: "clue", text: "ساخنة" });
  decode.g.action("p1", { type: "guess", text: "غلط" });
  decode.g.action("p2", { type: "guess", text: decode.g.s.keyword });
  assert.equal(decode.g.s.phase, "msgReveal");
  assert.equal(decode.g.s.roundWinner, "active");
  assert.equal(decode.g.s.solvedRole, "active");
  assert.equal(decode.g.s.solvedBy, "p2");
  assert.equal(decode.g.s.roundPoints, 2);
  assert.deepEqual(decode.g.s.teamScores, [2, 0]);
  assert.deepEqual(decode.g.s.scores, { p0: 2, p1: 0, p2: 2, p3: 0 });
  assert.equal(decode.g.view("p1").guesses.length, 2);
});

test("message ends with no winner when cliques timeout or all guesses are wrong", () => {
  const clueTimeout = fixture(4, { rounds: 2, seconds: 20 });
  clueTimeout.advance(20_000);
  assert.equal(clueTimeout.g.s.phase, "msgReveal");
  assert.equal(clueTimeout.g.s.clue, null);
  assert.equal(clueTimeout.g.s.roundWinner, null);
  assert.equal(clueTimeout.g.s.roundPoints, 0);
  assert.equal(clueTimeout.g.s.solvedBy, null);
  assert.equal(clueTimeout.g.view("p0").keyword, clueTimeout.g.s.keyword);
  assert.deepEqual(clueTimeout.g.s.teamScores, [0, 0]);

  const allWrong = fixture(4);
  allWrong.g.action("p0", { type: "clue", text: "ساخنة" });
  allWrong.g.action("p1", { type: "guess", text: "غلط واحد" });
  allWrong.g.action("p2", { type: "guess", text: "غلط تنين" });
  assert.equal(allWrong.g.s.phase, "msgGuess");
  allWrong.g.action("p3", { type: "guess", text: "غلط تلاتة" });
  assert.equal(allWrong.g.s.phase, "msgReveal");
  assert.equal(allWrong.g.s.roundWinner, null);
  assert.equal(allWrong.g.s.roundPoints, 0);
  assert.deepEqual(allWrong.g.s.teamScores, [0, 0]);
  assert.equal(allWrong.g.view("p0").guesses.length, 3);

  const guessTimeout = fixture(4);
  guessTimeout.g.action("p0", { type: "clue", text: "ساخنة" });
  guessTimeout.g.action("p2", { type: "guess", text: "غلط" });
  guessTimeout.advance(19_999);
  assert.equal(guessTimeout.g.s.phase, "msgGuess");
  guessTimeout.advance(1);
  assert.equal(guessTimeout.g.s.phase, "msgReveal");
  assert.equal(guessTimeout.g.s.roundWinner, null);
  assert.equal(guessTimeout.g.view("p0").guesses.length, 1);
});

test("message alternates senders, handles tie overtime, and rewards the winning team once", () => {
  assert.throws(() => fixture(3));
  assert.throws(() => fixture(5));
  assert.throws(() => fixture(4, { rounds: 3 }));
  assert.throws(() => fixture(4, { rounds: 0 }));
  assert.throws(() => fixture(4, { rounds: 22 }));
  assert.throws(() => fixture(4, { seconds: 9 }));
  assert.throws(() => fixture(4, { seconds: 121 }));

  const f = fixture(4, { rounds: 2, seconds: 20 });
  // Round 1: team0 sender p0, active decode by p2 -> team0 +2.
  f.g.action("p0", { type: "clue", text: "ساخنة" });
  f.g.action("p2", { type: "guess", text: f.g.s.keyword });
  f.g.action("p0", { type: "next" });
  assert.equal(f.g.s.round, 2);
  assert.equal(f.g.s.activeTeam, 1);
  assert.equal(f.g.s.sender, "p1");
  // Round 2: team1 sender p1, intercept by p0 -> team0 +3.
  f.g.action("p1", { type: "clue", text: "حلو" });
  f.g.action("p0", { type: "guess", text: f.g.s.keyword });
  assert.equal(f.g.s.roundWinner, "interceptor");
  assert.deepEqual(f.g.s.teamScores, [5, 0]);
  f.g.action("p0", { type: "next" });
  assert.equal(f.g.s.phase, "finished");
  assert.equal(f.g.s.winnerTeam, 0);
  assert.deepEqual(f.result().winners, ["p0", "p2"]);
  assert.deepEqual(f.result().scores, { p0: 5, p1: 0, p2: 5, p3: 0 });
  assert.equal(f.finishCalls(), 1);
  assert.throws(() => f.g.action("p0", { type: "next" }));

  // Tie after two rounds then overtime adds 2 rounds and rotates senders.
  const tie = fixture(4, { rounds: 2, seconds: 20 });
  tie.g.action("p0", { type: "clue", text: "ساخنة" });
  tie.g.action("p2", { type: "guess", text: tie.g.s.keyword });
  tie.g.action("p0", { type: "next" });
  tie.g.action("p1", { type: "clue", text: "حلو" });
  tie.g.action("p3", { type: "guess", text: tie.g.s.keyword });
  assert.deepEqual(tie.g.s.teamScores, [2, 2]);
  tie.g.action("p0", { type: "next" });
  assert.equal(tie.g.s.phase, "msgTie");
  assert.equal(tie.finishCalls(), 0);
  assert.throws(() => tie.g.action("p1", { type: "overtime" }));
  tie.g.action("p0", { type: "overtime" });
  assert.equal(tie.g.s.phase, "msgClue");
  assert.equal(tie.g.s.round, 3);
  assert.equal(tie.g.s.rounds, 4);
  assert.equal(tie.g.s.activeTeam, 0);
  assert.equal(tie.g.s.sender, "p2");
  tie.g.action("p2", { type: "clue", text: "تلميح" });
  tie.g.action("p0", { type: "guess", text: tie.g.s.keyword });
  assert.equal(tie.g.s.roundWinner, "active");
  tie.g.action("p0", { type: "next" });
  assert.equal(tie.g.s.round, 4);
  assert.equal(tie.g.s.activeTeam, 1);
  assert.equal(tie.g.s.sender, "p3");
  tie.g.action("p3", { type: "clue", text: "تلميح" });
  tie.g.action("p0", { type: "guess", text: tie.g.s.keyword });
  assert.equal(tie.g.s.roundWinner, "interceptor");
  assert.deepEqual(tie.g.s.teamScores, [7, 2]);
  tie.g.action("p0", { type: "next" });
  assert.equal(tie.g.s.phase, "finished");
  assert.deepEqual(tie.result().winners, ["p0", "p2"]);
  assert.equal(tie.finishCalls(), 1);
});

test("message settings, Room keyword secrecy, pause/recovery, stale actions and final reward", () => {
  const store = new Store(":memory:");
  try {
    const room = new Room(store, "msg-host");
    const host = room.join("s1", { name: "Host", hostCode: "msg-host" });
    const ps = [host];
    for (let i = 0; i < 3; i++)
      ps.push(room.join("s" + (i + 2), { name: "P" + i }));
    assert.throws(() =>
      room.command(host.id, {
        type: "start",
        game: "message",
        participants: ps.map((p) => p.id),
        judge: null,
        settings: { ...defaultSettings, rounds: 3, seconds: 30 },
      }),
    );
    room.command(host.id, {
      type: "start",
      game: "message",
      participants: ps.map((p) => p.id),
      judge: null,
      settings: { ...defaultSettings, rounds: 2, seconds: 30 },
    });
    assert.equal(room.game!.s.phase, "msgClue");
    const hostView = room.view(host.id).game;
    assert.equal(hostView.role, "sender");
    const keyword = hostView.keyword;
    assert.equal(typeof keyword, "string");
    for (const p of ps.slice(1)) {
      const v = room.view(p.id);
      assert.equal("keyword" in v.game, false);
      assert.equal(JSON.stringify(v).includes(keyword), false);
    }
    assert.equal("keyword" in room.view(null).game, false);
    room.pause("test");
    room.persist();
    const restored = new Room(store, "msg-host");
    assert.equal(restored.paused, true);
    assert.equal(restored.view(host.id).game.keyword !== undefined, true);
    assert.equal("keyword" in restored.view(ps[1].id).game, false);
    restored.resume();
    assert.throws(() =>
      restored.command(host.id, {
        matchId: restored.match!.id,
        key: "stale",
        type: "clue",
        text: "تلميح",
      }),
    );
    restored.command(host.id, {
      matchId: restored.match!.id,
      key: restored.key(),
      type: "clue",
      text: "تلميح",
    });
    assert.equal(restored.game!.s.phase, "msgGuess");
    assert.equal(
      JSON.stringify(restored.view(ps[1].id)).includes(keyword),
      false,
    );
    assert.throws(() =>
      restored.command(ps[2].id, {
        matchId: restored.match!.id,
        key: "stale",
        type: "guess",
        text: keyword,
      }),
    );
    assert.throws(() =>
      restored.command(host.id, {
        matchId: restored.match!.id,
        key: restored.key(),
        type: "guess",
        text: keyword,
      }),
    );
    restored.command(ps[3].id, {
      matchId: restored.match!.id,
      key: restored.key(),
      type: "guess",
      text: "غلط",
    });
    assert.throws(() =>
      restored.command(ps[3].id, {
        matchId: restored.match!.id,
        key: restored.key(),
        type: "guess",
        text: "غلط مرة تانية",
      }),
    );
    // p2 is a receiver on the active team (team0: host + ps[2]).
    restored.command(ps[2].id, {
      matchId: restored.match!.id,
      key: restored.key(),
      type: "guess",
      text: keyword,
    });
    assert.equal(restored.game!.s.phase, "msgReveal");
    assert.equal(restored.game!.s.roundWinner, "active");
    restored.command(host.id, {
      matchId: restored.match!.id,
      key: restored.key(),
      type: "next",
    });
    assert.equal(restored.game!.s.round, 2);
    assert.equal(restored.game!.s.sender, ps[1].id);
    const keyword2 = restored.view(ps[1].id).game.keyword as string;
    assert.equal(typeof keyword2, "string");
    restored.command(ps[1].id, {
      matchId: restored.match!.id,
      key: restored.key(),
      type: "clue",
      text: "تلميح",
    });
    restored.command(host.id, {
      matchId: restored.match!.id,
      key: restored.key(),
      type: "guess",
      text: keyword2,
    });
    assert.equal(restored.game!.s.roundWinner, "interceptor");
    restored.command(host.id, {
      matchId: restored.match!.id,
      key: restored.key(),
      type: "next",
    });
    assert.equal(restored.match, null);
    assert.deepEqual(restored.lastResult.winners.sort(), [host.id, ps[2].id].sort());
    assert.equal(restored.lastResult.scores[host.id], 5);
    assert.equal(restored.lastResult.scores[ps[2].id], 5);
  } finally {
    store.close();
  }
});
