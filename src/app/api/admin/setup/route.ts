import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifySetupSecret } from "@/lib/security/setup-secret";
import {
  checkRateLimit,
  extractClientIdentifier,
  hashClientIdentifier,
} from "@/lib/security/rate-limit";

export async function GET() {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const hasServiceKey = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
    const hasAnonKey = Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

    if (!supabaseUrl || !hasServiceKey || !hasAnonKey) {
      return NextResponse.json(
        {
          configured: false,
          connected: false,
          isSetupLocked: false,
          message: "Konfigurasi koneksi server belum lengkap.",
        },
        { status: 503 }
      );
    }

    const adminSupabase = createAdminClient();
    if (!adminSupabase) {
      return NextResponse.json(
        {
          configured: false,
          connected: false,
          isSetupLocked: false,
          message: "Gagal menginisialisasi koneksi database.",
        },
        { status: 500 }
      );
    }

    const { count, error: countError } = await adminSupabase
      .from("admin_users")
      .select("*", { count: "exact", head: true });

    if (countError) {
      console.error("[Admin Setup Status Error]:", countError.code || "ERR", countError.message);
      return NextResponse.json(
        {
          configured: true,
          connected: false,
          isSetupLocked: false,
          message: "Database belum dapat diakses atau skema tabel belum siap.",
        },
        { status: 200 }
      );
    }

    const isLocked = (count || 0) > 0;

    return NextResponse.json({
      configured: true,
      connected: true,
      isSetupLocked: isLocked,
      message: isLocked
        ? "Sistem sudah memiliki administrator aktif. Form setup dinonaktifkan."
        : "Database terhubung dengan baik. Siap membuat akun administrator pertama dengan token setup.",
    });
  } catch (err: unknown) {
    console.error("[Admin Setup Status Exception]:", err instanceof Error ? err.message : String(err));
    return NextResponse.json(
      {
        configured: false,
        connected: false,
        isSetupLocked: false,
        message: "Terjadi kesalahan internal saat memeriksa status koneksi.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const clientIp = extractClientIdentifier(request.headers);
    const ipHash = hashClientIdentifier(clientIp);
    if (!ipHash) {
      return NextResponse.json(
        { error: "Konfigurasi pembatas keamanan server belum lengkap." },
        { status: 503 }
      );
    }

    const rl = await checkRateLimit(`admin-setup:${ipHash}`, 5, 15 * 60 * 1000);
    if (rl.unavailable) {
      return NextResponse.json(
        { error: "Layanan pembatas keamanan sementara tidak tersedia. Silakan coba beberapa saat lagi." },
        { status: 503, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
      );
    }
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Terlalu banyak percobaan setup. Coba lagi dalam ${rl.retryAfterSeconds} detik.` },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
      );
    }

    let body: { email?: unknown; password?: unknown; username?: unknown; setupSecret?: unknown };
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Format payload JSON tidak valid." }, { status: 400 });
    }

    const { email, password, username, setupSecret } = body || {};

    // Validasi wajib & constant-time atas ADMIN_SETUP_SECRET sebelum menyentuh database (fail-closed)
    const secretCheck = verifySetupSecret(setupSecret, process.env.ADMIN_SETUP_SECRET);
    if (!secretCheck.configured) {
      return NextResponse.json({ error: secretCheck.reason }, { status: 503 });
    }
    if (!secretCheck.valid) {
      return NextResponse.json({ error: secretCheck.reason }, { status: 403 });
    }

    const adminSupabase = createAdminClient();
    if (!adminSupabase) {
      return NextResponse.json(
        {
          error:
            "Koneksi Service Role Supabase belum dikonfigurasi. Pastikan NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY telah diatur di Environment Variables.",
        },
        { status: 503 }
      );
    }

    // Periksa apakah sudah ada admin terdaftar di sistem
    const { count, error: countError } = await adminSupabase
      .from("admin_users")
      .select("*", { count: "exact", head: true });

    if (countError) {
      console.error("[Admin Setup POST Table Check Error]:", countError.code || "ERR", countError.message);
      const errMsg = countError.message || countError.details || countError.hint || "";
      const isTableNotFound =
        countError.code === "PGRST205" ||
        countError.code === "42P01" ||
        errMsg.toLowerCase().includes("does not exist") ||
        errMsg.toLowerCase().includes("not found");
      const isAuthError =
        countError.code === "PGRST301" ||
        errMsg.toLowerCase().includes("jwt") ||
        errMsg.toLowerCase().includes("api key") ||
        errMsg.toLowerCase().includes("unauthorized");

      let errorMsg = "Tabel admin_users belum dapat diakses di database Supabase.";
      if (isTableNotFound) {
        errorMsg = "Tabel admin_users belum ditemukan di database proyek Supabase yang terhubung.";
      } else if (isAuthError) {
        errorMsg = "Kunci SUPABASE_SERVICE_ROLE_KEY tidak cocok dengan proyek Supabase ini.";
      }

      return NextResponse.json({ error: errorMsg }, { status: 400 });
    }

    // Jika sudah ada admin, tolak inisialisasi ulang
    if (count && count > 0) {
      return NextResponse.json(
        {
          error:
            "Sistem sudah memiliki akun administrator aktif. Inisialisasi awal hanya dapat dilakukan satu kali untuk keamanan.",
        },
        { status: 403 }
      );
    }

    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const cleanPassword = typeof password === "string" ? password : "";
    const cleanUsername = typeof username === "string" && username.trim() ? username.trim() : "admin";

    if (!cleanEmail || cleanPassword.length < 8) {
      return NextResponse.json(
        { error: "Email wajib diisi dan kata sandi minimal 8 karakter." },
        { status: 400 }
      );
    }

    // Cegah penggunaan password bawaan yang tidak aman
    if (
      cleanPassword.toLowerCase() === "admin" ||
      cleanPassword.toLowerCase() === "admin123" ||
      cleanPassword.toLowerCase() === "password"
    ) {
      return NextResponse.json(
        { error: "Kata sandi terlalu mudah ditebak. Harap gunakan kata sandi yang lebih kuat." },
        { status: 400 }
      );
    }

    // 1. Buat user di Supabase Auth
    const { data: authUser, error: authError } =
      await adminSupabase.auth.admin.createUser({
        email: cleanEmail,
        password: cleanPassword,
        email_confirm: true,
        user_metadata: {
          username: cleanUsername,
          role: "superadmin",
        },
      });

    if (authError || !authUser.user) {
      return NextResponse.json(
        { error: authError?.message || "Gagal membuat akun autentikasi Supabase." },
        { status: 400 }
      );
    }

    // 2. Daftarkan di tabel admin_users
    const { error: dbError } = await adminSupabase.from("admin_users").insert({
      id: authUser.user.id,
      username: cleanUsername,
      role: "superadmin",
    });

    if (dbError) {
      // Rollback auth user jika insert tabel gagal
      await adminSupabase.auth.admin.deleteUser(authUser.user.id);
      console.error("[Admin Setup DB Insert Error]:", dbError.message);
      return NextResponse.json(
        { error: "Gagal menyimpan data administrator ke database." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message:
        "Akun administrator pertama berhasil dibuat. Silakan login ke Dashboard Admin KRONABEL.",
    });
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan internal pada server saat inisialisasi admin." },
      { status: 500 }
    );
  }
}

