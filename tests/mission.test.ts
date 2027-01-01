import { test } from "node:test";
import assert from "node:assert/strict";
import { makeGame } from "../server/games/index.ts";
import { defaultSettings, type GameId } from "../shared/catalog.ts";
import type { Game } from "../server/games/base.ts";
import { missionBank } from "../server/banks.ts";
import { Store } from "../server/store.ts";
import { Room } from "../server/room.ts";

const REVIEW_MS = 20_000;
const RESULT_MS = 4_500;

function fixture(
  n = 4,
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
    settings: { ...defaultSettings, rounds: 1, seconds: 20, ...settings },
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
  const g = makeGame("mission" as GameId, c as any) as Game;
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

function claimAll(f: ReturnType<typeof fixture>) {
  for (const p of f.participants) {
    if ((f.g.s.claimBy as Record<string, number>)[p] === undefined)
      f.g.action(p, { type: "claim" });
  }
}

function reviewEligible(f: ReturnType<typeof fixture>) {
  const r = f.g.s.review;
  return f.participants.filter((p) => p !== r.claimant);
}

function voteAll(
  f: ReturnType<typeof fixture>,
  vote: "confirm" | "challenge",
) {
  const review = f.g.s.review;
  for (const p of reviewEligible(f)) {
    if (f.g.c.connected(p) && review.votes[p] === undefined) {
      f.g.action(p, {
        type: "reviewVote",
        vote,
        reviewId: review.id,
      });
    }
  }
}

function nextReview(f: ReturnType<typeof fixture>) {
  assert.equal(f.g.s.phase, "missionReviewResult");
  f.g.action("p0", { type: "next" });
}

test("mission hides missions per player, validates settings, and turns claims into group reviews", () => {
  assert.ok(missionBank.length >= 200);
  const f = fixture(4, { rounds: 2, seconds: 20 });
  const { g, participants } = f;
  assert.equal(g.s.phase, "missionPlay");
  assert.equal(g.s.deadline, f.now() + 20_000);
  assert.deepEqual(
    participants.map((p) => g.s.missions[p].text),
    missionBank.slice(0, 4).map((m) => m.text),
  );
  for (let i = 0; i < 4; i++) {
    const p = participants[i];
    const v = g.view(p);
    assert.equal(v.mission.text, missionBank[i].text);
    assert.equal(v.claimed, false);
    assert.equal(v.canClaim, true);
    assert.equal(v.claimsCount, 0);
    assert.equal("missions" in v, false);
    for (let j = 0; j < 4; j++) {
      if (j !== i)
        assert.equal(
          JSON.stringify(v).includes(missionBank[j].text),
          false,
        );
    }
  }
  const display = g.view(null);
  assert.equal("mission" in display, false);
  assert.equal("missions" in display, false);
  for (const m of missionBank.slice(0, 4))
    assert.equal(JSON.stringify(display).includes(m.text), false);
  assert.throws(() => fixture(3));
  assert.throws(() => fixture(4, { rounds: 0 }));
  assert.throws(() => fixture(4, { rounds: 21 }));
  assert.throws(() => fixture(4, { seconds: 9 }));
  assert.throws(() => fixture(4, { seconds: 601 }));

  assert.throws(() => g.action("nobody", { type: "claim" }));
  g.action("p0", { type: "claim" });
  assert.equal(g.s.phase, "missionPlay");
  assert.equal(g.view("p0").claimed, true);
  assert.equal(g.view("p0").claimsCount, 1);
  assert.equal(g.view("p0").canClaim, false);
  assert.throws(() => g.action("p0", { type: "claim" }));
  assert.equal(JSON.stringify(g.view("p1")).includes(missionBank[0].text), false);
  g.action("p1", { type: "claim" });
  g.action("p2", { type: "claim" });
  assert.equal(g.s.phase, "missionPlay");
  g.action("p3", { type: "claim" });
  assert.equal(g.s.phase, "missionReview");
  assert.equal(g.s.review.claimant, "p0");
  const reviewView = g.view("p1");
  assert.equal(reviewView.review.claimant, "p0");
  assert.equal(reviewView.review.mission, missionBank[0].text);
  assert.equal(reviewView.canVote, true);
  assert.equal(reviewView.isClaimant, false);
  assert.equal(reviewView.eligibleTotal, 3);
  assert.equal(reviewView.connectedEligible, 3);
  assert.equal(reviewView.votesReceived, 0);
  assert.equal("votes" in reviewView, false);
  assert.equal(JSON.stringify(reviewView).includes(missionBank[1].text), false);
  const claimantView = g.view("p0");
  assert.equal(claimantView.isClaimant, true);
  assert.equal(claimantView.canVote, false);
  assert.equal("deadline" in reviewView, true);
  assert.equal(g.s.deadline, f.now() + REVIEW_MS);

  // Claim deadline arriving inside an action ends play first and rejects.
  const expired = fixture(4, { seconds: 20 });
  expired.move(20_000);
  assert.throws(() => expired.g.action("p0", { type: "claim" }));
  assert.equal(expired.g.s.phase, "missionReveal");
  assert.equal(expired.g.view("p0").completedCount, 0);
});

test("mission review blocks self-confirmation, requires group majority and awards only accepted claims once", () => {
  const f = fixture(4, { rounds: 1 });
  const { g } = f;
  claimAll(f);
  assert.equal(g.s.phase, "missionReview");
  const first = g.s.review;
  // Claimant cannot confirm themselves, stale review ids are rejected.
  assert.throws(() =>
    g.action("p0", {
      type: "reviewVote",
      vote: "confirm",
      reviewId: first.id,
    }),
  );
  assert.throws(() =>
    g.action("p1", {
      type: "reviewVote",
      vote: "confirm",
      reviewId: 999,
    }),
  );
  assert.throws(() =>
    g.action("p1", { type: "reviewVote", vote: "maybe" as any }),
  );
  g.action("p1", {
    type: "reviewVote",
    vote: "confirm",
    reviewId: first.id,
  });
  assert.equal(g.s.phase, "missionReview");
  // Duplicate vote rejected.
  assert.throws(() =>
    g.action("p1", {
      type: "reviewVote",
      vote: "challenge",
      reviewId: first.id,
    }),
  );
  g.action("p2", {
    type: "reviewVote",
    vote: "challenge",
    reviewId: first.id,
  });
  assert.equal(g.s.phase, "missionReview");
  g.action("p3", {
    type: "reviewVote",
    vote: "confirm",
    reviewId: first.id,
  });
  assert.equal(g.s.phase, "missionReviewResult");
  const accepted = g.s.lastReview;
  assert.equal(accepted.claimant, "p0");
  assert.equal(accepted.accepted, true);
  assert.equal(accepted.confirmCount, 2);
  assert.equal(accepted.challengeCount, 1);
  assert.equal(accepted.votesCast, 3);
  assert.equal(accepted.eligible, 3);
  assert.equal(accepted.points, 1);
  assert.equal(g.s.scores.p0, 1);
  assert.equal(g.s.scores.p1, 0);
  assert.equal(g.s.roundPoints.p0, 1);
  assert.equal(g.s.deadline, f.now() + RESULT_MS);
  assert.equal("deadline" in g.view("p1"), true);
  // Duplicate claim/vote/next do not double-award.
  assert.throws(() => g.action("p0", { type: "claim" }));
  assert.throws(() =>
    g.action("p1", {
      type: "reviewVote",
      vote: "confirm",
      reviewId: first.id,
    }),
  );
  assert.throws(() => g.action("p1", { type: "next" }));
  nextReview(f);
  assert.equal(g.s.phase, "missionReview");
  assert.equal(g.s.review.claimant, "p1");
  for (let claim = 1; claim < 4; claim++) {
    voteAll(f, "challenge");
    assert.equal(g.s.phase, "missionReviewResult");
    assert.equal(g.s.lastReview.accepted, false);
    assert.equal(g.s.lastReview.points, 0);
    nextReview(f);
  }
  assert.equal(g.s.phase, "missionReveal");
  assert.equal(g.s.scores.p0, 1);
  assert.equal(g.s.scores.p1, 0);
  assert.equal(g.s.scores.p2, 0);
  assert.equal(g.s.scores.p3, 0);
  const reveal = g.view("p0");
  assert.deepEqual(
    reveal.missions.map((m: any) => m.status),
    ["accepted", "rejected", "rejected", "rejected"],
  );
  assert.equal(reveal.completedCount, 1);
  assert.deepEqual(reveal.roundPoints, {
    p0: 1,
    p1: 0,
    p2: 0,
    p3: 0,
  });
  g.action("p0", { type: "next" });
  assert.equal(g.s.phase, "finished");
  assert.deepEqual(f.result().winners, ["p0"]);
  assert.deepEqual(f.result().scores, { p0: 1, p1: 0, p2: 0, p3: 0 });
  assert.equal(f.finishCalls(), 1);
  assert.throws(() => g.action("p0", { type: "decide", target: "p1" }));
  assert.throws(() => g.action("p0", { type: "next" }));
});

test("mission requires strict group majority, rejects ties/zero votes and lets disconnected voters abstain", () => {
  // No votes at timeout: rejected.
  const zero = fixture(4, { rounds: 1 });
  claimAll(zero);
  zero.advance(REVIEW_MS);
  assert.equal(zero.g.s.phase, "missionReviewResult");
  assert.equal(zero.g.s.lastReview.accepted, false);
  assert.equal(zero.g.s.lastReview.confirmCount, 0);
  assert.equal(zero.g.s.lastReview.challengeCount, 0);
  assert.equal(zero.g.s.scores.p0, 0);
  zero.advance(RESULT_MS);
  assert.equal(zero.g.s.phase, "missionReview");

  // 1 confirm, 1 challenge, 1 abstention: not a majority of all 3 eligible.
  const tie = fixture(4, { rounds: 1 });
  claimAll(tie);
  const id = tie.g.s.review.id;
  tie.g.action("p1", { type: "reviewVote", vote: "confirm", reviewId: id });
  tie.g.action("p2", { type: "reviewVote", vote: "challenge", reviewId: id });
  tie.advance(REVIEW_MS);
  assert.equal(tie.g.s.phase, "missionReviewResult");
  assert.equal(tie.g.s.lastReview.accepted, false);
  assert.equal(tie.g.s.lastReview.confirmCount, 1);
  assert.equal(tie.g.s.lastReview.challengeCount, 1);
  assert.equal(tie.g.s.lastReview.votesCast, 2);
  assert.equal(tie.g.s.scores.p0, 0);

  // Only 1 confirm with 2 abstentions: still rejected.
  const single = fixture(4, { rounds: 1 });
  claimAll(single);
  single.g.action("p1", {
    type: "reviewVote",
    vote: "confirm",
    reviewId: single.g.s.review.id,
  });
  single.advance(REVIEW_MS);
  assert.equal(single.g.s.lastReview.accepted, false);
  assert.equal(single.g.s.scores.p0, 0);

  // Disconnected voter: all connected eligible voters confirm -> early resolve;
  // majority of 3 eligible is 2, so accepted.
  const dc = fixture(4, { rounds: 1 });
  claimAll(dc);
  assert.equal(dc.g.s.phase, "missionReview");
  dc.setConnected("p3", false);
  assert.equal(dc.g.view("p3").canVote, false);
  assert.equal(dc.g.view("p0").connectedEligible, 2);
  dc.g.action("p1", {
    type: "reviewVote",
    vote: "confirm",
    reviewId: dc.g.s.review.id,
  });
  assert.equal(dc.g.s.phase, "missionReview");
  dc.g.action("p2", {
    type: "reviewVote",
    vote: "confirm",
    reviewId: dc.g.s.review.id,
  });
  assert.equal(dc.g.s.phase, "missionReviewResult");
  assert.equal(dc.g.s.lastReview.accepted, true);
  assert.equal(dc.g.s.lastReview.votesCast, 2);
  assert.equal(dc.g.s.lastReview.eligible, 3);
  assert.equal(dc.g.s.lastReview.connectedEligible, 2);
  assert.equal(dc.g.s.scores.p0, 1);

  // A mid-vote disconnect lets tick resolve with the connected votes.
  const mid = fixture(4, { rounds: 1 });
  claimAll(mid);
  const midId = mid.g.s.review.id;
  mid.g.action("p1", { type: "reviewVote", vote: "confirm", reviewId: midId });
  mid.g.action("p2", { type: "reviewVote", vote: "challenge", reviewId: midId });
  assert.equal(mid.g.s.phase, "missionReview");
  mid.setConnected("p3", false);
  assert.equal(mid.advance(0), true);
  assert.equal(mid.g.s.phase, "missionReviewResult");
  assert.equal(mid.g.s.lastReview.accepted, false);
  assert.equal(mid.g.s.scores.p0, 0);
});

test("mission zero-completion matches award no session points and top ties share winners without host selection", () => {
  const zero = fixture(4, { rounds: 1 });
  zero.advance(20_000);
  assert.equal(zero.g.s.phase, "missionReveal");
  const revealZero = zero.g.view("p0");
  assert.equal(revealZero.completedCount, 0);
  assert.equal(
    revealZero.missions.every((m: any) => m.status === "unclaimed"),
    true,
  );
  assert.deepEqual(revealZero.roundPoints, {
    p0: 0,
    p1: 0,
    p2: 0,
    p3: 0,
  });
  zero.g.action("p0", { type: "next" });
  assert.equal(zero.g.s.phase, "finished");
  assert.deepEqual(zero.result().winners, []);
  assert.deepEqual(zero.result().scores, { p0: 0, p1: 0, p2: 0, p3: 0 });
  assert.equal(zero.finishCalls(), 1);
  assert.throws(() => zero.g.action("p0", { type: "decide", target: "p1" }));
  assert.throws(() => zero.g.action("p0", { type: "next" }));

  // Two accepted completions tie at top: both win automatically, no tie phase
  // and no host-selected winner.
  const multi = fixture(4, { rounds: 1 });
  claimAll(multi);
  for (let i = 0; i < 4; i++) {
    assert.equal(multi.g.s.phase, "missionReview");
    voteAll(multi, i < 2 ? "confirm" : "challenge");
    assert.equal(multi.g.s.phase, "missionReviewResult");
    assert.equal(multi.g.s.lastReview.accepted, i < 2);
    nextReview(multi);
  }
  assert.equal(multi.g.s.phase, "missionReveal");
  assert.equal(multi.g.view("p0").completedCount, 2);
  assert.equal(multi.g.s.scores.p0, 1);
  assert.equal(multi.g.s.scores.p1, 1);
  assert.equal(multi.g.s.scores.p2, 0);
  multi.g.action("p0", { type: "next" });
  assert.equal(multi.g.s.phase, "finished");
  assert.deepEqual(multi.result().scores, { p0: 1, p1: 1, p2: 0, p3: 0 });
  assert.deepEqual(multi.result().winners.slice().sort(), ["p0", "p1"]);
  assert.equal(multi.finishCalls(), 1);
  assert.equal(multi.g.s.phase, "finished");
});

test("mission Room privacy, pause/recovery, stale commands, accepted-only rewards and zero-completion no points", () => {
  const store = new Store(":memory:");
  try {
    const room = new Room(store, "mission-host");
    const hostJoin = room.join("s1", {
      name: "Host",
      hostCode: "mission-host",
    });
    const joins = [hostJoin];
    for (let i = 0; i < 3; i++)
      joins.push(room.join("s" + (i + 2), { name: "P" + i }));
    const host = hostJoin;
    const ps = joins;
    assert.throws(() =>
      room.command(host.id, {
        type: "start",
        game: "mission",
        participants: ps.map((p) => p.id),
        judge: null,
        settings: { ...defaultSettings, rounds: 0, seconds: 30 },
      }),
    );
    room.command(host.id, {
      type: "start",
      game: "mission",
      participants: ps.map((p) => p.id),
      judge: null,
      settings: { ...defaultSettings, rounds: 1, seconds: 30 },
    });
    const initMissions = room.game!.s.missions as Record<
      string,
      { text: string }
    >;
    for (let i = 0; i < ps.length; i++) {
      const v = room.view(ps[i].id);
      assert.equal(v.game.mission.text, initMissions[ps[i].id].text);
      for (let j = 0; j < ps.length; j++) {
        if (j !== i)
          assert.equal(
            JSON.stringify(v).includes(initMissions[ps[j].id].text),
            false,
          );
      }
    }
    assert.equal("mission" in room.view(null).game, false);
    room.pause("test");
    room.persist();
    const restored = new Room(store, "mission-host");
    assert.equal(restored.paused, true);
    for (let i = 0; i < joins.length; i++) {
      restored.join("r" + i, { credential: joins[i].credential });
    }
    restored.resume();
    assert.throws(() =>
      restored.command(ps[0].id, {
        matchId: restored.match!.id,
        key: "stale",
        type: "claim",
      }),
    );
    for (const p of ps) {
      restored.command(p.id, {
        matchId: restored.match!.id,
        key: restored.key(),
        type: "claim",
      });
    }
    assert.equal(restored.game!.s.phase, "missionReview");
    const firstReview = restored.game!.s.review;
    assert.equal(firstReview.claimant, ps[0].id);
    assert.equal(
      JSON.stringify(restored.view(ps[1].id)).includes('"votes"'),
      false,
    );
    assert.throws(() =>
      restored.command(ps[0].id, {
        matchId: restored.match!.id,
        key: restored.key(),
        type: "reviewVote",
        vote: "confirm",
        reviewId: firstReview.id,
      }),
    );
    assert.throws(() =>
      restored.command(ps[1].id, {
        matchId: restored.match!.id,
        key: "stale",
        type: "reviewVote",
        vote: "confirm",
        reviewId: firstReview.id,
      }),
    );
    for (const p of ps.slice(1)) {
      restored.command(p.id, {
        matchId: restored.match!.id,
        key: restored.key(),
        type: "reviewVote",
        vote: "confirm",
        reviewId: firstReview.id,
      });
    }
    assert.equal(restored.game!.s.phase, "missionReviewResult");
    assert.equal(restored.game!.s.scores[ps[0].id], 1);
    restored.command(host.id, {
      matchId: restored.match!.id,
      key: restored.key(),
      type: "next",
    });
    // Reject the remaining three claims.
    for (let i = 0; i < 3; i++) {
      assert.equal(restored.game!.s.phase, "missionReview");
      const review = restored.game!.s.review;
      const eligible = ps.filter((p) => p.id !== review.claimant);
      for (const p of eligible) {
        restored.command(p.id, {
          matchId: restored.match!.id,
          key: restored.key(),
          type: "reviewVote",
          vote: "challenge",
          reviewId: review.id,
        });
      }
      assert.equal(restored.game!.s.phase, "missionReviewResult");
      restored.command(host.id, {
        matchId: restored.match!.id,
        key: restored.key(),
        type: "next",
      });
    }
    assert.equal(restored.game!.s.phase, "missionReveal");
    assert.equal(restored.game!.s.scores[ps[0].id], 1);
    assert.equal(restored.game!.s.scores[ps[1].id], 0);
    restored.command(host.id, {
      matchId: restored.match!.id,
      key: restored.key(),
      type: "next",
    });
    assert.equal(restored.match, null);
    assert.deepEqual(restored.lastResult.winners, [ps[0].id]);
    assert.deepEqual(restored.lastResult.scores, {
      [ps[0].id]: 1,
      [ps[1].id]: 0,
      [ps[2].id]: 0,
      [ps[3].id]: 0,
    });
    assert.equal(
      restored.view(host.id).players.find((p: any) => p.id === ps[0].id)!
        .points,
      1,
    );
  } finally {
    store.close();
  }

  // Zero accepted completions in Room: completed match with no winners and no
  // session points.
  const store2 = new Store(":memory:");
  try {
    let now = 100_000;
    const room = new Room(store2, "mission-zero");
    room.now = () => now;
    const host = room.join("s1", { name: "Host", hostCode: "mission-zero" });
    const ps = [host];
    for (let i = 0; i < 3; i++)
      ps.push(room.join("s" + (i + 2), { name: "P" + i }));
    room.command(host.id, {
      type: "start",
      game: "mission",
      participants: ps.map((p) => p.id),
      judge: null,
      settings: { ...defaultSettings, rounds: 1, seconds: 30 },
    });
    now += 30_000;
    room.tick();
    assert.equal(room.game!.s.phase, "missionReveal");
    room.command(host.id, {
      matchId: room.match!.id,
      key: room.key(),
      type: "next",
    });
    assert.equal(room.match, null);
    assert.deepEqual(room.lastResult.winners, []);
    assert.deepEqual(room.lastResult.scores, {
      [ps[0].id]: 0,
      [ps[1].id]: 0,
      [ps[2].id]: 0,
      [ps[3].id]: 0,
    });
    for (const p of ps)
      assert.equal(
        room.view(host.id).players.find((x: any) => x.id === p.id)!.points,
        0,
      );
  } finally {
    store2.close();
  }
});
