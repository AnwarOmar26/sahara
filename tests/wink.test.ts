import { test } from "node:test";
import assert from "node:assert/strict";
import { makeGame } from "../server/games/index.ts";
import { defaultSettings, type GameId } from "../shared/catalog.ts";
import type { Game } from "../server/games/base.ts";
import { WINK_ACCUSATION_COOLDOWN_MS } from "../server/games/wink.ts";
import { Store } from "../server/store.ts";
import { Room } from "../server/room.ts";

const ACCUSATION_MS = 15_000;
const MAX_ACCUSATIONS = 3;

function fixture(
  n = 5,
  settings: any = {},
  connected: Record<string, boolean> = {},
) {
  let now = 100_000;
  let result: any = null;
  let finishCalls = 0;
  const participants = Array.from({ length: n }, (_, i) => "p" + i);
  const c = {
    participants,
    judge: null,
    host: () => participants[0],
    settings: { ...defaultSettings, ...settings },
    now: () => now,
    pick: <T>(_key: string, items: T[]) => items[0],
    pickWeighted: <T>(_key: string, groups: { weight: number; items: T[] }[]) =>
      groups.find((g) => g.items.length)?.items[0] as T,
    finish: (winners: string[], scores: any) => {
      finishCalls++;
      result = { winners, scores };
    },
    connected: (id: string) => connected[id] !== false,
  };
  const g = makeGame("wink" as GameId, c as any) as Game;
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
    move: (ms: number) => {
      now += ms;
    },
    now: () => now,
    result: () => result,
    finishCalls: () => finishCalls,
    setConnected: (id: string, value: boolean) => {
      connected[id] = value;
    },
  };
}

function confirmAll(f: ReturnType<typeof fixture>) {
  for (const p of f.participants) {
    if (!f.g.s.confirmed.includes(p)) f.g.action(p, { type: "confirm" });
  }
}

function innocents(f: ReturnType<typeof fixture>) {
  return f.participants.filter((p) => p !== f.g.s.killer);
}

test("wink roles, confirmation timeout and deadline enforcement inside actions", () => {
  const f = fixture(5);
  const { g } = f;
  assert.equal(g.s.phase, "roles");
  const killer = g.s.killer;
  assert.equal(g.view(null).role, undefined);
  assert.equal(g.view(null).killer, undefined);
  assert.equal(g.view(killer).role, "killer");
  for (const p of f.participants)
    assert.equal(g.view(p).role, p === killer ? "killer" : "innocent");
  // Confirmation after the 30s deadline resolves timeout then rejects the action.
  f.move(30_000);
  assert.throws(() => g.action(f.participants[0], { type: "confirm" }));
  assert.equal(g.s.phase, "play");
  assert.equal(g.s.deadline, null);
  assert.equal(g.s.confirmed.length, 0);
  // Untimed play is playable; an innocent victim reports death.
  const victim = innocents(f)[0];
  g.action(victim, { type: "die" });
  assert.equal(g.s.phase, "play");
  assert.deepEqual(g.s.eliminated, [victim]);
  assert.equal(g.view(victim).role, undefined);
  assert.throws(() => g.action(victim, { type: "die" }));
  // Confirmations after play has begun are stale.
  assert.throws(() => g.action(innocents(f)[0], { type: "confirm" }));
});

test("wink play timer deadline is enforced inside actions and deaths end correctly", () => {
  const timed = fixture(5, { winkTimer: 2 });
  confirmAll(timed);
  assert.equal(timed.g.s.phase, "play");
  const deadline = timed.g.s.deadline;
  assert.equal(deadline, timed.now() + 120_000);
  timed.move(120_000);
  // Action arriving at the deadline must not be accepted.
  assert.throws(() => timed.g.action(innocents(timed)[0], { type: "die" }));
  assert.equal(timed.g.s.phase, "reveal");
  assert.equal(timed.g.s.result.winnerSide, "killer");
  assert.equal(timed.g.s.result.reason, "timer_expired");
  // Deadlines are enforced for accusations as well.
  const timed2 = fixture(5, { winkTimer: 2, winkAccuseAfterFirst: false });
  confirmAll(timed2);
  const killer = timed2.g.s.killer;
  const inn = innocents(timed2);
  timed2.move(120_000);
  assert.throws(() =>
    timed2.g.action(inn[0], { type: "accuse", target: killer }),
  );
  assert.equal(timed2.g.s.phase, "reveal");
  assert.equal(timed2.g.s.result.winnerSide, "killer");

  // Removing all but one innocent ends for the killer.
  const last = fixture(5, { winkAccuseAfterFirst: false });
  confirmAll(last);
  const victims = innocents(last);
  last.g.action(victims[0], { type: "die" });
  assert.equal(last.g.s.phase, "play");
  last.g.action(victims[1], { type: "die" });
  assert.equal(last.g.s.phase, "play");
  last.g.action(victims[2], { type: "die" });
  assert.equal(last.g.s.phase, "reveal");
  assert.equal(last.g.s.result.winnerSide, "killer");
  assert.equal(last.g.s.result.reason, "only_one_innocent");
  assert.equal(last.g.view(null).killer, last.g.s.killer);
});

test("wink individual accusation uses equivalent rules for killer and innocents and scores correctly", () => {
  const errorOf = (fn: () => void) => {
    try {
      fn();
      return "";
    } catch (e) {
      return (e as Error).message;
    }
  };
  // All living roles have identical displayed permissions and validation
  // responses before the first elimination.
  const restricted = fixture(5, {
    winkAccusation: "individual",
    winkAccuseAfterFirst: true,
  });
  confirmAll(restricted);
  const rKiller = restricted.g.s.killer;
  const rInn = innocents(restricted);
  for (const p of [rKiller, rInn[0]]) {
    const view = restricted.g.view(p);
    assert.equal(view.canStartAccusation, false);
    assert.equal(
      errorOf(() =>
        restricted.g.action(p, {
          type: "accuse",
          target: p === rKiller ? rInn[0] : rKiller,
        }),
      ),
      errorOf(() =>
        restricted.g.action(
          p === rKiller ? rInn[1] : rKiller,
          { type: "accuse", target: p },
        ),
      ),
    );
  }
  const direct = fixture(5, {
    winkAccusation: "individual",
    winkAccuseAfterFirst: false,
  });
  confirmAll(direct);
  const dKiller = direct.g.s.killer;
  const dInn = innocents(direct);
  assert.equal(direct.g.view(dKiller).canStartAccusation, true);
  assert.equal(direct.g.view(dInn[0]).canStartAccusation, true);
  const sameErrors = [
    (p: string) => direct.g.action(p, { type: "accuse", target: p }),
    (p: string) => direct.g.action(p, { type: "accuseStart" }),
    (p: string) => direct.g.action(p, { type: "bogus" }),
  ];
  for (const attempt of sameErrors) {
    assert.equal(
      errorOf(() => attempt(dKiller)),
      errorOf(() => attempt(dInn[0])),
    );
  }
  // Killer self-reporting death is an ordinary elimination that ends the game
  // for the innocents, exactly like any killer elimination.
  const selfDie = fixture(5, {
    winkAccusation: "individual",
    winkAccuseAfterFirst: false,
  });
  confirmAll(selfDie);
  const sdKiller = selfDie.g.s.killer;
  selfDie.g.action(sdKiller, { type: "die" });
  assert.equal(selfDie.g.s.phase, "reveal");
  assert.equal(selfDie.g.s.result.winnerSide, "innocents");
  assert.equal(selfDie.g.s.result.reason, "killer_eliminated");
  assert.ok(selfDie.g.s.eliminated.includes(sdKiller));
  // Killer making an individual accusation follows the same wrong-accusation
  // consequence: the accuser is eliminated, which ends the game for innocents.
  const killerAccuse = fixture(6, {
    winkAccusation: "individual",
    winkAccuseAfterFirst: false,
  });
  confirmAll(killerAccuse);
  const kaKiller = killerAccuse.g.s.killer;
  const kaInn = innocents(killerAccuse);
  killerAccuse.g.action(kaKiller, {
    type: "accuse",
    target: kaInn[0],
  });
  assert.equal(killerAccuse.g.s.phase, "reveal");
  assert.equal(killerAccuse.g.s.result.winnerSide, "innocents");
  assert.equal(killerAccuse.g.s.result.reason, "killer_eliminated");
  assert.deepEqual(killerAccuse.g.s.eliminated, [kaKiller]);
  assert.equal(killerAccuse.g.s.lastAccusation.success, false);

  // Innocent flow: restriction, wrong accusation, target validation, correct
  // accusation, elimination and scoring remain unchanged.
  const f = fixture(5, {
    winkAccusation: "individual",
    winkAccuseAfterFirst: true,
  });
  confirmAll(f);
  const { g } = f;
  const killer = g.s.killer;
  const inn = innocents(f);
  assert.throws(() => g.action(inn[0], { type: "accuse", target: killer }));
  g.action(inn[0], { type: "die" });
  assert.equal(g.s.phase, "play");
  assert.equal(g.s.eliminated.length, 1);
  assert.equal(g.s.eliminated[0], inn[0]);
  g.action(inn[1], { type: "accuse", target: inn[2] });
  assert.ok(g.s.eliminated.includes(inn[1]));
  assert.equal(g.s.phase, "play");
  assert.throws(() => g.action(inn[2], { type: "accuse", target: inn[2] }));
  assert.throws(() => g.action(inn[2], { type: "accuse", target: inn[1] }));
  g.action(inn[2], { type: "accuse", target: killer });
  assert.equal(g.s.phase, "reveal");
  assert.equal(g.s.result.winnerSide, "innocents");
  assert.equal(g.s.result.reason, "accused_killer");
  assert.equal(g.s.eliminated.includes(inn[2]), false);
  assert.throws(() => g.action(inn[3], { type: "accuse", target: inn[2] }));
  g.action(f.participants[0], { type: "finish" });
  assert.deepEqual(
    f.result().winners.slice().sort(),
    inn.slice().sort(),
  );
  assert.equal(f.result().scores[killer], 0);
  for (const p of inn) assert.equal(f.result().scores[p], 1);
});

test("wink double accusation is bounded, fixed-deadline, creator-only cancel, and uses equivalent rules for every living role", () => {
  const f = fixture(6, {
    winkAccusation: "double",
    winkAccuseAfterFirst: false,
  });
  confirmAll(f);
  const { g } = f;
  const killer = g.s.killer;
  const inn = innocents(f);
  g.action(inn[0], { type: "accuseStart" });
  assert.equal(g.s.phase, "accuse");
  const first = g.s.accusation;
  assert.equal(first.id, 1);
  assert.equal(first.initiator, inn[0]);
  assert.deepEqual(first.accusers, [inn[0]]);
  assert.equal(g.s.deadline, f.now() + ACCUSATION_MS);
  const fixedDeadline = g.s.deadline;
  assert.equal(g.view(killer).accusation.canJoin, true);
  assert.equal(g.view(inn[2]).accusation.canJoin, true);
  // Advancing time then joining must not extend the fixed accusation deadline.
  f.move(10_000);
  f.advance(0);
  g.action(inn[1], { type: "accuseJoin", accusationId: first.id });
  assert.equal(g.s.deadline, fixedDeadline);
  // Cancel is creator-only and rejected once a second accuser joined.
  assert.throws(() =>
    g.action(inn[1], { type: "accuseCancel", accusationId: first.id }),
  );
  assert.throws(() =>
    g.action(inn[0], { type: "accuseCancel", accusationId: first.id }),
  );
  assert.equal(g.s.phase, "accuse");
  // Both choose the killer: success, accusers stay alive, killer eliminated.
  g.action(inn[0], {
    type: "accuseSelect",
    target: killer,
    accusationId: first.id,
  });
  assert.equal(g.s.phase, "accuse");
  g.action(inn[1], {
    type: "accuseSelect",
    target: killer,
    accusationId: first.id,
  });
  assert.equal(g.s.phase, "reveal");
  assert.equal(g.s.result.winnerSide, "innocents");
  assert.deepEqual(g.s.eliminated, [killer]);
  assert.equal(g.s.scores[killer], 0);
  assert.equal(g.s.scores[inn[0]], 1);
  assert.equal(g.s.scores[inn[1]], 1);

  // Wrong double accusation eliminates both accusers and continues with 6 players.
  const fail = fixture(6, {
    winkAccusation: "double",
    winkAccuseAfterFirst: false,
  });
  confirmAll(fail);
  const failInn = innocents(fail);
  fail.g.action(failInn[0], { type: "accuseStart" });
  const id = fail.g.s.accusation.id;
  fail.g.action(failInn[1], { type: "accuseJoin", accusationId: id });
  fail.g.action(failInn[0], {
    type: "accuseSelect",
    target: failInn[2],
    accusationId: id,
  });
  fail.g.action(failInn[1], {
    type: "accuseSelect",
    target: failInn[3],
    accusationId: id,
  });
  assert.equal(fail.g.s.phase, "play");
  assert.equal(fail.g.s.accusation, null);
  assert.ok(fail.g.s.eliminated.includes(failInn[0]));
  assert.ok(fail.g.s.eliminated.includes(failInn[1]));
  assert.equal(fail.g.s.lastAccusation.success, false);
  assert.equal(fail.g.s.lastAccusation.aborted, false);
  assert.equal(fail.result(), null);

  // Incomplete second accuser at deadline eliminates both (bounded phase).
  const timeout = fixture(6, {
    winkAccusation: "double",
    winkAccuseAfterFirst: false,
  });
  confirmAll(timeout);
  const tInn = innocents(timeout);
  timeout.g.action(tInn[0], { type: "accuseStart" });
  const tId = timeout.g.s.accusation.id;
  timeout.g.action(tInn[1], { type: "accuseJoin", accusationId: tId });
  timeout.g.action(tInn[0], {
    type: "accuseSelect",
    target: tInn[2],
    accusationId: tId,
  });
  timeout.advance(ACCUSATION_MS);
  assert.equal(timeout.g.s.phase, "play");
  assert.ok(timeout.g.s.eliminated.includes(tInn[0]));
  assert.ok(timeout.g.s.eliminated.includes(tInn[1]));
  assert.equal(timeout.g.s.lastAccusation.aborted, false);

  // Missing second accuser at deadline aborts without eliminating anyone.
  const abort = fixture(6, {
    winkAccusation: "double",
    winkAccuseAfterFirst: false,
  });
  confirmAll(abort);
  const aInn = innocents(abort);
  abort.g.action(aInn[0], { type: "accuseStart" });
  abort.advance(ACCUSATION_MS);
  assert.equal(abort.g.s.phase, "play");
  assert.equal(abort.g.s.eliminated.length, 0);
  assert.equal(abort.g.s.lastAccusation.aborted, true);
});

test("wink killer can start, cancel and join accusations with equivalent bounded consequences", () => {
  const started = fixture(6, {
    winkAccusation: "double",
    winkAccuseAfterFirst: false,
    winkTimer: 2,
  });
  confirmAll(started);
  const killer = started.g.s.killer;
  const roundDeadline = started.g.s.deadline;
  started.move(10_000);
  started.g.action(killer, { type: "accuseStart" });
  assert.equal(started.g.s.phase, "accuse");
  assert.equal(started.g.s.accusation.initiator, killer);
  assert.deepEqual(started.g.s.accusation.accusers, [killer]);
  assert.equal(started.g.s.deadline, started.now() + ACCUSATION_MS);
  assert.equal(started.g.view(killer).accusation.canCancel, true);
  assert.equal(started.g.view(innocents(started)[0]).accusation.canJoin, true);
  const id = started.g.s.accusation.id;
  started.g.action(killer, { type: "accuseCancel", accusationId: id });
  assert.equal(started.g.s.phase, "play");
  assert.equal(started.g.s.accusationsStarted, 0);
  assert.equal(started.g.s.lastAccusation.aborted, true);
  assert.equal(started.g.s.deadline, roundDeadline);
  assert.throws(() => started.g.action(killer, { type: "accuseStart" }));

  // A killer joining an accusation gets the same join/select rules; a failed
  // accusation eliminates both accusers (including the killer), which ends the
  // game for the innocents just like any other killer elimination.
  const joined = fixture(6, {
    winkAccusation: "double",
    winkAccuseAfterFirst: false,
  });
  confirmAll(joined);
  const k2 = joined.g.s.killer;
  const inn = innocents(joined);
  joined.g.action(inn[0], { type: "accuseStart" });
  const jid = joined.g.s.accusation.id;
  const fixed = joined.g.s.deadline;
  joined.move(5_000);
  joined.g.action(k2, { type: "accuseJoin", accusationId: jid });
  assert.equal(joined.g.s.deadline, fixed);
  assert.deepEqual(joined.g.s.accusation.accusers, [inn[0], k2]);
  joined.g.action(inn[0], {
    type: "accuseSelect",
    target: inn[1],
    accusationId: jid,
  });
  joined.g.action(k2, {
    type: "accuseSelect",
    target: inn[2],
    accusationId: jid,
  });
  assert.equal(joined.g.s.phase, "reveal");
  assert.equal(joined.g.s.result.winnerSide, "innocents");
  assert.equal(joined.g.s.result.reason, "killer_eliminated");
  assert.equal(joined.g.s.lastAccusation.success, false);
  assert.ok(joined.g.s.eliminated.includes(inn[0]));
  assert.ok(joined.g.s.eliminated.includes(k2));
  for (const p of inn) assert.equal(joined.g.s.scores[p], 1);
  assert.equal(joined.g.s.scores[k2], 0);
});

test("wink repeated accusations and cancels are bounded and do not freeze the round timer", () => {
  const f = fixture(
    6,
    { winkAccusation: "double", winkAccuseAfterFirst: false, winkTimer: 2 },
  );
  confirmAll(f);
  const { g } = f;
  const inn = innocents(f);
  assert.equal(g.s.phase, "play");
  const roundDeadline = g.s.deadline;
  assert.equal(roundDeadline, f.now() + 120_000);
  // Consume 30s of play.
  f.advance(30_000);
  assert.equal(g.s.deadline, roundDeadline);
  // First initiator cancels; same initiator cannot start again.
  g.action(inn[0], { type: "accuseStart" });
  const id1 = g.s.accusation.id;
  assert.throws(() =>
    g.action(inn[0], { type: "accuseJoin", accusationId: id1 }),
  );
  g.action(inn[0], { type: "accuseCancel", accusationId: id1 });
  assert.equal(g.s.phase, "play");
  assert.equal(g.s.accusationsStarted, 0);
  assert.equal(g.s.lastAccusation.aborted, true);
  assert.throws(() => g.action(inn[0], { type: "accuseStart" }));
  // Remaining play time restored, not reset.
  assert.equal(g.s.deadline, f.now() + 90_000);
  // Unjoined attempts keep the shared budget, with a play interval between them.
  assert.throws(() => g.action(inn[1], { type: "accuseStart" }));
  f.advance(WINK_ACCUSATION_COOLDOWN_MS);
  g.action(inn[1], { type: "accuseStart" });
  const id2 = g.s.accusation.id;
  assert.notEqual(id2, id1);
  // A timeout without a partner preserves the shared budget.
  f.advance(ACCUSATION_MS);
  assert.equal(g.s.phase, "play");
  assert.equal(g.s.accusationsStarted, 0);
  assert.equal(g.s.deadline, f.now() + 90_000 - WINK_ACCUSATION_COOLDOWN_MS);
  f.advance(WINK_ACCUSATION_COOLDOWN_MS);
  g.action(inn[2], { type: "accuseStart" });
  g.action(inn[2], { type: "accuseCancel", accusationId: g.s.accusation.id });
  assert.equal(g.s.accusationsStarted, 0);
  assert.equal(g.view(inn[0]).accusationsRemaining, MAX_ACCUSATIONS);
  // The cooldown still applies to a fresh initiator.
  assert.throws(() => g.action(inn[3], { type: "accuseStart" }));
  assert.equal(g.s.phase, "play");
  // The round timer resumes and finally expires normally.
  f.advance(90_000 - WINK_ACCUSATION_COOLDOWN_MS * 2 - 1);
  assert.equal(g.s.phase, "play");
  f.advance(1);
  assert.equal(g.s.phase, "reveal");
  assert.equal(g.s.result.reason, "timer_expired");
  assert.equal(g.s.result.winnerSide, "killer");
});

test("wink rejects stale accusation commands by id and by Room key", () => {
  const f = fixture(6, {
    winkAccusation: "double",
    winkAccuseAfterFirst: false,
  });
  confirmAll(f);
  const { g } = f;
  const inn = innocents(f);
  g.action(inn[0], { type: "accuseStart" });
  const oldId = g.s.accusation.id;
  g.action(inn[0], { type: "accuseCancel", accusationId: oldId });
  f.advance(WINK_ACCUSATION_COOLDOWN_MS);
  g.action(inn[1], { type: "accuseStart" });
  const newId = g.s.accusation.id;
  assert.notEqual(newId, oldId);
  assert.throws(() =>
    g.action(inn[2], { type: "accuseJoin", accusationId: oldId }),
  );
  assert.throws(() =>
    g.action(inn[0], { type: "accuseSelect", target: inn[3], accusationId: oldId }),
  );
  assert.throws(() =>
    g.action(inn[0], { type: "accuseCancel", accusationId: oldId }),
  );
  assert.equal(g.s.accusation.id, newId);
  assert.equal(g.s.accusation.accusers.length, 1);
  // A valid join with the current id works.
  g.action(inn[2], { type: "accuseJoin", accusationId: newId });
  assert.equal(g.s.accusation.accusers.length, 2);

  const store = new Store(":memory:");
  try {
    const room = new Room(store, "wink-host");
    const host = room.join("s1", { name: "Host", hostCode: "wink-host" });
    const ps = [host];
    for (let i = 0; i < 5; i++)
      ps.push(room.join("s" + (i + 2), { name: "P" + i }));
    room.command(host.id, {
      type: "start",
      game: "wink",
      participants: ps.map((p) => p.id),
      judge: null,
      settings: {
        ...defaultSettings,
        winkAccuseAfterFirst: false,
        winkAccusation: "double",
      },
    });
    const confirmKey = room.key();
    for (const p of ps) {
      room.command(p.id, {
        matchId: room.match!.id,
        key: confirmKey,
        type: "confirm",
      });
    }
    const killer = room.game!.s.killer;
    const inn = ps.filter((p) => p.id !== killer);
    const startKey = room.key();
    room.command(inn[0].id, {
      matchId: room.match!.id,
      key: startKey,
      type: "accuseStart",
    });
    const accusationId = room.game!.s.accusation.id;
    // Old play-phase key is rejected after starting the accusation.
    assert.throws(() =>
      room.command(inn[1].id, {
        matchId: room.match!.id,
        key: startKey,
        type: "accuseJoin",
        accusationId,
      }),
    );
    // The open accusation window keeps one stable key across join/select so
    // simultaneous valid actions from the same rendered state succeed.
    const joinKey = room.key();
    assert.notEqual(joinKey, startKey);
    room.command(inn[1].id, {
      matchId: room.match!.id,
      key: joinKey,
      type: "accuseJoin",
      accusationId,
    });
    assert.equal(room.key(), joinKey);
    room.command(inn[0].id, {
      matchId: room.match!.id,
      key: joinKey,
      type: "accuseSelect",
      target: killer,
      accusationId,
    });
    assert.equal(room.key(), joinKey);
    room.command(inn[1].id, {
      matchId: room.match!.id,
      key: joinKey,
      type: "accuseSelect",
      target: killer,
      accusationId,
    });
    assert.equal(room.game!.s.phase, "reveal");
    assert.equal(room.game!.s.result.winnerSide, "innocents");
    assert.notEqual(room.key(), joinKey);
  } finally {
    store.close();
  }
});

test("wink uses role-independent disconnect pauses with bounded recovery and equal action access", () => {
  const killPause = fixture(5, { winkAccuseAfterFirst: false }, {});
  confirmAll(killPause);
  const k = killPause.g.s.killer;
  const killReason = (killPause.g as any).disconnectPauseReason(k);
  const innocentPause = fixture(5, { winkAccuseAfterFirst: false }, {});
  confirmAll(innocentPause);
  const victim = innocents(innocentPause)[0];
  const innocentReason = (innocentPause.g as any).disconnectPauseReason(victim);
  assert.equal(typeof killReason, "string");
  assert.ok(killReason.length > 0);
  assert.equal(killReason, innocentReason);
  for (const forbidden of ["القاتل", "killer", "برّي", "innocent"]) {
    assert.equal(killReason.includes(forbidden), false);
  }
  // Dead players and nonparticipants do not trigger the living-player pause.
  const deadHook = fixture(5, { winkAccuseAfterFirst: false }, {});
  confirmAll(deadHook);
  const deadVictim = innocents(deadHook)[0];
  deadHook.g.action(deadVictim, { type: "die" });
  assert.equal(
    (deadHook.g as any).disconnectPauseReason(deadVictim),
    null,
  );
  assert.equal(
    (deadHook.g as any).disconnectPauseReason("observer"),
    null,
  );
  // Bounded policy: resume is blocked for the same period regardless of role,
  // then allowed after the fixed grace period or as soon as living reconnect.
  for (const [f, offline] of [
    [killPause, k],
    [innocentPause, victim],
  ] as const) {
    const connected = (id: string) => id !== offline;
    assert.equal((f.g as any).canResume(connected), false);
    f.move(29_999);
    assert.equal((f.g as any).canResume(connected), false);
    f.move(1);
    assert.equal((f.g as any).canResume(connected), true);
    assert.equal((f.g as any).canResume(() => true), true);
  }
  // Engine actions and timers are not selectively blocked for a hidden role.
  const offlineKiller = fixture(
    5,
    { winkAccuseAfterFirst: false },
    {},
  );
  confirmAll(offlineKiller);
  const ok = offlineKiller.g.s.killer;
  const okVictim = innocents(offlineKiller)[0];
  offlineKiller.setConnected(ok, false);
  offlineKiller.g.action(okVictim, { type: "die" });
  assert.deepEqual(offlineKiller.g.s.eliminated, [okVictim]);
  for (const offlineRole of ["killer", "innocent"] as const) {
    const timed = fixture(
      5,
      { winkTimer: 2, winkAccuseAfterFirst: false },
    );
    confirmAll(timed);
    const target =
      offlineRole === "killer"
        ? timed.g.s.killer
        : innocents(timed)[0];
    timed.setConnected(target, false);
    timed.move(120_000);
    assert.equal(timed.g.tick(), true);
    assert.equal(timed.g.s.phase, "reveal");
    assert.equal(timed.g.s.result.reason, "timer_expired");
  }

  const store = new Store(":memory:");
  try {
    let clock = 100_000;
    const room = new Room(store, "wink-host");
    room.now = () => clock;
    const hostJoin = room.join("s1", {
      name: "Host",
      hostCode: "wink-host",
    });
    const joins = [hostJoin];
    for (let i = 0; i < 4; i++)
      joins.push(room.join("s" + (i + 2), { name: "P" + i }));
    room.command(hostJoin.id, {
      type: "start",
      game: "wink",
      participants: joins.map((j) => j.id),
      judge: null,
      settings: {
        ...defaultSettings,
        winkTimer: 0,
        winkAccuseAfterFirst: false,
      },
    });
    const confirmKey = room.key();
    for (const join of joins) {
      room.command(join.id, {
        matchId: room.match!.id,
        key: confirmKey,
        type: "confirm",
      });
    }
    const killerId = room.game!.s.killer;
    const killerSocket = room.connections.get(killerId)!;
    assert.equal(room.game!.s.deadline, null);
    // Disconnecting any living player pauses with the same generic reason.
    room.disconnect(killerId, killerSocket, false);
    assert.equal(room.paused, true);
    assert.equal(room.pauseReason.includes("القاتل"), false);
    assert.equal(room.view(hostJoin.id).paused, true);
    assert.equal(room.view(hostJoin.id).game.killer, undefined);
    assert.throws(() => room.command(hostJoin.id, { type: "resume" }));
    // Persistence/recovery keeps the paused match and hides the killer.
    const restored = new Room(store, "wink-host");
    restored.now = () => clock;
    assert.equal(restored.paused, true);
    assert.equal(restored.view(hostJoin.id).game.killer, undefined);
    assert.throws(() => restored.command(hostJoin.id, { type: "resume" }));
    // After grace, resuming with living players absent closes the round privately.
    clock += 30_000;
    restored.command(hostJoin.id, { type: "resume" });
    assert.equal(restored.paused, false);
    assert.equal(restored.view(hostJoin.id).game.killer, undefined);
    restored.tick();
    assert.equal(restored.match, null);
    assert.deepEqual(restored.view(hostJoin.id).lastResult.winners, []);

    // Reconnect within the grace period resumes the same way.
    const store2 = new Store(":memory:");
    try {
      let t = 100_000;
      const room2 = new Room(store2, "wink-host");
      room2.now = () => t;
      const host2 = room2.join("s1", {
        name: "Host",
        hostCode: "wink-host",
      });
      const joins2 = [host2];
      for (let i = 0; i < 4; i++)
        joins2.push(room2.join("s" + (i + 2), { name: "P" + i }));
      room2.command(host2.id, {
        type: "start",
        game: "wink",
        participants: joins2.map((j) => j.id),
        judge: null,
        settings: {
          ...defaultSettings,
          winkTimer: 0,
          winkAccuseAfterFirst: false,
        },
      });
      const key2 = room2.key();
      for (const j of joins2)
        room2.command(j.id, {
          matchId: room2.match!.id,
          key: key2,
          type: "confirm",
        });
      const k2 = room2.game!.s.killer;
      const k2Join = joins2.find((j) => j.id === k2)!;
      room2.disconnect(k2, room2.connections.get(k2)!, false);
      assert.equal(room2.paused, true);
      t += 5_000;
      room2.join("reconnected", { credential: k2Join.credential });
      room2.command(host2.id, { type: "resume" });
      assert.equal(room2.paused, false);
      assert.equal(room2.game!.s.phase, "play");
    } finally {
      store2.close();
    }
  } finally {
    store.close();
  }
});

test("wink recovers from three unjoined accusations or ends privately after a prolonged absence", () => {
  for (const reconnect of [false, true]) {
    const store = new Store(":memory:");
    try {
      let clock = 100_000;
      const room = new Room(store, "wink-host");
      room.now = () => clock;
      const players = Array.from({ length: 6 }, (_, i) =>
        room.join("socket-" + i, { name: "Player " + i, hostCode: i ? undefined : "wink-host" }),
      );
      const ids = players.map(p => p.id);
      const host = ids[0];
      const act = (id: string, type: string, extra = {}) =>
        room.command(id, { type, key: room.key(), matchId: room.match?.id, ...extra });
      act(host, "start", { game: "wink", participants: ids, judge: null, settings: defaultSettings });
      for (const id of ids) act(id, "confirm");
      const killer = room.game!.s.killer as string;
      const innocent = ids.filter(id => id !== killer);
      act(innocent[0], "die");
      for (const id of [killer, innocent[1], innocent[2]]) {
        act(id, "accuseStart");
        clock += ACCUSATION_MS;
        room.tick();
        clock += 10_000;
        room.tick();
      }
      room.disconnect(killer, room.connections.get(killer)!, false);
      assert.throws(() => act(host, "resume"));
      clock += 30_000;
      if (reconnect)
        room.join("returning", { credential: players[ids.indexOf(killer)].credential });
      act(host, "resume");
      room.tick();
      if (!reconnect) {
        assert.equal(room.match, null);
        assert.deepEqual(room.view(host).lastResult.winners, []);
        assert.ok(room.view(host).players.every(p => p.points === 0));
      } else {
        assert.equal(room.view(host).game.killer, undefined);
        assert.equal(room.view(innocent[3]).game.accusationsRemaining, 3);
        act(innocent[3], "accuseStart");
        act(innocent[4], "accuseJoin");
        act(innocent[3], "accuseSelect", { target: killer });
        act(innocent[4], "accuseSelect", { target: killer });
        act(host, "finish");
        assert.deepEqual(room.view(host).lastResult.winners, innocent);
        assert.throws(() => act(host, "finish"));
        for (const player of room.view(host).players)
          assert.equal(player.points, innocent.includes(player.id) ? 1 : 0);
      }
    } finally {
      store.close();
    }
  }
});

test("wink keeps a legitimate untimed endgame after both kinds of double-accusation limit", () => {
  for (const limit of ["shared", "per-player"]) {
    const f = fixture(limit === "shared" ? 10 : 4, { winkAccuseAfterFirst: false });
    confirmAll(f);
    const { g } = f;
    const killer = g.s.killer;
    const inn = innocents(f);
    if (limit === "shared") {
      for (let i = 0; i < MAX_ACCUSATIONS; i++) {
        g.action(inn[2 * i], { type: "accuseStart" });
        g.action(inn[2 * i + 1], { type: "accuseJoin" });
        f.advance(ACCUSATION_MS);
      }
      assert.equal(g.s.accusationsStarted, MAX_ACCUSATIONS);
    } else {
      for (const id of f.participants) {
        g.action(id, { type: "accuseStart" });
        g.action(id, { type: "accuseCancel" });
        f.advance(WINK_ACCUSATION_COOLDOWN_MS);
      }
      assert.equal(g.s.accusationsStarted, 0);
    }
    const accuser = inn.at(-1)!;
    assert.equal(g.view(accuser).mode, "individual");
    assert.equal(g.view(killer).mode, "individual");
    assert.throws(() => g.action(accuser, { type: "accuseStart" }));
    g.action(accuser, { type: "accuse", target: killer });
    assert.equal(g.s.result.winnerSide, "innocents");
  }
});
