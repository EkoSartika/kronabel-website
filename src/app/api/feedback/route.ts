import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  checkRateLimit,
  extractClientIdentifier,
  hashClientIdentifier,
} from "@/lib/security/rate-limit";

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

    const body = await request.json();
    const { name, email, category, message, honeypot } = body;

    // Honeypot spam trap: field tersembunyi yang hanya diisi oleh spam bot
    if (honeypot) {
      // Return 200 diam-diam agar bot tidak tahu strateginya gagal
      return NextResponse.json({ success: true, message: "Terima kasih atas masukan Anda!" });
    }

    // Validasi kategori
    const validCategories = ["saran", "kritik", "bug", "fitur", "lainnya"];
    if (!category || !validCategories.includes(category.toLowerCase())) {
      return NextResponse.json(
        { error: "Kategori masukan wajib dipilih dari daftar yang tersedia." },
        { status: 400 }
      );
    }

    // Validasi pesan
    if (!message || typeof message !== "string") {
      return NextResponse.json(
        { error: "Pesan masukan tidak boleh kosong." },
        { status: 400 }
      );
    }

    const cleanMessage = message.trim();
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

    // Validasi email jika diisi
    if (email && typeof email === "string" && email.trim() !== "") {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email.trim())) {
        return NextResponse.json(
          { error: "Format alamat email tidak valid." },
          { status: 400 }
        );
      }
    }

    // Gunakan admin client agar dapat INSERT tanpa auth session (public endpoint)
    const supabase = createAdminClient();
    if (!supabase) {
      return NextResponse.json(
        { error: "Layanan database belum terhubung. Silakan coba kembali nanti." },
        { status: 503 }
      );
    }

    // Rate limiting persisten via Supabase:
    // Cek berapa kali identitas klien ini mengirim dalam 10 menit terakhir
    const rateWindowMs = 10 * 60 * 1000; // 10 menit
    const rateLimit = 5;
    const since = new Date(Date.now() - rateWindowMs).toISOString();

    const { count: recentCount } = await supabase
      .from("feedback")
      .select("id", { count: "exact", head: true })
      .eq("ip_hash", ipHash)
      .gte("created_at", since);

    if (recentCount !== null && recentCount >= rateLimit) {
      return NextResponse.json(
        {
          error:
            "Terlalu banyak permintaan dalam waktu singkat. Mohon tunggu beberapa menit sebelum mengirim masukan kembali.",
        },
        { status: 429 }
      );
    }

    const cleanName = name && typeof name === "string" ? name.trim().slice(0, 100) : null;
    const cleanEmail = email && typeof email === "string" ? email.trim().slice(0, 100) : null;

    const { error: insertError } = await supabase.from("feedback").insert({
      name: cleanName || null,
      email: cleanEmail || null,
      category: category.toLowerCase(),
      message: cleanMessage,
      status: "baru",
      ip_hash: ipHash,
      user_agent: request.headers.get("user-agent")?.slice(0, 200) || null,
    });

    if (insertError) {
      console.error("Feedback insert error:", insertError.code, insertError.message);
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
