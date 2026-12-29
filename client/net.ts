import { io } from "socket.io-client";
import { ViewReceiver } from "../shared/sync";
export const socket = io({
  auth: { sync: 1 },
  autoConnect: false,
  reconnection: true,
  reconnectionDelay: 500,
  reconnectionDelayMax: 3000,
});
let receiver: ViewReceiver | undefined;
export function listenForViews(publish: (view: any) => void) {
  let retry: ReturnType<typeof setInterval> | undefined;
  const clearRetry = () => {
    if (retry !== undefined) {
      clearInterval(retry);
      retry = undefined;
    }
  };
  const requestFull = () => {
    if (socket.connected) socket.emit("resync");
  };
  const views = new ViewReceiver(publish, () => {
    requestFull();
    if (retry === undefined) retry = setInterval(requestFull, 2000);
  });
  receiver = views;
  const onState = (view: any, revision: number) => {
    views.full(view, revision);
    if (views.ready) clearRetry();
  };
  const onPatch = (patch: any) => views.patch(patch);
  const onDisconnect = () => {
    clearRetry();
    views.reset();
  };
  socket.on("state", onState);
  socket.on("patch", onPatch);
  socket.on("disconnect", onDisconnect);
  return () => {
    clearRetry();
    socket.off("state", onState);
    socket.off("patch", onPatch);
    socket.off("disconnect", onDisconnect);
    if (receiver === views) receiver = undefined;
  };
}
export const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
export function request(event: string, data: any): Promise<any> {
  return new Promise((resolve, reject) => {
    if (!socket.connected || (event === "command" && !receiver?.ready)) {
      reject(new Error("الاتصال مقطوع. استنّى يرجع قبل الحركة"));
      return;
    }
    socket.timeout(5000).emit(event, data, (err: any, result: any) => {
      if (err)
        reject(new Error("ما وصل التأكيد. شوف الشاشة قبل ما تعيد الحركة"));
      else if (!result.ok) reject(new Error(result.error));
      else resolve(result);
    });
  });
}
export const send = (state: any, data: any) =>
  request("command", {
    matchId: state.match?.id,
    key: state.key,
    ...data,
    requestId: uid(),
  });
export type Send = (data: any) => Promise<any>;
