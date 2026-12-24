import { createClient } from "@supabase/supabase-js";

/**
 * Klien Supabase publik read-only yang stateless (tanpa `cookies()` dari `next/headers`).
 * Digunakan khusus oleh halaman publik (`getPageContent`, `getSiteSetting`) agar Next.js
 * tidak dipaksa masuk ke Dynamic SSR penuh pada setiap permintaan pengunjung.
 */
export function createPublicClient() {
  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const rawKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!rawUrl || !rawKey) {
    return null;
  }

  let supabaseUrl = rawUrl.trim();
  try {
    const parsed = new URL(supabaseUrl);
    if (parsed.hostname.endsWith(".invalid")) {
      // Short-circuit cepat pada mode preview terisolasi agar tidak membuang CPU/network
      return null;
    }
    supabaseUrl = parsed.origin;
  } catch {
    supabaseUrl = supabaseUrl.replace(/\/+$/, "");
    if (!supabaseUrl || supabaseUrl.includes(".invalid")) {
      return null;
    }
  }

  const supabaseAnonKey = rawKey.trim();
  if (!supabaseAnonKey) {
    return null;
  }

  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}
