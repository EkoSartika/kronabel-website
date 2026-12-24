import test from 'node:test';
import assert from 'node:assert/strict';

import {
  classifyWorkersLogsCpuMs,
  computeDistribution,
  correlateObservabilityWithSamples,
  measureKdfOperation,
  normalizeRayId,
  normalizeSampleElapsed,
  parseCloudflareTelemetry,
  summarizeBenchmarkSamples,
} from '../src/lib/security/kdf-benchmark.ts';

test('Phase 14A.1 - measureKdfOperation melaporkan inIsolateElapsedMs sah saat clock berdetak (workerd lokal)', async () => {
  let tick = 100.0;
  const unfrozenClock = {
    now() {
      const current = tick;
      tick += 32.456;
      return current;
    },
  };

  const res = await measureKdfOperation(
    'pbkdf2-hmac-sha256',
    { iterations: 100_000 },
    async () => ({ derivedBytes: 32 }),
    unfrozenClock,
    'req-local-1'
  );

  assert.equal(res.ok, true);
  assert.equal(res.benchRequestId, 'req-local-1');
  assert.equal(res.timingStatus, 'measured');
  assert.equal(res.inIsolateElapsedMs, 32.456);
  assert.equal(res.cpuTimeMs, null);
  assert.equal(res.cpuTimeSource, 'cloudflare_observability_required');
  assert.equal(res.derivedBytes, 32);
});

test('Phase 14A.1 - measureKdfOperation tidak pernah mengklaim 0 ms CPU saat clock dibekukan di edge (Spectre)', async () => {
  const frozenClock = {
    now() {
      return 12345.0;
    },
  };

  const res = await measureKdfOperation(
    'scrypt',
    { N: 16_384, r: 8, p: 1 },
    async () => ({ derivedBytes: 32 }),
    frozenClock
  );

  assert.equal(res.ok, true);
  assert.equal(res.timingStatus, 'timer_frozen_in_edge_isolate');
  assert.equal(res.inIsolateElapsedMs, null, 'Clock beku wajib menghasilkan null, bukan 0');
  assert.equal(res.cpuTimeMs, null);
});

test('Phase 14A.1 - measureKdfOperation menangani error runtime tanpa membocorkan secret', async () => {
  const res = await measureKdfOperation(
    'pbkdf2-hmac-sha256',
    { iterations: 600_000 },
    async () => {
      throw new DOMException('Iteration count exceeds platform maximum', 'NotSupportedError');
    },
    { now: () => 0 }
  );

  assert.equal(res.ok, false);
  assert.equal(res.timingStatus, 'error');
  assert.equal(res.inIsolateElapsedMs, null);
  assert.equal(res.derivedBytes, null);
  assert.match(res.error || '', /NotSupportedError/);
});

test('Phase 14A.1 - normalizeSampleElapsed & computeDistribution menangani nol, NaN, dan negatif secara aman', () => {
  assert.deepEqual(normalizeSampleElapsed(0), {
    inIsolateElapsedMs: null,
    timingStatus: 'legacy_zero_frozen',
  });
  assert.deepEqual(normalizeSampleElapsed(-5), {
    inIsolateElapsedMs: null,
    timingStatus: 'legacy_zero_frozen',
  });
  assert.deepEqual(normalizeSampleElapsed(NaN), {
    inIsolateElapsedMs: null,
    timingStatus: 'error',
  });
  assert.deepEqual(normalizeSampleElapsed(31.25, 'measured'), {
    inIsolateElapsedMs: 31.25,
    timingStatus: 'measured',
  });

  const emptyDist = computeDistribution([0, -1, NaN, Infinity]);
  assert.deepEqual(emptyDist, { count: 0, min: null, p50: null, p95: null, p99: null, max: null });

  const dist = computeDistribution([40, 10, 20, 30, 50]);
  assert.equal(dist.count, 5);
  assert.equal(dist.min, 10);
  assert.equal(dist.p50, 30);
  assert.equal(dist.max, 50);
});

test('Phase 14A.1 - summarizeBenchmarkSamples menangani frozen edge, timeout, HTTP error, dan Error 1102', () => {
  const summary = summarizeBenchmarkSamples([
    {
      status: 200,
      wallMs: 120.5,
      inIsolateElapsedMs: null,
      timingStatus: 'timer_frozen_in_edge_isolate',
      cfRay: 'ray-1-CGK',
      timedOut: false,
      isMissingSecret: false,
      is1102: false,
    },
    {
      status: 200,
      wallMs: 240.0,
      inIsolateElapsedMs: null,
      timingStatus: 'timer_frozen_in_edge_isolate',
      cfRay: 'ray-2-CGK',
      timedOut: false,
      isMissingSecret: false,
      is1102: false,
    },
    {
      status: 'NETWORK_OR_TIMEOUT',
      wallMs: 15000,
      inIsolateElapsedMs: null,
      timingStatus: 'error',
      timedOut: true,
      isMissingSecret: false,
      is1102: false,
      errorBody: 'Aborted',
    },
    {
      status: 503,
      wallMs: 95,
      inIsolateElapsedMs: null,
      timingStatus: 'error',
      cfRay: 'ray-4-CGK',
      timedOut: false,
      isMissingSecret: false,
      is1102: true,
      errorBody: 'Error 1102 Worker exceeded CPU time limit',
    },
  ]);

  assert.equal(summary.totalRequests, 4);
  assert.equal(summary.okCount, 2);
  assert.equal(summary.errorCount, 2);
  assert.equal(summary.timerFrozenCount, 2);
  assert.equal(summary.measuredElapsedCount, 0);
  assert.equal(summary.inIsolateElapsedMs.p50, null);
  assert.equal(summary.httpWallMs.count, 2);
  assert.equal(summary.httpWallMs.min, 120.5);
  assert.equal(summary.httpWallMs.max, 240);
  assert.equal(summary.timeoutCount, 1);
  assert.equal(summary.hasError1102, true);
});

test('Phase 14A.2 - Korelasi Workers Logs ($workers.cpuTimeMs floor <1ms) dan wrangler tail (mikrodetik) via Ray ID / requestId', () => {
  assert.equal(normalizeRayId('a6eeb018491fee16-CGK'), 'a6eeb018491fee16');
  assert.deepEqual(classifyWorkersLogsCpuMs(0), {
    cpuTimeMs: 0,
    sub1msFloored: true,
    cpuUpperBoundMs: 1,
  });
  assert.deepEqual(classifyWorkersLogsCpuMs(7), {
    cpuTimeMs: 7,
    sub1msFloored: false,
    cpuUpperBoundMs: 8,
  });

  const logsPayload = JSON.stringify([
    {
      $workers: {
        outcome: 'ok',
        cpuTimeMs: 0,
        wallTimeMs: 19,
        requestId: 'cf-req-1',
      },
      $metadata: {
        rayId: 'a6eeb018491fee16',
        message: '{"event":"kronabel_kdf_bench","benchRequestId":"pb-seq-1"}',
      },
    },
    {
      $workers: {
        outcome: 'exceededCpu',
        cpuTimeMs: 11,
        wallTimeMs: 25,
        requestId: 'cf-req-2',
      },
      $metadata: {
        rayId: 'a6eeb01b4a58e5ce',
        message: '{"event":"kronabel_kdf_bench","benchRequestId":"pb-seq-2"}',
      },
    },
  ]);

  const tailNdjson = JSON.stringify({
    outcome: 'ok',
    cpuTime: 8420,
    wallTime: 34100,
    logs: [{ message: ['{"event":"kronabel_kdf_bench","benchRequestId":"sc-seq-1"}'] }],
    event: { request: { headers: { 'cf-ray': 'a6eeb037cf6c5af9-CGK' } } },
  });

  const parsed = [
    ...parseCloudflareTelemetry(logsPayload),
    ...parseCloudflareTelemetry(tailNdjson),
  ];
  assert.equal(parsed.length, 3);
  assert.equal(parsed[2].cpuTimeMs, 8.42);
  assert.equal(parsed[2].wallTimeMs, 34.1);

  const samples = [
    {
      benchRequestId: 'pb-seq-1',
      status: 200,
      wallMs: 171.48,
      inIsolateElapsedMs: null,
      timingStatus: 'timer_frozen_in_edge_isolate',
      cfRay: 'a6eeb018491fee16-CGK',
      timedOut: false,
      isMissingSecret: false,
      is1102: false,
    },
    {
      benchRequestId: 'pb-seq-2',
      status: 200,
      wallMs: 210.0,
      inIsolateElapsedMs: null,
      timingStatus: 'timer_frozen_in_edge_isolate',
      cfRay: 'a6eeb01b4a58e5ce-CGK',
      timedOut: false,
      isMissingSecret: false,
      is1102: false,
    },
    {
      benchRequestId: 'sc-seq-1',
      status: 200,
      wallMs: 100.16,
      inIsolateElapsedMs: null,
      timingStatus: 'timer_frozen_in_edge_isolate',
      cfRay: 'a6eeb037cf6c5af9-CGK',
      timedOut: false,
      isMissingSecret: false,
      is1102: false,
    },
  ];

  const correlated = correlateObservabilityWithSamples(samples, parsed);
  assert.equal(correlated.matchedCount, 3);
  assert.equal(correlated.unmatchedCount, 0);
  assert.equal(correlated.sub1msFlooredCount, 1);
  assert.equal(correlated.exceededCpuCount, 1);
  assert.equal(correlated.platformCpuTimeMs.min, 0);
  assert.equal(correlated.platformCpuTimeMs.max, 11);
  assert.equal(correlated.platformCpuUpperBoundMs.min, 1);
  assert.equal(correlated.platformCpuUpperBoundMs.max, 12);
});
