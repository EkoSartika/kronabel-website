export interface SqlStorageCursorLike {
  toArray(): Array<Record<string, unknown>>;
}

export interface SqlStorageLike {
  exec(query: string, ...bindings: unknown[]): SqlStorageCursorLike;
}

export interface SqlRateLimitDecision {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
  resetAt: number;
}

/**
 * Menginisialisasi tabel dan indeks SQLite di dalam Durable Object untuk
 * pencatatan kuota rate-limit yang persisten dan atomik.
 */
export function ensureRateLimitSchema(sql: SqlStorageLike): void {
  sql.exec(`
    CREATE TABLE IF NOT EXISTS rate_limits (
      bucket_key TEXT PRIMARY KEY,
      count INTEGER NOT NULL,
      reset_at INTEGER NOT NULL
    );
  `);
  sql.exec(`
    CREATE INDEX IF NOT EXISTS idx_rate_limits_reset_at
    ON rate_limits(reset_at);
  `);
}

/**
 * Membersihkan entri rate-limit yang jendela waktunya telah kedaluwarsa.
 */
export function purgeExpiredRateLimits(sql: SqlStorageLike, now: number): void {
  sql.exec("DELETE FROM rate_limits WHERE reset_at <= ?", now);
}

/**
 * Membaca waktu reset terdekat yang masih aktif untuk penjadwalan alarm pembersihan.
 */
export function getNextExpirationTimestamp(sql: SqlStorageLike): number | null {
  const rows = sql
    .exec("SELECT MIN(reset_at) AS next_reset FROM rate_limits")
    .toArray();
  const value = rows[0]?.next_reset;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Operasi pemeriksaan dan penambahan hitungan rate-limit secara atomik di SQLite.
 * Bersih terhadap race condition karena dieksekusi di dalam satu thread actor Durable Object.
 */
export function consumeRateLimitSql(
  sql: SqlStorageLike,
  bucketKey: string,
  limit: number,
  windowMs: number,
  now: number = Date.now()
): SqlRateLimitDecision {
  const cleanKey = bucketKey.trim().slice(0, 128);
  const safeLimit = Math.max(1, Math.floor(limit));
  const safeWindowMs = Math.max(1000, Math.floor(windowMs));

  purgeExpiredRateLimits(sql, now);

  const existingRows = sql
    .exec(
      "SELECT count, reset_at FROM rate_limits WHERE bucket_key = ? LIMIT 1",
      cleanKey
    )
    .toArray();

  if (existingRows.length === 0) {
    const resetAt = now + safeWindowMs;
    sql.exec(
      `INSERT INTO rate_limits (bucket_key, count, reset_at)
       VALUES (?, 1, ?)
       ON CONFLICT(bucket_key) DO UPDATE SET count = 1, reset_at = excluded.reset_at`,
      cleanKey,
      resetAt
    );

    return {
      allowed: true,
      remaining: Math.max(0, safeLimit - 1),
      retryAfterSeconds: Math.max(1, Math.ceil(safeWindowMs / 1000)),
      resetAt,
    };
  }

  const currentCount = Number(existingRows[0].count || 0);
  const resetAt = Number(existingRows[0].reset_at || now + safeWindowMs);
  const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - now) / 1000));

  if (currentCount >= safeLimit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
      resetAt,
    };
  }

  const nextCount = currentCount + 1;
  sql.exec(
    "UPDATE rate_limits SET count = ? WHERE bucket_key = ? AND reset_at = ?",
    nextCount,
    cleanKey,
    resetAt
  );

  return {
    allowed: true,
    remaining: Math.max(0, safeLimit - nextCount),
    retryAfterSeconds,
    resetAt,
  };
}
