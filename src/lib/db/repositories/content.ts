import type { D1Database } from "@/types/cloudflare-bindings";
import type {
  AdminRole,
  ContentHistoryRecord,
  ContentStatus,
  SiteContentRecord,
} from "@/types/cms";
import { nowUtcIso, safeJsonParse } from "@/lib/db/sql-helpers";

interface RawContentRow {
  key: string;
  page: string;
  section: string;
  title: string | null;
  content: string;
  status: ContentStatus;
  updated_at: string;
  updated_by: string | null;
}

interface RawHistoryRow {
  id: string;
  content_key: string;
  page: string;
  section: string;
  content: string;
  status: ContentStatus;
  changed_by: string | null;
  created_at: string;
}

function mapContentRow(row: RawContentRow): SiteContentRecord {
  return {
    key: row.key,
    page: row.page,
    section: row.section,
    title: row.title,
    content: safeJsonParse<Record<string, unknown>>(row.content, {}),
    status: row.status,
    updated_at: row.updated_at,
    updated_by: row.updated_by,
  };
}

function mapHistoryRow(row: RawHistoryRow): ContentHistoryRecord {
  return {
    id: row.id,
    content_key: row.content_key,
    page: row.page,
    section: row.section,
    content: safeJsonParse<Record<string, unknown>>(row.content, {}),
    status: row.status,
    changed_by: row.changed_by,
    created_at: row.created_at,
  };
}

export async function getPublishedPageContent<T = Record<string, unknown>>(
  db: D1Database,
  key: string,
  defaultValue: T
): Promise<T> {
  const row = await db
    .prepare("SELECT content FROM site_content WHERE key = ? AND status = 'published' LIMIT 1")
    .bind(key)
    .first<{ content: string }>();

  if (!row?.content) {
    return defaultValue;
  }

  return safeJsonParse<T>(row.content, defaultValue);
}

export async function listSiteContentsForAdmin(
  db: D1Database,
  actorRole: AdminRole,
  page?: string | null
): Promise<SiteContentRecord[]> {
  if (actorRole !== "superadmin" && actorRole !== "admin" && actorRole !== "editor") {
    throw new Error("FORBIDDEN: Akses ditolak.");
  }

  const cleanPage = page?.trim();
  const res = cleanPage
    ? await db
        .prepare(
          `SELECT key, page, section, title, content, status, updated_at, updated_by
           FROM site_content
           WHERE page = ?
           ORDER BY updated_at DESC`
        )
        .bind(cleanPage)
        .all<RawContentRow>()
    : await db
        .prepare(
          `SELECT key, page, section, title, content, status, updated_at, updated_by
           FROM site_content
           ORDER BY updated_at DESC`
        )
        .all<RawContentRow>();

  return (res.results || []).map(mapContentRow);
}

export async function countSiteContents(db: D1Database): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS total FROM site_content").first<{ total: number }>();
  return Number(row?.total ?? 0);
}

/**
 * Menyimpan perubahan konten ke `site_content` sekaligus mencatat jejak audit
 * ke `content_history` di dalam satu transaksi batch D1 yang atomik.
 */
export async function saveSiteContentWithHistory(
  db: D1Database,
  actorUserId: string,
  actorRole: AdminRole,
  params: {
    key: string;
    page: string;
    section: string;
    title?: string | null;
    content: Record<string, unknown>;
    status?: string;
    historyId?: string;
    nowMs?: number;
  }
): Promise<SiteContentRecord> {
  if (actorRole !== "superadmin" && actorRole !== "admin" && actorRole !== "editor") {
    throw new Error("FORBIDDEN: Akses ditolak.");
  }

  if (!params.key || !params.page || !params.section || !params.content || typeof params.content !== "object" || Array.isArray(params.content)) {
    throw new Error("INVALID_INPUT: Parameter key, page, section, dan objek content wajib diisi.");
  }

  const validStatus: ContentStatus = params.status === "draft" ? "draft" : "published";
  const serializedContent = JSON.stringify(params.content);
  const now = nowUtcIso(params.nowMs);
  const historyId = params.historyId || crypto.randomUUID();

  await db.batch([
    db
      .prepare(
        `INSERT INTO site_content (key, page, section, title, content, status, updated_at, updated_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           page = excluded.page,
           section = excluded.section,
           title = excluded.title,
           content = excluded.content,
           status = excluded.status,
           updated_at = excluded.updated_at,
           updated_by = excluded.updated_by`
      )
      .bind(
        params.key.trim(),
        params.page.trim(),
        params.section.trim(),
        params.title ?? null,
        serializedContent,
        validStatus,
        now,
        actorUserId
      ),
    db
      .prepare(
        `INSERT INTO content_history (id, content_key, page, section, content, status, changed_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        historyId,
        params.key.trim(),
        params.page.trim(),
        params.section.trim(),
        serializedContent,
        validStatus,
        actorUserId,
        now
      ),
  ]);

  const saved = await db
    .prepare(
      "SELECT key, page, section, title, content, status, updated_at, updated_by FROM site_content WHERE key = ? LIMIT 1"
    )
    .bind(params.key.trim())
    .first<RawContentRow>();

  if (!saved) {
    throw new Error("INTERNAL_ERROR: Gagal membaca konten yang baru disimpan.");
  }

  return mapContentRow(saved);
}

export async function listContentHistory(
  db: D1Database,
  actorRole: AdminRole,
  contentKey?: string
): Promise<ContentHistoryRecord[]> {
  if (actorRole !== "superadmin" && actorRole !== "admin" && actorRole !== "editor") {
    throw new Error("FORBIDDEN: Akses ditolak.");
  }

  const res = contentKey
    ? await db
        .prepare(
          `SELECT id, content_key, page, section, content, status, changed_by, created_at
           FROM content_history
           WHERE content_key = ?
           ORDER BY created_at DESC`
        )
        .bind(contentKey)
        .all<RawHistoryRow>()
    : await db
        .prepare(
          `SELECT id, content_key, page, section, content, status, changed_by, created_at
           FROM content_history
           ORDER BY created_at DESC
           LIMIT 100`
        )
        .all<RawHistoryRow>();

  return (res.results || []).map(mapHistoryRow);
}
