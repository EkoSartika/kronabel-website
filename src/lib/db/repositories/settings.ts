import type { D1Database } from "@/types/cloudflare-bindings";
import type { AdminRole, SettingKey, SiteSettingRecord } from "@/types/cms";
import { nowUtcIso, safeJsonParse } from "@/lib/db/sql-helpers";

const ALLOWED_SETTING_KEYS = new Set<SettingKey>(["general", "donation", "release"]);
const DEFAULT_PUBLIC_KEYS = new Set<SettingKey>(["general", "donation", "release"]);

interface RawSettingRow {
  key: SettingKey;
  value: string;
  description: string | null;
  is_public: number;
  updated_at: string;
  updated_by: string | null;
}

function mapSettingRow(row: RawSettingRow): SiteSettingRecord {
  return {
    key: row.key,
    value: safeJsonParse<Record<string, unknown>>(row.value, {}),
    description: row.description,
    is_public: row.is_public === 1,
    updated_at: row.updated_at,
    updated_by: row.updated_by,
  };
}

export async function getPublicSiteSetting<T = Record<string, unknown>>(
  db: D1Database,
  key: SettingKey,
  defaultValue: T
): Promise<T> {
  const row = await db
    .prepare("SELECT value FROM site_settings WHERE key = ? AND is_public = 1 LIMIT 1")
    .bind(key)
    .first<{ value: string }>();

  if (!row?.value) {
    return defaultValue;
  }

  return safeJsonParse<T>(row.value, defaultValue);
}

export async function getAllSiteSettingsForAdmin(
  db: D1Database,
  actorRole: AdminRole
): Promise<{ settingsMap: Record<string, unknown>; raw: SiteSettingRecord[] }> {
  if (actorRole !== "superadmin" && actorRole !== "admin" && actorRole !== "editor") {
    throw new Error("FORBIDDEN: Akses ditolak.");
  }

  const res = await db
    .prepare("SELECT key, value, description, is_public, updated_at, updated_by FROM site_settings")
    .all<RawSettingRow>();

  const raw = (res.results || []).map(mapSettingRow);
  const settingsMap: Record<string, unknown> = {};
  for (const item of raw) {
    settingsMap[item.key] = item.value;
  }

  return { settingsMap, raw };
}

export async function upsertSiteSetting(
  db: D1Database,
  actorUserId: string,
  actorRole: AdminRole,
  params: {
    key: string;
    value: Record<string, unknown>;
    description?: string | null;
    is_public?: boolean;
    nowMs?: number;
  }
): Promise<SiteSettingRecord> {
  if (actorRole !== "superadmin" && actorRole !== "admin") {
    throw new Error("FORBIDDEN: Peran Editor tidak memiliki izin mengubah pengaturan website.");
  }

  if (!ALLOWED_SETTING_KEYS.has(params.key as SettingKey)) {
    throw new Error("INVALID_INPUT: Key pengaturan harus general, donation, atau release.");
  }

  if (!params.value || typeof params.value !== "object" || Array.isArray(params.value)) {
    throw new Error("INVALID_INPUT: Value pengaturan harus berupa objek JSON.");
  }

  const settingKey = params.key as SettingKey;
  const serializedValue = JSON.stringify(params.value);
  const isPublicInt =
    (typeof params.is_public === "boolean" ? params.is_public : DEFAULT_PUBLIC_KEYS.has(settingKey))
      ? 1
      : 0;
  const now = nowUtcIso(params.nowMs);

  await db
    .prepare(
      `INSERT INTO site_settings (key, value, description, is_public, updated_at, updated_by)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET
         value = excluded.value,
         description = excluded.description,
         is_public = excluded.is_public,
         updated_at = excluded.updated_at,
         updated_by = excluded.updated_by`
    )
    .bind(
      settingKey,
      serializedValue,
      params.description ?? null,
      isPublicInt,
      now,
      actorUserId
    )
    .run();

  const updated = await db
    .prepare("SELECT key, value, description, is_public, updated_at, updated_by FROM site_settings WHERE key = ? LIMIT 1")
    .bind(settingKey)
    .first<RawSettingRow>();

  if (!updated) {
    throw new Error("INTERNAL_ERROR: Gagal membaca pengaturan yang baru disimpan.");
  }
  return mapSettingRow(updated);
}
