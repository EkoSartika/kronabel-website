import { NextResponse } from "next/server";
import type { D1Database } from "@/types/cloudflare-bindings";
import { resolveD1Database } from "@/lib/db/d1";
import type { CloudflareAccessConfig, CloudflareAccessVerifiedClaims } from "@/lib/auth/cloudflare-access";
import {
  authenticateAccessAdmin,
  authorizeAccessPermission,
  type AccessAuthResult,
  type AuthenticatedAccessAdmin,
  type CmsPermission,
} from "@/lib/auth/d1-access-auth";

export const ACCESS_LOGOUT_PATH = "/cdn-cgi/access/logout";

export interface AdminAuthDeps {
  db?: D1Database;
  accessConfig?: CloudflareAccessConfig | null;
  envOverride?: { ACCESS_TEAM_DOMAIN?: string; ACCESS_POLICY_AUD?: string };
  fetchFn?: typeof fetch;
  nowMs?: number;
  useCache?: boolean;
}

export type AdminApiAuthSuccess = {
  ok: true;
  user: AuthenticatedAccessAdmin;
  claims: CloudflareAccessVerifiedClaims;
  db: D1Database;
};

export type AdminApiAuthFailure = {
  ok: false;
  response: NextResponse;
};

export type AdminApiAuthResult = AdminApiAuthSuccess | AdminApiAuthFailure;

async function finalizeAuthResult(
  authRes: AccessAuthResult,
  injectedDb?: D1Database
): Promise<AdminApiAuthResult> {
  if (!authRes.ok) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: authRes.error, code: authRes.code },
        { status: authRes.status }
      ),
    };
  }

  const db = await resolveD1Database(injectedDb);
  if (!db) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Database autentikasi D1 tidak tersedia.", code: "DB_UNAVAILABLE" },
        { status: 503 }
      ),
    };
  }

  return {
    ok: true,
    user: authRes.user,
    claims: authRes.claims,
    db,
  };
}

/**
 * Memverifikasi sesi Cloudflare Access + record D1 `admin_users` aktif untuk Route Handler.
 */
export async function requireAdminUser(
  headers: Headers | Record<string, string | undefined>,
  deps?: AdminAuthDeps
): Promise<AdminApiAuthResult> {
  const authRes = await authenticateAccessAdmin({
    headers,
    db: deps?.db,
    accessConfig: deps?.accessConfig,
    envOverride: deps?.envOverride,
    fetchFn: deps?.fetchFn,
    nowMs: deps?.nowMs,
    useCache: deps?.useCache,
  });

  return finalizeAuthResult(authRes, deps?.db);
}

/**
 * Memverifikasi sesi Cloudflare Access + record D1 `admin_users` aktif + izin RBAC
 * untuk Route Handler API admin secara fail-closed.
 */
export async function requireAdminPermission(
  headers: Headers | Record<string, string | undefined>,
  permission: CmsPermission,
  deps?: AdminAuthDeps
): Promise<AdminApiAuthResult> {
  const authRes = await authorizeAccessPermission({
    headers,
    permission,
    db: deps?.db,
    accessConfig: deps?.accessConfig,
    envOverride: deps?.envOverride,
    fetchFn: deps?.fetchFn,
    nowMs: deps?.nowMs,
    useCache: deps?.useCache,
  });

  return finalizeAuthResult(authRes, deps?.db);
}
