import type { D1Database } from "@/types/cloudflare-bindings";
import type {
  AdminRole,
  FeedbackCategory,
  FeedbackRecord,
  FeedbackStatus,
} from "@/types/cms";
import {
  buildSqlLikePattern,
  isValidEmailFormat,
  nowUtcIso,
} from "@/lib/db/sql-helpers";

const VALID_CATEGORIES = new Set<FeedbackCategory>(["saran", "kritik", "bug", "fitur", "lainnya"]);
const VALID_STATUSES = new Set<FeedbackStatus>(["baru", "dibaca", "diproses", "selesai"]);

export async function insertPublicFeedback(
  db: D1Database,
  params: {
    id?: string;
    name?: string | null;
    email?: string | null;
    category: string;
    message: string;
    ipHash?: string | null;
    userAgent?: string | null;
    nowMs?: number;
  }
): Promise<FeedbackRecord> {
  const category = (params.category || "").toLowerCase().trim() as FeedbackCategory;
  if (!VALID_CATEGORIES.has(category)) {
    throw new Error("INVALID_INPUT: Kategori masukan tidak valid.");
  }

  const cleanMessage = typeof params.message === "string" ? params.message.trim() : "";
  if (cleanMessage.length < 5 || cleanMessage.length > 3000) {
    throw new Error("INVALID_INPUT: Panjang pesan masukan harus antara 5 hingga 3000 karakter.");
  }

  const cleanName = params.name ? params.name.trim().slice(0, 100) : null;
  const cleanEmail = params.email ? params.email.trim().slice(0, 100) : null;
  if (cleanEmail && !isValidEmailFormat(cleanEmail)) {
    throw new Error("INVALID_INPUT: Format alamat email tidak valid.");
  }

  // Pengganti trigger trg_feedback_insert_defaults: paksa status selalu 'baru' dan waktu server
  const id = params.id || crypto.randomUUID();
  const now = nowUtcIso(params.nowMs);
  const ipHash = params.ipHash ? params.ipHash.slice(0, 64) : null;
  const userAgent = params.userAgent ? params.userAgent.slice(0, 200) : null;

  await db
    .prepare(
      `INSERT INTO feedback (id, name, email, category, message, status, ip_hash, user_agent, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'baru', ?, ?, ?, ?)`
    )
    .bind(
      id,
      cleanName || null,
      cleanEmail || null,
      category,
      cleanMessage,
      ipHash,
      userAgent,
      now,
      now
    )
    .run();

  return {
    id,
    name: cleanName || null,
    email: cleanEmail || null,
    category,
    message: cleanMessage,
    status: "baru",
    ip_hash: ipHash,
    user_agent: userAgent,
    created_at: now,
    updated_at: now,
  };
}

export async function queryFeedbackForAdmin(
  db: D1Database,
  actorRole: AdminRole,
  params: {
    category?: string | null;
    status?: string | null;
    search?: string | null;
    limit?: number;
    offset?: number;
  }
): Promise<{
  items: FeedbackRecord[];
  total: number;
  unreadCount: number;
}> {
  if (actorRole !== "superadmin" && actorRole !== "admin" && actorRole !== "editor") {
    throw new Error("FORBIDDEN: Akses ditolak.");
  }

  const conditions: string[] = [];
  const bindings: unknown[] = [];

  if (params.category && params.category !== "all" && VALID_CATEGORIES.has(params.category as FeedbackCategory)) {
    conditions.push("category = ?");
    bindings.push(params.category);
  }

  if (params.status && params.status !== "all" && VALID_STATUSES.has(params.status as FeedbackStatus)) {
    conditions.push("status = ?");
    bindings.push(params.status);
  }

  const likePattern = buildSqlLikePattern(params.search);
  if (likePattern) {
    conditions.push(
      "(LOWER(message) LIKE LOWER(?) ESCAPE '\\' OR LOWER(COALESCE(name, '')) LIKE LOWER(?) ESCAPE '\\' OR LOWER(COALESCE(email, '')) LIKE LOWER(?) ESCAPE '\\')"
    );
    bindings.push(likePattern, likePattern, likePattern);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const safeLimit = Math.min(50, Math.max(1, Math.floor(params.limit ?? 15)));
  const safeOffset = Math.max(0, Math.floor(params.offset ?? 0));

  const [listRes, countRow, unreadRow] = await Promise.all([
    db
      .prepare(
        `SELECT id, name, email, category, message, status, ip_hash, user_agent, created_at, updated_at
         FROM feedback
         ${whereClause}
         ORDER BY created_at DESC
         LIMIT ? OFFSET ?`
      )
      .bind(...bindings, safeLimit, safeOffset)
      .all<FeedbackRecord>(),
    db
      .prepare(`SELECT COUNT(*) AS total FROM feedback ${whereClause}`)
      .bind(...bindings)
      .first<{ total: number }>(),
    db
      .prepare("SELECT COUNT(*) AS total FROM feedback WHERE status = 'baru'")
      .first<{ total: number }>(),
  ]);

  return {
    items: listRes.results || [],
    total: Number(countRow?.total ?? 0),
    unreadCount: Number(unreadRow?.total ?? 0),
  };
}

export async function updateFeedbackStatus(
  db: D1Database,
  actorRole: AdminRole,
  id: string,
  status: string,
  nowMs?: number
): Promise<FeedbackRecord | null> {
  if (actorRole !== "superadmin" && actorRole !== "admin") {
    throw new Error("FORBIDDEN: Peran Editor tidak memiliki izin memperbarui status masukan.");
  }

  if (!id || !VALID_STATUSES.has(status as FeedbackStatus)) {
    throw new Error("INVALID_INPUT: ID atau status masukan tidak valid.");
  }

  const now = nowUtcIso(nowMs);
  const res = await db
    .prepare("UPDATE feedback SET status = ?, updated_at = ? WHERE id = ?")
    .bind(status, now, id)
    .run();

  if (Number(res.meta?.changes ?? 0) === 0) {
    return null;
  }

  return db
    .prepare(
      "SELECT id, name, email, category, message, status, ip_hash, user_agent, created_at, updated_at FROM feedback WHERE id = ? LIMIT 1"
    )
    .bind(id)
    .first<FeedbackRecord>();
}

export async function deleteFeedbackById(
  db: D1Database,
  actorRole: AdminRole,
  id: string
): Promise<boolean> {
  if (actorRole !== "superadmin" && actorRole !== "admin") {
    throw new Error("FORBIDDEN: Peran Editor tidak memiliki izin menghapus masukan.");
  }

  if (!id) {
    throw new Error("INVALID_INPUT: ID masukan wajib disertakan.");
  }

  const res = await db.prepare("DELETE FROM feedback WHERE id = ?").bind(id).run();
  return Number(res.meta?.changes ?? 0) > 0;
}
