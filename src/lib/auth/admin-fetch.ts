"use client";

export const ACCESS_LOGOUT_PATH = "/cdn-cgi/access/logout";

const ACCOUNT_DENIED_CODES = new Set([
  "ADMIN_NOT_FOUND",
  "ADMIN_INACTIVE",
  "AUDIENCE_MISMATCH",
  "ISSUER_MISMATCH",
]);

function triggerFullNavigation(targetPath: string): void {
  if (typeof window !== "undefined") {
    window.location.assign(targetPath);
  }
}

/**
 * Wrapper `fetch` khusus panel admin Cloudflare Access:
 * - Memakai `redirect: "manual"` agar respons 302 Edge Access saat cookie `CF_Authorization`
 *   kedaluwarsa terdeteksi rapi (`opaqueredirect`) dan memicu navigasi ulang ke gerbang OTP.
 * - Pada HTTP 401 (`TOKEN_EXPIRED` / `MISSING_TOKEN`), memuat ulang halaman agar Access menantang OTP.
 * - Pada HTTP 403 penolakan akun (`ADMIN_NOT_FOUND` / `ADMIN_INACTIVE`), mengarahkan sekali ke
 *   `/admin/login?error=unauthorized` (tanpa loop) sementara penolakan izin RBAC (`FORBIDDEN_ROLE`)
 *   tetap dikembalikan ke komponen pemanggil untuk menampilkan toast peringatan.
 */
export async function adminFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const res = await fetch(input, {
    ...init,
    redirect: "manual",
  });

  if (res.type === "opaqueredirect" || res.status === 302 || res.status === 0) {
    if (typeof window !== "undefined") {
      triggerFullNavigation(`${window.location.pathname}${window.location.search}`);
    }
    return new Response(
      JSON.stringify({
        error: "Sesi Cloudflare Access telah berakhir. Mengarahkan ke halaman masuk...",
        code: "SESSION_EXPIRED",
      }),
      { status: 401, headers: { "Content-Type": "application/json" } }
    );
  }

  if (res.status === 401) {
    if (typeof window !== "undefined" && !window.location.pathname.startsWith("/admin/login")) {
      const next = encodeURIComponent(`${window.location.pathname}${window.location.search}`);
      triggerFullNavigation(`/admin/login?error=session_expired&next=${next}`);
    }
    return res;
  }

  if (res.status === 403) {
    try {
      const cloned = res.clone();
      const body = (await cloned.json()) as { code?: string };
      if (body?.code && ACCOUNT_DENIED_CODES.has(body.code)) {
        if (typeof window !== "undefined" && !window.location.pathname.startsWith("/admin/login")) {
          triggerFullNavigation("/admin/login?error=unauthorized");
        }
      }
    } catch {
      // Abaikan kegagalan parsing body 403 dan biarkan pemanggil menangani
    }
  }

  return res;
}
