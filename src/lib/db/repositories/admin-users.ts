import type { D1Database } from "@/types/cloudflare-bindings";
import type { AdminRole, AdminUserRecord, PublicAdminUser } from "@/types/cms";
import { isValidEmailFormat, nowUtcIso } from "@/lib/db/sql-helpers";

function toPublicAdminUser(row: AdminUserRecord): PublicAdminUser {
  return {
    id: row.id,
    email: row.email,
    username: row.username,
    role: row.role,
    is_active: row.is_active === 1,
    must_reset_password: row.must_reset_password === 1,
    last_login_at: row.last_login_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function countAdminUsers(db: D1Database): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS total FROM admin_users").first<{ total: number }>();
  return Number(row?.total ?? 0);
}

export async function countActiveSuperadmins(db: D1Database): Promise<number> {
  const row = await db
    .prepare("SELECT COUNT(*) AS total FROM admin_users WHERE role = 'superadmin' AND is_active = 1")
    .first<{ total: number }>();
  return Number(row?.total ?? 0);
}

export async function findAdminUserByEmail(
  db: D1Database,
  email: string
): Promise<AdminUserRecord | null> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) return null;
  return db
    .prepare(
      `SELECT id, email, username, password_hash, password_salt, password_algo,
              role, is_active, must_reset_password, token_version, last_login_at, created_at, updated_at
       FROM admin_users
       WHERE email = ?
       LIMIT 1`
    )
    .bind(cleanEmail)
    .first<AdminUserRecord>();
}

export async function findAdminUserById(
  db: D1Database,
  id: string
): Promise<AdminUserRecord | null> {
  if (!id) return null;
  return db
    .prepare(
      `SELECT id, email, username, password_hash, password_salt, password_algo,
              role, is_active, must_reset_password, token_version, last_login_at, created_at, updated_at
       FROM admin_users
       WHERE id = ?
       LIMIT 1`
    )
    .bind(id)
    .first<AdminUserRecord>();
}

export async function listPublicAdminUsers(
  db: D1Database,
  actorRole: AdminRole
): Promise<PublicAdminUser[]> {
  if (actorRole !== "superadmin") {
    throw new Error("FORBIDDEN: Hanya superadmin yang dapat melihat daftar akun pengelola.");
  }

  const res = await db
    .prepare(
      `SELECT id, email, username, role, is_active, must_reset_password, last_login_at, created_at, updated_at
       FROM admin_users
       ORDER BY created_at ASC`
    )
    .all<AdminUserRecord>();

  return (res.results || []).map(toPublicAdminUser);
}

/**
 * Menyisipkan superadmin pertama secara atomik di SQLite tanpa race condition.
 * Mengembalikan `{ created: false }` jika sudah ada administrator di tabel `admin_users`.
 */
export async function tryInsertFirstSuperadmin(
  db: D1Database,
  params: {
    id?: string;
    email: string;
    username: string;
    passwordHash: string;
    passwordSalt: string;
    passwordAlgo: string;
    nowMs?: number;
  }
): Promise<{ created: boolean; user?: PublicAdminUser }> {
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanUsername = params.username.trim();
  if (!isValidEmailFormat(cleanEmail)) {
    throw new Error("INVALID_INPUT: Format email administrator tidak valid.");
  }
  if (!cleanUsername || cleanUsername.length > 64) {
    throw new Error("INVALID_INPUT: Username administrator wajib diisi (maks 64 karakter).");
  }

  const id = params.id || crypto.randomUUID();
  const now = nowUtcIso(params.nowMs);

  const result = await db
    .prepare(
      `INSERT INTO admin_users (
         id, email, username, password_hash, password_salt, password_algo,
         role, is_active, must_reset_password, token_version, created_at, updated_at
       )
       SELECT ?, ?, ?, ?, ?, ?, 'superadmin', 1, 0, 1, ?, ?
       WHERE NOT EXISTS (SELECT 1 FROM admin_users)`
    )
    .bind(
      id,
      cleanEmail,
      cleanUsername,
      params.passwordHash,
      params.passwordSalt,
      params.passwordAlgo,
      now,
      now
    )
    .run();

  if (Number(result.meta?.changes ?? 0) !== 1) {
    return { created: false };
  }

  const inserted = await findAdminUserById(db, id);
  return {
    created: true,
    user: inserted ? toPublicAdminUser(inserted) : undefined,
  };
}

export async function createAdminUser(
  db: D1Database,
  actorRole: AdminRole,
  params: {
    id?: string;
    email: string;
    username: string;
    passwordHash: string;
    passwordSalt: string;
    passwordAlgo: string;
    role: AdminRole;
    nowMs?: number;
  }
): Promise<PublicAdminUser> {
  if (actorRole !== "superadmin") {
    throw new Error("FORBIDDEN: Hanya superadmin yang dapat menambah akun baru.");
  }

  const cleanEmail = params.email.trim().toLowerCase();
  const cleanUsername = params.username.trim();
  if (!isValidEmailFormat(cleanEmail)) {
    throw new Error("INVALID_INPUT: Format email tidak valid.");
  }
  if (!cleanUsername || cleanUsername.length > 64) {
    throw new Error("INVALID_INPUT: Username wajib diisi (maks 64 karakter).");
  }
  if (params.role !== "superadmin" && params.role !== "admin" && params.role !== "editor") {
    throw new Error("INVALID_INPUT: Role tidak valid.");
  }

  const id = params.id || crypto.randomUUID();
  const now = nowUtcIso(params.nowMs);

  await db
    .prepare(
      `INSERT INTO admin_users (
         id, email, username, password_hash, password_salt, password_algo,
         role, is_active, must_reset_password, token_version, created_at, updated_at
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, 1, ?, ?)`
    )
    .bind(
      id,
      cleanEmail,
      cleanUsername,
      params.passwordHash,
      params.passwordSalt,
      params.passwordAlgo,
      params.role,
      now,
      now
    )
    .run();

  const created = await findAdminUserById(db, id);
  if (!created) {
    throw new Error("INTERNAL_ERROR: Gagal membaca akun yang baru dibuat.");
  }
  return toPublicAdminUser(created);
}

export async function updateAdminPasswordAndRotateSessions(
  db: D1Database,
  params: {
    userId: string;
    passwordHash: string;
    passwordSalt: string;
    passwordAlgo: string;
    nowMs?: number;
  }
): Promise<void> {
  const now = nowUtcIso(params.nowMs);
  await db.batch([
    db
      .prepare(
        `UPDATE admin_users
         SET password_hash = ?, password_salt = ?, password_algo = ?,
             must_reset_password = 0, token_version = token_version + 1, updated_at = ?
         WHERE id = ?`
      )
      .bind(params.passwordHash, params.passwordSalt, params.passwordAlgo, now, params.userId),
    db.prepare("DELETE FROM admin_sessions WHERE user_id = ?").bind(params.userId),
  ]);
}

export async function updateAdminUserRoleOrActive(
  db: D1Database,
  actorUserId: string,
  actorRole: AdminRole,
  targetUserId: string,
  patch: { role?: AdminRole; is_active?: boolean },
  nowMs?: number
): Promise<PublicAdminUser | null> {
  if (actorRole !== "superadmin") {
    throw new Error("FORBIDDEN: Hanya superadmin yang dapat mengubah role atau status akun.");
  }

  const target = await findAdminUserById(db, targetUserId);
  if (!target) return null;

  const nextRole = patch.role ?? target.role;
  const nextActive = typeof patch.is_active === "boolean" ? (patch.is_active ? 1 : 0) : target.is_active;

  if (target.id === actorUserId && (nextActive === 0 || nextRole !== "superadmin")) {
    throw new Error("FORBIDDEN: Tidak dapat menonaktifkan atau menurunkan peran akun diri sendiri.");
  }

  if (target.role === "superadmin" && target.is_active === 1 && (nextRole !== "superadmin" || nextActive === 0)) {
    const activeSuperadmins = await countActiveSuperadmins(db);
    if (activeSuperadmins <= 1) {
      throw new Error("FORBIDDEN: Sistem wajib memiliki minimal satu superadmin aktif.");
    }
  }

  const now = nowUtcIso(nowMs);
  const statements = [
    db
      .prepare(
        `UPDATE admin_users
         SET role = ?, is_active = ?, token_version = token_version + 1, updated_at = ?
         WHERE id = ?`
      )
      .bind(nextRole, nextActive, now, targetUserId),
    db.prepare("DELETE FROM admin_sessions WHERE user_id = ?").bind(targetUserId),
  ];

  await db.batch(statements);
  const updated = await findAdminUserById(db, targetUserId);
  return updated ? toPublicAdminUser(updated) : null;
}

export async function markLastLogin(
  db: D1Database,
  userId: string,
  nowMs?: number
): Promise<void> {
  const now = nowUtcIso(nowMs);
  await db
    .prepare("UPDATE admin_users SET last_login_at = ?, updated_at = ? WHERE id = ?")
    .bind(now, now, userId)
    .run();
}
