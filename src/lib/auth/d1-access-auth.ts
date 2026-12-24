import type { D1Database } from "@/types/cloudflare-bindings";
import type { AdminRole } from "@/types/cms";
import { resolveD1Database } from "@/lib/db/d1";
import { findAdminUserByEmail } from "@/lib/db/repositories/admin-users";
import {
  verifyCloudflareAccessJwt,
  type AccessJwtFailureCode,
  type CloudflareAccessConfig,
  type CloudflareAccessVerifiedClaims,
} from "@/lib/auth/cloudflare-access";

export type CmsPermission =
  | "content:read"
  | "content:write"
  | "media:list"
  | "media:upload"
  | "media:delete"
  | "feedback:read"
  | "feedback:update"
  | "feedback:delete"
  | "settings:read"
  | "settings:write"
  | "users:read"
  | "users:manage";

const PERMISSION_ROLES: Record<CmsPermission, readonly AdminRole[]> = {
  "content:read": ["superadmin", "admin", "editor"],
  "content:write": ["superadmin", "admin", "editor"],
  "media:list": ["superadmin", "admin", "editor"],
  "media:upload": ["superadmin", "admin", "editor"],
  "media:delete": ["superadmin", "admin"],
  "feedback:read": ["superadmin", "admin", "editor"],
  "feedback:update": ["superadmin", "admin"],
  "feedback:delete": ["superadmin", "admin"],
  "settings:read": ["superadmin", "admin", "editor"],
  "settings:write": ["superadmin", "admin"],
  "users:read": ["superadmin"],
  "users:manage": ["superadmin"],
};

export interface AuthenticatedAccessAdmin {
  id: string;
  email: string;
  username: string;
  role: AdminRole;
}

export type AccessAuthFailureCode =
  | AccessJwtFailureCode
  | "DB_UNAVAILABLE"
  | "ADMIN_NOT_FOUND"
  | "ADMIN_INACTIVE"
  | "FORBIDDEN_ROLE";

export type AccessAuthResult =
  | {
      ok: true;
      user: AuthenticatedAccessAdmin;
      claims: CloudflareAccessVerifiedClaims;
      tokenSource: "header" | "cookie";
    }
  | {
      ok: false;
      status: 401 | 403 | 503;
      code: AccessAuthFailureCode;
      error: string;
    };

export function hasAdminPermission(role: AdminRole, permission: CmsPermission): boolean {
  const allowedRoles = PERMISSION_ROLES[permission];
  return Boolean(allowedRoles && allowedRoles.includes(role));
}

/**
 * Mengautentikasi request admin melalui Cloudflare Access JWT (`RS256`),
 * kemudian mencocokkan identitas email terverifikasi ke tabel D1 `admin_users`
 * dengan penolakan fail-closed bila akun tidak terdaftar atau nonaktif.
 */
export async function authenticateAccessAdmin(params: {
  headers: Headers | Record<string, string | undefined>;
  db?: D1Database;
  accessConfig?: CloudflareAccessConfig | null;
  envOverride?: { ACCESS_TEAM_DOMAIN?: string; ACCESS_POLICY_AUD?: string };
  fetchFn?: typeof fetch;
  nowMs?: number;
  useCache?: boolean;
}): Promise<AccessAuthResult> {
  const jwtRes = await verifyCloudflareAccessJwt({
    headers: params.headers,
    config: params.accessConfig,
    envOverride: params.envOverride,
    fetchFn: params.fetchFn,
    nowMs: params.nowMs,
    useCache: params.useCache,
  });

  if (!jwtRes.ok) {
    return jwtRes;
  }

  const database = await resolveD1Database(params.db);
  if (!database) {
    return {
      ok: false,
      status: 503,
      code: "DB_UNAVAILABLE",
      error: "Database autentikasi D1 tidak tersedia.",
    };
  }

  let adminRecord = null;
  try {
    adminRecord = await findAdminUserByEmail(database, jwtRes.claims.email);
  } catch {
    return {
      ok: false,
      status: 503,
      code: "DB_UNAVAILABLE",
      error: "Gagal memeriksa data pengelola pada database.",
    };
  }

  if (!adminRecord) {
    return {
      ok: false,
      status: 403,
      code: "ADMIN_NOT_FOUND",
      error: "Akun ini tidak terdaftar sebagai pengelola KRONABEL CMS.",
    };
  }

  if (adminRecord.is_active !== 1) {
    return {
      ok: false,
      status: 403,
      code: "ADMIN_INACTIVE",
      error: "Akun pengelola ini telah dinonaktifkan.",
    };
  }

  if (
    adminRecord.role !== "superadmin" &&
    adminRecord.role !== "admin" &&
    adminRecord.role !== "editor"
  ) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN_ROLE",
      error: "Peran akun pengelola tidak dikenali.",
    };
  }

  return {
    ok: true,
    tokenSource: jwtRes.tokenSource,
    claims: jwtRes.claims,
    user: {
      id: adminRecord.id,
      email: adminRecord.email,
      username: adminRecord.username,
      role: adminRecord.role,
    },
  };
}

/**
 * Memeriksa autentikasi Cloudflare Access + D1 `admin_users` sekaligus otorisasi RBAC
 * untuk aksi CMS tertentu secara fail-closed.
 */
export async function authorizeAccessPermission(params: {
  headers: Headers | Record<string, string | undefined>;
  permission: CmsPermission;
  db?: D1Database;
  accessConfig?: CloudflareAccessConfig | null;
  envOverride?: { ACCESS_TEAM_DOMAIN?: string; ACCESS_POLICY_AUD?: string };
  fetchFn?: typeof fetch;
  nowMs?: number;
  useCache?: boolean;
}): Promise<AccessAuthResult> {
  const authRes = await authenticateAccessAdmin(params);
  if (!authRes.ok) {
    return authRes;
  }

  if (!hasAdminPermission(authRes.user.role, params.permission)) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN_ROLE",
      error: `Peran '${authRes.user.role}' tidak memiliki izin untuk operasi '${params.permission}'.`,
    };
  }

  return authRes;
}
