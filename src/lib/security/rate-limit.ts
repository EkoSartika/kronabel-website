import { createHmac } from "node:crypto";

export interface HeaderLookup {
  get(name: string): string | null;
}

export interface DurableObjectStubLike {
  fetch(input: string | Request, init?: RequestInit): Promise<Response>;
}

export interface DurableObjectNamespaceLike {
  idFromName(name: string): unknown;
  get(id: unknown): DurableObjectStubLike;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
  unavailable?: boolean;
}

export interface CheckRateLimitOptions {
  namespace?: DurableObjectNamespaceLike;
  now?: number;
}

function getServerRateLimitSalt(explicitSalt?: string): string | null {
  const candidate =
    explicitSalt?.trim() ||
    process.env.RATE_LIMIT_SALT?.trim() ||
    process.env.ADMIN_SETUP_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    "";

  return candidate || null;
}

/**
 * Mengambil identitas IP klien secara aman di balik reverse proxy.
 * Ketika `TRUSTED_PROXY_PLATFORM=cloudflare` aktif (Worker preview & production),
 * fungsi HANYA mempercayai `cf-connecting-ip` yang ditimpa oleh Cloudflare Edge dan
 * mengabaikan seluruh header forwarding lain yang dapat dipalsukan klien (`x-vercel-forwarded-for`,
 * `x-real-ip`, `x-forwarded-for`, `user-agent`).
 */
export function extractClientIdentifier(headers: HeaderLookup): string {
  const proxyPlatform = process.env.TRUSTED_PROXY_PLATFORM?.trim().toLowerCase();
  const cfIp = headers.get("cf-connecting-ip")?.trim();

  if (proxyPlatform === "cloudflare") {
    if (cfIp) return cfIp.slice(0, 128);
    // Abaikan seluruh header lain agar spoofing IP tidak dimungkinkan bila cf-connecting-ip absen
    return "cf-edge-unidentified";
  }

  if (cfIp) return cfIp.slice(0, 128);

  const vercelIp = headers.get("x-vercel-forwarded-for")?.split(",").pop()?.trim();
  if (vercelIp) return vercelIp.slice(0, 128);

  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 128);

  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length > 0) {
      return parts[parts.length - 1].slice(0, 128);
    }
  }

  const ua = headers.get("user-agent")?.trim() || "no-ua";
  return `direct:${ua.slice(0, 80)}`;
}

/**
 * Menghasilkan hash HMAC-SHA256 non-reversible dari identitas klien memakai salt server konsisten.
 * Mengembalikan `null` bila salt tidak tersedia di server (fail-closed, tanpa fallback statis atau acak per-isolate).
 */
export function hashClientIdentifier(
  identifier: string,
  explicitSalt?: string
): string | null {
  const salt = getServerRateLimitSalt(explicitSalt);
  if (!salt) {
    return null;
  }

  return createHmac("sha256", salt)
    .update(identifier, "utf8")
    .digest("hex")
    .slice(0, 32);
}

async function resolveRateLimiterNamespace(
  injected?: DurableObjectNamespaceLike
): Promise<DurableObjectNamespaceLike | null> {
  if (injected) {
    return injected;
  }

  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const context = await getCloudflareContext({ async: true });
    const binding = (context?.env as { RATE_LIMITER?: DurableObjectNamespaceLike } | undefined)
      ?.RATE_LIMITER;
    return binding ?? null;
  } catch {
    return null;
  }
}

/**
 * Rate limiter terdistribusi menggunakan Cloudflare Durable Objects SQLite.
 * Bersifat fail-closed: jika binding Durable Object tidak tersedia atau gagal diakses,
 * permintaan ditolak dengan `unavailable: true` (HTTP 503) tanpa fallback diam-diam ke Map memori.
 */
export async function checkRateLimit(
  bucketKey: string,
  limit: number,
  windowMs: number,
  options?: CheckRateLimitOptions
): Promise<RateLimitResult> {
  const cleanKey = bucketKey.trim();
  if (!cleanKey) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 60,
      unavailable: true,
    };
  }

  const namespace = await resolveRateLimiterNamespace(options?.namespace);
  if (!namespace) {
    console.error("[RateLimiter] Binding Durable Object RATE_LIMITER tidak tersedia (fail-closed).");
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 60,
      unavailable: true,
    };
  }

  try {
    const id = namespace.idFromName(cleanKey);
    const stub = namespace.get(id);
    const res = await stub.fetch("https://rate-limiter.internal/consume", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        bucketKey: cleanKey,
        limit,
        windowMs,
        ...(typeof options?.now === "number" ? { now: options.now } : {}),
      }),
    });

    if (!res.ok) {
      console.error(`[RateLimiter] Durable Object merespons HTTP ${res.status} (fail-closed).`);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: 60,
        unavailable: true,
      };
    }

    const data = (await res.json()) as Partial<RateLimitResult>;
    if (
      typeof data.allowed !== "boolean" ||
      typeof data.remaining !== "number" ||
      typeof data.retryAfterSeconds !== "number"
    ) {
      console.error("[RateLimiter] Respons Durable Object tidak valid (fail-closed).");
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: 60,
        unavailable: true,
      };
    }

    return {
      allowed: data.allowed,
      remaining: data.remaining,
      retryAfterSeconds: Math.max(1, Math.ceil(data.retryAfterSeconds)),
    };
  } catch (err: unknown) {
    console.error(
      "[RateLimiter] Kegagalan komunikasi Durable Object (fail-closed):",
      err instanceof Error ? err.message : String(err)
    );
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 60,
      unavailable: true,
    };
  }
}
