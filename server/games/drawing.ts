import { requireThat } from "./base.ts";
export type Point = [number, number];
export type Stroke = {
  id: string;
  owner: string;
  color: string;
  points: Point[];
  turn: number;
};
export const colors = [
  "#2b7fff",
  "#ed4b64",
  "#159b76",
  "#b36be0",
  "#e9991d",
  "#16a7b0",
  "#e9652c",
  "#6d72ce",
  "#8e9e31",
  "#b44f92",
  "#327c89",
  "#935e3c",
];
export function points(value: any, max = 32): Point[] {
  requireThat(
    Array.isArray(value) && value.length > 0 && value.length <= max,
    "رسمة كبيرة زيادة",
  );
  return value.map((p: any) => {
    requireThat(
      Array.isArray(p) &&
        p.length === 2 &&
        p.every(
          (n: any) =>
            typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1,
        ),
    );
    return [
      Math.round(p[0] * 1000) / 1000,
      Math.round(p[1] * 1000) / 1000,
    ] as Point;
  });
}
