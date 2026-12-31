import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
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
process.on("SIGTERM", () => {
  void cloud.close();
  void server.close();
});
