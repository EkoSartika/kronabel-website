import type { D1Database, R2Bucket } from "@/types/cloudflare-bindings";
import type { SettingKey } from "@/types/cms";
import { SITE_CONFIG } from "@/config/site";
import { resolveD1Database } from "@/lib/db/d1";
import { getPublishedPageContent } from "@/lib/db/repositories/content";
import { getPublicSiteSetting } from "@/lib/db/repositories/settings";
import { resolveR2Bucket, sanitizeMediaKey } from "@/lib/storage/r2";

export const DEFAULT_HERO_PREVIEW_IMAGE = "/images/screenshot_real_compact.png";
const SAFE_STATIC_IMAGE_PATH_REGEX = /^\/[a-zA-Z0-9/_-]+\.(?:png|jpg|jpeg|webp)$/i;

export interface PublicContentReadOptions {
  db?: D1Database;
}

export interface HeroMediaResolveOptions {
  resolveBucket?: () => Promise<R2Bucket | null>;
}

function extractRelativeMediaPathname(rawValue: string): string | null {
  const trimmed = rawValue.trim();
  if (!trimmed) {
    return null;
  }

  if (trimmed.startsWith("/")) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    const canonicalOrigin = new URL(SITE_CONFIG.siteUrl).origin;
    if (parsed.origin === canonicalOrigin && parsed.pathname.startsWith("/api/media/")) {
      return parsed.pathname;
    }
  } catch {
    return null;
  }

  return null;
}

/**
 * Menyelesaikan URL gambar hero pada SSR secara aman tanpa mengubah isi CMS di D1:
 * - Jika menunjuk `/api/media/<key>` dan R2 tidak tersedia, fallback ke aset statis default.
 * - Jika kosong, mengandung pola tidak aman (`..`, `//`, `javascript:`, `data:`), atau berasal
 *   dari host eksternal yang tidak diizinkan, fallback ke aset statis default.
 */
export async function resolveSafeHeroPreviewImage(
  rawValue: unknown,
  options?: HeroMediaResolveOptions
): Promise<string> {
  if (typeof rawValue !== "string") {
    return DEFAULT_HERO_PREVIEW_IMAGE;
  }

  const trimmed = rawValue.trim();
  if (!trimmed || trimmed.includes("\0") || trimmed.includes("\\") || trimmed.includes("..")) {
    return DEFAULT_HERO_PREVIEW_IMAGE;
  }

  const relativePath = extractRelativeMediaPathname(trimmed);
  if (!relativePath || relativePath.startsWith("//") || relativePath.includes("?") || relativePath.includes("#")) {
    return DEFAULT_HERO_PREVIEW_IMAGE;
  }

  if (relativePath.startsWith("/api/media/")) {
    const rawKey = relativePath.slice("/api/media/".length);
    const safeKey = sanitizeMediaKey(rawKey);
    if (!safeKey) {
      return DEFAULT_HERO_PREVIEW_IMAGE;
    }

    try {
      const bucketResolver = options?.resolveBucket ?? (() => resolveR2Bucket());
      const bucket = await bucketResolver();
      if (!bucket) {
        return DEFAULT_HERO_PREVIEW_IMAGE;
      }
      return `/api/media/${encodeURIComponent(safeKey)}`;
    } catch {
      return DEFAULT_HERO_PREVIEW_IMAGE;
    }
  }

  if (SAFE_STATIC_IMAGE_PATH_REGEX.test(relativePath)) {
    return relativePath;
  }

  return DEFAULT_HERO_PREVIEW_IMAGE;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function mergeWithFallback<T>(defaultValue: T, loadedValue: T): T {
  if (isPlainRecord(defaultValue) && isPlainRecord(loadedValue)) {
    const merged: Record<string, unknown> = { ...defaultValue };
    for (const [k, v] of Object.entries(loadedValue)) {
      if (v !== undefined && v !== null) {
        merged[k] = v;
      }
    }
    return merged as T;
  }
  return loadedValue ?? defaultValue;
}

/**
 * Mengambil konten halaman publik berstatus `published` dari Cloudflare D1 secara stateless
 * (tanpa `cookies()` maupun autentikasi admin), dengan fallback aman ke `defaultValue`
 * apabila binding D1 belum tersedia atau query gagal.
 */
export async function getPublicPageContent<T = Record<string, unknown>>(
  key: string,
  defaultValue: T,
  options?: PublicContentReadOptions
): Promise<T> {
  try {
    const db = await resolveD1Database(options?.db);
    if (!db) {
      return defaultValue;
    }

    const loaded = await getPublishedPageContent<T>(db, key, defaultValue);
    return mergeWithFallback(defaultValue, loaded);
  } catch (err: unknown) {
    console.error(
      `[Public Content D1 Error] key=${key}:`,
      err instanceof Error ? err.message : String(err)
    );
    return defaultValue;
  }
}

/**
 * Mengambil pengaturan publik (`is_public = 1`) dari Cloudflare D1 secara stateless,
 * dengan fallback aman ke `defaultValue`.
 */
export async function getPublicSiteSettingValue<T = Record<string, unknown>>(
  key: SettingKey,
  defaultValue: T,
  options?: PublicContentReadOptions
): Promise<T> {
  try {
    const db = await resolveD1Database(options?.db);
    if (!db) {
      return defaultValue;
    }

    const loaded = await getPublicSiteSetting<T>(db, key, defaultValue);
    return mergeWithFallback(defaultValue, loaded);
  } catch (err: unknown) {
    console.error(
      `[Public Setting D1 Error] key=${key}:`,
      err instanceof Error ? err.message : String(err)
    );
    return defaultValue;
  }
}
