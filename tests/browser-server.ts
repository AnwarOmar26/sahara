import { createApp } from "../server/index.ts";
const server = createApp({
  db: ":memory:",
  hostCode: "browser-test-host",
  port: 5057,
});
server.http.listen(5057, "127.0.0.1");
process.on("SIGTERM", () => void server.close());
