import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { sanitizeAdminNextPath } from "@/lib/security/redirect";

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const pathname = request.nextUrl.pathname;
  const isProtectedAdminRoute =
    pathname.startsWith("/admin") &&
    pathname !== "/admin/login" &&
    pathname !== "/admin/setup";

  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const rawAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // Jika env Supabase belum diatur dan pengguna membuka admin, arahkan ke panduan setup
  if (!rawUrl || !rawAnonKey) {
    if (isProtectedAdminRoute) {
      const setupUrl = request.nextUrl.clone();
      setupUrl.pathname = "/admin/setup";
      return NextResponse.redirect(setupUrl);
    }
    return response;
  }

  let supabaseUrl = rawUrl.trim();
  try {
    supabaseUrl = new URL(supabaseUrl).origin;
  } catch {
    supabaseUrl = supabaseUrl.replace(/\/+$/, "");
  }
  const supabaseAnonKey = rawAnonKey.trim();

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        response = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
      },
    },
  });

  // Ambil user saat ini untuk menyegarkan session cookie (fail-closed bila koneksi DB terisolasi/offline)
  let user: { id: string } | null = null;
  try {
    const { data } = await supabase.auth.getUser();
    user = data?.user ?? null;
  } catch {
    user = null;
  }

  if (isProtectedAdminRoute) {
    if (!user) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/admin/login";
      loginUrl.searchParams.set("next", sanitizeAdminNextPath(pathname, "/admin"));
      return NextResponse.redirect(loginUrl);
    }

    // Verifikasi role admin dari tabel admin_users
    let adminData: { role?: string } | null = null;
    try {
      const { data } = await supabase
        .from("admin_users")
        .select("role")
        .eq("id", user.id)
        .single();
      adminData = data;
    } catch {
      adminData = null;
    }

    if (!adminData) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/admin/login";
      loginUrl.searchParams.set("error", "unauthorized");
      return NextResponse.redirect(loginUrl);
    }
  }

  // Jika sudah login dan membuka /admin/login, arahkan langsung ke /admin
  if (pathname === "/admin/login" && user) {
    const adminUrl = request.nextUrl.clone();
    adminUrl.pathname = "/admin";
    return NextResponse.redirect(adminUrl);
  }

  return response;
}

// Varian A: batasi middleware hanya pada area /admin/* agar traffic publik dan rute non-admin
// tidak mengeksekusi createServerClient() & supabase.auth.getUser() di setiap request.
// Seluruh route /api/admin/* (kecuali /api/admin/setup) secara independen menegakkan auth,
// RBAC, dan refresh Set-Cookie melalui getAuthenticatedAdmin() + Route Handler cookies().
export const config = {
  matcher: ["/admin/:path*"],
};
