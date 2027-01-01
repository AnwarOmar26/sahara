import { test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import type { AddressInfo } from "node:net";
import { io, type Socket } from "socket.io-client";
import { createApp } from "../server/index.ts";
import { ViewReceiver } from "../shared/sync.ts";
import { getQarrabetLexicon } from "../server/games/qarrabetLexicon.ts";
import { normalizeArabic } from "../server/games/qarrabetText.ts";
import { applyQarrabetUpdate } from "../shared/qarrabet.ts";

const LEX = getQarrabetLexicon();

async function until(condition: () => boolean, label = "synchronized view") {
  for (let i = 0; i < 500; i++) {
    if (condition()) return;
    await delay(10);
  }
  assert.fail("Timed out waiting for " + label);
}

function guessPool(count: number, secretWord: string): string[] {
  const out: string[] = [];
  const seen = new Set<number>();
  for (const word of LEX.words) {
    if (word === secretWord) continue;
    if (!/^[\u0621-\u063A\u0641-\u064A]{2,}$/.test(word)) continue;
    const resolved = LEX.resolveGuess(normalizeArabic(word));
    if (!resolved || resolved.word === secretWord || seen.has(resolved.index))
      continue;
    seen.add(resolved.index);
    out.push(word);
    if (out.length === count) return out;
  }
  throw new Error("Not enough accepted words for socket test");
}

async function launch() {
  const app = createApp({ hostCode: "test-host", port: 0 });
  const room = app.room;
  let clockOffset = 0;
  room.now = () => Date.now() + clockOffset;
  await new Promise<void>((resolve) =>
    app.http.listen(0, "127.0.0.1", resolve),
  );
  const url = "http://127.0.0.1:" + (app.http.address() as AddressInfo).port;
  const sockets: Socket[] = [];
  let seq = 0;
  async function connect(name?: string, credential?: string) {
    const socket = io(url, {
      auth: { sync: 1 },
      transports: ["websocket"],
      reconnection: false,
      forceNew: true,
    });
    sockets.push(socket);
    const client = {
      socket,
      state: null as any,
      id: "",
      credential: "",
      full: 0,
      patches: 0,
      updates: [] as any[],
      async rawCommand(type: string, data: Record<string, any> = {}) {
        return socket.timeout(4000).emitWithAck("command", {
          type,
          requestId: String(++seq),
          matchId: client.state?.match?.id,
          key: client.state?.key,
          ...data,
        });
      },
      async command(type: string, data: Record<string, any> = {}) {
        const result = await client.rawCommand(type, data);
        assert.equal(result.ok, true, result.error);
        return result;
      },
    };
    const views = new ViewReceiver(
      (view) => (client.state = view),
      () => socket.emit("resync"),
    );
    socket.on("state", (view, rev) => {
      client.full++;
      views.full(view, rev);
    });
    socket.on("patch", (patch) => {
      client.patches++;
      views.patch(patch);
    });
    socket.on("qarrabet:update", (data) => {
      client.updates.push(data);
      client.state = applyQarrabetUpdate(client.state, data);
    });
    socket.on("disconnect", () => views.reset());
    await until(() => client.full === 1, "initial view");
    if (name !== undefined || credential !== undefined) {
      const result = await socket.timeout(3000).emitWithAck("join", {
        name,
        credential,
        hostCode: name === "Player 0" ? "test-host" : undefined,
      });
      assert.ok(result.ok, result.error);
      client.id = result.id;
      client.credential = result.credential;
      await until(() => client.state?.selfId === client.id, `view ${name}`);
    }
    return client;
  }
  async function joinPlayers(count: number) {
    const players = [];
    for (let i = 0; i < count; i++)
      players.push(await connect("Player " + i));
    const display = await connect();
    return { players, display };
  }
  return {
    app,
    room,
    connect,
    joinPlayers,
    setClockOffset: (value: number) => {
      clockOffset = value;
    },
    close: async () => {
      for (const socket of sockets) socket.close();
      await app.close();
    },
  };
}

function guessCount(game: any): number {
  return Object.keys(game || {}).filter((key) => key.startsWith("g_")).length;
}

function collectStrings(value: unknown, out = new Set<string>()): Set<string> {
  if (typeof value === "string") out.add(value);
  else if (Array.isArray(value))
    for (const item of value) collectStrings(item, out);
  else if (value && typeof value === "object")
    for (const item of Object.values(value)) collectStrings(item, out);
  return out;
}

test("Qarrabet over real Socket.IO: 6-player co-op history, reconnect, collective exact win, repeated round timeout and privacy", async () => {
  const { room, connect, joinPlayers, close } = await launch();
  try {
    const { players, display } = await joinPlayers(6);
    const host = players[0];
    await host.command("start", {
      game: "qarrabet",
      participants: players.map((p) => p.id),
      judge: null,
      settings: { qarrabetMode: "coop" },
    });
    for (const client of [...players, display])
      await until(() => client.state?.game?.phase === "qPlaying", "co-op start");
    assert.equal(display.state.selfId, null);
    assert.equal(guessCount(display.state.game), 0);
    assert.equal(display.state.game.secretWord, undefined);
    const secret1 = room.game!.s.secretWord;
    assert.ok(!collectStrings(display.state.game).has(secret1));
    assert.equal(display.state.game.secretWord, undefined);
    const words = guessPool(5, secret1);
    // Five of six players (including one who reconnects) submit concurrently.
    const wave = await Promise.all(
      players.slice(0, 5).map((client, i) =>
        client.rawCommand("guess", {
          roundId: client.state.game.roundId,
          guess: words[i],
        }),
      ),
    );
    for (const result of wave) assert.equal(result.ok, true, result.error);
    await until(
      () => players.every((client) => guessCount(client.state?.game) === 5),
      "co-op shared history",
    );
    for (const client of players) {
      const guesses = Object.keys(client.state.game)
        .filter((key) => key.startsWith("g_"))
        .map((key) => client.state.game[key]);
      assert.deepEqual(
        guesses.map((guess) => guess.word).sort(),
        [...words].sort(),
      );
      assert.ok(guesses.every((guess) => typeof guess.authorId === "string"));
      assert.ok(guesses.every((guess) => !("index" in guess)));
      assert.ok(!collectStrings(client.state.game).has(secret1));
      assert.equal(client.state.game.secretWord, undefined);
    }
    assert.equal(guessCount(display.state.game), 5, "display sees co-op shared history");

    // Reconnect Player 1 after a gap: identity, history and view are restored.
    const p1 = players[1];
    p1.socket.disconnect();
    await until(() => !room.connected(p1.id), "disconnect");
    const restored = await connect(undefined, p1.credential);
    assert.equal(restored.id, p1.id);
    assert.equal(restored.state.game.phase, "qPlaying");
    assert.equal(guessCount(restored.state.game), 5);
    // Player 5 has not guessed yet and can win collectively immediately.
    const p5 = players[5];
    await p5.command("guess", {
      roundId: p5.state.game.roundId,
      guess: secret1,
    });
    for (const client of [
      ...players.filter((p) => p !== p1),
      display,
      restored,
    ])
      await until(
        () => client.state?.game?.phase === "qResults",
        "co-op exact results",
      );
    for (const client of [host, display, restored]) {
      assert.equal(client.state.game.result.secretWord, secret1);
      assert.equal(client.state.game.result.winner.kind, "group");
      assert.equal(client.state.game.result.winner.rank, 1);
      assert.equal(client.state.game.result.winner.proximity, 100);
      assert.equal(client.state.game.result.topClosest.length, 5);
      assert.equal(client.state.game.result.winner.playerIds.length, 6);
    }
    assert.equal(guessCount(host.state.game), 0, "live keys are removed on results");
    await host.command("finish");
    await until(() => !host.state?.game, "finish");
    assert.ok(players.every((p) => room.store.points(p.id) === 1));
    assert.equal(room.store.points(display.id || "display"), 0);

    // Repeat the round: secret must differ; a no-guess timeout awards zero.
    await host.command("lobby");
    await until(() => host.state?.lastResult === null, "lobby");
    await host.command("start", {
      game: "qarrabet",
      participants: players.map((p) => p.id),
      judge: null,
      settings: { qarrabetMode: "coop" },
    });
    await until(
      () => host.state?.game?.phase === "qPlaying",
      "second co-op start",
    );
    const secret2 = room.game!.s.secretWord;
    assert.notEqual(secret2, secret1);
    const realNow = room.now;
    room.now = () => room.game!.s.deadline!;
    room.tick();
    room.now = realNow;
    for (const client of [host, players[2], display, restored])
      await until(() => client.state?.game?.phase === "qResults", "timeout results");
    assert.equal(host.state.game.result.secretWord, secret2);
    assert.equal(host.state.game.result.winner.kind, "none");
    assert.equal(host.state.game.result.totalGuesses, 0);
    await host.command("finish");
    await until(() => !host.state?.game, "timeout finish");
    assert.ok(players.every((p) => room.store.points(p.id) === 1));
  } finally {
    await close();
  }
});

function teamOf(game: any, id: string): string {
  return game.teams.find((team: any) => team.memberIds.includes(id)).id;
}

async function runTeamsRound(
  playerCount: number,
  teamCount: number,
) {
  const { app, room, joinPlayers, setClockOffset, close } = await launch();
  try {
    const { players, display } = await joinPlayers(playerCount);
    const host = players[0];
    await host.command("start", {
      game: "qarrabet",
      participants: players.map((p) => p.id),
      judge: null,
      settings: { qarrabetMode: "teams", qarrabetTeams: teamCount },
    });
    for (const client of [...players, display])
      await until(() => client.state?.game?.phase === "qPlaying", "team start");
    const secret = room.game!.s.secretWord;
    assert.equal(display.state.game.phase, "qPlaying");
    assert.equal(guessCount(display.state.game), 0);
    assert.ok(!collectStrings(display.state.game).has(secret));
    assert.equal(display.state.game.secretWord, undefined);
    const words = guessPool(playerCount, secret);
    const wave = await Promise.all(
      players.map((client, index) =>
        client.rawCommand("guess", {
          roundId: client.state.game.roundId,
          guess: words[index],
        }),
      ),
    );
    for (const result of wave) assert.equal(result.ok, true, result.error);
    const teamSize = playerCount / teamCount;
    await until(
      () =>
        players.every(
          (client, index) =>
            guessCount(client.state?.game) === teamSize &&
            !!client.state.game.yourScope?.bestGuess,
        ),
      "team histories",
    );
    const assignment = players.map((client) => ({
      player: client,
      team: teamOf(client.state.game, client.id),
      word: words[players.indexOf(client)],
    }));
    for (const client of players) {
      const ownTeam = teamOf(client.state.game, client.id);
      const ownWords = assignment
        .filter((entry) => entry.team === ownTeam)
        .map((entry) => entry.word);
      const opponentWords = assignment
        .filter((entry) => entry.team !== ownTeam)
        .map((entry) => entry.word);
      for (const update of client.updates) {
        const strings = collectStrings(update);
        for (const word of opponentWords)
          assert.ok(!strings.has(word), "delta update leaked opponent word");
        assert.ok(!strings.has(secret), "delta update leaked secret");
      }
      const guesses = Object.keys(client.state.game)
        .filter((key) => key.startsWith("g_"))
        .map((key) => client.state.game[key]);
      assert.equal(guesses.length, teamSize);
      assert.deepEqual(
        guesses.map((guess) => guess.word).sort(),
        [...ownWords].sort(),
      );
      const strings = collectStrings(client.state.game);
      for (const word of opponentWords)
        assert.ok(!strings.has(word), `${client.id} saw opponent word`);
      assert.ok(!strings.has(secret), "secret hidden while playing");
      assert.equal(client.state.game.result, undefined);
      assert.equal(client.state.game.secretWord, undefined);
      assert.equal(client.state.game.topClosest, undefined);
      const ownGuess = guesses[0];
      assert.ok(!("index" in ownGuess));
    }
    assert.equal(guessCount(display.state.game), 0);
    assert.ok(!collectStrings(display.state.game).has(secret));
    assert.equal(display.state.game.secretWord, undefined);
    for (const update of display.updates) {
      assert.equal("guess" in update, false);
      assert.equal("yourScope" in update, false);
      assert.ok(!collectStrings(update).has(secret));
      for (const entry of assignment)
        assert.ok(!collectStrings(update).has(entry.word));
    }
    // Advance the synthetic clock past the 2 s cooldown for an exact guess.
    setClockOffset(2200);
    const winner = players[playerCount - 1];
    await winner.command("guess", {
      roundId: winner.state.game.roundId,
      guess: secret,
    });
    for (const client of [...players, display])
      await until(
        () => client.state?.game?.phase === "qResults",
        "team results",
      );
    const expectedTeam = assignment.find((entry) => entry.player === winner)!
      .team;
    const expectedWinners = assignment
      .filter((entry) => entry.team === expectedTeam)
      .map((entry) => entry.player.id)
      .sort();
    assert.deepEqual(
      [...host.state.game.result.winner.playerIds].sort(),
      expectedWinners,
    );
    assert.equal(host.state.game.result.secretWord, secret);
    assert.equal(host.state.game.result.topClosest.length, 5);
    assert.ok(JSON.stringify(display.state.game).includes(secret));
    await host.command("finish");
    await until(() => !host.state?.game, "team finish");
    for (const entry of assignment) {
      assert.equal(
        room.store.points(entry.player.id),
        entry.team === expectedTeam ? 1 : 0,
      );
    }
  } finally {
    await close();
  }
}

test("Qarrabet over real Socket.IO: 10 players / 2 teams and 20 players / 4 teams preserve team privacy and simultaneous keys", async () => {
  await runTeamsRound(10, 2);
  await runTeamsRound(20, 4);
});
