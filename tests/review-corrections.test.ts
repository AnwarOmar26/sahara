import { test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import type { AddressInfo } from "node:net";
import { io, type Socket } from "socket.io-client";
import { createApp } from "../server/index.ts";
import { defaultSettings } from "../shared/catalog.ts";
import { ViewReceiver } from "../shared/sync.ts";
import { messageKeywordKey } from "../server/games/message.ts";
import { WINK_ACCUSATION_COOLDOWN_MS, WINK_RECOVERY_GRACE_MS } from "../server/games/wink.ts";

async function until(condition: () => boolean, label = "state") {
  for (let i = 0; i < 600; i++) {
    if (condition()) return;
    await delay(10);
  }
  assert.fail(`Timed out waiting for ${label}`);
}

type Client = Awaited<ReturnType<typeof createSocketContext>>["clients"][number];

async function createSocketContext(options: {
  hostCode?: string;
  clock?: { value: number };
} = {}) {
  const clock = options.clock ?? { value: 1_000_000 };
  const now = () => clock.value;
  const hostCode = options.hostCode ?? "socket-host";
  const app = createApp({ hostCode, port: 0, now });
  app.room.now = now;
  await new Promise<void>((resolve) =>
    app.http.listen(0, "127.0.0.1", resolve),
  );
  const url =
    "http://127.0.0.1:" + (app.http.address() as AddressInfo).port;
  const sockets: Socket[] = [];
  let sequence = 0;
  type ConnectedClient = {
    socket: Socket;
    state: any;
    id: string;
    credential: string;
    join: (name: string, hostCode?: string) => Promise<void>;
    send: (
      payload: Record<string, unknown>,
      opts?: { key?: string },
    ) => Promise<any>;
  };
  const clients: ConnectedClient[] = [];
  async function connect(): Promise<ConnectedClient> {
    const socket = io(url, {
      auth: { sync: 1 },
      transports: ["websocket"],
      reconnection: false,
      forceNew: true,
      timeout: 8000,
    });
    sockets.push(socket);
    let hasState = false;
    const client: ConnectedClient = {
      socket,
      state: null,
      id: "",
      credential: "",
      async join(name: string, joinHostCode?: string) {
        let result: any;
        try {
          result = await socket.timeout(10000).emitWithAck("join", {
            name,
            hostCode: joinHostCode,
          });
        } catch (error) {
          throw new Error(
            `join ${name} timed out/failed: ${(error as Error).message}`,
          );
        }
        assert.equal(result.ok, true, result.error);
        client.id = result.id;
        client.credential = result.credential;
        await until(
          () => client.state?.selfId === client.id,
          `${name} joined state`,
        );
      },
      async send(payload, opts) {
        try {
          return await socket.timeout(10000).emitWithAck("command", {
            requestId: `socket-${++sequence}`,
            matchId: client.state?.match?.id ?? app.room.match?.id,
            key: opts?.key ?? client.state?.key ?? app.room.key(),
            ...payload,
          });
        } catch (error) {
          throw new Error(
            `command ${String(payload.type)} timed out/failed: ${(error as Error).message}`,
          );
        }
      },
    };
    const views = new ViewReceiver(
      (view) => (client.state = view),
      () => socket.emit("resync"),
    );
    socket.on("state", (view, revision) => {
      hasState = true;
      views.full(view, revision);
    });
    socket.on("patch", (patch) => views.patch(patch));
    socket.on("disconnect", () => views.reset());
    await until(() => hasState, "initial socket state");
    clients.push(client);
    return client;
  }
  async function connectPlayers(count: number) {
    const list: ConnectedClient[] = [];
    for (let i = 0; i < count; i++) {
      const client = await connect();
      await client.join(
        i === 0 ? "Host" : `Player ${i + 1}`,
        i === 0 ? hostCode : undefined,
      );
      list.push(client);
    }
    await until(
      () =>
        list.every(
          (client) =>
            client.state?.players?.filter((p: any) => p.connected).length ===
            count,
        ),
      "all players connected",
    );
    return list;
  }
  const waitAll = async (
    clients: ConnectedClient[],
    predicate: (client: ConnectedClient) => boolean,
    label: string,
  ) =>
    until(
      () => clients.every((client) => !!client.state && predicate(client)),
      label,
    );
  return {
    app,
    hostCode,
    clients,
    connect,
    connectPlayers,
    waitAll,
    advanceClock: (ms: number) => {
      clock.value += ms;
    },
    close: async () => {
      for (const socket of sockets) socket.disconnect();
      await app.close();
    },
  };
}

const CLUE_CANDIDATES = [
  "كلمة سرية",
  "شي تاني",
  "شي تالت",
  "شي رابع",
  "شي خامس",
  "شي سادس",
  "شي سابع",
  "شي ثامن",
];

function safeClues(keywords: Array<{ word: string }>): string[] {
  const safe = CLUE_CANDIDATES.filter((clue) => {
    const ck = messageKeywordKey(clue);
    return keywords.every((keyword) => {
      const kk = messageKeywordKey(keyword.word);
      if (ck.includes(kk) || kk.includes(ck)) return false;
      return keyword.word
        .split(/\s+/)
        .map(messageKeywordKey)
        .filter((token) => token.length >= 2)
        .every((token) => !ck.includes(token));
    });
  });
  if (safe.length < 3) throw new Error("not enough safe clue candidates");
  return safe.slice(0, 3);
}

test("real Socket.IO clients submit Laugh answers and votes concurrently from one rendered key", async () => {
  const ctx = await createSocketContext();
  try {
    const players = await ctx.connectPlayers(4);
    const host = players[0];
    const ids = players.map((p) => p.id);
    const start = await host.send({
      type: "start",
      game: "laugh",
      participants: ids,
      judge: null,
      settings: { ...defaultSettings, rounds: 1, seconds: 30 },
    });
    assert.equal(start.ok, true, start.error);
    await ctx.waitAll(
      players,
      (c) => c.state.game?.phase === "laughWrite",
      "laughWrite",
    );
    const keys = players.map((p) => p.state.key);
    assert.equal(new Set(keys).size, 1);
    const writeKey = keys[0];
    const answers = await Promise.all(
      players.map((client, index) =>
        client.send(
          { type: "answer", text: `جواب ساخر ${index + 1}` },
          { key: writeKey },
        ),
      ),
    );
    for (const result of answers)
      assert.equal(result.ok, true, result.error);
    assert.equal(ctx.app.room.game!.s.phase, "laughVote");
    await ctx.waitAll(
      players,
      (c) => c.state.game?.phase === "laughVote",
      "laughVote",
    );
    const voteKeys = players.map((p) => p.state.key);
    assert.equal(new Set(voteKeys).size, 1);
    const game = ctx.app.room.game!;
    const matchup = game.s.matchup as { a: string; b: string };
    const eligibleIds = game.c.participants.filter(
      (id: string) =>
        id !==
          game.s.answers.find((a: any) => a.id === matchup.a)?.author &&
        id !==
          game.s.answers.find((a: any) => a.id === matchup.b)?.author,
    );
    assert.ok(eligibleIds.length >= 2);
    const voters = players.filter((p) => eligibleIds.includes(p.id));
    assert.equal(voters.length, eligibleIds.length);
    const voteKey = voteKeys[0];
    const votes = await Promise.all(
      voters.map((client) =>
        client.send(
          {
            type: "vote",
            target: matchup.a,
            matchupId: game.s.matchupId,
          },
          { key: voteKey },
        ),
      ),
    );
    for (const result of votes)
      assert.equal(result.ok, true, result.error);
    assert.equal(game.s.phase, "laughVoteResult");
    assert.equal(game.s.matchupResult.counts[matchup.a], voters.length);
    assert.equal(game.s.matchupResult.votesCast, voters.length);
    assert.equal(
      game.s.matchupResult.voteRewards.filter(
        (id: string) => id === voters[0].id,
      ).length,
      1,
    );
    // The completed interaction's old key is stale and cannot double-vote.
    const retry = await voters[0].send(
      {
        type: "vote",
        target: matchup.a,
        matchupId: game.s.matchupId,
      },
      { key: voteKey },
    );
    assert.equal(retry.ok, false);
    assert.equal(game.s.matchupResult.counts[matchup.a], voters.length);
  } finally {
    await ctx.close();
  }
});

test("real Socket.IO jurors vote concurrently in Court with one rendered key and one reward", async () => {
  const ctx = await createSocketContext();
  try {
    const players = await ctx.connectPlayers(5);
    const host = players[0];
    const ids = players.map((p) => p.id);
    const start = await host.send({
      type: "start",
      game: "court",
      participants: ids,
      judge: null,
      settings: { ...defaultSettings, rounds: 1 },
    });
    assert.equal(start.ok, true, start.error);
    await ctx.waitAll(
      players,
      (c) => c.state.game?.phase === "courtProsecution",
      "courtProsecution",
    );
    for (const phase of [
      "courtProsecution",
      "courtDefense",
      "courtDefendant",
    ] as const) {
      await ctx.waitAll(
        players,
        (c) => c.state.game?.phase === phase,
        phase,
      );
      const speakerId = ctx.app.room.game!.s.roles[
        phase === "courtProsecution"
          ? "prosecutor"
          : phase === "courtDefense"
            ? "defense"
            : "defendant"
      ];
      const speaker = players.find((p) => p.id === speakerId)!;
      const result = await speaker.send({ type: "finishSpeech" });
      assert.equal(result.ok, true, result.error);
    }
    await ctx.waitAll(
      players,
      (c) => c.state.game?.phase === "courtVote",
      "courtVote",
    );
    const voteKeys = players.map((p) => p.state.key);
    assert.equal(new Set(voteKeys).size, 1);
    const game = ctx.app.room.game!;
    const jurors = players.filter((p) =>
      (game.s.jury as string[]).includes(p.id),
    );
    assert.ok(jurors.length >= 2);
    const voteKey = voteKeys[0];
    const votes = await Promise.all(
      jurors.slice(0, 2).map((client) =>
        client.send(
          { type: "vote", verdict: "guilty" },
          { key: voteKey },
        ),
      ),
    );
    for (const result of votes)
      assert.equal(result.ok, true, result.error);
    await ctx.waitAll(
      players,
      (c) => c.state.game?.phase === "courtVerdict",
      "courtVerdict",
    );
    assert.equal(game.s.verdict, "guilty");
    assert.deepEqual(game.s.counts, { guilty: 2, innocent: 0 });
    assert.equal(game.s.scores[game.s.roles.prosecutor], 2);
    for (const [id, score] of Object.entries<number>(game.s.scores)) {
      if (id === game.s.roles.prosecutor) assert.equal(score, 2);
      else assert.equal(score, 0);
    }
    const retry = await jurors[0].send(
      { type: "vote", verdict: "guilty" },
      { key: voteKey },
    );
    assert.equal(retry.ok, false);
    assert.equal(game.s.scores[game.s.roles.prosecutor], 2);
  } finally {
    await ctx.close();
  }
});

test("real Socket.IO Mission claims and review votes submit concurrently with one key and one reward", async () => {
  const ctx = await createSocketContext();
  try {
    const players = await ctx.connectPlayers(4);
    const host = players[0];
    const ids = players.map((p) => p.id);
    const start = await host.send({
      type: "start",
      game: "mission",
      participants: ids,
      judge: null,
      settings: { ...defaultSettings, rounds: 1, seconds: 30 },
    });
    assert.equal(start.ok, true, start.error);
    await ctx.waitAll(
      players,
      (c) => c.state.game?.phase === "missionPlay",
      "missionPlay",
    );
    const claimKeys = players.map((p) => p.state.key);
    assert.equal(new Set(claimKeys).size, 1);
    const claimKey = claimKeys[0];
    const claims = await Promise.all(
      players.map((client) =>
        client.send({ type: "claim" }, { key: claimKey }),
      ),
    );
    for (const result of claims)
      assert.equal(result.ok, true, result.error);
    assert.equal(ctx.app.room.game!.s.phase, "missionReview");
    assert.equal(ctx.app.room.game!.s.claims.length, 4);
    await ctx.waitAll(
      players,
      (c) => c.state.game?.phase === "missionReview",
      "missionReview",
    );
    const reviewKeys = players.map((p) => p.state.key);
    assert.equal(new Set(reviewKeys).size, 1);
    const reviewKey = reviewKeys[0];
    const game = ctx.app.room.game!;
    const review = game.s.review as { id: number; claimant: string };
    const voters = players.filter((p) => p.id !== review.claimant);
    assert.equal(voters.length, 3);
    const votes = await Promise.all(
      voters.map((client) =>
        client.send(
          {
            type: "reviewVote",
            vote: "confirm",
            reviewId: review.id,
          },
          { key: reviewKey },
        ),
      ),
    );
    for (const result of votes)
      assert.equal(result.ok, true, result.error);
    await ctx.waitAll(
      players,
      (c) => c.state.game?.phase === "missionReviewResult",
      "missionReviewResult",
    );
    assert.equal(game.s.phase, "missionReviewResult");
    assert.equal(game.s.lastReview.accepted, true);
    assert.equal(game.s.lastReview.votesCast, 3);
    assert.equal(game.s.scores[review.claimant], 1);
    for (const id of ids)
      if (id !== review.claimant) assert.equal(game.s.scores[id], 0);
    const retry = await voters[0].send(
      {
        type: "reviewVote",
        vote: "challenge",
        reviewId: review.id,
      },
      { key: reviewKey },
    );
    assert.equal(retry.ok, false);
    assert.equal(game.s.scores[review.claimant], 1);
  } finally {
    await ctx.close();
  }
});

test("real Socket.IO Secret Message readiness and simultaneous guess/intercept share stable keys", async () => {
  const ctx = await createSocketContext();
  try {
    const players = await ctx.connectPlayers(4);
    const host = players[0];
    const ids = players.map((p) => p.id);
    const start = await host.send({
      type: "start",
      game: "message",
      participants: ids,
      judge: null,
      settings: { ...defaultSettings, rounds: 2, seconds: 30 },
    });
    assert.equal(start.ok, true, start.error);
    await ctx.waitAll(
      players,
      (c) => c.state.game?.phase === "msgReady",
      "msgReady",
    );
    const readyKeys = players.map((p) => p.state.key);
    assert.equal(new Set(readyKeys).size, 1);
    const readyKey = readyKeys[0];
    const ready = await Promise.all(
      players.map((client) =>
        client.send({ type: "ready" }, { key: readyKey }),
      ),
    );
    for (const result of ready)
      assert.equal(result.ok, true, result.error);
    await ctx.waitAll(
      players,
      (c) => c.state.game?.phase === "msgClue",
      "msgClue",
    );
    assert.notEqual(ctx.app.room.key(), readyKey);
    assert.equal(ctx.app.room.game!.s.deadline > ctx.app.room.now(), true);

    async function cluePhase() {
      await ctx.waitAll(
        players,
        (c) => c.state.game?.phase === "msgClue",
        "clue phase",
      );
      const game = ctx.app.room.game!;
      const senderId = game.s.sender as string;
      const sender = players.find((p) => p.id === senderId)!;
      const active = game.s.activeTeam as number;
      const clues = safeClues(game.s.teamKeywords[active]);
      const result = await sender.send({
        type: "clue",
        transmissionId: game.s.transmissionId,
        clues,
      });
      assert.equal(result.ok, true, result.error);
      await ctx.waitAll(
        players,
        (c) => c.state.game?.phase === "msgGuess",
        "msgGuess",
      );
    }
    async function protectedGuess() {
      const game = ctx.app.room.game!;
      const actual = [...game.s.sequence];
      const guesser = players.find((p) => p.state.game.canGuess)!;
      assert.ok(guesser);
      const result = await guesser.send({
        type: "guess",
        transmissionId: game.s.transmissionId,
        sequence: actual,
      });
      assert.equal(result.ok, true, result.error);
      await ctx.waitAll(
        players,
        (c) => c.state.game?.phase === "msgReveal",
        "msgReveal",
      );
      const next = await host.send({ type: "next" });
      assert.equal(next.ok, true, next.error);
    }

    // Round 1: both first transmissions are protected.
    await cluePhase();
    await protectedGuess();
    await ctx.waitAll(
      players,
      (c) =>
        c.state.game?.phase === "msgClue" &&
        c.state.game?.transmissionId === "t2",
      "second clue phase",
    );
    await cluePhase();
    await protectedGuess();
    await ctx.waitAll(
      players,
      (c) =>
        c.state.game?.phase === "msgClue" &&
        c.state.game?.transmissionId === "t3",
      "round 2 clue phase",
    );
    // Round 2 team 1 transmission is unprotected; clue and both guesses use
    // one stable interaction key.
    await cluePhase();
    const guessKeys = players.map((p) => p.state.key);
    assert.equal(new Set(guessKeys).size, 1);
    const guessKey = guessKeys[0];
    const game = ctx.app.room.game!;
    const actual = [...game.s.sequence];
    const guesser = players.find((p) => p.state.game.canGuess)!;
    const interceptor = players.find((p) => p.state.game.canIntercept)!;
    assert.ok(guesser && interceptor && guesser !== interceptor);
    const [guess, intercept] = await Promise.all([
      guesser.send(
        { type: "guess", transmissionId: game.s.transmissionId, sequence: actual },
        { key: guessKey },
      ),
      interceptor.send(
        { type: "intercept", transmissionId: game.s.transmissionId, sequence: actual },
        { key: guessKey },
      ),
    ]);
    assert.equal(guess.ok, true, guess.error);
    assert.equal(intercept.ok, true, intercept.error);
    await ctx.waitAll(
      players,
      (c) => c.state.game?.phase === "msgReveal",
      "unprotected reveal",
    );
    assert.equal(game.s.phase, "msgReveal");
    assert.equal(game.s.history.length, 3);
    assert.deepEqual(game.s.reveal.activeGuess, actual);
    assert.deepEqual(game.s.reveal.interceptGuess, actual);
    assert.equal(game.s.reveal.activeSuccess, true);
    assert.equal(game.s.reveal.intercepted, true);
    assert.notEqual(ctx.app.room.key(), guessKey);
    // Old rendered key cannot replay after the interaction completed.
    const retry = await guesser.send(
      { type: "guess", transmissionId: game.s.transmissionId, sequence: actual },
      { key: guessKey },
    );
    assert.equal(retry.ok, false);
    assert.equal(game.s.history.length, 3);
  } finally {
    await ctx.close();
  }
});

test("real multi-client Wink peers observe equal role behavior, accusations and disconnect policy", async () => {
  const ctx = await createSocketContext();
  try {
    const players = await ctx.connectPlayers(6);
    const host = players[0];
    const ids = players.map((p) => p.id);
    const start = await host.send({
      type: "start",
      game: "wink",
      participants: ids,
      judge: null,
      settings: {
        ...defaultSettings,
        winkAccuseAfterFirst: false,
        winkAccusation: "double",
        winkTimer: 0,
      },
    });
    assert.equal(start.ok, true, start.error);
    await ctx.waitAll(
      players,
      (c) => c.state.game?.phase === "roles",
      "roles",
    );
    const confirmKeys = players.map((p) => p.state.key);
    assert.equal(new Set(confirmKeys).size, 1);
    const confirmKey = confirmKeys[0];
    const confirms = await Promise.all(
      players.map((client) =>
        client.send({ type: "confirm" }, { key: confirmKey }),
      ),
    );
    for (const result of confirms)
      assert.equal(result.ok, true, result.error);
    await ctx.waitAll(
      players,
      (c) => c.state.game?.phase === "play",
      "play",
    );
    const game = ctx.app.room.game!;
    const killerId = game.s.killer as string;
    const killer = players.find((p) => p.id === killerId)!;
    const innocent = players.find((p) => p.id !== killerId)!;
    assert.ok(killer && innocent);
    const publicObservation = (client: Client) => {
      const state = client.state;
      const publicGame = { ...state.game };
      delete publicGame.role;
      return {
        phase: publicGame.phase,
        deadline: publicGame.deadline,
        alive: publicGame.alive,
        eliminated: publicGame.eliminated,
        confirmed: publicGame.confirmed,
        confirmedCount: publicGame.confirmedCount,
        canStartAccusation: publicGame.canStartAccusation,
        accusationUsedByYou: publicGame.accusationUsedByYou,
        mode: publicGame.mode,
        accusationsStarted: publicGame.accusationsStarted,
        maxAccusations: publicGame.maxAccusations,
        accusation: publicGame.accusation ?? null,
        lastAccusation: publicGame.lastAccusation ?? null,
        killer: publicGame.killer ?? null,
      };
    };
    assert.deepEqual(
      publicObservation(killer),
      publicObservation(innocent),
    );
    // All living players can start and cancel an accusation with the same
    // rules, deadline, bounds and generic responses.
    const startSummary = async (actor: Client) => {
      const beforeKey = actor.state.key;
      const started = await actor.send(
        { type: "accuseStart" },
        { key: beforeKey },
      );
      assert.equal(started.ok, true, started.error);
      await ctx.waitAll(
        players,
        (c) => c.state.game?.phase === "accuse",
        "accuse phase",
      );
      const summary = {
        phase: game.s.phase,
        accusationsStarted: game.s.accusationsStarted,
        remainingMs: game.s.deadline! - ctx.app.room.now(),
        accusers: game.s.accusation.accusers.length,
        canJoinOther: players
          .filter((p) => p.id !== actor.id)
          .every((p) => p.state.game.accusation.canJoin === true),
      };
      assert.ok(summary.remainingMs > 14_000 && summary.remainingMs <= 15_000);
      const cancel = await actor.send(
        { type: "accuseCancel", accusationId: game.s.accusation.id },
      );
      assert.equal(cancel.ok, true, cancel.error);
      await ctx.waitAll(
        players,
        (c) => c.state.game?.phase === "play",
        "return to play",
      );
      return {
        ...summary,
        aborted: game.s.lastAccusation.aborted,
      };
    };
    const killerAttempt = await startSummary(killer);
    ctx.advanceClock(WINK_ACCUSATION_COOLDOWN_MS);
    const innocentAttempt = await startSummary(innocent);
    ctx.advanceClock(WINK_ACCUSATION_COOLDOWN_MS);
    assert.equal(killerAttempt.remainingMs > 14_000, true);
    assert.equal(killerAttempt.phase, innocentAttempt.phase);
    assert.equal(killerAttempt.accusers, innocentAttempt.accusers);
    assert.equal(killerAttempt.canJoinOther, true);
    assert.equal(innocentAttempt.canJoinOther, true);
    assert.equal(killerAttempt.aborted, true);
    assert.equal(innocentAttempt.aborted, true);
    assert.equal(killerAttempt.accusationsStarted, 0);
    assert.equal(innocentAttempt.accusationsStarted, 0);
    // Repeating an already-used initiation is rejected identically for both.
    const repeatKiller = await killer.send({ type: "accuseStart" });
    const repeatInnocent = await innocent.send({ type: "accuseStart" });
    assert.equal(repeatKiller.ok, false);
    assert.equal(repeatInnocent.ok, false);
    assert.equal(repeatKiller.error, repeatInnocent.error);
    // Third accusation: join + concurrent selections from the same rendered
    // accusation key both succeed and resolve once.
    const thirdInitiator = players.find(
      (p) =>
        p.id !== killerId &&
        p.id !== innocent.id &&
        game.s.accusationInitiators.includes(p.id) === false,
    )!;
    const thirdPartner = players.find(
      (p) =>
        p.id !== killerId &&
        p.id !== innocent.id &&
        p.id !== thirdInitiator.id &&
        game.s.accusationInitiators.includes(p.id) === false,
    )!;
    const started = await thirdInitiator.send({ type: "accuseStart" });
    assert.equal(started.ok, true, started.error);
    await ctx.waitAll(
      players,
      (c) => c.state.game?.phase === "accuse",
      "third accusation",
    );
    const joinKey = thirdPartner.state.key;
    const join = await thirdPartner.send(
      { type: "accuseJoin", accusationId: game.s.accusation.id },
      { key: joinKey },
    );
    assert.equal(join.ok, true, join.error);
    assert.equal(ctx.app.room.key(), joinKey);
    const selectKey = thirdInitiator.state.key;
    const [selectA, selectB] = await Promise.all([
      thirdInitiator.send(
        {
          type: "accuseSelect",
          target: killerId,
          accusationId: game.s.accusation.id,
        },
        { key: selectKey },
      ),
      thirdPartner.send(
        {
          type: "accuseSelect",
          target: killerId,
          accusationId: game.s.accusation.id,
        },
        { key: selectKey },
      ),
    ]);
    assert.equal(selectA.ok, true, selectA.error);
    assert.equal(selectB.ok, true, selectB.error);
    await ctx.waitAll(
      players,
      (c) => c.state.game?.phase === "reveal",
      "accusation reveal",
    );
    assert.equal(game.s.result.winnerSide, "innocents");
    assert.equal(game.s.result.reason, "accused_killer");
    assert.deepEqual(game.s.eliminated, [killerId]);
    assert.equal(game.s.scores[killerId], 0);
    for (const p of players)
      if (p.id !== killerId) assert.equal(game.s.scores[p.id], 1);
  } finally {
    await ctx.close();
  }

  // Disconnect behavior is identical for killer and innocent players, with a
  // generic pause reason and a bounded recovery window.
  const disconnectScenario = async (targetRole: "killer" | "innocent") => {
    const clock = { value: 2_000_000 };
    const ctx2 = await createSocketContext({
      hostCode: "wink-disconnect",
      clock,
    });
    try {
      const everyone = await ctx2.connectPlayers(7);
      // Keep the host outside the participant list so the host socket is
      // always available to request resume while any participant disconnects.
      const host = everyone[0];
      const players = everyone.slice(1);
      const ids = players.map((p) => p.id);
      const start = await host.send({
        type: "start",
        game: "wink",
        participants: ids,
        judge: null,
        settings: {
          ...defaultSettings,
          winkAccuseAfterFirst: false,
          winkAccusation: "double",
          winkTimer: 2,
        },
      });
      assert.equal(start.ok, true, start.error);
      await ctx2.waitAll(
        everyone,
        (c) => c.state.game?.phase === "roles",
        "disconnect roles",
      );
      const key = host.state.key;
      const confirms = await Promise.all(
        players.map((client) =>
          client.send({ type: "confirm" }, { key }),
        ),
      );
      for (const result of confirms)
        assert.equal(result.ok, true, result.error);
      await ctx2.waitAll(
        everyone,
        (c) => c.state.game?.phase === "play",
        "disconnect play",
      );
      const game = ctx2.app.room.game!;
      const killerId = game.s.killer as string;
      const targetId =
        targetRole === "killer"
          ? killerId
          : ids.find((id) => id !== killerId)!;
      const target = players.find((p) => p.id === targetId)!;
      const neutral = players.find((p) => p.id !== targetId)!;
      assert.ok(target && neutral);
      const deadlineBeforePause = game.s.deadline;
      target.socket.disconnect();
      await ctx2.waitAll(
        everyone.filter((p) => p.id !== targetId),
        (c) =>
          c.state.paused === true &&
          c.state.players.find((p: any) => p.id === targetId)?.connected ===
            false,
        "disconnected pause",
      );
      const pausedObservation = {
        paused: neutral.state.paused,
        pauseReason: neutral.state.pauseReason,
        phase: neutral.state.game.phase,
        deadline: neutral.state.game.deadline,
        alive: neutral.state.game.alive,
        eliminated: neutral.state.game.eliminated,
        canStartAccusation: neutral.state.game.canStartAccusation,
        killer: neutral.state.game.killer ?? null,
      };
      assert.equal(pausedObservation.paused, true);
      assert.ok(pausedObservation.pauseReason.length > 0);
      for (const forbidden of ["القاتل", "killer", "برّي", "innocent"])
        assert.equal(
          pausedObservation.pauseReason.includes(forbidden),
          false,
        );
      assert.equal(pausedObservation.deadline, null);
      assert.equal(pausedObservation.killer, null);
      assert.equal(deadlineBeforePause > clock.value, true);
      const blockedResume = await host.send({ type: "resume" });
      assert.equal(blockedResume.ok, false);
      ctx2.advanceClock(WINK_RECOVERY_GRACE_MS + 1);
      const allowedResume = await host.send({ type: "resume" });
      assert.equal(allowedResume.ok, true, allowedResume.error);
      await ctx2.waitAll(
        everyone.filter((p) => p.id !== targetId),
        (c) => c.state.match === null && c.state.lastResult?.game === "wink",
        "closed without winners",
      );
      const resumedObservation = {
        paused: neutral.state.paused,
        game: neutral.state.game ?? null,
        winners: neutral.state.lastResult.winners,
        scores: Object.values(neutral.state.lastResult.scores),
      };
      assert.equal(resumedObservation.paused, false);
      assert.equal(resumedObservation.game, null);
      assert.deepEqual(resumedObservation.winners, []);
      assert.ok(resumedObservation.scores.every(score => score === 0));
      return {
        pausedObservation: {
          ...pausedObservation,
          aliveLength: pausedObservation.alive.length,
          alive: undefined,
        },
        blockedResume: {
          ok: blockedResume.ok,
          error: blockedResume.error,
        },
        allowedResume: { ok: allowedResume.ok },
        resumedObservation,
      };
    } finally {
      await ctx2.close();
    }
  };
  const killerScenario = await disconnectScenario("killer");
  const innocentScenario = await disconnectScenario("innocent");
  assert.deepEqual(killerScenario.pausedObservation, innocentScenario.pausedObservation);
  assert.deepEqual(killerScenario.blockedResume, innocentScenario.blockedResume);
  assert.deepEqual(killerScenario.allowedResume, innocentScenario.allowedResume);
  assert.deepEqual(
    killerScenario.resumedObservation,
    innocentScenario.resumedObservation,
  );
});
