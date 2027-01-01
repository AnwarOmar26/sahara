import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { createServer as createHarnessServer } from "node:http";
import { createApp } from "../server/index.ts";
import { loadConfig } from "../server/config.ts";

const server = createApp({
  db: ":memory:",
  hostCode: "browser-test-host",
  port: 5057,
});
const cloudConfig = loadConfig({
  SAHARA_MODE: "cloud",
  PORT: "5058",
  SAHARA_PUBLIC_ORIGIN: "https://127.0.0.1:5058",
  SAHARA_ACCESS_CODE_HASH: createHash("sha256")
    .update("browser-cloud-access")
    .digest("hex"),
});
// Generate an ephemeral key and certificate in memory for the HTTPS test server.
const gitSSL = (process.env.ProgramFiles ?? "") + "/Git/usr/bin/openssl.exe";
const pem = execFileSync(
  existsSync(gitSSL) ? gitSSL : "openssl",
  [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-keyout",
    "-",
    "-days",
    "1",
    "-subj",
    "/CN=localhost",
    "-addext",
    "subjectAltName=IP:127.0.0.1",
  ],
  { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
);
const cloud = createApp({
  config: cloudConfig,
  port: 5058,
  tls: { key: pem, cert: pem },
});
cloud.http.listen(5058, "127.0.0.1");
server.http.listen(5057, "127.0.0.1");
// Test-only loopback harness for browser timeout/secret assertions. It never
// exposes anything to the browser origin and is not part of the application.
let timeOffset = 0;
const testRoom = server.room;
testRoom.now = () => Date.now() + timeOffset;
const qarrabetHarness = createHarnessServer((req, res) => {
  res.setHeader("Content-Type", "application/json");
  if (req.method === "GET" && req.url === "/secret") {
    const game = testRoom.game;
    res.end(
      JSON.stringify({
        game: game?.id ?? null,
        phase: game?.s?.phase ?? null,
        secretWord: game?.id === "qarrabet" ? game.s.secretWord : null,
        secretIndex: game?.id === "qarrabet" ? game.s.secretIndex : null,
      }),
    );
    return;
  }
  if (req.method === "POST" && req.url === "/expire") {
    try {
      const game = testRoom.game;
      if (!game || game.id !== "qarrabet" || game.s.phase !== "qPlaying")
        throw new Error("No playing Qarrabet round");
      timeOffset = Math.max(0, game.s.deadline - Date.now()) + 100;
      testRoom.tick();
      res.end(JSON.stringify({ ok: true }));
    } catch (error) {
      res.statusCode = 400;
      res.end(
        JSON.stringify({
          ok: false,
          error: error instanceof Error ? error.message : "expire failed",
        }),
      );
    } finally {
      timeOffset = 0;
    }
    return;
  }
  res.statusCode = 404;
  res.end(JSON.stringify({ error: "not found" }));
});
qarrabetHarness.listen(5059, "127.0.0.1");
process.on("SIGTERM", () => {
  qarrabetHarness.close();
  void cloud.close();
  void server.close();
});
