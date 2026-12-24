import type { D1Database } from "@/types/cloudflare-bindings";
import type { SettingKey } from "@/types/cms";
import { resolveD1Database } from "@/lib/db/d1";
import { getPublishedPageContent } from "@/lib/db/repositories/content";
import { getPublicSiteSetting } from "@/lib/db/repositories/settings";

export interface PublicContentReadOptions {
  db?: D1Database;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function mergeWithFallback<T>(defaultValue: T, loadedValue: T): T {
  if (isPlainRecord(defaultValue) && isPlainRecord(loadedValue)) {
    const merged: Record<string, unknown> = { ...defaultValue };
    for (const [k, v] of Object.entries(loadedValue)) {
      if (v !== undefined) {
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
