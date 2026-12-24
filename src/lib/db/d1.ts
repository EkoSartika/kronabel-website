import type { D1Database } from "@/types/cloudflare-bindings";

/**
 * Mengambil binding Cloudflare D1 (`DB`) dari konteks runtime OpenNext Cloudflare,
 * atau menggunakan instance yang disuntikkan secara eksplisit untuk pengujian terisolasi.
 */
export async function resolveD1Database(injected?: D1Database): Promise<D1Database | null> {
  if (injected) {
    return injected;
  }

  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const context = await getCloudflareContext({ async: true });
    const db = (context?.env as { DB?: D1Database } | undefined)?.DB;
    return db ?? null;
  } catch {
    return null;
  }
}
