export const ALLOWED_MEDIA_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const ALLOWED_MEDIA_EXTENSIONS = ["jpg", "jpeg", "png", "webp"] as const;
export const MAX_MEDIA_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export type ValidatedImageFormat = "jpeg" | "png" | "webp";

export interface MediaValidationResult {
  valid: boolean;
  error?: string;
  detectedFormat?: ValidatedImageFormat;
  extension?: string;
  safeFilename?: string;
}

/**
 * Mendeteksi format gambar asli berdasarkan magic bytes biner.
 * Menolak SVG, HTML, skrip, EXE, atau file yang menyamar sebagai gambar.
 */
export function detectImageMagicFormat(bytes: Uint8Array): ValidatedImageFormat | null {
  if (!bytes || bytes.length < 12) {
    return null;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "png";
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpeg";
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "webp";
  }

  return null;
}

/**
 * Validasi berlapis upload media: ukuran, MIME, ekstensi, magic bytes, dan penamaan aman.
 */
export function validateMediaUpload(params: {
  bytes: Uint8Array;
  mimeType: string;
  fileName: string;
  sizeBytes?: number;
  nowMs?: number;
}): MediaValidationResult {
  const { bytes, mimeType, fileName } = params;
  const actualSize = typeof params.sizeBytes === "number" ? params.sizeBytes : bytes.byteLength;

  if (actualSize <= 0 || bytes.byteLength <= 0) {
    return { valid: false, error: "Berkas gambar kosong atau rusak." };
  }

  if (actualSize > MAX_MEDIA_FILE_SIZE_BYTES) {
    return { valid: false, error: "Ukuran berkas melebihi batas maksimal 5 MB." };
  }

  const cleanMime = (mimeType || "").toLowerCase().trim();
  if (!ALLOWED_MEDIA_MIME_TYPES.includes(cleanMime as (typeof ALLOWED_MEDIA_MIME_TYPES)[number])) {
    return {
      valid: false,
      error: "Tipe berkas tidak didukung. Harap unggah gambar JPG, PNG, atau WebP.",
    };
  }

  const extension = (fileName || "").split(".").pop()?.toLowerCase().trim() ?? "";
  if (!ALLOWED_MEDIA_EXTENSIONS.includes(extension as (typeof ALLOWED_MEDIA_EXTENSIONS)[number])) {
    return {
      valid: false,
      error: "Ekstensi berkas tidak diizinkan. Gunakan .jpg, .jpeg, .png, atau .webp.",
    };
  }

  const detectedFormat = detectImageMagicFormat(bytes);
  if (!detectedFormat) {
    return {
      valid: false,
      error: "Isi berkas bukan gambar JPG, PNG, atau WebP yang sah (magic bytes ditolak).",
    };
  }

  // Pastikan MIME type, ekstensi, dan magic bytes konsisten satu sama lain
  const mimeFormatMap: Record<string, ValidatedImageFormat> = {
    "image/jpeg": "jpeg",
    "image/png": "png",
    "image/webp": "webp",
  };
  const extFormatMap: Record<string, ValidatedImageFormat> = {
    jpg: "jpeg",
    jpeg: "jpeg",
    png: "png",
    webp: "webp",
  };

  if (mimeFormatMap[cleanMime] !== detectedFormat || extFormatMap[extension] !== detectedFormat) {
    return {
      valid: false,
      error: "Format konten biner berkas tidak sesuai dengan tipe atau ekstensi file.",
    };
  }

  const rawBase = (fileName || "")
    .replace(/\.[^/.]+$/, "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);

  const safeBase = rawBase || "media";
  const timestamp = params.nowMs ?? Date.now();
  const safeFilename = `${timestamp}-${safeBase}.${extension}`;

  return {
    valid: true,
    detectedFormat,
    extension,
    safeFilename,
  };
}
