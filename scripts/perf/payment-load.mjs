#!/usr/bin/env node
/* global console, fetch, performance, process, setTimeout */
/**
 * Scoped PayLink Payment Throughput Harness
 * Target NFR (Section 3.3): 100 payments/sec sustained for 60s against mock billers,
 * p95 latency <= 500 ms, 0 unexpected errors.
 *
 * Usage:
 *   BASE_URL=http://localhost:3000 TARGET_RPS=100 DURATION_SECONDS=60 node scripts/perf/payment-load.mjs
 *
 * Prerequisites:
 *   1. Stack running (`docker compose up -d --build`) with seeded catalog/fees/fraud.
 *   2. Pre-funded verified test accounts/inquiries configured via WALLET_POOL_JSON.
 */

import { randomUUID } from "node:crypto";

const BASE_URL = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const TARGET_RPS = Number(process.env.TARGET_RPS ?? 100);
const DURATION_SECONDS = Number(process.env.DURATION_SECONDS ?? 60);
const MAX_P95_MS = Number(process.env.MAX_P95_MS ?? 500);
const MIN_TARGET_RPS = Number(process.env.MIN_TARGET_RPS ?? TARGET_RPS * 0.9);
const MAX_ERROR_RATE = Number(process.env.MAX_ERROR_RATE ?? 0);

/**
 * Pool entries rotate across accounts so no single account hits the 5/60s velocity
 * limit or 30,000 EGP daily cap during a 6,000-request burst.
 */
function loadTargetPool() {
  if (process.env.WALLET_POOL_JSON) {
    const parsed = JSON.parse(process.env.WALLET_POOL_JSON);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  }
  const poolSize = Number(process.env.POOL_SIZE ?? 1500);
  return Array.from({ length: poolSize }, (_, i) => ({
    customerId: `perf-cust-${i + 1}`,
    walletId: `perf-wallet-${i + 1}`,
    inquiryId: `perf-inq-${i + 1}`,
    billReference: String(1000000000 + i),
    inputs: { meter_number: String(1000000000 + i) },
  }));
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx];
}

async function assertTargetReachable() {
  const healthRes = await fetch(`${BASE_URL}/health`);
  if (!healthRes.ok) {
    throw new Error(`Target health check failed: HTTP ${healthRes.status}`);
  }
}

async function main() {
  await assertTargetReachable();

  const pool = loadTargetPool();
  const totalRequests = TARGET_RPS * DURATION_SECONDS;
  const latencies = [];
  let succeeded = 0;
  let clientErrors = 0;
  let serverErrors = 0;
  let networkErrors = 0;

  console.log(
    `Starting PayLink load test: ${TARGET_RPS} req/s for ${DURATION_SECONDS}s (${totalRequests} total) -> ${BASE_URL}/api/v1/payments`,
  );

  const startedAt = performance.now();

  for (let sec = 0; sec < DURATION_SECONDS; sec += 1) {
    const batchStart = performance.now();
    const promises = Array.from({ length: TARGET_RPS }, async (_, offset) => {
      const idx = sec * TARGET_RPS + offset;
      const target = pool[idx % pool.length];
      const reqStart = performance.now();
      try {
        const res = await fetch(`${BASE_URL}/api/v1/payments`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "Idempotency-Key": `perf-${randomUUID()}`,
          },
          body: JSON.stringify(target),
        });
        latencies.push(performance.now() - reqStart);
        if (res.status >= 500) {
          serverErrors += 1;
        } else if (res.status >= 400) {
          clientErrors += 1;
        } else {
          succeeded += 1;
        }
      } catch {
        latencies.push(performance.now() - reqStart);
        networkErrors += 1;
      }
    });

    await Promise.all(promises);
    const elapsedMs = performance.now() - batchStart;
    if (elapsedMs < 1000) {
      await new Promise((resolve) => setTimeout(resolve, 1000 - elapsedMs));
    }
  }

  const totalSec = (performance.now() - startedAt) / 1000;
  const achievedRps = Number((totalRequests / totalSec).toFixed(2));
  const totalErrors = clientErrors + serverErrors + networkErrors;
  const errorRate = totalRequests > 0 ? totalErrors / totalRequests : 1;

  latencies.sort((a, b) => a - b);
  const p50 = Number(percentile(latencies, 50).toFixed(1));
  const p95 = Number(percentile(latencies, 95).toFixed(1));
  const p99 = Number(percentile(latencies, 99).toFixed(1));

  console.log(
    JSON.stringify(
      {
        durationSec: Number(totalSec.toFixed(2)),
        totalRequests,
        achievedRps,
        succeeded,
        clientErrors,
        serverErrors,
        networkErrors,
        errorRate: Number(errorRate.toFixed(4)),
        latencyMs: { p50, p95, p99 },
      },
      null,
      2,
    ),
  );

  if (
    succeeded === 0 ||
    serverErrors > 0 ||
    networkErrors > 0 ||
    errorRate > MAX_ERROR_RATE ||
    achievedRps < MIN_TARGET_RPS ||
    p95 > MAX_P95_MS
  ) {
    console.error("Load test failed NFR/seed thresholds.");
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error("Load test failed:", err);
  process.exit(1);
});
