export function nowUtcIso(nowMs: number = Date.now()): string {
  return new Date(nowMs).toISOString();
}

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw || typeof raw !== "string") {
    return fallback;
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/**
 * Membersihkan kata kunci pencarian dan meng-escape wildcard SQLite (`\`, `%`, `_`)
 * untuk dipakai pada klausa terparameterisasi `LIKE ? ESCAPE '\'`.
 */
export function buildSqlLikePattern(rawSearch: string | null | undefined): string | null {
  if (!rawSearch || typeof rawSearch !== "string") {
    return null;
  }

  const cleaned = rawSearch
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .trim()
    .slice(0, 80);

  if (!cleaned) {
    return null;
  }

  const escaped = cleaned.replace(/[\\%_]/g, (ch) => `\\${ch}`);
  return `%${escaped}%`;
}

export function isValidEmailFormat(email: string): boolean {
  if (!email || email.length > 100) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}
