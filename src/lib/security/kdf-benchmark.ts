export type KdfAlgorithm = "pbkdf2-hmac-sha256" | "scrypt";

export type TimingStatus =
  | "measured"
  | "timer_frozen_in_edge_isolate"
  | "error";

export interface KdfMeasurementResult {
  ok: boolean;
  benchRequestId?: string;
  algo: KdfAlgorithm;
  params: Record<string, string | number>;
  /**
   * Elapsed wall/isolate time inside Worker runtime (HANYA terisi bila clock benar-benar maju).
   * Di Cloudflare Edge, `performance.now()` dibekukan saat pure compute (mitigasi Spectre),
   * sehingga bernilai `null` (BUKAN `0`) agar tidak keliru dianggap 0 ms CPU.
   */
  inIsolateElapsedMs: number | null;
  timingStatus: TimingStatus;
  /**
   * CPU time resmi (`$workers.cpuTimeMs`) tidak tersedia dari dalam Worker JS;
   * harus dibaca dari Cloudflare Workers Logs / Metrics / wrangler tail.
   */
  cpuTimeMs: null;
  cpuTimeSource: "cloudflare_observability_required";
  derivedBytes: number | null;
  note: string;
  error?: string;
}

export interface BenchmarkSampleRecord {
  benchRequestId?: string | null;
  status: number | string;
  wallMs: number;
  inIsolateElapsedMs: number | null;
  timingStatus?: TimingStatus | "legacy_zero_frozen";
  derivedBytes?: number | null;
  cfRay?: string | null;
  timedOut: boolean;
  isMissingSecret: boolean;
  is1102: boolean;
  errorBody?: string | null;
}

export interface NumericDistributionStats {
  count: number;
  min: number | null;
  p50: number | null;
  p95: number | null;
  p99: number | null;
  max: number | null;
}

export interface BenchmarkBatchSummary {
  totalRequests: number;
  okCount: number;
  errorCount: number;
  statusCounts: Record<string, number>;
  hasError1102: boolean;
  timeoutCount: number;
  timerFrozenCount: number;
  measuredElapsedCount: number;
  inIsolateElapsedMs: NumericDistributionStats;
  httpWallMs: NumericDistributionStats;
  cfRays: string[];
  samples: BenchmarkSampleRecord[];
}

export interface ClockSource {
  now(): number;
}

export interface CloudflareTelemetryRecord {
  source: "workers_logs" | "wrangler_tail";
  rayId: string | null;
  requestId: string | null;
  benchRequestId: string | null;
  outcome: string;
  cpuTimeMs: number | null;
  cpuPrecision: "integer_floored_ms" | "microsecond_to_ms" | "unknown";
  sub1msFloored: boolean;
  cpuUpperBoundMs: number | null;
  wallTimeMs: number | null;
}

export interface CorrelatedBenchmarkEntry {
  benchRequestId: string | null;
  rayId: string | null;
  cfRay: string | null;
  httpStatus: number | string;
  httpWallMs: number;
  inIsolateElapsedMs: number | null;
  matched: boolean;
  telemetrySource: "workers_logs" | "wrangler_tail" | null;
  platformOutcome: string | null;
  platformCpuTimeMs: number | null;
  platformCpuUpperBoundMs: number | null;
  sub1msFloored: boolean;
  platformWallTimeMs: number | null;
}

export interface CorrelatedSummary {
  totalSamples: number;
  matchedCount: number;
  unmatchedCount: number;
  sub1msFlooredCount: number;
  exceededCpuCount: number;
  outcomeCounts: Record<string, number>;
  platformCpuTimeMs: NumericDistributionStats;
  platformCpuUpperBoundMs: NumericDistributionStats;
  platformWallTimeMs: NumericDistributionStats;
  httpWallMs: NumericDistributionStats;
  entries: CorrelatedBenchmarkEntry[];
}

export function computeDistribution(
  values: number[],
  options?: { allowZero?: boolean }
): NumericDistributionStats {
  const allowZero = options?.allowZero === true;
  const valid = values
    .filter((v) => typeof v === "number" && Number.isFinite(v) && (allowZero ? v >= 0 : v > 0))
    .sort((a, b) => a - b);

  if (valid.length === 0) {
    return { count: 0, min: null, p50: null, p95: null, p99: null, max: null };
  }

  const pct = (q: number) =>
    Number(valid[Math.min(valid.length - 1, Math.floor((valid.length - 1) * q))].toFixed(3));

  return {
    count: valid.length,
    min: Number(valid[0].toFixed(3)),
    p50: pct(0.5),
    p95: pct(0.95),
    p99: pct(0.99),
    max: Number(valid[valid.length - 1].toFixed(3)),
  };
}

/**
 * Mengukur operasi KDF secara terverifikasi tanpa mencampurkan timer beku (0 ms)
 * sebagai CPU time. Jika clock tidak bertambah di antara t0 dan t1 (perilaku
 * mitigasi Spectre di Cloudflare Workers Edge), hasil mengembalikan `null` dan
 * `timingStatus: "timer_frozen_in_edge_isolate"`.
 */
export async function measureKdfOperation(
  algo: KdfAlgorithm,
  params: Record<string, string | number>,
  operation: () => Promise<{ derivedBytes: number }>,
  clock: ClockSource = performance,
  benchRequestId?: string
): Promise<KdfMeasurementResult> {
  const t0 = clock.now();
  try {
    const output = await operation();
    const t1 = clock.now();
    const rawDelta = t1 - t0;
    const timerAdvanced = Number.isFinite(rawDelta) && rawDelta > 0;

    return {
      ok: true,
      ...(benchRequestId ? { benchRequestId } : {}),
      algo,
      params,
      inIsolateElapsedMs: timerAdvanced ? Number(rawDelta.toFixed(3)) : null,
      timingStatus: timerAdvanced ? "measured" : "timer_frozen_in_edge_isolate",
      cpuTimeMs: null,
      cpuTimeSource: "cloudflare_observability_required",
      derivedBytes: output.derivedBytes,
      note: timerAdvanced
        ? "Elapsed isolate wall-clock measured (local/unfrozen timer; distinct from Cloudflare $workers.cpuTimeMs)."
        : "Clock frozen during pure compute in Cloudflare edge isolate (Spectre mitigation). Measure actual CPU via Cloudflare Workers Logs ($workers.cpuTimeMs) / Metrics / wrangler tail.",
    };
  } catch (err: unknown) {
    const safeError =
      err instanceof Error
        ? `${err.name}: ${err.message}`.slice(0, 160)
        : "KDF execution error";
    return {
      ok: false,
      ...(benchRequestId ? { benchRequestId } : {}),
      algo,
      params,
      inIsolateElapsedMs: null,
      timingStatus: "error",
      cpuTimeMs: null,
      cpuTimeSource: "cloudflare_observability_required",
      derivedBytes: null,
      note: "KDF execution failed inside runtime.",
      error: safeError,
    };
  }
}

export function normalizeSampleElapsed(
  rawDuration: unknown,
  rawTimingStatus?: unknown
): { inIsolateElapsedMs: number | null; timingStatus: TimingStatus | "legacy_zero_frozen" } {
  if (rawTimingStatus === "timer_frozen_in_edge_isolate") {
    return { inIsolateElapsedMs: null, timingStatus: "timer_frozen_in_edge_isolate" };
  }
  if (rawTimingStatus === "error") {
    return { inIsolateElapsedMs: null, timingStatus: "error" };
  }
  if (typeof rawDuration === "number" && Number.isFinite(rawDuration)) {
    if (rawDuration > 0) {
      return { inIsolateElapsedMs: Number(rawDuration.toFixed(3)), timingStatus: "measured" };
    }
    return { inIsolateElapsedMs: null, timingStatus: "legacy_zero_frozen" };
  }
  return { inIsolateElapsedMs: null, timingStatus: "error" };
}

export function summarizeBenchmarkSamples(entries: BenchmarkSampleRecord[]): BenchmarkBatchSummary {
  const statusCounts: Record<string, number> = {};
  for (const e of entries) {
    const key = String(e.status);
    statusCounts[key] = (statusCounts[key] || 0) + 1;
  }

  const okEntries = entries.filter((e) => e.status === 200);
  const measuredValues = okEntries
    .map((e) => e.inIsolateElapsedMs)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0);
  const wallValues = okEntries
    .map((e) => e.wallMs)
    .filter((v) => typeof v === "number" && Number.isFinite(v) && v > 0);

  const timerFrozenCount = okEntries.filter(
    (e) =>
      e.inIsolateElapsedMs === null &&
      (e.timingStatus === "timer_frozen_in_edge_isolate" ||
        e.timingStatus === "legacy_zero_frozen" ||
        e.timingStatus === undefined)
  ).length;

  return {
    totalRequests: entries.length,
    okCount: okEntries.length,
    errorCount: entries.filter((e) => e.status !== 200).length,
    statusCounts,
    hasError1102: entries.some((e) => e.is1102),
    timeoutCount: entries.filter((e) => e.timedOut).length,
    timerFrozenCount,
    measuredElapsedCount: measuredValues.length,
    inIsolateElapsedMs: computeDistribution(measuredValues),
    httpWallMs: computeDistribution(wallValues),
    cfRays: [...new Set(entries.map((e) => e.cfRay).filter((r): r is string => Boolean(r)))],
    samples: entries,
  };
}

export function normalizeRayId(rawCfRay: string | null | undefined): string | null {
  if (!rawCfRay || typeof rawCfRay !== "string") return null;
  const trimmed = rawCfRay.trim().toLowerCase();
  if (!trimmed) return null;
  return trimmed.split("-")[0] || null;
}

/**
 * Cloudflare Workers Logs membulatkan `$workers.cpuTimeMs` ke bawah (floor) menjadi integer ms.
 * Nilai 0 dari Workers Logs berarti `< 1.000 ms` (bukan 0.000 ms), dan nilai N berarti `[N, N+1) ms`.
 */
export function classifyWorkersLogsCpuMs(rawCpuMs: unknown): {
  cpuTimeMs: number | null;
  sub1msFloored: boolean;
  cpuUpperBoundMs: number | null;
} {
  if (typeof rawCpuMs !== "number" || !Number.isFinite(rawCpuMs) || rawCpuMs < 0) {
    return { cpuTimeMs: null, sub1msFloored: false, cpuUpperBoundMs: null };
  }
  const floored = Math.floor(rawCpuMs);
  return {
    cpuTimeMs: floored,
    sub1msFloored: floored === 0,
    cpuUpperBoundMs: floored + 1,
  };
}

function extractBenchRequestIdFromMessage(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const match = raw.match(/"benchRequestId"\s*:\s*"([a-zA-Z0-9_-]{1,64})"/);
  return match ? match[1] : null;
}

/**
 * Mem-parse ekspor JSON Cloudflare Workers Logs (Query Builder / Observability API)
 * atau NDJSON stream dari `npx wrangler tail --format json` ke format seragam.
 */
export function parseCloudflareTelemetry(rawInput: string): CloudflareTelemetryRecord[] {
  const trimmed = rawInput.trim();
  if (!trimmed) return [];

  let rawItems: unknown[] = [];
  if (trimmed.startsWith("[")) {
    const parsed = JSON.parse(trimmed) as unknown;
    if (Array.isArray(parsed)) rawItems = parsed;
  } else if (trimmed.startsWith("{")) {
    try {
      const obj = JSON.parse(trimmed) as { events?: unknown[]; result?: { events?: unknown[] } };
      if (Array.isArray(obj.events)) rawItems = obj.events;
      else if (Array.isArray(obj.result?.events)) rawItems = obj.result.events;
      else rawItems = [obj];
    } catch {
      rawItems = trimmed
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => JSON.parse(line) as unknown);
    }
  } else {
    rawItems = trimmed
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => JSON.parse(line) as unknown);
  }

  const records: CloudflareTelemetryRecord[] = [];
  for (const item of rawItems) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;

    // Format 1: Cloudflare Workers Logs (`$workers` + `$metadata`)
    const workersMeta = obj.$workers as Record<string, unknown> | undefined;
    const metadata = obj.$metadata as Record<string, unknown> | undefined;
    if (workersMeta && typeof workersMeta === "object") {
      const cpuInfo = classifyWorkersLogsCpuMs(workersMeta.cpuTimeMs);
      const rawWall = workersMeta.wallTimeMs;
      const wallMs =
        typeof rawWall === "number" && Number.isFinite(rawWall) && rawWall >= 0
          ? rawWall
          : null;

      records.push({
        source: "workers_logs",
        rayId: normalizeRayId(
          typeof metadata?.rayId === "string"
            ? metadata.rayId
            : typeof workersMeta.rayId === "string"
            ? workersMeta.rayId
            : null
        ),
        requestId:
          typeof metadata?.requestId === "string"
            ? metadata.requestId
            : typeof workersMeta.requestId === "string"
            ? workersMeta.requestId
            : null,
        benchRequestId: extractBenchRequestIdFromMessage(metadata?.message),
        outcome: typeof workersMeta.outcome === "string" ? workersMeta.outcome : "unknown",
        cpuTimeMs: cpuInfo.cpuTimeMs,
        cpuPrecision: "integer_floored_ms",
        sub1msFloored: cpuInfo.sub1msFloored,
        cpuUpperBoundMs: cpuInfo.cpuUpperBoundMs,
        wallTimeMs: wallMs,
      });
      continue;
    }

    // Format 2: `wrangler tail --format json` (cpuTime/wallTime dalam mikrodetik)
    if (typeof obj.outcome === "string" || typeof obj.cpuTime === "number") {
      const eventObj = obj.event as { request?: { headers?: Record<string, string> } } | undefined;
      const headers = eventObj?.request?.headers || {};
      const rayHeader = headers["cf-ray"] || headers["CF-Ray"] || null;
      const reqIdHeader = headers["x-bench-request-id"] || null;

      let benchRequestIdFromLogs: string | null = reqIdHeader;
      if (!benchRequestIdFromLogs && Array.isArray(obj.logs)) {
        for (const l of obj.logs) {
          const msg = Array.isArray((l as { message?: unknown[] })?.message)
            ? (l as { message: unknown[] }).message.join(" ")
            : "";
          const found = extractBenchRequestIdFromMessage(msg);
          if (found) {
            benchRequestIdFromLogs = found;
            break;
          }
        }
      }

      const rawCpuUs = typeof obj.cpuTime === "number" && Number.isFinite(obj.cpuTime) ? obj.cpuTime : null;
      const rawWallUs = typeof obj.wallTime === "number" && Number.isFinite(obj.wallTime) ? obj.wallTime : null;
      const cpuMs = rawCpuUs !== null ? Number((rawCpuUs / 1000).toFixed(3)) : null;
      const wallMs = rawWallUs !== null ? Number((rawWallUs / 1000).toFixed(3)) : null;

      records.push({
        source: "wrangler_tail",
        rayId: normalizeRayId(rayHeader),
        requestId: null,
        benchRequestId: benchRequestIdFromLogs,
        outcome: typeof obj.outcome === "string" ? obj.outcome : "unknown",
        cpuTimeMs: cpuMs,
        cpuPrecision: cpuMs !== null ? "microsecond_to_ms" : "unknown",
        sub1msFloored: cpuMs !== null && cpuMs < 1,
        cpuUpperBoundMs: cpuMs,
        wallTimeMs: wallMs,
      });
    }
  }

  return records;
}

export function correlateObservabilityWithSamples(
  samples: BenchmarkSampleRecord[],
  telemetry: CloudflareTelemetryRecord[]
): CorrelatedSummary {
  const byRay = new Map<string, CloudflareTelemetryRecord>();
  const byBenchReqId = new Map<string, CloudflareTelemetryRecord>();

  for (const t of telemetry) {
    if (t.rayId && !byRay.has(t.rayId)) {
      byRay.set(t.rayId, t);
    }
    if (t.benchRequestId && !byBenchReqId.has(t.benchRequestId)) {
      byBenchReqId.set(t.benchRequestId, t);
    }
  }

  const outcomeCounts: Record<string, number> = {};
  const entries: CorrelatedBenchmarkEntry[] = [];

  for (const s of samples) {
    const rayId = normalizeRayId(s.cfRay);
    const matchedTelemetry =
      (rayId ? byRay.get(rayId) : undefined) ||
      (s.benchRequestId ? byBenchReqId.get(s.benchRequestId) : undefined) ||
      null;

    if (matchedTelemetry) {
      outcomeCounts[matchedTelemetry.outcome] = (outcomeCounts[matchedTelemetry.outcome] || 0) + 1;
    }

    entries.push({
      benchRequestId: s.benchRequestId ?? null,
      rayId,
      cfRay: s.cfRay ?? null,
      httpStatus: s.status,
      httpWallMs: s.wallMs,
      inIsolateElapsedMs: s.inIsolateElapsedMs,
      matched: Boolean(matchedTelemetry),
      telemetrySource: matchedTelemetry?.source ?? null,
      platformOutcome: matchedTelemetry?.outcome ?? null,
      platformCpuTimeMs: matchedTelemetry?.cpuTimeMs ?? null,
      platformCpuUpperBoundMs: matchedTelemetry?.cpuUpperBoundMs ?? null,
      sub1msFloored: matchedTelemetry?.sub1msFloored ?? false,
      platformWallTimeMs: matchedTelemetry?.wallTimeMs ?? null,
    });
  }

  const matched = entries.filter((e) => e.matched);
  return {
    totalSamples: entries.length,
    matchedCount: matched.length,
    unmatchedCount: entries.length - matched.length,
    sub1msFlooredCount: matched.filter((e) => e.sub1msFloored).length,
    exceededCpuCount: matched.filter((e) => e.platformOutcome === "exceededCpu").length,
    outcomeCounts,
    platformCpuTimeMs: computeDistribution(
      matched
        .map((e) => e.platformCpuTimeMs)
        .filter((v): v is number => typeof v === "number"),
      { allowZero: true }
    ),
    platformCpuUpperBoundMs: computeDistribution(
      matched
        .map((e) => e.platformCpuUpperBoundMs)
        .filter((v): v is number => typeof v === "number")
    ),
    platformWallTimeMs: computeDistribution(
      matched
        .map((e) => e.platformWallTimeMs)
        .filter((v): v is number => typeof v === "number"),
      { allowZero: true }
    ),
    httpWallMs: computeDistribution(
      entries
        .filter((e) => e.httpStatus === 200)
        .map((e) => e.httpWallMs)
    ),
    entries,
  };
}
