import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  compareReports,
  parseArgs,
  runOnce,
  validateComparison,
  type Config,
  type Report,
  type Workload,
} from "../scripts/benchmark.ts";

const baseConfig: Omit<Config, "out" | "compare"> = {
  label: "base",
  players: [6],
  workloads: ["normal"],
  runs: 1,
  normalRounds: 4,
  normalSpreadMs: 2000,
  burstRounds: 8,
  burstIntervalMs: 1000,
  burstSubmissions: 10,
  seconds: 10,
  instrumentSql: false,
};

function makeReport(
  overrides: Partial<Omit<Config, "out" | "compare">> = {},
): Report {
  const config = { ...baseConfig, ...overrides };
  const metric = (key: string): number => {
    if (config.instrumentSql) {
      if (key === "pointQueries") return 132;
      if (key === "views") return 11;
      return 140;
    }
    if (key === "p50LatencyMs") return 1;
    if (key === "p95LatencyMs") return 2;
    if (key === "bandwidthInKBps") return 1;
    if (key === "bandwidthOutKBps") return 10;
    return 90;
  };
  return {
    meta: {
      schemaVersion: 2,
      label: config.label,
      startedAt: "2026-12-29T00:00:00.000Z",
      finishedAt: "2026-12-29T00:00:01.000Z",
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      config,
    },
    runs: [],
    summary: config.players.flatMap((players) =>
      config.workloads.map((workload: Workload) => ({
        players,
        workload,
        runs: config.runs,
        median: Object.fromEntries(
          (config.instrumentSql
            ? ["sqlQueries", "pointQueries", "views"]
            : [
                "cpuPct",
                "peakRssMiB",
                "p50LatencyMs",
                "p95LatencyMs",
                "bandwidthInKBps",
                "bandwidthOutKBps",
              ]
          ).map((key) => [key, metric(key)]),
        ),
        min: {},
        max: {},
      })),
    ),
  };
}

test("benchmark args default to uninstrumented performance mode", () => {
  const performance = parseArgs([
    "--players",
    "2",
    "--workloads",
    "normal",
    "--runs",
    "1",
    "--normal-rounds",
    "16",
  ]);
  assert.equal(performance.instrumentSql, false);
  assert.equal(performance.normalRounds, 16);
  const audit = parseArgs(["--instrument-sql"]);
  assert.equal(audit.instrumentSql, true);
});

test("extended benchmark gameplay does not consume the metrics timeout", async () => {
  const config = parseArgs([
    "--label",
    "extended",
    "--players",
    "2",
    "--runs",
    "1",
    "--workloads",
    "normal",
    "--normal-rounds",
    "2",
    "--normal-spread",
    "2000",
  ]);
  // Gameplay lasts about four seconds. The metrics wait is shortened to one
  // second so this regression stays fast; it must start only after gameplay.
  const result = await runOnce(config, 2, "normal", 1, 1000);
  assert.equal(result.rounds, 2);
  assert.ok(
    result.durationMs > 3000,
    `expected measured gameplay over 3s, got ${result.durationMs}ms`,
  );
  assert.equal(result.sqlQueries, null);
  assert.equal(result.pointQueries, null);
  assert.equal(result.views, null);
  assert.equal(result.sqlBreakdown, null);
});

test("benchmark comparison rejects incompatible schedules, modes and conditions", () => {
  const base = makeReport();
  validateComparison(base, makeReport());

  assert.throws(
    () => validateComparison(base, makeReport({ normalRounds: 5 })),
    /rounds/,
  );
  assert.throws(
    () => validateComparison(base, makeReport({ normalSpreadMs: 1000 })),
    /pacing/,
  );
  assert.throws(
    () => validateComparison(base, makeReport({ burstRounds: 9 })),
    /rounds/,
  );
  assert.throws(
    () => validateComparison(base, makeReport({ burstIntervalMs: 500 })),
    /pacing/,
  );
  assert.throws(
    () => validateComparison(base, makeReport({ burstSubmissions: 9 })),
    /submissions/,
  );
  assert.throws(
    () => validateComparison(base, makeReport({ seconds: 20 })),
    /deadlines/,
  );
  assert.throws(
    () => validateComparison(base, makeReport({ instrumentSql: true })),
    /instrumented|uninstrumented/i,
  );

  const twoConditions = makeReport({ players: [6, 10] });
  const missingCondition = makeReport({ players: [6, 10] });
  missingCondition.summary = missingCondition.summary.filter(
    (row) => row.players !== 10,
  );
  assert.throws(
    () => validateComparison(twoConditions, missingCondition),
    /Missing condition/,
  );
  assert.throws(
    () => validateComparison(base, makeReport({ players: [10] })),
    /Missing condition/,
  );

  const legacy = makeReport();
  delete (legacy.meta as any).schemaVersion;
  assert.throws(() => validateComparison(legacy, makeReport()), /schema version/);
});

test("compareReports prints mode-appropriate metrics only", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sahra-benchmark-"));
  const write = (name: string, report: Report) => {
    const file = path.join(dir, name);
    fs.writeFileSync(file, JSON.stringify(report));
    return file;
  };
  try {
    const performanceBefore = makeReport({ label: "before" });
    const performanceAfter = makeReport({ label: "after" });
    performanceAfter.summary[0].median.cpuPct = 0.5;
    const performanceOutput = compareReports(
      write("performance-before.json", performanceBefore),
      write("performance-after.json", performanceAfter),
    );
    assert.match(performanceOutput, /uninstrumented performance/);
    assert.match(performanceOutput, /CPU %/);
    assert.doesNotMatch(performanceOutput, /SQL queries/);

    const auditBefore = makeReport({
      label: "audit-before",
      instrumentSql: true,
    });
    const auditAfter = makeReport({
      label: "audit-after",
      instrumentSql: true,
    });
    auditAfter.summary[0].median.sqlQueries = 20;
    const auditOutput = compareReports(
      write("audit-before.json", auditBefore),
      write("audit-after.json", auditAfter),
    );
    assert.match(auditOutput, /instrumented SQL audit/);
    assert.match(auditOutput, /Point SQL reads/);
    assert.doesNotMatch(auditOutput, /CPU %/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
