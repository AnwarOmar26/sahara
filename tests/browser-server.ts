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
  SAHARA_PUBLIC_ORIGIN: "https://party.example.com",
  SAHARA_ACCESS_CODE_HASH: createHash("sha256")
    .update("browser-cloud-access")
    .digest("hex"),
});
// Loopback HTTP is a test-only AppConfig override. Environment validation still
// requires HTTPS for every real cloud launch.
const cloud = createApp({
  config: { ...cloudConfig, publicOrigin: "http://127.0.0.1:5058" },
  port: 5058,
});
cloud.http.listen(5058, "127.0.0.1");
server.http.listen(5057, "127.0.0.1");
process.on("SIGTERM", () => {
  void cloud.close();
  void server.close();
});
