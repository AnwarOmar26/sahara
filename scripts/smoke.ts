import assert from "node:assert/strict";
import { createApp } from "../server/index.ts";
const server = createApp({ port: 5050 });
try {
  await new Promise<void>((resolve) =>
    server.http.listen(5050, "0.0.0.0", resolve),
  );
  const response = await fetch("http://127.0.0.1:5050/api/info");
  assert.equal(response.status, 200);
  const info = (await response.json()) as any;
  assert.ok(info.qr.startsWith("data:image/png;base64,"));
  const html = await (await fetch(info.url)).text();
  assert.ok(html.includes('lang="ar"'));
  const js = html.match(/src="([^"]+\.js)"/)[1];
  assert.equal((await fetch(info.url + js)).status, 200);
  const protectedFile = await (
    await fetch(info.url + "/runtime/host-code.txt")
  ).text();
  assert.ok(!protectedFile.includes(server.room.hostCode));
  console.log("Production LAN smoke passed:", info.url);
  console.log("Detected LAN URLs:", info.addresses.join(", "));
  console.log("Server stopped cleanly. Run start.bat to host your session.");
} finally {
  await server.close();
}
