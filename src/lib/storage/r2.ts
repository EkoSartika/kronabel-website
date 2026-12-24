import type { R2Bucket, R2ObjectBody } from "@/types/cloudflare-bindings";
import type { AdminRole, MediaItem } from "@/types/cms";
import {
  ALLOWED_MEDIA_MIME_TYPES,
  validateMediaUpload,
} from "@/lib/security/media-validation";

const SAFE_MEDIA_KEY_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;

/**
 * Mengambil binding Cloudflare R2 (`MEDIA_BUCKET`) dari konteks runtime OpenNext,
 * atau menggunakan instance yang disuntikkan saat pengujian.
 */
export async function resolveR2Bucket(injected?: R2Bucket): Promise<R2Bucket | null> {
  if (injected) {
    return injected;
  }

  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const context = await getCloudflareContext({ async: true });
    const bucket = (context?.env as { MEDIA_BUCKET?: R2Bucket } | undefined)?.MEDIA_BUCKET;
    return bucket ?? null;
  } catch {
    return null;
  }
}

/**
 * Memvalidasi dan menormalkan key objek R2 untuk mencegah path traversal,
 * null-byte, backslash, atau subfolder tersembunyi.
 */
export function sanitizeMediaKey(rawName: string | null | undefined): string | null {
  if (!rawName || typeof rawName !== "string") {
    return null;
  }

  const trimmed = rawName.trim();
  if (!trimmed || trimmed.includes("\0")) {
    return null;
  }

  // Tolak karakter pemisah path atau pola traversal sebelum maupun sesudah decode
  let decoded = trimmed;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    return null;
  }

  if (
    trimmed.includes("/") ||
    trimmed.includes("\\") ||
    trimmed.includes("..") ||
    decoded.includes("/") ||
    decoded.includes("\\") ||
    decoded.includes("..")
  ) {
    return null;
  }

  if (!SAFE_MEDIA_KEY_REGEX.test(trimmed)) {
    return null;
  }

  return trimmed;
}

export function buildPublicMediaUrl(key: string): string {
  return `/api/media/${encodeURIComponent(key)}`;
}

export async function listR2Media(bucket: R2Bucket, limit: number = 500): Promise<MediaItem[]> {
  const safeLimit = Math.min(1000, Math.max(1, Math.floor(limit)));
  const listed = await bucket.list({ limit: safeLimit });

  const sorted = [...(listed.objects || [])].sort(
    (a, b) => new Date(b.uploaded).getTime() - new Date(a.uploaded).getTime()
  );

  return sorted.map((obj) => {
    const uploadedIso =
      obj.uploaded instanceof Date ? obj.uploaded.toISOString() : String(obj.uploaded);
    return {
      name: obj.key,
      id: obj.key,
      created_at: uploadedIso,
      updated_at: uploadedIso,
      size: obj.size,
      metadata: {
        size: obj.size,
        mimetype: obj.httpMetadata?.contentType,
      },
      publicUrl: buildPublicMediaUrl(obj.key),
    };
  });
}

export async function uploadR2Media(
  bucket: R2Bucket,
  params: {
    bytes: Uint8Array;
    mimeType: string;
    fileName: string;
    sizeBytes?: number;
    uploadedBy: string;
    nowMs?: number;
  }
): Promise<{ path: string; publicUrl: string; size: number; contentType: string }> {
  const validation = validateMediaUpload({
    bytes: params.bytes,
    mimeType: params.mimeType,
    fileName: params.fileName,
    sizeBytes: params.sizeBytes,
    nowMs: params.nowMs,
  });

  if (!validation.valid || !validation.safeFilename || !validation.detectedFormat) {
    throw new Error(`INVALID_INPUT: ${validation.error || "Berkas media tidak valid."}`);
  }

  const safeKey = sanitizeMediaKey(validation.safeFilename);
  if (!safeKey) {
    throw new Error("INVALID_INPUT: Nama berkas hasil sanitasi tidak memenuhi kebijakan keamanan.");
  }

  // Tolak overwrite berkas yang sudah ada (upsert: false)
  const existing = await bucket.head(safeKey);
  if (existing) {
    throw new Error("CONFLICT: Berkas dengan nama yang sama sudah ada di penyimpanan media.");
  }

  const canonicalMime =
    validation.detectedFormat === "jpeg"
      ? "image/jpeg"
      : validation.detectedFormat === "png"
      ? "image/png"
      : "image/webp";

  await bucket.put(safeKey, params.bytes, {
    httpMetadata: {
      contentType: canonicalMime,
      cacheControl: "public, max-age=31536000, immutable",
    },
    customMetadata: {
      uploadedBy: params.uploadedBy,
      format: validation.detectedFormat,
    },
  });

  return {
    path: safeKey,
    publicUrl: buildPublicMediaUrl(safeKey),
    size: params.bytes.byteLength,
    contentType: canonicalMime,
  };
}

export async function getR2MediaObject(
  bucket: R2Bucket,
  rawFilename: string
): Promise<{
  object: R2ObjectBody;
  headers: Record<string, string>;
} | null> {
  const safeKey = sanitizeMediaKey(rawFilename);
  if (!safeKey) {
    throw new Error("INVALID_INPUT: Nama berkas media tidak valid.");
  }

  const object = await bucket.get(safeKey);
  if (!object) {
    return null;
  }

  const contentType = (object.httpMetadata?.contentType || "").toLowerCase().trim();
  if (!ALLOWED_MEDIA_MIME_TYPES.includes(contentType as (typeof ALLOWED_MEDIA_MIME_TYPES)[number])) {
    throw new Error("FORBIDDEN_MEDIA_TYPE: Tipe konten objek tidak diizinkan untuk disajikan.");
  }

  return {
    object,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": object.httpMetadata?.cacheControl || "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      ETag: object.httpEtag || object.etag,
    },
  };
}

export async function deleteR2MediaObject(
  bucket: R2Bucket,
  rawFilename: string,
  actorRole: AdminRole
): Promise<boolean> {
  if (actorRole !== "superadmin" && actorRole !== "admin") {
    throw new Error("FORBIDDEN: Peran Editor tidak memiliki izin untuk menghapus berkas media.");
  }

  const safeKey = sanitizeMediaKey(rawFilename);
  if (!safeKey) {
    throw new Error("INVALID_INPUT: Nama berkas media tidak valid.");
  }

  const existing = await bucket.head(safeKey);
  if (!existing) {
    return false;
  }

  await bucket.delete(safeKey);
  return true;
}
