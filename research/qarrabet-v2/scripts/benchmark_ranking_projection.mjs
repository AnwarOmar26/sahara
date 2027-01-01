// Synthetic production-algorithm ranking benchmark for Qarrabet V2 projections.
// Uses random int8 vectors + per-row float32 scales and the same dot product +
// numeric sort + rank assignment as server/games/qarrabetLexicon.ts. This is a
// hardware scaling measurement for candidate dimensions/word counts, not a
// model-quality or full production integration test.
import { randomFillSync } from "node:crypto";
import { writeFileSync, mkdirSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { cpus } from "node:os";
import path from "node:path";

const OUT = path.resolve("research/qarrabet-v2/results/ranking-projection-node.json");
const dims = [128, 256, 300, 384, 556, 768, 1024];
const counts = [20030, 50000, 100000, 200000];

function computeRanking(vectors, scales, count, dim, secretIndex) {
  const secretOffset = secretIndex * dim;
  const scores = new Float32Array(count);
  const order = new Array(count - 1);
  let pos = 0;
  for (let i = 0; i < count; i++) {
    if (i === secretIndex) continue;
    const offset = i * dim;
    let dot = 0;
    for (let k = 0; k < dim; k++) dot += vectors[offset + k] * vectors[secretOffset + k];
    scores[i] = dot * scales[i];
    order[pos++] = i;
  }
  order.sort((a, b) => scores[b] - scores[a] || a - b);
  const ranks = new Uint32Array(count);
  ranks[secretIndex] = 1;
  for (let k = 0; k < order.length; k++) ranks[order[k]] = k + 2;
  return ranks;
}

const rows = [];
for (const count of counts) {
  for (const dim of dims) {
    const vectors = new Int8Array(count * dim);
    randomFillSync(vectors);
    const scales = new Float32Array(count);
    for (let i = 0; i < count; i++) scales[i] = 0.004 + (i % 17) * 0.00001;
    const secret = Math.floor(count / 3);
    // One untimed warmup on a tiny subproblem, then one real timing.
    computeRanking(vectors, scales, Math.min(2000, count), dim, 1);
    const cpu0 = process.cpuUsage();
    const t0 = performance.now();
    const ranks = computeRanking(vectors, scales, count, dim, secret);
    const ms = performance.now() - t0;
    const cpu = process.cpuUsage(cpu0);
    rows.push({
      words: count,
      dim,
      rankComputeMs: Number(ms.toFixed(2)),
      cpuUserMs: Number((cpu.user / 1000).toFixed(2)),
      cpuSystemMs: Number((cpu.system / 1000).toFixed(2)),
      rank1: ranks[secret],
      ranksLength: ranks.length,
    });
    console.log(`${count} x ${dim}: ${ms.toFixed(2)} ms`);
  }
}
const report = {
  note: "Synthetic int8 dot+sort ranking measurement using the production algorithm shape; excludes lexicon JSON parsing, model loading and room persistence. Run on this local Windows machine with Node runtime; not a model-quality result.",
  environment: { node: process.version, platform: process.platform, arch: process.arch, logicalCpus: cpus().length, cpuModel: cpus()[0]?.model ?? "unknown" },
  rows,
};
mkdirSync(path.dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(report, null, 2) + "\n", "utf8");
console.log("wrote", OUT);
