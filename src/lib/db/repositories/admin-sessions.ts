import type { D1Database } from "@/types/cloudflare-bindings";
import type { AdminRole } from "@/types/cms";
import { nowUtcIso } from "@/lib/db/sql-helpers";

export interface AuthenticatedD1Session {
  sessionId: string;
  expiresAt: string;
  user: {
    id: string;
    email: string;
    username: string;
    role: AdminRole;
  };
}

export async function createAdminSession(
  db: D1Database,
  params: {
    sessionId: string;
    userId: string;
    tokenHash: string;
    tokenVersionSnapshot: number;
    expiresAtIso: string;
    ipHash?: string | null;
    userAgent?: string | null;
    nowMs?: number;
  }
): Promise<void> {
  const now = nowUtcIso(params.nowMs);
  await db
    .prepare(
      `INSERT INTO admin_sessions (
         id, user_id, token_hash, token_version_snapshot, expires_at, created_at, last_seen_at, ip_hash, user_agent
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      params.sessionId,
      params.userId,
      params.tokenHash,
      params.tokenVersionSnapshot,
      params.expiresAtIso,
      now,
      now,
      params.ipHash ? params.ipHash.slice(0, 64) : null,
      params.userAgent ? params.userAgent.slice(0, 200) : null
    )
    .run();
}

export async function getActiveSessionWithUser(
  db: D1Database,
  sessionId: string,
  tokenHash: string,
  nowMs: number = Date.now()
): Promise<AuthenticatedD1Session | null> {
  if (!sessionId || !tokenHash) return null;

  const now = nowUtcIso(nowMs);
  const row = await db
    .prepare(
      `SELECT
         s.id AS session_id,
         s.expires_at AS expires_at,
         s.token_hash AS token_hash,
         s.token_version_snapshot AS token_version_snapshot,
         u.id AS user_id,
         u.email AS email,
         u.username AS username,
         u.role AS role,
         u.is_active AS is_active,
         u.must_reset_password AS must_reset_password,
         u.token_version AS token_version
       FROM admin_sessions s
       INNER JOIN admin_users u ON u.id = s.user_id
       WHERE s.id = ?
         AND s.token_hash = ?
         AND s.expires_at > ?
         AND u.is_active = 1
         AND u.must_reset_password = 0
         AND s.token_version_snapshot = u.token_version
       LIMIT 1`
    )
    .bind(sessionId, tokenHash, now)
    .first<{
      session_id: string;
      expires_at: string;
      user_id: string;
      email: string;
      username: string;
      role: AdminRole;
    }>();

  if (!row) return null;

  return {
    sessionId: row.session_id,
    expiresAt: row.expires_at,
    user: {
      id: row.user_id,
      email: row.email,
      username: row.username,
      role: row.role,
    },
  };
}

export async function deleteAdminSessionById(db: D1Database, sessionId: string): Promise<void> {
  if (!sessionId) return;
  await db.prepare("DELETE FROM admin_sessions WHERE id = ?").bind(sessionId).run();
}

export async function deleteAllSessionsForUser(db: D1Database, userId: string): Promise<void> {
  if (!userId) return;
  await db.prepare("DELETE FROM admin_sessions WHERE user_id = ?").bind(userId).run();
}

export async function purgeExpiredSessions(
  db: D1Database,
  nowMs: number = Date.now()
): Promise<number> {
  const now = nowUtcIso(nowMs);
  const res = await db.prepare("DELETE FROM admin_sessions WHERE expires_at <= ?").bind(now).run();
  return Number(res.meta?.changes ?? 0);
}
