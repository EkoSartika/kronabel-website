import { isValidEmailFormat } from "@/lib/db/sql-helpers";

const MAX_JWT_LENGTH = 8192;
const DEFAULT_JWKS_TIMEOUT_MS = 5000;
const DEFAULT_JWKS_CACHE_TTL_MS = 10 * 60 * 1000; // 10 menit
const UNKNOWN_KID_REFRESH_COOLDOWN_MS = 30 * 1000; // 30 detik

export interface CloudflareAccessConfig {
  teamDomain: string;
  audience: string;
  jwksUrl: string;
}

export interface CloudflareAccessVerifiedClaims {
  email: string;
  sub: string | null;
  iss: string;
  aud: string | string[];
  exp: number;
  nbf?: number;
  iat?: number;
}

export type AccessJwtFailureCode =
  | "ACCESS_NOT_CONFIGURED"
  | "MISSING_TOKEN"
  | "INVALID_TOKEN"
  | "TOKEN_EXPIRED"
  | "TOKEN_NOT_ACTIVE"
  | "ISSUER_MISMATCH"
  | "AUDIENCE_MISMATCH"
  | "JWKS_UNAVAILABLE";

export type AccessJwtVerifyResult =
  | {
      ok: true;
      claims: CloudflareAccessVerifiedClaims;
      tokenSource: "header" | "cookie";
    }
  | {
      ok: false;
      status: 401 | 403 | 503;
      code: AccessJwtFailureCode;
      error: string;
    };

export interface JsonWebKeyRsa {
  kty: string;
  kid?: string;
  use?: string;
  alg?: string;
  n?: string;
  e?: string;
}

interface JwksCacheEntry {
  fetchedAtMs: number;
  lastForcedRefreshMs: number;
  keysByKid: Map<string, CryptoKey>;
  allKeys: CryptoKey[];
}

const jwksCache = new Map<string, JwksCacheEntry>();

export function clearAccessJwksCache(): void {
  jwksCache.clear();
}

export function normalizeHttpsOrigin(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
}

export async function resolveAccessConfig(envOverride?: {
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_POLICY_AUD?: string;
}): Promise<CloudflareAccessConfig | null> {
  let rawDomain = envOverride?.ACCESS_TEAM_DOMAIN?.trim() || process.env.ACCESS_TEAM_DOMAIN?.trim() || "";
  let rawAud = envOverride?.ACCESS_POLICY_AUD?.trim() || process.env.ACCESS_POLICY_AUD?.trim() || "";

  if (!rawDomain || !rawAud) {
    try {
      const { getCloudflareContext } = await import("@opennextjs/cloudflare");
      const context = await getCloudflareContext({ async: true });
      const cfEnv = context?.env as { ACCESS_TEAM_DOMAIN?: string; ACCESS_POLICY_AUD?: string } | undefined;
      if (!rawDomain && cfEnv?.ACCESS_TEAM_DOMAIN) rawDomain = cfEnv.ACCESS_TEAM_DOMAIN.trim();
      if (!rawAud && cfEnv?.ACCESS_POLICY_AUD) rawAud = cfEnv.ACCESS_POLICY_AUD.trim();
    } catch {
      // Di luar runtime Cloudflare Workers
    }
  }

  const teamDomain = normalizeHttpsOrigin(rawDomain);
  const audience = rawAud.trim();
  if (!teamDomain || !audience || !/^[a-zA-Z0-9_-]{16,128}$/.test(audience)) {
    return null;
  }

  return {
    teamDomain,
    audience,
    jwksUrl: `${teamDomain}/cdn-cgi/access/certs`,
  };
}

function getHeaderCaseInsensitive(
  headers: Headers | Record<string, string | undefined>,
  targetName: string
): string {
  const lower = targetName.toLowerCase();
  if (typeof (headers as Headers).get === "function") {
    return ((headers as Headers).get(lower) || "").trim();
  }
  const record = headers as Record<string, string | undefined>;
  for (const [k, v] of Object.entries(record)) {
    if (k.toLowerCase() === lower && typeof v === "string") {
      return v.trim();
    }
  }
  return "";
}

function parseCookieValue(cookieHeader: string, cookieName: string): string {
  if (!cookieHeader) return "";
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const eqIdx = part.indexOf("=");
    if (eqIdx <= 0) continue;
    const name = part.slice(0, eqIdx).trim();
    if (name === cookieName) {
      return part.slice(eqIdx + 1).trim();
    }
  }
  return "";
}

/**
 * Mengekstrak token JWT Cloudflare Access dari header `cf-access-jwt-assertion`
 * atau cookie `CF_Authorization`. Header email polos (`cf-access-authenticated-user-email`)
 * sengaja TIDAK pernah dipercaya secara langsung tanpa JWT terverifikasi.
 */
export function extractAccessToken(
  headers: Headers | Record<string, string | undefined>
): { token: string; source: "header" | "cookie" } | null {
  const assertionHeader = getHeaderCaseInsensitive(headers, "cf-access-jwt-assertion");
  if (assertionHeader) {
    return { token: assertionHeader, source: "header" };
  }

  const cookieHeader = getHeaderCaseInsensitive(headers, "cookie");
  const cookieToken = parseCookieValue(cookieHeader, "CF_Authorization");
  if (cookieToken) {
    return { token: cookieToken, source: "cookie" };
  }

  return null;
}

function base64UrlToUint8Array(input: string): Uint8Array | null {
  if (!input || !/^[A-Za-z0-9_-]+$/.test(input)) {
    return null;
  }
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  const b64 = padded + "=".repeat(padLen);

  try {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function decodeBase64UrlJson(segment: string): Record<string, unknown> | null {
  const bytes = base64UrlToUint8Array(segment);
  if (!bytes) return null;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function importRsaPublicJwk(jwk: JsonWebKeyRsa): Promise<CryptoKey | null> {
  if (jwk.kty !== "RSA" || !jwk.n || !jwk.e) {
    return null;
  }
  if (jwk.use && jwk.use !== "sig") {
    return null;
  }
  if (jwk.alg && jwk.alg !== "RS256") {
    return null;
  }

  try {
    return await crypto.subtle.importKey(
      "jwk",
      {
        kty: "RSA",
        n: jwk.n,
        e: jwk.e,
        alg: "RS256",
        ext: true,
      },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"]
    );
  } catch {
    return null;
  }
}

async function fetchJwksKeys(
  jwksUrl: string,
  fetchFn: typeof fetch,
  nowMs: number,
  timeoutMs: number
): Promise<JwksCacheEntry | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchFn(jwksUrl, {
      method: "GET",
      headers: { accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) {
      return null;
    }

    const body = (await res.json()) as { keys?: unknown };
    if (!body || !Array.isArray(body.keys)) {
      return null;
    }

    const keysByKid = new Map<string, CryptoKey>();
    const allKeys: CryptoKey[] = [];

    for (const rawKey of body.keys) {
      if (!rawKey || typeof rawKey !== "object") continue;
      const jwk = rawKey as JsonWebKeyRsa;
      const cryptoKey = await importRsaPublicJwk(jwk);
      if (!cryptoKey) continue;
      allKeys.push(cryptoKey);
      if (typeof jwk.kid === "string" && jwk.kid.trim()) {
        keysByKid.set(jwk.kid.trim(), cryptoKey);
      }
    }

    if (allKeys.length === 0) {
      return null;
    }

    const entry: JwksCacheEntry = {
      fetchedAtMs: nowMs,
      lastForcedRefreshMs: nowMs,
      keysByKid,
      allKeys,
    };
    jwksCache.set(jwksUrl, entry);
    return entry;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function resolveVerificationKeys(params: {
  jwksUrl: string;
  kid?: string;
  fetchFn: typeof fetch;
  nowMs: number;
  cacheTtlMs: number;
  timeoutMs: number;
  useCache: boolean;
}): Promise<{ keys: CryptoKey[]; jwksUnavailable: boolean }> {
  const { jwksUrl, kid, fetchFn, nowMs, cacheTtlMs, timeoutMs, useCache } = params;

  let entry = useCache ? jwksCache.get(jwksUrl) ?? null : null;
  if (!entry || nowMs - entry.fetchedAtMs > cacheTtlMs) {
    const freshEntry = await fetchJwksKeys(jwksUrl, fetchFn, nowMs, timeoutMs);
    if (!freshEntry) {
      return { keys: [], jwksUnavailable: true };
    }
    entry = freshEntry;
  }

  if (kid) {
    const matched = entry.keysByKid.get(kid);
    if (matched) {
      return { keys: [matched], jwksUnavailable: false };
    }

    // Jika `kid` belum ada di cache (rotasi kunci Cloudflare Access), refresh paling banyak 1x per cooldown
    if (useCache && nowMs - entry.lastForcedRefreshMs >= UNKNOWN_KID_REFRESH_COOLDOWN_MS) {
      entry.lastForcedRefreshMs = nowMs;
      const refreshed = await fetchJwksKeys(jwksUrl, fetchFn, nowMs, timeoutMs);
      if (!refreshed) {
        return { keys: [], jwksUnavailable: true };
      }
      const matchedAfterRefresh = refreshed.keysByKid.get(kid);
      return {
        keys: matchedAfterRefresh ? [matchedAfterRefresh] : [],
        jwksUnavailable: false,
      };
    }

    return { keys: [], jwksUnavailable: false };
  }

  return { keys: entry.allKeys, jwksUnavailable: false };
}

function isAudienceMatch(audClaim: unknown, expectedAud: string): boolean {
  if (typeof audClaim === "string") {
    return audClaim === expectedAud;
  }
  if (Array.isArray(audClaim)) {
    return audClaim.some((item) => typeof item === "string" && item === expectedAud);
  }
  return false;
}

/**
 * Memverifikasi JWT Cloudflare Access (`RS256`) secara penuh dan fail-closed:
 * - Memvalidasi header (`alg === "RS256"`, menolak `none`/`HS256`/algoritma lain serta `crit`).
 * - Mengambil JWKS resmi `${ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs` dan verifikasi signature WebCrypto.
 * - Memvalidasi `iss`, `aud`, `exp`, `nbf` (jika ada), serta `email` yang sah.
 */
export async function verifyCloudflareAccessJwt(params: {
  headers: Headers | Record<string, string | undefined>;
  config?: CloudflareAccessConfig | null;
  envOverride?: { ACCESS_TEAM_DOMAIN?: string; ACCESS_POLICY_AUD?: string };
  fetchFn?: typeof fetch;
  nowMs?: number;
  cacheTtlMs?: number;
  timeoutMs?: number;
  useCache?: boolean;
}): Promise<AccessJwtVerifyResult> {
  const nowMs = params.nowMs ?? Date.now();
  const nowSec = Math.floor(nowMs / 1000);
  const fetchFn = params.fetchFn ?? fetch;
  const cacheTtlMs = params.cacheTtlMs ?? DEFAULT_JWKS_CACHE_TTL_MS;
  const timeoutMs = params.timeoutMs ?? DEFAULT_JWKS_TIMEOUT_MS;
  const useCache = params.useCache ?? true;

  const config =
    params.config === undefined ? await resolveAccessConfig(params.envOverride) : params.config;
  if (!config) {
    return {
      ok: false,
      status: 503,
      code: "ACCESS_NOT_CONFIGURED",
      error: "Konfigurasi Cloudflare Access server belum lengkap.",
    };
  }

  const extracted = extractAccessToken(params.headers);
  if (!extracted) {
    return {
      ok: false,
      status: 401,
      code: "MISSING_TOKEN",
      error: "Token autentikasi Cloudflare Access tidak ditemukan.",
    };
  }

  if (extracted.token.length > MAX_JWT_LENGTH) {
    return {
      ok: false,
      status: 401,
      code: "INVALID_TOKEN",
      error: "Format token autentikasi tidak valid.",
    };
  }

  const segments = extracted.token.split(".");
  if (segments.length !== 3 || !segments[0] || !segments[1] || !segments[2]) {
    return {
      ok: false,
      status: 401,
      code: "INVALID_TOKEN",
      error: "Struktur token JWT tidak valid.",
    };
  }

  const [headerSeg, payloadSeg, sigSeg] = segments;
  const header = decodeBase64UrlJson(headerSeg);
  if (!header || header.alg !== "RS256" || header.crit !== undefined) {
    return {
      ok: false,
      status: 401,
      code: "INVALID_TOKEN",
      error: "Header atau algoritma JWT tidak diizinkan.",
    };
  }

  const kid = typeof header.kid === "string" && header.kid.trim() ? header.kid.trim() : undefined;
  const payload = decodeBase64UrlJson(payloadSeg);
  const signatureBytes = base64UrlToUint8Array(sigSeg);
  if (!payload || !signatureBytes) {
    return {
      ok: false,
      status: 401,
      code: "INVALID_TOKEN",
      error: "Payload atau tanda tangan token tidak dapat dibaca.",
    };
  }

  const { keys, jwksUnavailable } = await resolveVerificationKeys({
    jwksUrl: config.jwksUrl,
    kid,
    fetchFn,
    nowMs,
    cacheTtlMs,
    timeoutMs,
    useCache,
  });

  if (jwksUnavailable) {
    return {
      ok: false,
      status: 503,
      code: "JWKS_UNAVAILABLE",
      error: "Kunci verifikasi Cloudflare Access sementara tidak tersedia.",
    };
  }

  if (keys.length === 0) {
    return {
      ok: false,
      status: 401,
      code: "INVALID_TOKEN",
      error: "Kunci penandatanganan token tidak dikenali.",
    };
  }

  const signingInput = new TextEncoder().encode(`${headerSeg}.${payloadSeg}`);
  const signatureBuffer = new Uint8Array(signatureBytes).buffer;
  const signingInputBuffer = new Uint8Array(signingInput).buffer;
  let signatureValid = false;
  for (const key of keys) {
    try {
      const ok = await crypto.subtle.verify(
        "RSASSA-PKCS1-v1_5",
        key,
        signatureBuffer,
        signingInputBuffer
      );
      if (ok) {
        signatureValid = true;
        break;
      }
    } catch {
      // Lanjutkan ke kandidat key berikutnya jika ada
    }
  }

  if (!signatureValid) {
    return {
      ok: false,
      status: 401,
      code: "INVALID_TOKEN",
      error: "Tanda tangan token Cloudflare Access tidak sah.",
    };
  }

  // Validasi klaim wajib: iss, aud, exp, nbf (opsional), email
  const issOrigin = typeof payload.iss === "string" ? normalizeHttpsOrigin(payload.iss) : null;
  if (!issOrigin || issOrigin !== config.teamDomain) {
    return {
      ok: false,
      status: 403,
      code: "ISSUER_MISMATCH",
      error: "Issuer token Cloudflare Access tidak cocok.",
    };
  }

  if (!isAudienceMatch(payload.aud, config.audience)) {
    return {
      ok: false,
      status: 403,
      code: "AUDIENCE_MISMATCH",
      error: "Audience token Cloudflare Access tidak cocok.",
    };
  }

  if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) {
    return {
      ok: false,
      status: 401,
      code: "INVALID_TOKEN",
      error: "Token tidak memiliki klaim kedaluwarsa yang sah.",
    };
  }

  if (nowSec >= payload.exp) {
    return {
      ok: false,
      status: 401,
      code: "TOKEN_EXPIRED",
      error: "Sesi autentikasi Cloudflare Access telah kedaluwarsa.",
    };
  }

  if (payload.nbf !== undefined) {
    if (typeof payload.nbf !== "number" || !Number.isFinite(payload.nbf)) {
      return {
        ok: false,
        status: 401,
        code: "INVALID_TOKEN",
        error: "Klaim not-before (nbf) pada token tidak sah.",
      };
    }
    if (nowSec < payload.nbf) {
      return {
        ok: false,
        status: 401,
        code: "TOKEN_NOT_ACTIVE",
        error: "Token autentikasi belum berlaku.",
      };
    }
  }

  const rawEmail = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  if (!rawEmail || !isValidEmailFormat(rawEmail)) {
    return {
      ok: false,
      status: 403,
      code: "INVALID_TOKEN",
      error: "Identitas email pengelola yang sah tidak ditemukan dalam token.",
    };
  }

  return {
    ok: true,
    tokenSource: extracted.source,
    claims: {
      email: rawEmail,
      sub: typeof payload.sub === "string" ? payload.sub : null,
      iss: issOrigin,
      aud: payload.aud as string | string[],
      exp: payload.exp,
      ...(typeof payload.nbf === "number" ? { nbf: payload.nbf } : {}),
      ...(typeof payload.iat === "number" ? { iat: payload.iat } : {}),
    },
  };
}
