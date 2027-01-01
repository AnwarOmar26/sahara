import fs from "node:fs";
import { performance } from "node:perf_hooks";

const dataFiles = fs.readdirSync("data").filter((f) => f.endsWith(".json"));
const dataBytes = Object.fromEntries(
  dataFiles.map((f) => [f, fs.statSync("data/" + f).size]),
);
const dataTotal = Object.values(dataBytes).reduce((a, b) => a + b, 0);

const importStarted = performance.now();
const { createApp } = await import("../server/index.ts");
const banks = await import("../server/banks.ts");
const importMs = performance.now() - importStarted;

const startupStarted = performance.now();
const app = createApp({ hostCode: "metrics-host", port: 59321 });
const host = app.room.join("metrics-host", {
  name: "Host",
  hostCode: "metrics-host",
});
const guest = app.room.join("metrics-guest", { name: "Guest" });
app.room.command(host.id, {
  type: "start",
  game: "quick",
  participants: [host.id, guest.id],
  judge: null,
  settings: { rounds: 40, seconds: 10, partyQuestions: true },
});
const startupMs = performance.now() - startupStarted;
const ctx = app.room.context();

const pools: Record<string, any[]> = {
  partyQuiz: banks.partyQuiz,
  partyBluff: banks.partyBluff,
  coinsParty: banks.coinBank.filter((q: any) => q.easy),
  taboo: banks.tabooBank,
  artist: banks.artistWords,
  telephone: banks.prompts,
  career: banks.careers,
};
const selectionMs: Record<string, number> = {};
for (const [name, items] of Object.entries(pools)) {
  const started = performance.now();
  for (let i = 0; i < 3000; i++) ctx.pick("metric-" + name, items);
  selectionMs[name] = +(performance.now() - started).toFixed(1);
}
const memory = process.memoryUsage();
const result = {
  dataTotal,
  dataBytes,
  counts: {
    partyQuiz: banks.partyQuiz.length,
    partyBluff: banks.partyBluff.length,
    coins: banks.coinBank.length,
    taboo: banks.tabooBank.length,
    prompts: banks.prompts.length,
    artistWords: banks.artistWords.length,
    careers: banks.careers.length,
    baraTopics: banks.baraBank.length,
    baraWords: banks.baraBank.reduce((n: number, t: any) => n + t.items.length, 0),
  },
  importMs: +importMs.toFixed(1),
  startupMs: +startupMs.toFixed(1),
  rssMiB: +(memory.rss / 1048576).toFixed(1),
  heapUsedMiB: +(memory.heapUsed / 1048576).toFixed(1),
  selectionMs3000: selectionMs,
};
await app.close();
console.log(JSON.stringify(result));
