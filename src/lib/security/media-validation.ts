export const ALLOWED_MEDIA_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const ALLOWED_MEDIA_EXTENSIONS = ["jpg", "jpeg", "png", "webp"] as const;
export const MAX_MEDIA_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_MEDIA_MULTIPART_REQUEST_BYTES = MAX_MEDIA_FILE_SIZE_BYTES + 256 * 1024;

export type ValidatedImageFormat = "jpeg" | "png" | "webp";

export interface MediaValidationResult {
  valid: boolean;
  error?: string;
  errorCode?: "PAYLOAD_TOO_LARGE" | "INVALID_INPUT";
  detectedFormat?: ValidatedImageFormat;
  extension?: string;
  safeFilename?: string;
}

const MIME_FORMAT_MAP: Record<string, ValidatedImageFormat> = {
  "image/jpeg": "jpeg",
  "image/png": "png",
  "image/webp": "webp",
};

const EXT_FORMAT_MAP: Record<string, ValidatedImageFormat> = {
  jpg: "jpeg",
  jpeg: "jpeg",
  png: "png",
  webp: "webp",
};

/**
 * Validasi awal metadata berkas media (ukuran, MIME, ekstensi, dan kesesuaian keduanya)
 * sebelum membaca seluruh buffer biner ke memori.
 */
export function validateMediaMetadata(params: {
  mimeType: string;
  fileName: string;
  sizeBytes: number;
}): {
  valid: boolean;
  error?: string;
  errorCode?: "PAYLOAD_TOO_LARGE" | "INVALID_INPUT";
  expectedFormat?: ValidatedImageFormat;
  extension?: string;
  cleanMime?: string;
} {
  const { mimeType, fileName, sizeBytes } = params;

  if (typeof sizeBytes !== "number" || !Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return {
      valid: false,
      errorCode: "INVALID_INPUT",
      error: "Berkas gambar kosong atau rusak.",
    };
  }

  if (sizeBytes > MAX_MEDIA_FILE_SIZE_BYTES) {
    return {
      valid: false,
      errorCode: "PAYLOAD_TOO_LARGE",
      error: "Ukuran berkas melebihi batas maksimal 5 MB.",
    };
  }

  const cleanMime = (mimeType || "").toLowerCase().trim();
  if (!ALLOWED_MEDIA_MIME_TYPES.includes(cleanMime as (typeof ALLOWED_MEDIA_MIME_TYPES)[number])) {
    return {
      valid: false,
      errorCode: "INVALID_INPUT",
      error: "Tipe berkas tidak didukung. Harap unggah gambar JPG, PNG, atau WebP.",
    };
  }

  const extension = (fileName || "").split(".").pop()?.toLowerCase().trim() ?? "";
  if (!ALLOWED_MEDIA_EXTENSIONS.includes(extension as (typeof ALLOWED_MEDIA_EXTENSIONS)[number])) {
    return {
      valid: false,
      errorCode: "INVALID_INPUT",
      error: "Ekstensi berkas tidak diizinkan. Gunakan .jpg, .jpeg, .png, atau .webp.",
    };
  }

  const mimeFormat = MIME_FORMAT_MAP[cleanMime];
  const extFormat = EXT_FORMAT_MAP[extension];
  if (!mimeFormat || !extFormat || mimeFormat !== extFormat) {
    return {
      valid: false,
      errorCode: "INVALID_INPUT",
      error: "Ekstensi berkas tidak sesuai dengan tipe MIME gambar.",
    };
  }

  return {
    valid: true,
    expectedFormat: mimeFormat,
    extension,
    cleanMime,
  };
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

  if (!bytes || bytes.byteLength <= 0) {
    return { valid: false, errorCode: "INVALID_INPUT", error: "Berkas gambar kosong atau rusak." };
  }

  if (bytes.byteLength > MAX_MEDIA_FILE_SIZE_BYTES) {
    return {
      valid: false,
      errorCode: "PAYLOAD_TOO_LARGE",
      error: "Ukuran berkas melebihi batas maksimal 5 MB.",
    };
  }

  const metadataCheck = validateMediaMetadata({
    mimeType,
    fileName,
    sizeBytes: actualSize,
  });
  if (!metadataCheck.valid || !metadataCheck.expectedFormat || !metadataCheck.extension) {
    return {
      valid: false,
      errorCode: metadataCheck.errorCode || "INVALID_INPUT",
      error: metadataCheck.error,
    };
  }

  const detectedFormat = detectImageMagicFormat(bytes);
  if (!detectedFormat) {
    return {
      valid: false,
      errorCode: "INVALID_INPUT",
      error: "Isi berkas bukan gambar JPG, PNG, atau WebP yang sah (magic bytes ditolak).",
    };
  }

  if (metadataCheck.expectedFormat !== detectedFormat) {
    return {
      valid: false,
      errorCode: "INVALID_INPUT",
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
  const safeFilename = `${timestamp}-${safeBase}.${metadataCheck.extension}`;

  return {
    valid: true,
    detectedFormat,
    extension: metadataCheck.extension,
    safeFilename,
  };
}
