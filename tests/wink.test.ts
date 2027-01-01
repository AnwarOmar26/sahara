import { test } from "node:test";
import assert from "node:assert/strict";
import { makeGame } from "../server/games/index.ts";
import { defaultSettings, type GameId } from "../shared/catalog.ts";
import type { Game } from "../server/games/base.ts";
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
  // Untimed play is playable; killer's die attempt is generic and side-effect free.
  assert.throws(
    () => g.action(killer, { type: "die" }),
    /هالحركة مش متاحة/,
  );
  assert.equal(g.s.phase, "play");
  assert.equal(g.s.eliminated.length, 0);
  // Victim reports death.
  const victim = innocents(f)[0];
  g.action(victim, { type: "die" });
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

test("wink individual accusation validates targets, blocks killer abuse generically, and scores correctly", () => {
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
  // Killer cannot accuse, die, or probe through rejected actions.
  for (const action of [
    { type: "die" },
    { type: "accuse", target: inn[1] },
    { type: "accuse", target: killer },
    { type: "accuseStart" },
  ]) {
    let message = "";
    try {
      g.action(killer, action);
    } catch (e) {
      message = (e as Error).message;
    }
    assert.equal(message, "هالحركة مش متاحة");
  }
  assert.equal(g.s.phase, "play");
  assert.equal(g.s.eliminated.length, 1);
  assert.equal(g.s.eliminated[0], inn[0]);
  // Innocent wrong accusation eliminates the accuser.
  g.action(inn[1], { type: "accuse", target: inn[2] });
  assert.ok(g.s.eliminated.includes(inn[1]));
  assert.equal(g.s.phase, "play");
  // Innocent self-target and dead targets are rejected.
  assert.throws(() => g.action(inn[2], { type: "accuse", target: inn[2] }));
  assert.throws(() => g.action(inn[2], { type: "accuse", target: inn[1] }));
  // Correct accusation wins for all innocents and leaves the accuser alive.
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

test("wink double accusation is bounded, fixed-deadline, creator-only cancel, and killer cannot participate", () => {
  const f = fixture(6, {
    winkAccusation: "double",
    winkAccuseAfterFirst: false,
  });
  confirmAll(f);
  const { g } = f;
  const killer = g.s.killer;
  const inn = innocents(f);
  // Killer cannot start, join, select, cancel, or die; state unchanged.
  const before = JSON.stringify({
    phase: g.s.phase,
    eliminated: g.s.eliminated,
    deadline: g.s.deadline,
    accusation: g.s.accusation,
  });
  for (const action of [
    { type: "accuseStart" },
    { type: "die" },
  ]) {
    assert.throws(() => g.action(killer, action), /هالحركة مش متاحة/);
  }
  assert.equal(
    JSON.stringify({
      phase: g.s.phase,
      eliminated: g.s.eliminated,
      deadline: g.s.deadline,
      accusation: g.s.accusation,
    }),
    before,
  );
  g.action(inn[0], { type: "accuseStart" });
  assert.equal(g.s.phase, "accuse");
  const first = g.s.accusation;
  assert.equal(first.id, 1);
  assert.equal(first.initiator, inn[0]);
  assert.deepEqual(first.accusers, [inn[0]]);
  assert.equal(g.s.deadline, f.now() + ACCUSATION_MS);
  const fixedDeadline = g.s.deadline;
  // Killer cannot join or select in an accusation either.
  assert.throws(
    () => g.action(killer, { type: "accuseJoin", accusationId: first.id }),
    /هالحركة مش متاحة/,
  );
  assert.equal(g.s.accusation.accusers.length, 1);
  // Advancing time then joining must not extend the fixed accusation deadline.
  f.move(10_000);
  f.advance(0);
  g.action(inn[1], { type: "accuseJoin", accusationId: first.id });
  assert.equal(g.s.deadline, fixedDeadline);
  assert.throws(
    () =>
      g.action(killer, {
        type: "accuseSelect",
        target: inn[2],
        accusationId: first.id,
      }),
    /هالحركة مش متاحة/,
  );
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
  assert.equal(g.s.accusationsStarted, 1);
  assert.equal(g.s.lastAccusation.aborted, true);
  assert.throws(() => g.action(inn[0], { type: "accuseStart" }));
  // Remaining play time restored, not reset.
  assert.equal(g.s.deadline, f.now() + 90_000);
  // Second and third initiators consume the bounded phase budget.
  g.action(inn[1], { type: "accuseStart" });
  const id2 = g.s.accusation.id;
  assert.notEqual(id2, id1);
  // Canceling after timeout also consumes the attempt.
  f.advance(ACCUSATION_MS);
  assert.equal(g.s.phase, "play");
  assert.equal(g.s.accusationsStarted, 2);
  assert.equal(g.s.deadline, f.now() + 90_000);
  g.action(inn[2], { type: "accuseStart" });
  g.action(inn[2], { type: "accuseCancel", accusationId: g.s.accusation.id });
  assert.equal(g.s.accusationsStarted, MAX_ACCUSATIONS);
  assert.equal(g.view(inn[0]).accusationsRemaining, 0);
  // Fourth innocent cannot open another accusation.
  assert.throws(() => g.action(inn[3], { type: "accuseStart" }));
  assert.equal(g.s.phase, "play");
  // The round timer resumes and finally expires normally.
  f.advance(90_000 - 1);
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
    for (const p of ps) {
      const key = room.key();
      room.command(p.id, {
        matchId: room.match!.id,
        key,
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
    // Old key is rejected after starting the accusation.
    assert.throws(() =>
      room.command(inn[1].id, {
        matchId: room.match!.id,
        key: startKey,
        type: "accuseJoin",
        accusationId,
      }),
    );
    // Current key joins; then the old key is stale for the joined/select state.
    const joinKey = room.key();
    room.command(inn[1].id, {
      matchId: room.match!.id,
      key: joinKey,
      type: "accuseJoin",
      accusationId,
    });
    assert.throws(() =>
      room.command(inn[0].id, {
        matchId: room.match!.id,
        key: startKey,
        type: "accuseSelect",
        target: killer,
        accusationId,
      }),
    );
    const selectKey = room.key();
    room.command(inn[0].id, {
      matchId: room.match!.id,
      key: selectKey,
      type: "accuseSelect",
      target: killer,
      accusationId,
    });
    assert.throws(() =>
      room.command(inn[1].id, {
        matchId: room.match!.id,
        key: joinKey,
        type: "accuseSelect",
        target: killer,
        accusationId,
      }),
    );
    const selectKey2 = room.key();
    room.command(inn[1].id, {
      matchId: room.match!.id,
      key: selectKey2,
      type: "accuseSelect",
      target: killer,
      accusationId,
    });
    assert.equal(room.game!.s.phase, "reveal");
    assert.equal(room.game!.s.result.winnerSide, "innocents");
  } finally {
    store.close();
  }
});

test("wink handles disconnected killer in engine and Room pause/resume including untimed games", () => {
  const f = fixture(5, { winkAccuseAfterFirst: false }, {});
  confirmAll(f);
  const killer = f.g.s.killer;
  assert.equal(f.g.s.deadline, null);
  f.setConnected(killer, false);
  // Engine blocks progress while the essential role is offline, even untimed.
  assert.equal(f.advance(1_000_000), false);
  assert.equal(f.g.s.phase, "play");
  assert.equal(f.g.s.eliminated.length, 0);
  const victim = innocents(f)[0];
  assert.throws(() => f.g.action(victim, { type: "die" }));
  assert.equal(f.g.s.phase, "play");
  assert.equal(f.g.s.eliminated.length, 0);
  // Generic pause reason does not name the hidden role.
  const reason = (f.g as any).disconnectPauseReason(killer);
  assert.equal(typeof reason, "string");
  assert.equal(reason.includes("القاتل"), false);
  assert.equal(reason.includes("killer"), false);
  assert.equal((f.g as any).disconnectPauseReason(victim), null);
  assert.equal((f.g as any).canResume(() => false), false);
  assert.equal((f.g as any).canResume(() => true), true);
  f.setConnected(killer, true);
  assert.equal((f.g as any).canResume(() => true), true);
  f.g.action(victim, { type: "die" });
  assert.equal(f.g.s.eliminated.length, 1);

  const store = new Store(":memory:");
  try {
    const room = new Room(store, "wink-host");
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
    for (let i = 0; i < joins.length; i++) {
      room.command(joins[i].id, {
        matchId: room.match!.id,
        key: room.key(),
        type: "confirm",
      });
    }
    const killerId = room.game!.s.killer;
    const killerIndex = joins.findIndex((j) => j.id === killerId);
    assert.equal(room.game!.s.deadline, null);
    // Disconnecting the killer pauses automatically with a generic reason.
    room.disconnect(killerId, "s" + (killerIndex === 0 ? "1" : killerIndex + 1), false);
    assert.equal(room.paused, true);
    assert.equal(room.pauseReason.includes("القاتل"), false);
    assert.equal(room.view(hostJoin.id).paused, true);
    assert.equal(room.view(hostJoin.id).game.killer, undefined);
    assert.throws(() => room.command(hostJoin.id, { type: "resume" }));
    // Persistence/recovery keeps the paused match and hides the killer.
    const restored = new Room(store, "wink-host");
    assert.equal(restored.paused, true);
    assert.equal(restored.view(hostJoin.id).game.killer, undefined);
    assert.throws(() => restored.command(hostJoin.id, { type: "resume" }));
    // Reconnect killer and host identity, then resume untimed play.
    restored.join("r-host", { credential: hostJoin.credential });
    restored.join("r-killer", {
      credential: joins[killerIndex].credential,
    });
    assert.equal(restored.game!.s.deadline, null);
    restored.command(hostJoin.id, { type: "resume" });
    assert.equal(restored.paused, false);
    assert.equal(restored.game!.s.phase, "play");
    assert.equal(restored.game!.s.deadline, null);
    assert.equal(restored.view(hostJoin.id).game.killer, undefined);
  } finally {
    store.close();
  }
});
