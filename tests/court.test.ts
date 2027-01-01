import { test } from "node:test";
import assert from "node:assert/strict";
import { makeGame } from "../server/games/index.ts";
import { defaultSettings, type GameId } from "../shared/catalog.ts";
import type { Game } from "../server/games/base.ts";
import { courtBank } from "../server/banks.ts";
import { Store } from "../server/store.ts";
import { Room } from "../server/room.ts";

const PROSECUTION_MS = 30_000;
const DEFENSE_MS = 30_000;
const DEFENDANT_MS = 20_000;
const VOTE_MS = 15_000;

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
    settings: { ...defaultSettings, rounds: 2, ...settings },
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
  const g = makeGame("court" as GameId, c as any) as Game;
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

function advanceToVote(f: ReturnType<typeof fixture>) {
  const { g } = f;
  g.action(g.s.roles.prosecutor, { type: "finishSpeech" });
  assert.equal(g.s.phase, "courtDefense");
  g.action(g.s.roles.defense, { type: "finishSpeech" });
  assert.equal(g.s.phase, "courtDefendant");
  g.action(g.s.roles.defendant, { type: "finishSpeech" });
  assert.equal(g.s.phase, "courtVote");
}

function finishSpeaking(f: ReturnType<typeof fixture>) {
  const { g } = f;
  if (g.s.phase === "courtProsecution")
    g.action(g.s.roles.prosecutor, { type: "finishSpeech" });
  if (g.s.phase === "courtDefense")
    g.action(g.s.roles.defense, { type: "finishSpeech" });
  if (g.s.phase === "courtDefendant")
    g.action(g.s.roles.defendant, { type: "finishSpeech" });
}

test("court has only prosecutor, defense, defendant and jury, rotates roles fairly and hides surprise evidence", () => {
  assert.ok(courtBank.length >= 150);
  const f = fixture(5, { rounds: 5 });
  const { g } = f;
  assert.equal(g.s.phase, "courtProsecution");
  assert.deepEqual(Object.keys(g.s.roles).sort(), [
    "defendant",
    "defense",
    "prosecutor",
  ]);
  assert.equal("judge" in g.s.roles, false);
  assert.deepEqual(g.s.roles, {
    prosecutor: "p0",
    defense: "p1",
    defendant: "p2",
  });
  assert.deepEqual(g.s.jury, ["p3", "p4"]);
  assert.equal(g.view("p0").speaker, "p0");
  assert.equal(g.view("p0").phase, "courtProsecution");
  assert.equal(g.view("p0").deadline, f.now() + PROSECUTION_MS);
  const fullEvidence = g.s.case.evidence as string[];
  const initial = fullEvidence.slice(0, -1);
  const surprise = fullEvidence[fullEvidence.length - 1];
  const roles: Record<string, string> = {
    p0: "prosecutor",
    p1: "defense",
    p2: "defendant",
    p3: "juror",
    p4: "juror",
  };
  for (const [id, role] of Object.entries(roles)) {
    const v = g.view(id);
    assert.equal(v.role, role);
    assert.deepEqual(v.case.evidence, initial);
    assert.equal(v.surpriseRevealed, false);
    assert.equal(JSON.stringify(v).includes(surprise), false);
    assert.equal(v.canFinishSpeech, id === "p0");
  }
  const display = g.view(null);
  assert.equal(display.role, "spectator");
  assert.deepEqual(display.case.evidence, initial);
  assert.equal(JSON.stringify(display).includes(surprise), false);
  assert.equal(g.view("p0").canFinishSpeech, true);
  assert.throws(() => g.action("p1", { type: "finishSpeech" }));
  assert.throws(() => g.action("p3", { type: "finishSpeech" }));
  assert.throws(() => g.action("p0", { type: "openVote" }));
  assert.throws(() => g.action("p0", { type: "vote", verdict: "guilty" }));

  // Defense and defendant phases advance; surprise only appears at defendant.
  g.action("p0", { type: "finishSpeech" });
  assert.equal(g.s.phase, "courtDefense");
  assert.equal(g.view("p0").speaker, "p1");
  assert.equal(g.view("p1").canFinishSpeech, true);
  assert.equal(g.view("p0").canFinishSpeech, false);
  assert.equal(JSON.stringify(g.view("p1")).includes(surprise), false);
  g.action("p1", { type: "finishSpeech" });
  assert.equal(g.s.phase, "courtDefendant");
  assert.equal(g.view("p0").speaker, "p2");
  assert.equal(g.view("p2").canFinishSpeech, true);
  assert.equal(g.view("p0").surpriseRevealed, true);
  for (const id of [...f.participants, null]) {
    const v = g.view(id);
    assert.equal(v.surpriseRevealed, true);
    assert.deepEqual(v.case.evidence, fullEvidence);
    assert.equal(JSON.stringify(v).includes(surprise), true);
  }
  // Advance through the remaining phases and record fair role rotation.
  const roleHistory: Record<string, string[]>[] = [];
  const record = () => {
    roleHistory.push({ ...g.s.roles });
  };
  for (let round = 1; round <= 5; round++) {
    record();
    if (g.s.phase === "courtProsecution") finishSpeaking(f);
    if (g.s.phase === "courtDefense") finishSpeaking(f);
    if (g.s.phase === "courtDefendant") finishSpeaking(f);
    if (round < 5) {
      assert.equal(g.s.phase, "courtVote");
      for (const j of g.s.jury) g.action(j, { type: "vote", verdict: "guilty" });
      assert.equal(g.s.phase, "courtVerdict");
      g.action("p0", { type: "next" });
      assert.equal(g.s.round, round + 1);
    }
  }
  assert.deepEqual(
    roleHistory.map((r) => r.prosecutor),
    ["p0", "p1", "p2", "p3", "p4"],
  );
  assert.deepEqual(
    roleHistory.map((r) => r.defense),
    ["p1", "p2", "p3", "p4", "p0"],
  );
  assert.deepEqual(
    roleHistory.map((r) => r.defendant),
    ["p2", "p3", "p4", "p0", "p1"],
  );
  assert.throws(() => fixture(4));
  assert.throws(() => fixture(5, { rounds: 0 }));
  assert.throws(() => fixture(5, { rounds: 21 }));
  assert.throws(() => fixture(5, { courtProsecutionSeconds: 9 }));
  assert.throws(() => fixture(5, { courtDefenseSeconds: 121 }));
  assert.throws(() => fixture(5, { courtDefendantSeconds: 9 }));
  assert.throws(() => fixture(5, { courtVoteSeconds: 4 }));
  assert.throws(() => fixture(5, { courtVoteSeconds: 121 }));
});

test("court speaking phases use 30/30/20/15 defaults, remain configurable, and deadlines apply inside actions", () => {
  const f = fixture(5);
  const { g } = f;
  assert.equal(g.s.deadline, f.now() + PROSECUTION_MS);
  f.move(5_000);
  g.action("p0", { type: "finishSpeech" });
  assert.equal(g.s.phase, "courtDefense");
  assert.equal(g.s.deadline, f.now() + DEFENSE_MS);
  assert.equal(g.view("p0").speaker, "p1");
  f.move(DEFENSE_MS);
  // Deadline arriving inside defense action advances phase then rejects.
  assert.throws(() => g.action("p1", { type: "finishSpeech" }));
  assert.equal(g.s.phase, "courtDefendant");
  assert.equal(g.s.deadline, f.now() + DEFENDANT_MS);
  assert.equal(g.view("p0").speaker, "p2");
  g.action("p2", { type: "finishSpeech" });
  assert.equal(g.s.phase, "courtVote");
  assert.equal(g.s.deadline, f.now() + VOTE_MS);
  assert.equal(g.view("p2").canFinishSpeech, false);

  const timeout = fixture(5);
  timeout.advance(PROSECUTION_MS);
  assert.equal(timeout.g.s.phase, "courtDefense");
  timeout.advance(DEFENSE_MS);
  assert.equal(timeout.g.s.phase, "courtDefendant");
  assert.equal(timeout.g.view("p0").surpriseRevealed, true);
  timeout.advance(DEFENDANT_MS);
  assert.equal(timeout.g.s.phase, "courtVote");
  assert.equal(timeout.g.s.deadline, timeout.now() + VOTE_MS);
  timeout.move(VOTE_MS);
  assert.throws(() =>
    timeout.g.action("p3", { type: "vote", verdict: "guilty" }),
  );
  assert.equal(timeout.g.s.phase, "courtVerdict");
  assert.equal(timeout.g.s.tie, true);
  assert.equal(timeout.g.s.verdict, "innocent");
  assert.deepEqual(timeout.g.s.counts, { guilty: 0, innocent: 0 });

  const custom = fixture(5, {
    courtProsecutionSeconds: 12,
    courtDefenseSeconds: 14,
    courtDefendantSeconds: 16,
    courtVoteSeconds: 18,
  });
  assert.equal(custom.g.s.deadline, custom.now() + 12_000);
  custom.g.action("p0", { type: "finishSpeech" });
  assert.equal(custom.g.s.deadline, custom.now() + 14_000);
  custom.g.action("p1", { type: "finishSpeech" });
  assert.equal(custom.g.s.deadline, custom.now() + 16_000);
  custom.g.action("p2", { type: "finishSpeech" });
  assert.equal(custom.g.s.deadline, custom.now() + 18_000);
});

test("court publishes aggregate jury results only, has no individual juror scoring and handles ties", () => {
  const f = fixture(6, { rounds: 2 });
  const { g } = f;
  assert.deepEqual(g.s.roles, {
    prosecutor: "p0",
    defense: "p1",
    defendant: "p2",
  });
  assert.deepEqual(g.s.jury, ["p3", "p4", "p5"]);
  advanceToVote(f);
  assert.equal(g.s.phase, "courtVote");
  assert.equal(g.view("p3").canVote, true);
  assert.equal(g.view("p3").voted, false);
  assert.equal(g.view("p3").votesReceived, 0);
  assert.equal(g.view("p3").connectedJury, 3);
  assert.equal(g.view("p3").juryTotal, 3);
  const voteViews = ["p3", "p4", "p5", "p0", "p1", null].map((id) =>
    g.view(id),
  );
  for (const v of voteViews) {
    assert.equal("myVote" in v, false);
    assert.equal("votes" in v, false);
    assert.equal("counts" in v, false);
    assert.equal("verdict" in v, false);
    assert.equal(JSON.stringify(v).includes("guilty"), false);
    assert.equal(JSON.stringify(v).includes("innocent"), false);
    assert.equal("surpriseRevealed" in v, true);
  }
  assert.throws(() => g.action("p0", { type: "vote", verdict: "guilty" }));
  assert.throws(() => g.action("p3", { type: "vote", verdict: "maybe" }));
  g.action("p3", { type: "vote", verdict: "guilty" });
  assert.equal(g.s.phase, "courtVote");
  assert.equal(g.view("p4").votesReceived, 1);
  assert.equal(JSON.stringify(g.view("p4")).includes("guilty"), false);
  g.action("p4", { type: "vote", verdict: "innocent" });
  assert.equal(g.s.phase, "courtVote");
  g.action("p5", { type: "vote", verdict: "guilty" });
  assert.equal(g.s.phase, "courtVerdict");
  assert.equal(g.s.verdict, "guilty");
  assert.equal(g.s.tie, false);
  assert.deepEqual(g.s.counts, { guilty: 2, innocent: 1 });
  assert.deepEqual(g.s.roundPoints, {
    p0: 2,
    p1: 0,
    p2: 0,
    p3: 0,
    p4: 0,
    p5: 0,
  });
  assert.deepEqual(g.s.scores, {
    p0: 2,
    p1: 0,
    p2: 0,
    p3: 0,
    p4: 0,
    p5: 0,
  });
  const verdict = g.view("p0");
  assert.equal(verdict.verdict, "guilty");
  assert.deepEqual(verdict.counts, { guilty: 2, innocent: 1 });
  assert.equal("votes" in verdict, false);
  assert.equal(JSON.stringify(verdict).includes('"votes"'), false);
  assert.equal("deadline" in verdict, false);
  assert.throws(() => g.action("p3", { type: "vote", verdict: "guilty" }));
  assert.throws(() => g.action("p1", { type: "next" }));
  g.action("p0", { type: "next" });
  assert.equal(g.s.round, 2);
  assert.notEqual(g.s.case.id, courtBank[0].id);
  assert.deepEqual(g.s.roles, {
    prosecutor: "p1",
    defense: "p2",
    defendant: "p3",
  });
  assert.deepEqual(g.s.jury, ["p0", "p4", "p5"]);
  assert.equal(g.s.phase, "courtProsecution");
  const surprise = g.s.case.evidence[g.s.case.evidence.length - 1];
  assert.equal(JSON.stringify(g.view("p0")).includes(surprise), false);

  // Innocent verdict: defense +2, defendant +1, jurors always 0.
  const innocent = fixture(5);
  advanceToVote(innocent);
  innocent.g.action("p3", { type: "vote", verdict: "innocent" });
  innocent.g.action("p4", { type: "vote", verdict: "innocent" });
  assert.equal(innocent.g.s.verdict, "innocent");
  assert.equal(innocent.g.s.tie, false);
  assert.deepEqual(innocent.g.s.roundPoints, {
    p0: 0,
    p1: 2,
    p2: 1,
    p3: 0,
    p4: 0,
  });
  assert.deepEqual(innocent.g.s.scores, {
    p0: 0,
    p1: 2,
    p2: 1,
    p3: 0,
    p4: 0,
  });

  // 1-1 tie acquits; jurors still get no points regardless of vote.
  const tie = fixture(5);
  advanceToVote(tie);
  tie.g.action("p3", { type: "vote", verdict: "guilty" });
  tie.g.action("p4", { type: "vote", verdict: "innocent" });
  assert.equal(tie.g.s.verdict, "innocent");
  assert.equal(tie.g.s.tie, true);
  assert.deepEqual(tie.g.s.counts, { guilty: 1, innocent: 1 });
  assert.deepEqual(tie.g.s.roundPoints, {
    p0: 0,
    p1: 2,
    p2: 1,
    p3: 0,
    p4: 0,
  });
  assert.equal(JSON.stringify(tie.g.view("p3")).includes('"votes"'), false);
});

test("court handles disconnected jurors fairly by resolving with connected votes or timeout", () => {
  const f = fixture(5, {}, {});
  advanceToVoteHelper(f);
  const { g } = f;
  f.setConnected("p3", false);
  assert.equal(g.view("p3").canVote, false);
  assert.equal(g.view("p4").canVote, true);
  assert.equal(g.view("p0").connectedJury, 1);
  g.action("p4", { type: "vote", verdict: "guilty" });
  assert.equal(g.s.phase, "courtVerdict");
  assert.equal(g.s.verdict, "guilty");
  assert.deepEqual(g.s.counts, { guilty: 1, innocent: 0 });

  const f2 = fixture(5);
  advanceToVote(f2);
  f2.g.action("p3", { type: "vote", verdict: "guilty" });
  assert.equal(f2.g.s.phase, "courtVote");
  f2.setConnected("p4", false);
  assert.equal(f2.advance(0), true);
  assert.equal(f2.g.s.phase, "courtVerdict");
  assert.equal(f2.g.s.verdict, "guilty");
  assert.deepEqual(f2.g.s.counts, { guilty: 1, innocent: 0 });
});

function advanceToVoteHelper(f: ReturnType<typeof fixture>) {
  advanceToVote(f);
}

test("court completes unique winner scoring and Room privacy/pause recovery/stale actions", () => {
  const f = fixture(5, { rounds: 2 });
  advanceToVote(f);
  f.g.action("p3", { type: "vote", verdict: "innocent" });
  f.g.action("p4", { type: "vote", verdict: "innocent" });
  f.g.action("p0", { type: "next" });
  assert.equal(f.g.s.phase, "courtProsecution");
  assert.deepEqual(f.g.s.roles, {
    prosecutor: "p1",
    defense: "p2",
    defendant: "p3",
  });
  advanceToVote(f);
  f.g.action("p4", { type: "vote", verdict: "guilty" });
  f.g.action("p0", { type: "vote", verdict: "guilty" });
  assert.equal(f.g.s.verdict, "guilty");
  assert.deepEqual(f.g.s.scores, {
    p0: 0,
    p1: 4,
    p2: 1,
    p3: 0,
    p4: 0,
  });
  f.g.action("p0", { type: "next" });
  assert.equal(f.g.s.phase, "finished");
  assert.deepEqual(f.result().winners, ["p1"]);
  assert.deepEqual(f.result().scores, {
    p0: 0,
    p1: 4,
    p2: 1,
    p3: 0,
    p4: 0,
  });
  assert.equal(f.finishCalls(), 1);
  assert.throws(() => f.g.action("p0", { type: "next" }));

  const store = new Store(":memory:");
  try {
    const room = new Room(store, "court-host");
    const hostJoin = room.join("s1", {
      name: "Host",
      hostCode: "court-host",
    });
    const joins = [hostJoin];
    for (let i = 0; i < 4; i++)
      joins.push(room.join("s" + (i + 2), { name: "P" + i }));
    const host = hostJoin;
    const ps = joins;
    for (const settings of [
      { ...defaultSettings, rounds: 0 },
      { ...defaultSettings, rounds: 1, courtProsecutionSeconds: 9 },
      { ...defaultSettings, rounds: 1, courtDefenseSeconds: 121 },
      { ...defaultSettings, rounds: 1, courtDefendantSeconds: 9 },
      { ...defaultSettings, rounds: 1, courtVoteSeconds: 4 },
      { ...defaultSettings, rounds: 1, courtVoteSeconds: 121 },
    ]) {
      assert.throws(() =>
        room.command(host.id, {
          type: "start",
          game: "court",
          participants: ps.map((p) => p.id),
          judge: null,
          settings,
        }),
      );
    }
    room.command(host.id, {
      type: "start",
      game: "court",
      participants: ps.map((p) => p.id),
      judge: null,
      settings: { ...defaultSettings, rounds: 1, seconds: 30 },
    });
    assert.equal(room.game!.s.phase, "courtProsecution");
    assert.deepEqual(Object.keys(room.game!.s.roles).sort(), [
      "defendant",
      "defense",
      "prosecutor",
    ]);
    const surprise = room.game!.s.case.evidence.at(-1);
    assert.equal(
      JSON.stringify(room.view(host.id)).includes(surprise),
      false,
    );
    assert.equal(
      JSON.stringify(room.view(ps[3].id)).includes(surprise),
      false,
    );
    assert.equal(JSON.stringify(room.view(null)).includes(surprise), false);
    room.pause("test");
    room.persist();
    const restored = new Room(store, "court-host");
    assert.equal(restored.paused, true);
    for (let i = 0; i < joins.length; i++)
      restored.join("r" + i, { credential: joins[i].credential });
    assert.equal(
      JSON.stringify(restored.view(ps[3].id)).includes(surprise),
      false,
    );
    restored.resume();
    assert.throws(() =>
      restored.command(host.id, {
        matchId: restored.match!.id,
        key: "stale",
        type: "finishSpeech",
      }),
    );
    restored.command(host.id, {
      matchId: restored.match!.id,
      key: restored.key(),
      type: "finishSpeech",
    });
    restored.command(ps[1].id, {
      matchId: restored.match!.id,
      key: restored.key(),
      type: "finishSpeech",
    });
    assert.equal(restored.game!.s.phase, "courtDefendant");
    assert.equal(
      JSON.stringify(restored.view(ps[3].id)).includes(surprise),
      true,
    );
    restored.command(ps[2].id, {
      matchId: restored.match!.id,
      key: restored.key(),
      type: "finishSpeech",
    });
    assert.equal(restored.game!.s.phase, "courtVote");
    const voteView = restored.view(host.id).game;
    assert.equal("votes" in voteView, false);
    assert.equal("counts" in voteView, false);
    assert.equal("verdict" in voteView, false);
    assert.equal(JSON.stringify(restored.view(host.id)).includes("guilty"), false);
    assert.throws(() =>
      restored.command(ps[3].id, {
        matchId: restored.match!.id,
        key: "stale",
        type: "vote",
        verdict: "guilty",
      }),
    );
    restored.command(ps[3].id, {
      matchId: restored.match!.id,
      key: restored.key(),
      type: "vote",
      verdict: "guilty",
    });
    assert.equal(restored.game!.s.phase, "courtVote");
    restored.command(ps[4].id, {
      matchId: restored.match!.id,
      key: restored.key(),
      type: "vote",
      verdict: "innocent",
    });
    assert.equal(restored.game!.s.phase, "courtVerdict");
    assert.equal(restored.game!.s.verdict, "innocent");
    assert.equal(restored.game!.s.tie, true);
    const verdictView = restored.view(ps[3].id).game;
    assert.equal("votes" in verdictView, false);
    assert.equal(verdictView.scores[ps[3].id], 0);
    assert.equal(verdictView.scores[ps[4].id], 0);
    assert.equal(verdictView.scores[ps[1].id], 2);
    assert.equal(verdictView.scores[ps[2].id], 1);
    restored.command(host.id, {
      matchId: restored.match!.id,
      key: restored.key(),
      type: "next",
    });
    assert.equal(restored.match, null);
    assert.deepEqual(restored.lastResult.winners, [ps[1].id]);
    assert.deepEqual(restored.lastResult.scores, {
      [ps[0].id]: 0,
      [ps[1].id]: 2,
      [ps[2].id]: 1,
      [ps[3].id]: 0,
      [ps[4].id]: 0,
    });
  } finally {
    store.close();
  }
});
