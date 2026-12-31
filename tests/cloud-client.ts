import { request } from "node:http";
import assert from "node:assert/strict";

export function cloudClient(address: string, headers: Record<string, string>) {
  const ids = new Map<string, string>();
  const post = async (
    route: string,
    body: unknown,
    cookie = "",
    origin = headers.Origin,
  ) => {
    return new Promise<any>((resolve, reject) => {
      const req = request(
        address + "/api/" + route,
        {
          method: "POST",
          headers: { ...headers, Origin: origin, Cookie: cookie },
        },
        (res) => {
          let text = "";
          res.on("data", (chunk) => (text += chunk));
          res.on("end", () => {
            try {
              const result = text ? JSON.parse(text) : {};
              assert.equal(result.credential, undefined);
              const setCookie = res.headers["set-cookie"]?.[0];
              if (setCookie && result.id) {
                assert.match(setCookie, /^__Host-sahara=/);
                for (const flag of [
                  "HttpOnly",
                  "Secure",
                  "SameSite=Strict",
                  "Path=/",
                  "Expires=",
                ])
                  assert.ok(setCookie.includes(flag));
                assert.ok(!setCookie.includes("Domain="));
                result.cookieExpiry = Date.parse(
                  /Expires=([^;]+)/.exec(setCookie)![1],
                );
                const cookie = setCookie.split(";")[0];
                ids.set(cookie, result.id);
                result.credential = cookie;
              }
              resolve({ ...result, status: res.statusCode });
            } catch (e) {
              reject(e);
            }
          });
        },
      );
      req.on("error", reject);
      req.end(JSON.stringify(body));
    });
  };
  const prepare = async (input: Record<string, unknown>) => {
    let cookie = String(input.credential ?? "");
    let identity = null;
    if (
      input.name !== undefined &&
      input.credential === undefined &&
      !input.display
    ) {
      identity = await post("join", input);
      if (identity.error) throw new Error(identity.error);
      cookie = identity.credential;
    }
    const auth = input.display
      ? { sync: 1, roomCode: input.roomCode, display: true }
      : { sync: 1, playerId: ids.get(cookie) };
    return { auth, extraHeaders: { ...headers, Cookie: cookie }, identity };
  };
  return { post, prepare };
}
export const displayCode = (host: any) =>
  new URL(host.state.invitation.displayUrl).searchParams.get("room");
