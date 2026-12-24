import type { D1Database } from "@/types/cloudflare-bindings";
import { sanitizeMediaKey } from "@/lib/storage/r2";

const MEDIA_URL_REFERENCE_REGEX =
  /(?:https?:\/\/[^\s"'`<>]+)?\/api\/media\/([^\s"'`<>?#)]+)/gi;

function normalizeCandidateMediaKey(rawValue: string): string | null {
  const trimmed = rawValue.trim();
  if (!trimmed) {
    return null;
  }

  let decoded = trimmed;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    decoded = trimmed;
  }

  return sanitizeMediaKey(decoded) ?? sanitizeMediaKey(trimmed);
}

/**
 * Mengekstrak seluruh key R2 yang dirujuk oleh struktur nilai JSON konten/pengaturan,
 * baik melalui path `/api/media/<key>`, URL penuh `https://.../api/media/<key>`,
 * maupun string daun yang sama persis dengan key media valid.
 */
export function extractMediaKeysFromJsonValue(
  value: unknown,
  collected: Set<string> = new Set<string>()
): Set<string> {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) {
      return collected;
    }

    MEDIA_URL_REFERENCE_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = MEDIA_URL_REFERENCE_REGEX.exec(trimmed)) !== null) {
      const candidate = normalizeCandidateMediaKey(match[1] || "");
      if (candidate) {
        collected.add(candidate);
      }
    }

    const directKey = normalizeCandidateMediaKey(trimmed);
    if (directKey && /\.(?:jpg|jpeg|png|webp)$/i.test(directKey)) {
      collected.add(directKey);
    }

    return collected;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      extractMediaKeysFromJsonValue(item, collected);
    }
    return collected;
  }

  if (value && typeof value === "object") {
    for (const entry of Object.values(value as Record<string, unknown>)) {
      extractMediaKeysFromJsonValue(entry, collected);
    }
  }

  return collected;
}

interface ContentRefRow {
  key: string;
  status: string;
  content: string;
}

interface SettingRefRow {
  key: string;
  value: string;
}

/**
 * Membaca seluruh referensi media dari tabel `site_content` (published & draft)
 * serta `site_settings` secara fail-closed. Kegagalan kueri atau JSON rusak
 * akan melempar error agar penghapusan media tidak pernah mengasumsikan objek bebas pakai.
 */
export async function findAllMediaReferencesInD1(
  db: D1Database
): Promise<Map<string, string[]>> {
  let contentRows: ContentRefRow[];
  let settingRows: SettingRefRow[];

  try {
    const [contentRes, settingRes] = await Promise.all([
      db
        .prepare("SELECT key, status, content FROM site_content")
        .all<ContentRefRow>(),
      db
        .prepare("SELECT key, value FROM site_settings")
        .all<SettingRefRow>(),
    ]);
    contentRows = contentRes.results || [];
    settingRows = settingRes.results || [];
  } catch (err: unknown) {
    throw new Error(
      `REFERENCE_CHECK_FAILED: Gagal memeriksa referensi media di database (${
        err instanceof Error ? err.message : String(err)
      }).`
    );
  }

  const refMap = new Map<string, string[]>();

  const registerRef = (mediaKey: string, sourceLabel: string) => {
    const existing = refMap.get(mediaKey);
    if (existing) {
      if (!existing.includes(sourceLabel)) {
        existing.push(sourceLabel);
      }
    } else {
      refMap.set(mediaKey, [sourceLabel]);
    }
  };

  for (const row of contentRows) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(row.content);
    } catch {
      throw new Error(
        `REFERENCE_CHECK_FAILED: Konten JSON '${row.key}' tidak dapat diurai saat memeriksa referensi media.`
      );
    }

    const keys = extractMediaKeysFromJsonValue(parsed);
    const label = `site_content:${row.key} (${row.status})`;
    for (const k of keys) {
      registerRef(k, label);
    }
  }

  for (const row of settingRows) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(row.value);
    } catch {
      throw new Error(
        `REFERENCE_CHECK_FAILED: Pengaturan JSON '${row.key}' tidak dapat diurai saat memeriksa referensi media.`
      );
    }

    const keys = extractMediaKeysFromJsonValue(parsed);
    const label = `site_settings:${row.key}`;
    for (const k of keys) {
      registerRef(k, label);
    }
  }

  return refMap;
}

/**
 * Mengembalikan daftar sumber D1 (`site_content` published/draft & `site_settings`)
 * yang masih merujuk pada key media tertentu.
 */
export async function findMediaReferencesInD1(
  db: D1Database,
  rawKey: string
): Promise<string[]> {
  const safeKey = sanitizeMediaKey(rawKey);
  if (!safeKey) {
    throw new Error("INVALID_INPUT: Nama berkas media tidak valid.");
  }

  const refMap = await findAllMediaReferencesInD1(db);
  return refMap.get(safeKey) || [];
}
