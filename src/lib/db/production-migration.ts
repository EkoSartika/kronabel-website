import type { D1Database } from "@/types/cloudflare-bindings";
import type {
  AdminRole,
  ContentStatus,
  FeedbackRecord,
  SettingKey,
} from "@/types/cms";
import { isValidEmailFormat, nowUtcIso } from "@/lib/db/sql-helpers";
import {
  buildFeedbackDryRunPlan,
  executeFeedbackImportOnD1,
  parseFeedbackExportContent,
  readD1FeedbackSnapshot,
  validateAndNormalizeFeedbackExport,
  type RawFeedbackExportRow,
} from "@/lib/db/feedback-migration";

const VALID_ROLES = new Set<AdminRole>(["superadmin", "admin", "editor"]);
const VALID_SETTING_KEYS = new Set<SettingKey>(["general", "donation", "release"]);
const VALID_CONTENT_STATUSES = new Set<ContentStatus>(["draft", "published"]);
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LEGACY_MEDIA_URL_REGEX =
  /https?:\/\/[^\s"'`<>]+\/storage\/v1\/object\/public\/website-media\/([^\s"'`<>?#]+)/gi;

export interface NormalizedAdminSeedRow {
  id: string;
  email: string;
  username: string;
  role: AdminRole;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface NormalizedSettingRow {
  key: SettingKey;
  valueJson: string;
  description: string | null;
  is_public: number;
  updated_at: string;
  updated_by: string | null;
}

export interface NormalizedContentRow {
  key: string;
  page: string;
  section: string;
  title: string | null;
  contentJson: string;
  status: ContentStatus;
  updated_at: string;
  updated_by: string | null;
}

export interface NormalizedHistoryRow {
  id: string;
  content_key: string;
  page: string;
  section: string;
  contentJson: string;
  status: ContentStatus;
  changed_by: string | null;
  created_at: string;
}

export interface ProductionMigrationBundleInput {
  admin_users?: Array<Record<string, unknown>>;
  site_settings?: Array<Record<string, unknown>>;
  site_content?: Array<Record<string, unknown>>;
  content_history?: Array<Record<string, unknown>>;
  feedback?: RawFeedbackExportRow[];
}

export interface ValidatedProductionBundle {
  adminUsers: NormalizedAdminSeedRow[];
  siteSettings: NormalizedSettingRow[];
  siteContent: NormalizedContentRow[];
  contentHistory: NormalizedHistoryRow[];
  feedbackRows: FeedbackRecord[];
  referencedMediaKeys: string[];
  rewrittenUrlCount: number;
  validationErrors: string[];
  warnings: string[];
}

export interface ProductionTableCounts {
  admin_users: number;
  admin_sessions: number;
  site_settings: number;
  site_content: number;
  content_history: number;
  feedback: number;
}

export interface ProductionExecutionManifest {
  insertedAdminUserIds: string[];
  insertedSettingKeys: SettingKey[];
  insertedContentKeys: string[];
  insertedHistoryIds: string[];
  insertedFeedbackIds: string[];
  foreignKeyFixupsToNull: number;
}

function normalizeIsoOrNow(raw: unknown, fallbackIso: string): string {
  if (typeof raw !== "string" || !raw.trim()) return fallbackIso;
  const parsed = new Date(raw.trim());
  return Number.isNaN(parsed.getTime()) ? fallbackIso : parsed.toISOString();
}

export function rewriteLegacyMediaUrlsInValue(
  input: unknown,
  collectedMediaKeys: Set<string>
): { value: unknown; rewriteCount: number } {
  if (typeof input === "string") {
    let count = 0;
    const updated = input.replace(LEGACY_MEDIA_URL_REGEX, (_full, encodedFile: string) => {
      let decoded = encodedFile;
      try {
        decoded = decodeURIComponent(encodedFile);
      } catch {
        decoded = encodedFile;
      }
      const cleanKey = decoded.replace(/^\/+/, "");
      collectedMediaKeys.add(cleanKey);
      count += 1;
      return `/api/media/${encodeURIComponent(cleanKey)}`;
    });
    return { value: updated, rewriteCount: count };
  }

  if (Array.isArray(input)) {
    let total = 0;
    const next = input.map((item) => {
      const res = rewriteLegacyMediaUrlsInValue(item, collectedMediaKeys);
      total += res.rewriteCount;
      return res.value;
    });
    return { value: next, rewriteCount: total };
  }

  if (input && typeof input === "object") {
    let total = 0;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      const res = rewriteLegacyMediaUrlsInValue(v, collectedMediaKeys);
      total += res.rewriteCount;
      out[k] = res.value;
    }
    return { value: out, rewriteCount: total };
  }

  return { value: input, rewriteCount: 0 };
}

function parseJsonObjectField(raw: unknown): Record<string, unknown> | null {
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
    return null;
  }
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  return null;
}

export function validateProductionMigrationBundle(
  bundle: ProductionMigrationBundleInput,
  nowMs = Date.now()
): ValidatedProductionBundle {
  const fallbackIso = nowUtcIso(nowMs);
  const validationErrors: string[] = [];
  const warnings: string[] = [];
  const mediaKeys = new Set<string>();
  let rewrittenUrlCount = 0;

  const adminUsers: NormalizedAdminSeedRow[] = [];
  const seenAdminIds = new Set<string>();
  const seenAdminEmails = new Set<string>();

  for (let i = 0; i < (bundle.admin_users || []).length; i += 1) {
    const row = bundle.admin_users![i];
    const id = typeof row?.id === "string" ? row.id.trim().toLowerCase() : "";
    const email = typeof row?.email === "string" ? row.email.trim().toLowerCase() : "";
    const username = typeof row?.username === "string" ? row.username.trim() : "";
    const role = typeof row?.role === "string" ? (row.role.trim().toLowerCase() as AdminRole) : ("" as AdminRole);
    const isActive = row?.is_active === false || row?.is_active === 0 ? 0 : 1;

    if (!UUID_REGEX.test(id)) {
      validationErrors.push(`admin_users[${i}]: ID tidak valid.`);
      continue;
    }
    if (!isValidEmailFormat(email)) {
      validationErrors.push(`admin_users[${i}]: Format email tidak valid.`);
      continue;
    }
    if (!username || username.length > 64) {
      validationErrors.push(`admin_users[${i}]: Username wajib 1..64 karakter.`);
      continue;
    }
    if (!VALID_ROLES.has(role)) {
      validationErrors.push(`admin_users[${i}]: Role tidak valid.`);
      continue;
    }
    if (seenAdminIds.has(id) || seenAdminEmails.has(email)) {
      validationErrors.push(`admin_users[${i}]: Duplikasi ID atau email administrator.`);
      continue;
    }

    seenAdminIds.add(id);
    seenAdminEmails.add(email);
    adminUsers.push({
      id,
      email,
      username,
      role,
      is_active: isActive,
      created_at: normalizeIsoOrNow(row?.created_at, fallbackIso),
      updated_at: normalizeIsoOrNow(row?.updated_at, fallbackIso),
    });
  }

  const siteSettings: NormalizedSettingRow[] = [];
  const seenSettingKeys = new Set<SettingKey>();
  for (let i = 0; i < (bundle.site_settings || []).length; i += 1) {
    const row = bundle.site_settings![i];
    const key = typeof row?.key === "string" ? (row.key.trim() as SettingKey) : ("" as SettingKey);
    const parsedVal = parseJsonObjectField(row?.value);
    if (!VALID_SETTING_KEYS.has(key) || !parsedVal) {
      validationErrors.push(`site_settings[${i}]: Key atau JSON value tidak valid.`);
      continue;
    }
    if (seenSettingKeys.has(key)) {
      validationErrors.push(`site_settings[${i}]: Duplikasi key '${key}'.`);
      continue;
    }
    seenSettingKeys.add(key);
    const rewritten = rewriteLegacyMediaUrlsInValue(parsedVal, mediaKeys);
    rewrittenUrlCount += rewritten.rewriteCount;

    if (
      key === "general" &&
      typeof (rewritten.value as Record<string, unknown>).siteUrl === "string" &&
      String((rewritten.value as Record<string, unknown>).siteUrl).includes("vercel.app")
    ) {
      warnings.push("site_settings.general.siteUrl masih menunjuk vercel.app; perbarui ke https://kronabel.my.id saat cutover.");
    }

    const updatedByRaw = typeof row?.updated_by === "string" ? row.updated_by.trim().toLowerCase() : null;
    const updatedBy = updatedByRaw && seenAdminIds.has(updatedByRaw) ? updatedByRaw : null;
    if (updatedByRaw && !updatedBy) {
      warnings.push(`site_settings[${key}]: updated_by tidak ditemukan di admin_users; dinormalkan ke NULL untuk integritas FK.`);
    }

    siteSettings.push({
      key,
      valueJson: JSON.stringify(rewritten.value),
      description: typeof row?.description === "string" ? row.description : null,
      is_public: row?.is_public === false || row?.is_public === 0 ? 0 : 1,
      updated_at: normalizeIsoOrNow(row?.updated_at, fallbackIso),
      updated_by: updatedBy,
    });
  }

  const siteContent: NormalizedContentRow[] = [];
  const seenContentKeys = new Set<string>();
  for (let i = 0; i < (bundle.site_content || []).length; i += 1) {
    const row = bundle.site_content![i];
    const key = typeof row?.key === "string" ? row.key.trim() : "";
    const page = typeof row?.page === "string" ? row.page.trim() : "";
    const section = typeof row?.section === "string" ? row.section.trim() : "";
    const status = typeof row?.status === "string" ? (row.status.trim().toLowerCase() as ContentStatus) : "published";
    const parsedContent = parseJsonObjectField(row?.content);

    if (!key || !page || !section || !parsedContent || !VALID_CONTENT_STATUSES.has(status)) {
      validationErrors.push(`site_content[${i}]: Kolom wajib atau JSON content/status tidak valid.`);
      continue;
    }
    if (seenContentKeys.has(key)) {
      validationErrors.push(`site_content[${i}]: Duplikasi key '${key}'.`);
      continue;
    }
    seenContentKeys.add(key);

    const rewritten = rewriteLegacyMediaUrlsInValue(parsedContent, mediaKeys);
    rewrittenUrlCount += rewritten.rewriteCount;

    const updatedByRaw = typeof row?.updated_by === "string" ? row.updated_by.trim().toLowerCase() : null;
    const updatedBy = updatedByRaw && seenAdminIds.has(updatedByRaw) ? updatedByRaw : null;
    if (updatedByRaw && !updatedBy) {
      warnings.push(`site_content[${key}]: updated_by tidak ditemukan di admin_users; dinormalkan ke NULL.`);
    }

    siteContent.push({
      key,
      page,
      section,
      title: typeof row?.title === "string" ? row.title : null,
      contentJson: JSON.stringify(rewritten.value),
      status,
      updated_at: normalizeIsoOrNow(row?.updated_at, fallbackIso),
      updated_by: updatedBy,
    });
  }

  const contentHistory: NormalizedHistoryRow[] = [];
  const seenHistoryIds = new Set<string>();
  for (let i = 0; i < (bundle.content_history || []).length; i += 1) {
    const row = bundle.content_history![i];
    const id = typeof row?.id === "string" ? row.id.trim().toLowerCase() : "";
    const contentKey = typeof row?.content_key === "string" ? row.content_key.trim() : "";
    const page = typeof row?.page === "string" ? row.page.trim() : "";
    const section = typeof row?.section === "string" ? row.section.trim() : "";
    const status = typeof row?.status === "string" ? (row.status.trim().toLowerCase() as ContentStatus) : "published";
    const parsedContent = parseJsonObjectField(row?.content);

    if (!UUID_REGEX.test(id) || !contentKey || !page || !section || !parsedContent || !VALID_CONTENT_STATUSES.has(status)) {
      validationErrors.push(`content_history[${i}]: Kolom wajib atau JSON/UUID tidak valid.`);
      continue;
    }
    if (seenHistoryIds.has(id)) {
      validationErrors.push(`content_history[${i}]: Duplikasi ID '${id}'.`);
      continue;
    }
    seenHistoryIds.add(id);

    const rewritten = rewriteLegacyMediaUrlsInValue(parsedContent, mediaKeys);
    rewrittenUrlCount += rewritten.rewriteCount;

    const changedByRaw = typeof row?.changed_by === "string" ? row.changed_by.trim().toLowerCase() : null;
    const changedBy = changedByRaw && seenAdminIds.has(changedByRaw) ? changedByRaw : null;
    if (changedByRaw && !changedBy) {
      warnings.push(`content_history[${id}]: changed_by tidak ditemukan di admin_users; dinormalkan ke NULL.`);
    }

    contentHistory.push({
      id,
      content_key: contentKey,
      page,
      section,
      contentJson: JSON.stringify(rewritten.value),
      status,
      changed_by: changedBy,
      created_at: normalizeIsoOrNow(row?.created_at, fallbackIso),
    });
  }

  const parsedFb = parseFeedbackExportContent(JSON.stringify(bundle.feedback || []), {
    formatHint: "json",
  });
  const validatedFb = validateAndNormalizeFeedbackExport(parsedFb);
  for (const issue of validatedFb.invalidIssues) {
    validationErrors.push(`feedback[${issue.rowIndex}].${issue.field}: ${issue.reason}`);
  }
  for (const dupId of validatedFb.duplicateSourceIds) {
    validationErrors.push(`feedback: duplikasi ID '${dupId}'.`);
  }

  return {
    adminUsers,
    siteSettings,
    siteContent,
    contentHistory,
    feedbackRows: validatedFb.validRows,
    referencedMediaKeys: Array.from(mediaKeys).sort(),
    rewrittenUrlCount,
    validationErrors,
    warnings,
  };
}

export async function readProductionTableCounts(db: D1Database): Promise<ProductionTableCounts> {
  const [u, s, st, sc, ch, fb] = await Promise.all([
    db.prepare("SELECT COUNT(*) AS total FROM admin_users").first<{ total: number }>(),
    db.prepare("SELECT COUNT(*) AS total FROM admin_sessions").first<{ total: number }>(),
    db.prepare("SELECT COUNT(*) AS total FROM site_settings").first<{ total: number }>(),
    db.prepare("SELECT COUNT(*) AS total FROM site_content").first<{ total: number }>(),
    db.prepare("SELECT COUNT(*) AS total FROM content_history").first<{ total: number }>(),
    db.prepare("SELECT COUNT(*) AS total FROM feedback").first<{ total: number }>(),
  ]);

  return {
    admin_users: Number(u?.total ?? 0),
    admin_sessions: Number(s?.total ?? 0),
    site_settings: Number(st?.total ?? 0),
    site_content: Number(sc?.total ?? 0),
    content_history: Number(ch?.total ?? 0),
    feedback: Number(fb?.total ?? 0),
  };
}

export async function executeProductionBundleOnD1(
  db: D1Database,
  validated: ValidatedProductionBundle
): Promise<ProductionExecutionManifest> {
  if (validated.validationErrors.length > 0) {
    throw new Error(`BUNDLE_INVALID: ${validated.validationErrors.join("; ")}`);
  }

  const insertedAdminUserIds: string[] = [];
  for (const admin of validated.adminUsers) {
    const res = await db
      .prepare(
        `INSERT INTO admin_users (
           id, email, username, password_hash, password_salt, password_algo,
           role, is_active, must_reset_password, token_version, created_at, updated_at
         ) VALUES (?, ?, ?, '!CF_ACCESS_MANAGED!', 'none', 'cloudflare-access-rs256', ?, ?, 0, 1, ?, ?)
         ON CONFLICT(id) DO NOTHING`
      )
      .bind(admin.id, admin.email, admin.username, admin.role, admin.is_active, admin.created_at, admin.updated_at)
      .run();
    if (Number(res.meta?.changes ?? 0) > 0) {
      insertedAdminUserIds.push(admin.id);
    }
  }

  const existingAdminRows = await db.prepare("SELECT id FROM admin_users").all<{ id: string }>();
  const existingAdminSet = new Set((existingAdminRows.results || []).map((r) => r.id.toLowerCase()));
  let foreignKeyFixupsToNull = 0;

  const insertedSettingKeys: SettingKey[] = [];
  for (const st of validated.siteSettings) {
    const resolvedBy = st.updated_by && existingAdminSet.has(st.updated_by) ? st.updated_by : null;
    if (st.updated_by && !resolvedBy) foreignKeyFixupsToNull += 1;
    const res = await db
      .prepare(
        `INSERT INTO site_settings (key, value, description, is_public, updated_at, updated_by)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(key) DO NOTHING`
      )
      .bind(st.key, st.valueJson, st.description, st.is_public, st.updated_at, resolvedBy)
      .run();
    if (Number(res.meta?.changes ?? 0) > 0) {
      insertedSettingKeys.push(st.key);
    }
  }

  const insertedContentKeys: string[] = [];
  for (const sc of validated.siteContent) {
    const resolvedBy = sc.updated_by && existingAdminSet.has(sc.updated_by) ? sc.updated_by : null;
    if (sc.updated_by && !resolvedBy) foreignKeyFixupsToNull += 1;
    const res = await db
      .prepare(
        `INSERT INTO site_content (key, page, section, title, content, status, updated_at, updated_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(key) DO NOTHING`
      )
      .bind(sc.key, sc.page, sc.section, sc.title, sc.contentJson, sc.status, sc.updated_at, resolvedBy)
      .run();
    if (Number(res.meta?.changes ?? 0) > 0) {
      insertedContentKeys.push(sc.key);
    }
  }

  const insertedHistoryIds: string[] = [];
  for (const ch of validated.contentHistory) {
    const resolvedBy = ch.changed_by && existingAdminSet.has(ch.changed_by) ? ch.changed_by : null;
    if (ch.changed_by && !resolvedBy) foreignKeyFixupsToNull += 1;
    const res = await db
      .prepare(
        `INSERT INTO content_history (id, content_key, page, section, content, status, changed_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO NOTHING`
      )
      .bind(ch.id, ch.content_key, ch.page, ch.section, ch.contentJson, ch.status, resolvedBy, ch.created_at)
      .run();
    if (Number(res.meta?.changes ?? 0) > 0) {
      insertedHistoryIds.push(ch.id);
    }
  }

  const fbSnapshot = await readD1FeedbackSnapshot(db);
  const parsedForPlan = parseFeedbackExportContent(JSON.stringify(validated.feedbackRows));
  const validatedForPlan = validateAndNormalizeFeedbackExport(parsedForPlan);
  const fbPlan = buildFeedbackDryRunPlan(validatedForPlan, fbSnapshot);
  const fbExec = await executeFeedbackImportOnD1(db, fbPlan);

  return {
    insertedAdminUserIds,
    insertedSettingKeys,
    insertedContentKeys,
    insertedHistoryIds,
    insertedFeedbackIds: fbExec.insertedIds,
    foreignKeyFixupsToNull,
  };
}

function escapeSqlList(items: readonly string[]): string {
  return items.map((v) => `'${v.replace(/'/g, "''")}'`).join(", ");
}

export function buildProductionRollbackSql(manifest: ProductionExecutionManifest): string {
  const statements: string[] = [];
  if (manifest.insertedFeedbackIds.length > 0) {
    statements.push(`DELETE FROM feedback WHERE id IN (${escapeSqlList(manifest.insertedFeedbackIds)});`);
  }
  if (manifest.insertedHistoryIds.length > 0) {
    statements.push(`DELETE FROM content_history WHERE id IN (${escapeSqlList(manifest.insertedHistoryIds)});`);
  }
  if (manifest.insertedContentKeys.length > 0) {
    statements.push(`DELETE FROM site_content WHERE key IN (${escapeSqlList(manifest.insertedContentKeys)});`);
  }
  if (manifest.insertedSettingKeys.length > 0) {
    statements.push(`DELETE FROM site_settings WHERE key IN (${escapeSqlList(manifest.insertedSettingKeys)});`);
  }
  if (manifest.insertedAdminUserIds.length > 0) {
    statements.push(`DELETE FROM admin_users WHERE id IN (${escapeSqlList(manifest.insertedAdminUserIds)});`);
  }
  return statements.length > 0 ? `${statements.join("\n")}\n` : "-- Tidak ada baris baru untuk di-rollback.\n";
}
