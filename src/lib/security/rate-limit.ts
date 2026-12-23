import { createHmac, randomBytes } from "node:crypto";

interface HeaderLookup {
  get(name: string): string | null;
}

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const globalForRateLimit = globalThis as unknown as {
  __kronabelRateLimitStore?: Map<string, RateLimitBucket>;
  __kronabelEphemeralSalt?: string;
};

function getRateLimitStore(): Map<string, RateLimitBucket> {
  if (!globalForRateLimit.__kronabelRateLimitStore) {
    globalForRateLimit.__kronabelRateLimitStore = new Map();
  }
  return globalForRateLimit.__kronabelRateLimitStore;
}

function getServerRateLimitSalt(): string {
  const envSalt =
    process.env.RATE_LIMIT_SALT?.trim() ||
    process.env.ADMIN_SETUP_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (envSalt) {
    return envSalt;
  }

  // Fallback acak per proses agar tidak pernah menggunakan salt statis di kode sumber
  if (!globalForRateLimit.__kronabelEphemeralSalt) {
    globalForRateLimit.__kronabelEphemeralSalt = randomBytes(32).toString("hex");
  }
  return globalForRateLimit.__kronabelEphemeralSalt;
}

/**
 * Mengambil identitas IP klien secara aman di balik reverse proxy (Vercel/Cloudflare/Nginx)
 * tanpa langsung mempercayai elemen kiri X-Forwarded-For yang mudah dipalsukan klien.
 */
export function extractClientIdentifier(headers: HeaderLookup): string {
  const vercelIp = headers.get("x-vercel-forwarded-for")?.split(",").pop()?.trim();
  if (vercelIp) return vercelIp;

  const cfIp = headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;

  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length > 0) {
      // Ambil IP paling kanan yang ditambahkan oleh hop proxy terakhir sebelum app
      return parts[parts.length - 1];
    }
  }

  // Jika berjalan tanpa header proxy (mis. dev lokal), bedakan berdasarkan user-agent agar tidak bentrok ke satu IP statis
  const ua = headers.get("user-agent")?.trim() || "no-ua";
  return `direct:${ua.slice(0, 80)}`;
}

/**
 * Menghasilkan hash non-reversible dari identitas klien memakai HMAC-SHA256 + salt server.
 */
export function hashClientIdentifier(identifier: string): string {
  const salt = getServerRateLimitSalt();
  return createHmac("sha256", salt).update(identifier, "utf8").digest("hex").slice(0, 32);
}

/**
 * Rate limiter in-memory sliding window untuk proteksi endpoint autentikasi & fallback publik.
 */
export function checkRateLimit(
  bucketKey: string,
  limit: number,
  windowMs: number,
  now: number = Date.now()
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const store = getRateLimitStore();

  // Pembersihan entri kedaluwarsa secara berkala agar memori tetap bounded
  if (store.size > 500) {
    for (const [key, entry] of store.entries()) {
      if (entry.resetAt <= now) {
        store.delete(key);
      }
    }
  }

  const existing = store.get(bucketKey);
  if (!existing || existing.resetAt <= now) {
    store.set(bucketKey, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      remaining: Math.max(0, limit - 1),
      retryAfterSeconds: Math.ceil(windowMs / 1000),
    };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}

export function resetRateLimitStoreForTests(): void {
  getRateLimitStore().clear();
}
