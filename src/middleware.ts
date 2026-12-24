import { NextResponse, type NextRequest } from "next/server";
import { verifyCloudflareAccessJwt } from "@/lib/auth/cloudflare-access";
import { authenticateAccessAdmin } from "@/lib/auth/d1-access-auth";
import { resolveD1Database } from "@/lib/db/d1";
import { countAdminUsers } from "@/lib/db/repositories/admin-users";
import { sanitizeAdminNextPath } from "@/lib/security/redirect";

function buildErrorSlug(status: 401 | 403 | 503): string {
  if (status === 503) return "unavailable";
  if (status === 403) return "unauthorized";
  return "session_expired";
}

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const acceptHeader = (request.headers.get("accept") || "").toLowerCase();
  const isHtmlRequest = acceptHeader.includes("text/html");

  // 1. Halaman status/portal masuk Access (/admin/login): jangan pernah menyebabkan redirect loop
  if (pathname === "/admin/login") {
    const errorParam = request.nextUrl.searchParams.get("error");
    if (!errorParam) {
      const authRes = await authenticateAccessAdmin({ headers: request.headers });
      if (authRes.ok) {
        const adminUrl = request.nextUrl.clone();
        adminUrl.pathname = "/admin";
        adminUrl.search = "";
        return NextResponse.redirect(adminUrl);
      }
    }
    return NextResponse.next();
  }

  // 2. Halaman inisialisasi superadmin pertama (/admin/setup): tetap mensyaratkan JWT Access valid
  if (pathname === "/admin/setup") {
    const jwtRes = await verifyCloudflareAccessJwt({ headers: request.headers });
    if (!jwtRes.ok) {
      if (!isHtmlRequest) {
        return NextResponse.json(
          { error: jwtRes.error, code: jwtRes.code },
          { status: jwtRes.status }
        );
      }
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/admin/login";
      loginUrl.search = "";
      loginUrl.searchParams.set("error", buildErrorSlug(jwtRes.status));
      loginUrl.searchParams.set("next", "/admin/setup");
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next();
  }

  // 3. Seluruh rute /admin/* terproteksi: verifikasi RS256 Cloudflare Access JWT + D1 admin_users aktif
  const authRes = await authenticateAccessAdmin({ headers: request.headers });
  if (authRes.ok) {
    return NextResponse.next();
  }

  if (!isHtmlRequest) {
    return NextResponse.json(
      { error: authRes.error, code: authRes.code },
      { status: authRes.status }
    );
  }

  // Jika sistem belum memiliki admin sama sekali di D1 dan JWT Access sah, arahkan ke /admin/setup
  if (authRes.code === "ADMIN_NOT_FOUND") {
    try {
      const db = await resolveD1Database();
      if (db && (await countAdminUsers(db)) === 0) {
        const setupUrl = request.nextUrl.clone();
        setupUrl.pathname = "/admin/setup";
        setupUrl.search = "";
        return NextResponse.redirect(setupUrl);
      }
    } catch {
      // Abaikan kegagalan pemeriksaan setup; lanjutkan penolakan aman
    }
  }

  const loginUrl = request.nextUrl.clone();
  loginUrl.pathname = "/admin/login";
  loginUrl.search = "";
  loginUrl.searchParams.set("error", buildErrorSlug(authRes.status));
  if (authRes.status === 401) {
    loginUrl.searchParams.set("next", sanitizeAdminNextPath(pathname, "/admin"));
  }
  return NextResponse.redirect(loginUrl);
}

// Varian A (Opt-1): batasi middleware hanya pada /admin/* sehingga rute publik
// dan aset statis tidak mengeksekusi verifikasi JWT maupun lookup D1 pada trafik pengunjung.
// Seluruh API /api/admin/* dan /api/auth/me secara independen menegakkan auth + RBAC fail-closed.
export const config = {
  matcher: ["/admin/:path*"],
};
