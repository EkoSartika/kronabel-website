import { NextResponse, type NextRequest } from "next/server";
import { getAuthenticatedAdmin } from "@/lib/supabase/server";
import { sanitizePostgrestSearch } from "@/lib/security/postgrest";

export async function GET(request: NextRequest) {
  try {
    const auth = await getAuthenticatedAdmin();
    if (!auth || !auth.user || !auth.role) {
      return NextResponse.json({ error: "Sesi admin tidak sah." }, { status: 401 });
    }

    const { supabase } = auth;
    const searchParams = request.nextUrl.searchParams;
    const category = searchParams.get("category");
    const status = searchParams.get("status");
    const cleanSearch = sanitizePostgrestSearch(searchParams.get("search"));

    const parsedLimit = parseInt(searchParams.get("limit") || "15", 10);
    const limit = Number.isFinite(parsedLimit) ? Math.min(50, Math.max(1, parsedLimit)) : 15;

    const offsetParam = searchParams.get("offset");
    const parsedPage = parseInt(searchParams.get("page") || "1", 10);
    const safePage = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

    let offset: number;
    let page: number;
    if (offsetParam !== null) {
      const parsedOffset = parseInt(offsetParam, 10);
      offset = Number.isFinite(parsedOffset) && parsedOffset >= 0 ? parsedOffset : 0;
      page = Math.floor(offset / limit) + 1;
    } else {
      page = safePage;
      offset = (page - 1) * limit;
    }

    let query = supabase.from("feedback").select("*", { count: "exact" });

    if (category && category !== "all") {
      query = query.eq("category", category);
    }
    if (status && status !== "all") {
      query = query.eq("status", status);
    }
    if (cleanSearch !== "") {
      query = query.or(
        `message.ilike.%${cleanSearch}%,name.ilike.%${cleanSearch}%,email.ilike.%${cleanSearch}%`
      );
    }

    query = query.order("created_at", { ascending: false }).range(offset, offset + limit - 1);

    const { data, count, error } = await query;
    if (error) {
      console.error("[Admin Feedback GET Error]:", error.message);
      return NextResponse.json({ error: "Gagal memuat daftar masukan." }, { status: 500 });
    }

    // Hitung masukan berstatus baru untuk badge notifikasi
    const { count: unreadCount } = await supabase
      .from("feedback")
      .select("*", { count: "exact", head: true })
      .eq("status", "baru");

    return NextResponse.json({
      feedback: data || [],
      feedbacks: data || [],
      total: count || 0,
      unreadCount: unreadCount || 0,
      page,
      offset,
      limit,
      totalPages: Math.ceil((count || 0) / limit),
    });
  } catch {
    return NextResponse.json({ error: "Terjadi kesalahan internal server." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await getAuthenticatedAdmin();
    if (!auth || !auth.user || !auth.role) {
      return NextResponse.json({ error: "Sesi admin tidak sah." }, { status: 401 });
    }

    if (auth.role !== "superadmin" && auth.role !== "admin") {
      return NextResponse.json(
        { error: "Peran Editor tidak memiliki izin untuk memperbarui status masukan." },
        { status: 403 }
      );
    }

    const { supabase } = auth;
    const body = await request.json();
    const { id, status } = body;

    const validStatuses = ["baru", "dibaca", "diproses", "selesai"];
    if (!id || !status || !validStatuses.includes(status)) {
      return NextResponse.json({ error: "ID dan status masukan tidak valid." }, { status: 400 });
    }

    const { data, error } = await supabase
      .from("feedback")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", id)
      .select()
      .single();

    if (error) {
      console.error("[Admin Feedback PATCH Error]:", error.message);
      return NextResponse.json({ error: "Gagal memperbarui status masukan." }, { status: 500 });
    }

    return NextResponse.json({ success: true, feedback: data });
  } catch {
    return NextResponse.json({ error: "Gagal memperbarui status masukan." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await getAuthenticatedAdmin();
    if (!auth || !auth.user || !auth.role) {
      return NextResponse.json({ error: "Sesi admin tidak sah." }, { status: 401 });
    }

    if (auth.role !== "superadmin" && auth.role !== "admin") {
      return NextResponse.json(
        { error: "Peran Editor tidak memiliki izin untuk menghapus masukan." },
        { status: 403 }
      );
    }

    const { supabase } = auth;
    const id = request.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "ID masukan wajib disertakan." }, { status: 400 });
    }

    const { error } = await supabase.from("feedback").delete().eq("id", id);
    if (error) {
      console.error("[Admin Feedback DELETE Error]:", error.message);
      return NextResponse.json({ error: "Gagal menghapus masukan." }, { status: 500 });
    }

    return NextResponse.json({ success: true, message: "Masukan berhasil dihapus." });
  } catch {
    return NextResponse.json({ error: "Gagal menghapus masukan." }, { status: 500 });
  }
}

