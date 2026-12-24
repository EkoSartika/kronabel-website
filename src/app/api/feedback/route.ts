import { NextResponse, type NextRequest } from "next/server";
import { resolveD1Database } from "@/lib/db/d1";
import { insertPublicFeedback } from "@/lib/db/repositories/feedback";
import { isValidEmailFormat } from "@/lib/db/sql-helpers";
import {
  checkRateLimit,
  extractClientIdentifier,
  hashClientIdentifier,
} from "@/lib/security/rate-limit";

const VALID_CATEGORIES = new Set(["saran", "kritik", "bug", "fitur", "lainnya"]);

function sanitizeSingleLineText(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
}

function sanitizeMessageText(value: string): string {
  // Hapus karakter kontrol ASCII berbahaya sambil mempertahankan newline/tab sah.
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
}

export async function POST(request: NextRequest) {
  try {
    const clientIdentifier = extractClientIdentifier(request.headers);
    const ipHash = hashClientIdentifier(clientIdentifier);
    if (!ipHash) {
      return NextResponse.json(
        { error: "Konfigurasi pembatas keamanan server belum lengkap." },
        { status: 503 }
      );
    }

    const memRl = await checkRateLimit(`feedback:${ipHash}`, 5, 10 * 60 * 1000);
    if (memRl.unavailable) {
      return NextResponse.json(
        { error: "Layanan pembatas keamanan sementara tidak tersedia. Silakan coba beberapa saat lagi." },
        { status: 503, headers: { "Retry-After": String(memRl.retryAfterSeconds) } }
      );
    }
    if (!memRl.allowed) {
      return NextResponse.json(
        {
          error:
            "Terlalu banyak permintaan dalam waktu singkat. Mohon tunggu beberapa menit sebelum mengirim masukan kembali.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(memRl.retryAfterSeconds) },
        }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Format payload JSON tidak valid." }, { status: 400 });
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Payload formulir harus berupa objek JSON." }, { status: 400 });
    }

    const { name, email, category, message, honeypot } = body as Record<string, unknown>;

    // Honeypot spam trap: field tersembunyi yang hanya diisi oleh spam bot
    if (honeypot) {
      // Return 200 diam-diam tanpa menulis ke database
      return NextResponse.json({ success: true, message: "Terima kasih atas masukan Anda!" });
    }

    // Validasi kategori
    const normalizedCategory =
      typeof category === "string" ? sanitizeSingleLineText(category).toLowerCase() : "";
    if (!normalizedCategory || !VALID_CATEGORIES.has(normalizedCategory)) {
      return NextResponse.json(
        { error: "Kategori masukan wajib dipilih dari daftar yang tersedia." },
        { status: 400 }
      );
    }

    // Validasi dan sanitasi pesan
    if (typeof message !== "string") {
      return NextResponse.json(
        { error: "Pesan masukan tidak boleh kosong." },
        { status: 400 }
      );
    }

    const cleanMessage = sanitizeMessageText(message);
    if (cleanMessage.length === 0) {
      return NextResponse.json(
        { error: "Pesan masukan tidak boleh kosong." },
        { status: 400 }
      );
    }

    if (cleanMessage.length < 5) {
      return NextResponse.json(
        { error: "Pesan masukan terlalu singkat (minimal 5 karakter)." },
        { status: 400 }
      );
    }

    if (cleanMessage.length > 3000) {
      return NextResponse.json(
        { error: "Pesan masukan melebihi batas maksimal (3.000 karakter)." },
        { status: 400 }
      );
    }

    // Validasi nama jika diisi
    if (name !== undefined && name !== null && typeof name !== "string") {
      return NextResponse.json(
        { error: "Format nama pengirim tidak valid." },
        { status: 400 }
      );
    }

    // Validasi email jika diisi
    if (email !== undefined && email !== null && typeof email !== "string") {
      return NextResponse.json(
        { error: "Format alamat email tidak valid." },
        { status: 400 }
      );
    }

    const cleanEmail =
      typeof email === "string" ? sanitizeSingleLineText(email) : "";
    if (cleanEmail !== "" && !isValidEmailFormat(cleanEmail)) {
      return NextResponse.json(
        { error: "Format alamat email tidak valid." },
        { status: 400 }
      );
    }

    const db = await resolveD1Database();
    if (!db) {
      return NextResponse.json(
        { error: "Layanan database belum terhubung. Silakan coba kembali nanti." },
        { status: 503 }
      );
    }

    const cleanName =
      typeof name === "string" ? sanitizeSingleLineText(name).slice(0, 100) : "";
    const rawUserAgent = request.headers.get("user-agent");
    const cleanUserAgent =
      typeof rawUserAgent === "string"
        ? sanitizeSingleLineText(rawUserAgent).slice(0, 200) || null
        : null;

    try {
      await insertPublicFeedback(db, {
        name: cleanName || null,
        email: cleanEmail || null,
        category: normalizedCategory,
        message: cleanMessage,
        ipHash,
        userAgent: cleanUserAgent,
      });
    } catch (insertErr: unknown) {
      const msg = insertErr instanceof Error ? insertErr.message : String(insertErr);
      if (msg.startsWith("INVALID_INPUT:")) {
        return NextResponse.json(
          { error: msg.replace("INVALID_INPUT:", "").trim() },
          { status: 400 }
        );
      }
      console.error("[Feedback POST D1 Error]:", msg);
      return NextResponse.json(
        { error: "Gagal menyimpan masukan ke database. Silakan coba beberapa saat lagi." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Terima kasih! Saran dan masukan Anda telah berhasil dikirim ke tim pengembang KRONABEL.",
    });
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan internal saat memproses formulir." },
      { status: 500 }
    );
  }
}
