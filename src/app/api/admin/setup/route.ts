import { NextResponse, type NextRequest } from "next/server";
import { verifyCloudflareAccessJwt } from "@/lib/auth/cloudflare-access";
import { resolveD1Database } from "@/lib/db/d1";
import {
  countAdminUsers,
  tryInsertFirstSuperadmin,
} from "@/lib/db/repositories/admin-users";
import { verifySetupSecret } from "@/lib/security/setup-secret";
import {
  checkRateLimit,
  extractClientIdentifier,
  hashClientIdentifier,
} from "@/lib/security/rate-limit";

const ACCESS_MANAGED_HASH_MARKER = "!CF_ACCESS_MANAGED!";
const ACCESS_MANAGED_SALT_MARKER = "none";
const ACCESS_MANAGED_ALGO_MARKER = "cloudflare-access-rs256";

export async function GET(request: NextRequest) {
  try {
    const jwtRes = await verifyCloudflareAccessJwt({ headers: request.headers });
    if (!jwtRes.ok) {
      return NextResponse.json(
        {
          configured: jwtRes.code !== "ACCESS_NOT_CONFIGURED",
          connected: false,
          isSetupLocked: false,
          code: jwtRes.code,
          message: jwtRes.error,
        },
        { status: jwtRes.status }
      );
    }

    const db = await resolveD1Database();
    if (!db) {
      return NextResponse.json(
        {
          configured: false,
          connected: false,
          isSetupLocked: false,
          message: "Database D1 belum tersedia pada lingkungan server.",
        },
        { status: 503 }
      );
    }

    let totalUsers = 0;
    try {
      totalUsers = await countAdminUsers(db);
    } catch (err: unknown) {
      console.error("[Admin Setup Status Error]:", err instanceof Error ? err.message : String(err));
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

    const isLocked = totalUsers > 0;

    return NextResponse.json({
      configured: true,
      connected: true,
      isSetupLocked: isLocked,
      authenticatedEmail: jwtRes.claims.email,
      message: isLocked
        ? "Sistem sudah memiliki superadmin aktif. Form setup dinonaktifkan."
        : "Database D1 terhubung dan sesi Cloudflare Access terverifikasi. Siap mendaftarkan superadmin pertama dengan ADMIN_SETUP_SECRET.",
    });
  } catch (err: unknown) {
    console.error("[Admin Setup Status Exception]:", err instanceof Error ? err.message : String(err));
    return NextResponse.json(
      {
        configured: false,
        connected: false,
        isSetupLocked: false,
        message: "Terjadi kesalahan internal saat memeriksa status inisialisasi.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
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

    const jwtRes = await verifyCloudflareAccessJwt({ headers: request.headers });
    if (!jwtRes.ok) {
      return NextResponse.json(
        { error: jwtRes.error, code: jwtRes.code },
        { status: jwtRes.status }
      );
    }

    let body: { email?: unknown; username?: unknown; setupSecret?: unknown };
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Format payload JSON tidak valid." }, { status: 400 });
    }

    const { email, username, setupSecret } = body || {};

    const secretCheck = verifySetupSecret(setupSecret, process.env.ADMIN_SETUP_SECRET);
    if (!secretCheck.configured) {
      return NextResponse.json({ error: secretCheck.reason }, { status: 503 });
    }
    if (!secretCheck.valid) {
      return NextResponse.json({ error: secretCheck.reason }, { status: 403 });
    }

    // Ikat pendaftaran superadmin pertama secara ketat ke email yang terverifikasi di JWT Access
    const verifiedEmail = jwtRes.claims.email.trim().toLowerCase();
    if (typeof email === "string" && email.trim() && email.trim().toLowerCase() !== verifiedEmail) {
      return NextResponse.json(
        {
          error:
            "Email setup harus sama persis dengan identitas Cloudflare Access yang sedang aktif.",
        },
        { status: 403 }
      );
    }

    const db = await resolveD1Database();
    if (!db) {
      return NextResponse.json(
        { error: "Database D1 belum tersedia pada server." },
        { status: 503 }
      );
    }

    const cleanUsername =
      typeof username === "string" && username.trim() ? username.trim().slice(0, 64) : "superadmin";

    const inserted = await tryInsertFirstSuperadmin(db, {
      email: verifiedEmail,
      username: cleanUsername,
      passwordHash: ACCESS_MANAGED_HASH_MARKER,
      passwordSalt: ACCESS_MANAGED_SALT_MARKER,
      passwordAlgo: ACCESS_MANAGED_ALGO_MARKER,
    });

    if (!inserted.created) {
      return NextResponse.json(
        {
          error:
            "Sistem sudah memiliki akun administrator aktif. Inisialisasi awal hanya dapat dilakukan satu kali untuk keamanan.",
        },
        { status: 403 }
      );
    }

    return NextResponse.json({
      success: true,
      user: inserted.user,
      message:
        "Akun superadmin pertama berhasil didaftarkan untuk autentikasi Cloudflare Access.",
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.startsWith("INVALID_INPUT:")) {
      return NextResponse.json({ error: message.replace("INVALID_INPUT:", "").trim() }, { status: 400 });
    }
    console.error("[Admin Setup POST Exception]:", message);
    return NextResponse.json(
      { error: "Terjadi kesalahan internal pada server saat inisialisasi admin." },
      { status: 500 }
    );
  }
}
