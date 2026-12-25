import type { D1Database } from "@/types/cloudflare-bindings";
import type {
  AdminRole,
  ContentStatus,
  FeedbackRecord,
  SettingKey,
} from "@/types/cms";
import { isValidEmailFormat, nowUtcIso } from "@/lib/db/sql-helpers";
import { sanitizeMediaKey } from "@/lib/storage/r2";
import { ALLOWED_MEDIA_EXTENSIONS } from "@/lib/security/media-validation";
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
const MAX_MEDIA_KEY_LENGTH = 128;

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function sha256HexSync(input: string): string {
  const utf8 = new TextEncoder().encode(input);
  const bitLen = utf8.length * 8;
  const paddedLen = Math.ceil((utf8.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(utf8);
  padded[utf8.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Uint32Array(64);
  const rotr = (n: number, x: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(7, w[i - 15]) ^ rotr(18, w[i - 15]) ^ (w[i - 15] >>> 3);
      const s1 = rotr(17, w[i - 2]) ^ rotr(19, w[i - 2]) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (hh + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0;
    h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0;
    h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0;
    h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0;
    h[7] = (h[7] + hh) >>> 0;
  }

  return Array.from(h)
    .map((word) => word.toString(16).padStart(8, "0"))
    .join("");
}

export interface LegacyMediaKeyNormalizationResult {
  ok: boolean;
  rawKey: string;
  normalizedKey?: string;
  transformed: boolean;
  error?: string;
}

export interface LegacyMediaNormalizationTracker {
  normalizedToRaw: Map<string, string>;
  collisions: Array<{ normalizedKey: string; firstRawKey: string; secondRawKey: string }>;
  invalidKeys: Array<{ rawKey: string; error: string }>;
}

export function createLegacyMediaNormalizationTracker(): LegacyMediaNormalizationTracker {
  return {
    normalizedToRaw: new Map<string, string>(),
    collisions: [],
    invalidKeys: [],
  };
}

/**
 * Menormalisasi key media legacy dari bucket Supabase `website-media` secara deterministik
 * agar kompatibel dengan `sanitizeMediaKey()`, bebas path traversal/separator, <= 128 karakter,
 * mempertahankan ekstensi gambar yang sah, serta menyertakan hash SHA-256 saat ditransformasi.
 */
export function normalizeLegacyMediaKey(
  rawInput: string,
  options?: { hashFn?: (input: string) => string }
): LegacyMediaKeyNormalizationResult {
  if (typeof rawInput !== "string" || !rawInput.trim()) {
    return { ok: false, rawKey: String(rawInput ?? ""), transformed: false, error: "Key media kosong." };
  }

  let decoded = rawInput.trim();
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    return {
      ok: false,
      rawKey: rawInput,
      transformed: false,
      error: "Encoding URL key media tidak valid.",
    };
  }

  if (decoded.includes("\0")) {
    return {
      ok: false,
      rawKey: decoded,
      transformed: false,
      error: "Key media mengandung karakter null-byte yang dilarang.",
    };
  }

  const stripped = decoded.replace(/^\/+/, "").trim();
  if (!stripped) {
    return { ok: false, rawKey: decoded, transformed: false, error: "Key media kosong." };
  }

  // Tolak segmen traversal `..` eksplisit maupun tersembunyi
  if (/(^|[\\/])\.\.([\\/]|$)/.test(stripped) || stripped.includes("..")) {
    return {
      ok: false,
      rawKey: decoded,
      transformed: false,
      error: `Key media '${decoded}' mengandung pola path traversal '..' yang dilarang.`,
    };
  }

  const lastDot = stripped.lastIndexOf(".");
  if (lastDot <= 0 || lastDot === stripped.length - 1) {
    return {
      ok: false,
      rawKey: decoded,
      transformed: false,
      error: `Key media '${decoded}' tidak memiliki ekstensi berkas gambar yang valid.`,
    };
  }

  const rawStem = stripped.slice(0, lastDot);
  const rawExt = stripped.slice(lastDot + 1).toLowerCase();
  if (
    !ALLOWED_MEDIA_EXTENSIONS.includes(rawExt as (typeof ALLOWED_MEDIA_EXTENSIONS)[number])
  ) {
    return {
      ok: false,
      rawKey: decoded,
      transformed: false,
      error: `Ekstensi '.${rawExt}' pada '${decoded}' tidak diizinkan (wajib jpg, jpeg, png, atau webp).`,
    };
  }

  // Jika key sudah bersih sesuai sanitizeMediaKey() dengan ekstensi lowercase sah, pertahankan
  const directValid = sanitizeMediaKey(`${rawStem}.${rawExt}`);
  if (directValid && rawStem + "." + rawExt === stripped && rawExt === stripped.slice(lastDot + 1)) {
    return {
      ok: true,
      rawKey: stripped,
      normalizedKey: directValid,
      transformed: false,
    };
  }

  // Transformasi deterministik: NFKD, ASCII-safe, rata subfolder, hash anti-benturan
  const cleanStem = rawStem
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[\\/]+/g, "-")
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[._-]+|[._-]+$/g, "");

  let safeBase = cleanStem || "media";
  if (!/^[a-z0-9]/.test(safeBase)) {
    safeBase = `m-${safeBase}`;
  }

  const hashHex = (options?.hashFn ? options.hashFn(stripped) : sha256HexSync(stripped))
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 8) || "00000000";

  const suffix = `-${hashHex}.${rawExt}`;
  const maxStemLen = MAX_MEDIA_KEY_LENGTH - suffix.length;
  let truncatedStem = safeBase.slice(0, Math.max(1, maxStemLen)).replace(/[._-]+$/g, "");
  if (!truncatedStem || !/^[a-z0-9]/.test(truncatedStem)) {
    truncatedStem = "media";
  }

  const candidate = `${truncatedStem}${suffix}`;
  const verified = sanitizeMediaKey(candidate);
  if (!verified) {
    return {
      ok: false,
      rawKey: decoded,
      transformed: true,
      error: `Gagal menghasilkan key R2 aman untuk '${decoded}'.`,
    };
  }

  return {
    ok: true,
    rawKey: stripped,
    normalizedKey: verified,
    transformed: true,
  };
}

/**
 * Memvalidasi daftar key media legacy sekaligus mendeteksi potensi collision hasil normalisasi
 * tanpa pernah menimpa atau menggabungkan dua objek sumber yang berbeda.
 */
export function normalizeAndValidateLegacyMediaKeys(
  rawKeys: readonly string[],
  options?: { hashFn?: (input: string) => string }
): {
  mappings: Array<{ rawKey: string; normalizedKey: string; transformed: boolean }>;
  collisions: Array<{ normalizedKey: string; firstRawKey: string; secondRawKey: string }>;
  errors: string[];
} {
  const seenNormalized = new Map<string, string>();
  const mappings: Array<{ rawKey: string; normalizedKey: string; transformed: boolean }> = [];
  const collisions: Array<{ normalizedKey: string; firstRawKey: string; secondRawKey: string }> = [];
  const errors: string[] = [];

  for (const raw of rawKeys) {
    const res = normalizeLegacyMediaKey(raw, options);
    if (!res.ok || !res.normalizedKey) {
      errors.push(res.error || `Key '${raw}' tidak valid.`);
      continue;
    }

    const existingRaw = seenNormalized.get(res.normalizedKey);
    if (existingRaw !== undefined && existingRaw !== res.rawKey) {
      collisions.push({
        normalizedKey: res.normalizedKey,
        firstRawKey: existingRaw,
        secondRawKey: res.rawKey,
      });
      errors.push(
        `COLLISION media key '${res.normalizedKey}': objek '${existingRaw}' dan '${res.rawKey}' menghasilkan key yang sama.`
      );
      continue;
    }

    if (existingRaw === undefined) {
      seenNormalized.set(res.normalizedKey, res.rawKey);
      mappings.push({
        rawKey: res.rawKey,
        normalizedKey: res.normalizedKey,
        transformed: res.transformed,
      });
    }
  }

  return { mappings, collisions, errors };
}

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

export interface ProductionConflictReportItem {
  table: string;
  identifier: string;
  conflictType?: string;
  existingMatchesBundle: boolean;
  differingColumns?: string[];
  detail: string;
}

function redactSensitiveConflictText(text: string): string {
  return String(text || "")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[REDACTED_EMAIL]")
    .replace(/(\$pbkdf2\$[^\s"',;]+|\$2[aby]\$[^\s"',;]+|!CF_ACCESS_MANAGED!)/g, "[REDACTED_HASH]")
    .replace(/\b[0-9a-f]{40,}\b/gi, "[REDACTED_HEX]");
}

function jsonStringsEqualNormalized(rawA: string | null | undefined, rawB: string | null | undefined): boolean {
  try {
    const parsedA = JSON.parse(rawA || "");
    const parsedB = JSON.parse(rawB || "");
    const sortDeep = (val: unknown): unknown => {
      if (Array.isArray(val)) return val.map(sortDeep);
      if (val && typeof val === "object") {
        const sorted: Record<string, unknown> = {};
        for (const k of Object.keys(val as Record<string, unknown>).sort()) {
          sorted[k] = sortDeep((val as Record<string, unknown>)[k]);
        }
        return sorted;
      }
      return val;
    };
    return JSON.stringify(sortDeep(parsedA)) === JSON.stringify(sortDeep(parsedB));
  } catch {
    return (rawA ?? null) === (rawB ?? null);
  }
}

export interface ProductionExecutionManifest {
  insertedAdminUserIds: string[];
  insertedSettingKeys: SettingKey[];
  insertedContentKeys: string[];
  insertedHistoryIds: string[];
  insertedFeedbackIds: string[];
  foreignKeyFixupsToNull: number;
  skippedConflicts?: ProductionConflictReportItem[];
}

function normalizeIsoOrNow(raw: unknown, fallbackIso: string): string {
  if (typeof raw !== "string" || !raw.trim()) return fallbackIso;
  const parsed = new Date(raw.trim());
  return Number.isNaN(parsed.getTime()) ? fallbackIso : parsed.toISOString();
}

export function rewriteLegacyMediaUrlsInValue(
  input: unknown,
  collectedMediaKeys: Set<string>,
  tracker?: LegacyMediaNormalizationTracker
): { value: unknown; rewriteCount: number } {
  if (typeof input === "string") {
    let count = 0;
    const updated = input.replace(LEGACY_MEDIA_URL_REGEX, (_full, encodedFile: string) => {
      const normalized = normalizeLegacyMediaKey(encodedFile);
      if (!normalized.ok || !normalized.normalizedKey) {
        if (tracker) {
          tracker.invalidKeys.push({
            rawKey: encodedFile,
            error: normalized.error || "Key media legacy tidak valid.",
          });
        } else {
          throw new Error(normalized.error || "Key media legacy tidak valid.");
        }
        return _full;
      }

      const finalKey = normalized.normalizedKey;
      if (tracker) {
        const prevRaw = tracker.normalizedToRaw.get(finalKey);
        if (prevRaw !== undefined && prevRaw !== normalized.rawKey) {
          tracker.collisions.push({
            normalizedKey: finalKey,
            firstRawKey: prevRaw,
            secondRawKey: normalized.rawKey,
          });
        } else if (prevRaw === undefined) {
          tracker.normalizedToRaw.set(finalKey, normalized.rawKey);
        }
      }

      collectedMediaKeys.add(finalKey);
      count += 1;
      return `/api/media/${encodeURIComponent(finalKey)}`;
    });
    return { value: updated, rewriteCount: count };
  }

  if (Array.isArray(input)) {
    let total = 0;
    const next = input.map((item) => {
      const res = rewriteLegacyMediaUrlsInValue(item, collectedMediaKeys, tracker);
      total += res.rewriteCount;
      return res.value;
    });
    return { value: next, rewriteCount: total };
  }

  if (input && typeof input === "object") {
    let total = 0;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      const res = rewriteLegacyMediaUrlsInValue(v, collectedMediaKeys, tracker);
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
  const mediaTracker = createLegacyMediaNormalizationTracker();
  let rewrittenUrlCount = 0;

  const adminUsers: NormalizedAdminSeedRow[] = [];
  const seenAdminIds = new Set<string>();
  const seenAdminEmails = new Set<string>();
  const seenAdminUsernames = new Set<string>();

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
    if (seenAdminIds.has(id) || seenAdminEmails.has(email) || seenAdminUsernames.has(username)) {
      validationErrors.push(`admin_users[${i}]: Duplikasi ID, email, atau username administrator.`);
      continue;
    }

    seenAdminIds.add(id);
    seenAdminEmails.add(email);
    seenAdminUsernames.add(username);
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
    const rewritten = rewriteLegacyMediaUrlsInValue(parsedVal, mediaKeys, mediaTracker);
    rewrittenUrlCount += rewritten.rewriteCount;

    if (
      key === "general" &&
      typeof (rewritten.value as Record<string, unknown>).siteUrl === "string" &&
      String((rewritten.value as Record<string, unknown>).siteUrl).includes("vercel.app")
    ) {
      warnings.push("site_settings.general.siteUrl masih menunjuk vercel.app; perbarui ke https://kronabel.my.id saat cutover.");
    }
    if (key === "release") {
      const relObj = rewritten.value as Record<string, unknown>;
      if (relObj.latestVersion && relObj.latestVersion !== "1.2.5") {
        warnings.push(`site_settings.release.latestVersion masih '${String(relObj.latestVersion)}', bukan '1.2.5'.`);
      }
      if ("portable" in relObj) {
        warnings.push("site_settings.release masih mengandung key 'portable' yang sudah dihapus sejak v1.2.5.");
      }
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

    const rewritten = rewriteLegacyMediaUrlsInValue(parsedContent, mediaKeys, mediaTracker);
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

    const rewritten = rewriteLegacyMediaUrlsInValue(parsedContent, mediaKeys, mediaTracker);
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

  for (const invalidMedia of mediaTracker.invalidKeys) {
    validationErrors.push(`media[${invalidMedia.rawKey}]: ${invalidMedia.error}`);
  }
  for (const collision of mediaTracker.collisions) {
    validationErrors.push(
      `media_collision[${collision.normalizedKey}]: Dua objek berbeda ('${collision.firstRawKey}' dan '${collision.secondRawKey}') menghasilkan key normalisasi yang sama.`
    );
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

  const skippedConflicts: ProductionConflictReportItem[] = [];
  const insertedAdminUserIds: string[] = [];
  for (const admin of validated.adminUsers) {
    const res = await db
      .prepare(
        `INSERT INTO admin_users (
           id, email, username, password_hash, password_salt, password_algo,
           role, is_active, must_reset_password, token_version, created_at, updated_at
         ) VALUES (?, ?, ?, '!CF_ACCESS_MANAGED!', 'none', 'cloudflare-access-rs256', ?, ?, 0, 1, ?, ?)
         ON CONFLICT DO NOTHING`
      )
      .bind(admin.id, admin.email, admin.username, admin.role, admin.is_active, admin.created_at, admin.updated_at)
      .run();
    if (Number(res.meta?.changes ?? 0) > 0) {
      insertedAdminUserIds.push(admin.id);
    } else {
      const existingMatches = await db
        .prepare(
          `SELECT id, email, username, password_hash, password_salt, password_algo,
                  role, is_active, must_reset_password, token_version, created_at, updated_at
           FROM admin_users
           WHERE id = ? OR email = ? OR username = ?`
        )
        .bind(admin.id, admin.email, admin.username)
        .all<{
          id: string;
          email: string;
          username: string;
          password_hash: string;
          password_salt: string;
          password_algo: string;
          role: string;
          is_active: number;
          must_reset_password: number;
          token_version: number;
          created_at: string;
          updated_at: string;
        }>();
      const rows = existingMatches.results || [];
      const primary = rows[0];
      const conflictTypes: string[] = [];
      for (const r of rows) {
        if (r.id === admin.id) conflictTypes.push("PRIMARY_KEY");
        if (r.email.toLowerCase() === admin.email.toLowerCase() && r.id !== admin.id) conflictTypes.push("UNIQUE_EMAIL");
        if (r.username === admin.username && r.id !== admin.id) conflictTypes.push("UNIQUE_USERNAME");
      }

      const differingColumns: string[] = [];
      if (primary) {
        if (primary.id !== admin.id) differingColumns.push("id");
        if (primary.email.toLowerCase() !== admin.email.toLowerCase()) differingColumns.push("email");
        if (primary.username !== admin.username) differingColumns.push("username");
        if (primary.password_hash !== "!CF_ACCESS_MANAGED!") differingColumns.push("password_hash");
        if (primary.password_salt !== "none") differingColumns.push("password_salt");
        if (primary.password_algo !== "cloudflare-access-rs256") differingColumns.push("password_algo");
        if (primary.role !== admin.role) differingColumns.push("role");
        if (Number(primary.is_active) !== admin.is_active) differingColumns.push("is_active");
        if (Number(primary.must_reset_password) !== 0) differingColumns.push("must_reset_password");
        if (Number(primary.token_version) !== 1) differingColumns.push("token_version");
        if (primary.created_at !== admin.created_at) differingColumns.push("created_at");
        if (primary.updated_at !== admin.updated_at) differingColumns.push("updated_at");
      }
      const matches = Boolean(primary && rows.length === 1 && differingColumns.length === 0);
      skippedConflicts.push({
        table: "admin_users",
        identifier: admin.id,
        conflictType: Array.from(new Set(conflictTypes)).join(",") || "UNIQUE_CONSTRAINT",
        existingMatchesBundle: matches,
        differingColumns,
        detail: primary
          ? `Baris existing id=${primary.id}, role=${primary.role}, diff=[${differingColumns.join(",")}]`
          : "Konflik UNIQUE tanpa baris terdeteksi",
      });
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
    } else {
      const existing = await db
        .prepare("SELECT key, value, description, is_public, updated_at, updated_by FROM site_settings WHERE key = ? LIMIT 1")
        .bind(st.key)
        .first<{
          key: string;
          value: string;
          description: string | null;
          is_public: number;
          updated_at: string;
          updated_by: string | null;
        }>();
      const differingColumns: string[] = [];
      if (existing) {
        if (!jsonStringsEqualNormalized(existing.value, st.valueJson)) differingColumns.push("value");
        if ((existing.description ?? null) !== (st.description ?? null)) differingColumns.push("description");
        if (Number(existing.is_public) !== st.is_public) differingColumns.push("is_public");
        if (existing.updated_at !== st.updated_at) differingColumns.push("updated_at");
        if ((existing.updated_by ?? null) !== (resolvedBy ?? null)) differingColumns.push("updated_by");
      }
      const matches = Boolean(existing && differingColumns.length === 0);
      skippedConflicts.push({
        table: "site_settings",
        identifier: st.key,
        conflictType: "PRIMARY_KEY",
        existingMatchesBundle: matches,
        differingColumns,
        detail: matches
          ? "Identik dengan bundle"
          : `Nilai/metadata site_settings lama berbeda pada kolom [${differingColumns.join(",")}]`,
      });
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
    } else {
      const existing = await db
        .prepare(
          "SELECT key, page, section, title, content, status, updated_at, updated_by FROM site_content WHERE key = ? LIMIT 1"
        )
        .bind(sc.key)
        .first<{
          key: string;
          page: string;
          section: string;
          title: string | null;
          content: string;
          status: string;
          updated_at: string;
          updated_by: string | null;
        }>();
      const differingColumns: string[] = [];
      if (existing) {
        if (existing.page !== sc.page) differingColumns.push("page");
        if (existing.section !== sc.section) differingColumns.push("section");
        if ((existing.title ?? null) !== (sc.title ?? null)) differingColumns.push("title");
        if (!jsonStringsEqualNormalized(existing.content, sc.contentJson)) differingColumns.push("content");
        if (existing.status !== sc.status) differingColumns.push("status");
        if (existing.updated_at !== sc.updated_at) differingColumns.push("updated_at");
        if ((existing.updated_by ?? null) !== (resolvedBy ?? null)) differingColumns.push("updated_by");
      }
      const matches = Boolean(existing && differingColumns.length === 0);
      skippedConflicts.push({
        table: "site_content",
        identifier: sc.key,
        conflictType: "PRIMARY_KEY",
        existingMatchesBundle: matches,
        differingColumns,
        detail: matches
          ? "Identik dengan bundle"
          : `Konten/metadata site_content lama berbeda pada kolom [${differingColumns.join(",")}]`,
      });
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
    } else {
      const existing = await db
        .prepare(
          "SELECT id, content_key, page, section, content, status, changed_by, created_at FROM content_history WHERE id = ? LIMIT 1"
        )
        .bind(ch.id)
        .first<{
          id: string;
          content_key: string;
          page: string;
          section: string;
          content: string;
          status: string;
          changed_by: string | null;
          created_at: string;
        }>();
      const differingColumns: string[] = [];
      if (existing) {
        if (existing.content_key !== ch.content_key) differingColumns.push("content_key");
        if (existing.page !== ch.page) differingColumns.push("page");
        if (existing.section !== ch.section) differingColumns.push("section");
        if (!jsonStringsEqualNormalized(existing.content, ch.contentJson)) differingColumns.push("content");
        if (existing.status !== ch.status) differingColumns.push("status");
        if ((existing.changed_by ?? null) !== (resolvedBy ?? null)) differingColumns.push("changed_by");
        if (existing.created_at !== ch.created_at) differingColumns.push("created_at");
      }
      const matches = Boolean(existing && differingColumns.length === 0);
      skippedConflicts.push({
        table: "content_history",
        identifier: ch.id,
        conflictType: "PRIMARY_KEY",
        existingMatchesBundle: matches,
        differingColumns,
        detail: matches
          ? "Identik dengan bundle"
          : `Baris content_history lama berbeda pada kolom [${differingColumns.join(",")}]`,
      });
    }
  }

  const fbSnapshot = await readD1FeedbackSnapshot(db);
  const parsedForPlan = parseFeedbackExportContent(JSON.stringify(validated.feedbackRows));
  const validatedForPlan = validateAndNormalizeFeedbackExport(parsedForPlan);
  const fbPlan = buildFeedbackDryRunPlan(validatedForPlan, fbSnapshot);
  const fbExec = await executeFeedbackImportOnD1(db, fbPlan);

  const feedbackById = new Map(validated.feedbackRows.map((fb) => [fb.id, fb]));
  for (const skippedId of fbExec.skippedExistingIds) {
    const fb = feedbackById.get(skippedId);
    if (!fb) continue;
    const existing = await db
      .prepare(
        `SELECT id, name, email, category, message, status, ip_hash, user_agent, created_at, updated_at
         FROM feedback WHERE id = ? LIMIT 1`
      )
      .bind(fb.id)
      .first<{
        id: string;
        name: string | null;
        email: string | null;
        category: string;
        message: string;
        status: string;
        ip_hash: string | null;
        user_agent: string | null;
        created_at: string;
        updated_at: string;
      }>();
    const differingColumns: string[] = [];
    if (existing) {
      if ((existing.name ?? null) !== (fb.name ?? null)) differingColumns.push("name");
      if ((existing.email ?? null) !== (fb.email ?? null)) differingColumns.push("email");
      if (existing.category !== fb.category) differingColumns.push("category");
      if (existing.message !== fb.message) differingColumns.push("message");
      if (existing.status !== fb.status) differingColumns.push("status");
      if ((existing.ip_hash ?? null) !== (fb.ip_hash ?? null)) differingColumns.push("ip_hash");
      if ((existing.user_agent ?? null) !== (fb.user_agent ?? null)) differingColumns.push("user_agent");
      if (existing.created_at !== fb.created_at) differingColumns.push("created_at");
      if (existing.updated_at !== fb.updated_at) differingColumns.push("updated_at");
    }
    const matches = Boolean(existing && differingColumns.length === 0);
    skippedConflicts.push({
      table: "feedback",
      identifier: fb.id,
      conflictType: "PRIMARY_KEY",
      existingMatchesBundle: matches,
      differingColumns,
      detail: matches
        ? "Identik dengan bundle"
        : `Baris feedback lama berbeda pada kolom [${differingColumns.join(",")}]`,
    });
  }

  const sanitizedConflicts = skippedConflicts.map((item) => ({
    ...item,
    detail: redactSensitiveConflictText(item.detail),
  }));

  return {
    insertedAdminUserIds,
    insertedSettingKeys,
    insertedContentKeys,
    insertedHistoryIds,
    insertedFeedbackIds: fbExec.insertedIds,
    foreignKeyFixupsToNull,
    skippedConflicts: sanitizedConflicts,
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
