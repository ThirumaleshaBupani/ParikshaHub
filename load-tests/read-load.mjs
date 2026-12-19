import {
  readFileSync,
  writeFileSync
} from "node:fs";

import { parseEnv } from "node:util";

import { performance } from "node:perf_hooks";

import {
  availableParallelism,
  platform
} from "node:os";

const base = "http://127.0.0.1:5000";

const key = parseEnv(
  readFileSync(".env", "utf8")
).ALLOCATION_ADMIN_KEY;

if (!key) {
  throw new Error(
    "ALLOCATION_ADMIN_KEY missing in root .env"
  );
}

// API endpoints to test

const cases = [
  [
    "/health",
    b =>
      b.status === "UP" &&
      b.service === "ParikshaHub API"
  ],

  [
    "/api/allocations/summary",
    b =>
      b.success === true &&
      Number.isInteger(b.data?.availableSeats)
  ],

  [
    "/api/allocations?page=1&limit=10",
    b =>
      b.success === true &&
      Array.isArray(b.data) &&
      Number.isInteger(b.total)
  ]
];

// Load testing configuration

const levels = [1, 5, 10];

const count = 100;

const warmup = 3;

const timeoutMs = 10000;

const round = n => Math.round(n * 100) / 100;

// Execute a single request

async function sample([path, validate]) {

  const start = performance.now();

  let status = "network";

  try {

    const response = await fetch(base + path, {

      redirect: "error",

      signal: AbortSignal.timeout(timeoutMs),

      headers:
        path === "/health"
          ? {}
          : { "x-admin-key": key }
    });

    status = String(response.status);

    const body = await response.text();

    if (response.status !== 200) {
      return {
        error: "HTTP " + status
      };
    }

    status = "invalid JSON";

    if (!validate(JSON.parse(body))) {
      return {
        error: "Unexpected response"
      };
    }

    return {
      ms: performance.now() - start
    };

  } catch (error) {

    return {
      error:
        error.name === "TimeoutError"
          ? "Timeout"
          : status
    };
  }
}

// Execute concurrent requests

async function measure(test, concurrency) {

  const latencies = [];

  const errors = {};

  let index = 0;

  const start = performance.now();

  async function client() {

    while (index < count) {

      index++;

      const result = await sample(test);

      if (result.error) {

        errors[result.error] =
          (errors[result.error] || 0) + 1;

      } else {

        latencies.push(result.ms);
      }
    }
  }

  await Promise.all(
    Array.from(
      { length: concurrency },
      client
    )
  );

  const elapsed = performance.now() - start;

  latencies.sort((a, b) => a - b);

  const n = latencies.length;

  const percentile = p =>
    n
      ? round(latencies[Math.ceil(p * n) - 1])
      : null;

  return {
    path: test[0],

    concurrency,

    requests: count,

    success: n,

    failed: count - n,

    errorPercent: round(
      ((count - n) * 100) / count
    ),

    successPerSecond: round(
      (n * 1000) / elapsed
    ),

    elapsedMs: round(elapsed),

    p50Ms: percentile(0.50),

    p95Ms: percentile(0.95),

    p99Ms: percentile(0.99),

    maxMs: percentile(1),

    errors
  };
}

// Prepare performance report

const report = {
  started: new Date().toISOString(),

  node: process.version,

  os: platform(),

  cpuThreads: availableParallelism(),

  base,

  levels,

  count,

  warmup,

  timeoutMs,

  method:
    "GET requests with fixed concurrency, no retries. " +
    "Percentiles calculated from successful responses. " +
    "Warmup requests excluded.",

  completed: false,

  rows: []
};

const save = () =>
  writeFileSync(
    "load-results.json",
    JSON.stringify(report, null, 2) + "\n"
  );

console.log("\nPARIKSHAHUB LOAD TESTING\n");

console.log("Checking API availability...");

// Warmup requests

for (const test of cases) {

  for (let i = 0; i < warmup; i++) {

    const result = await sample(test);

    if (result.error) {

      throw new Error(
        "Preflight " +
        test[0] +
        " failed: " +
        result.error +
        ". Check backend and .env configuration."
      );
    }
  }

  console.log("PASS:", test[0]);
}

console.log("\nStarting load testing...\n");

// Execute all test combinations

for (const test of cases) {

  for (const concurrency of levels) {

    const row = await measure(
      test,
      concurrency
    );

    report.rows.push(row);

    save();

    console.log(
      row.path,
      "| Clients:",
      concurrency,
      "| P95:",
      row.p95Ms,
      "ms | Failed:",
      row.failed
    );

    if (row.failed > 0) {
      process.exitCode = 1;
    }

    if (row.errorPercent >= 5) {

      throw new Error(
        "Error rate reached 5% or higher. " +
        "Check load-results.json"
      );
    }
  }
}

report.completed = true;

report.finished = new Date().toISOString();

save();

console.log("\nFINAL LOAD TEST RESULTS\n");

console.table(
  report.rows.map(
    ({ errors, ...row }) => row
  )
);

console.log("\nLOAD TEST COMPLETED");

console.log("Report saved: load-results.json");     