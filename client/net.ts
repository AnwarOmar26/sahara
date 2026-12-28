import { io } from "socket.io-client";
export const socket = io({
  autoConnect: false,
  reconnection: true,
  reconnectionDelay: 500,
  reconnectionDelayMax: 3000,
});
export const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
export function request(event: string, data: any): Promise<any> {
  return new Promise((resolve, reject) => {
    if (!socket.connected) {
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
