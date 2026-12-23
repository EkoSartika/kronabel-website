import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { getAuthenticatedAdmin } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  try {
    const auth = await getAuthenticatedAdmin();
    if (!auth || !auth.user || !auth.role) {
      return NextResponse.json({ error: "Sesi admin tidak sah." }, { status: 401 });
    }

    const { supabase } = auth;
    const page = request.nextUrl.searchParams.get("page");
    let query = supabase.from("site_content").select("*").order("updated_at", { ascending: false });

    if (page) {
      query = query.eq("page", page);
    }

    const { data, error } = await query;
    if (error) {
      console.error("[Admin Content GET Error]:", error.message);
      return NextResponse.json({ error: "Gagal memuat daftar konten." }, { status: 500 });
    }

    return NextResponse.json({ contents: data });
  } catch {
    return NextResponse.json({ error: "Terjadi kesalahan internal server." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await getAuthenticatedAdmin();
    if (!auth || !auth.user || !auth.role) {
      return NextResponse.json({ error: "Sesi admin tidak sah." }, { status: 401 });
    }

    const { supabase, user } = auth;
    const body = await request.json();
    const { key, page, section, title, content, status } = body;

    if (!key || !page || !section || !content) {
      return NextResponse.json({ error: "Parameter key, page, section, dan content wajib diisi." }, { status: 400 });
    }

    const validStatus = status === "draft" ? "draft" : "published";

    // 1. Simpan/perbarui di tabel site_content
    const { data: updatedContent, error: upsertError } = await supabase
      .from("site_content")
      .upsert({
        key,
        page,
        section,
        title: title || null,
        content,
        status: validStatus,
        updated_at: new Date().toISOString(),
        updated_by: user.id,
      })
      .select()
      .single();

    if (upsertError) {
      console.error("[Admin Content POST Error]:", upsertError.message);
      return NextResponse.json({ error: "Gagal menyimpan pembaruan konten." }, { status: 500 });
    }

    // 2. Simpan jejak audit ke content_history
    await supabase.from("content_history").insert({
      content_key: key,
      page,
      section,
      content,
      status: validStatus,
      changed_by: user.id,
    });

    // 3. Revalidasi cache halaman publik agar perubahan langsung aktif tanpa redeploy
    try {
      revalidatePath("/", "layout");
    } catch {
      // Abaikan jika dipanggil di luar konteks request cache
    }

    return NextResponse.json({ success: true, data: updatedContent });
  } catch {
    return NextResponse.json({ error: "Terjadi kesalahan internal saat menyimpan konten." }, { status: 500 });
  }
}

