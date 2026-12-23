import { NextResponse, type NextRequest } from "next/server";
import { getAuthenticatedAdmin } from "@/lib/supabase/server";
import { validateMediaUpload } from "@/lib/security/media-validation";

export async function GET() {
  try {
    const auth = await getAuthenticatedAdmin();
    if (!auth || !auth.user || !auth.role) {
      return NextResponse.json({ error: "Sesi admin tidak sah." }, { status: 401 });
    }

    const { supabase } = auth;
    const { data: files, error } = await supabase.storage
      .from("website-media")
      .list("", { sortBy: { column: "created_at", order: "desc" } });

    if (error) {
      console.error("[Admin Media GET Error]:", error.message);
      return NextResponse.json({ error: "Gagal memuat daftar media." }, { status: 500 });
    }

    const mediaWithUrls = (files || []).map((file) => {
      const { data: publicUrlData } = supabase.storage
        .from("website-media")
        .getPublicUrl(file.name);

      return {
        ...file,
        publicUrl: publicUrlData.publicUrl,
      };
    });

    return NextResponse.json({ media: mediaWithUrls });
  } catch {
    return NextResponse.json({ error: "Terjadi kesalahan saat memuat daftar media." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await getAuthenticatedAdmin();
    if (!auth || !auth.user || !auth.role) {
      return NextResponse.json({ error: "Sesi admin tidak sah." }, { status: 401 });
    }

    const { supabase } = auth;
    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "Berkas tidak ditemukan dalam formulir." }, { status: 400 });
    }

    const fileBytes = new Uint8Array(await file.arrayBuffer());
    const validation = validateMediaUpload({
      bytes: fileBytes,
      mimeType: file.type,
      fileName: file.name,
      sizeBytes: file.size,
    });

    if (!validation.valid || !validation.safeFilename) {
      return NextResponse.json(
        { error: validation.error || "Berkas media tidak valid." },
        { status: 400 }
      );
    }

    const { data, error } = await supabase.storage
      .from("website-media")
      .upload(validation.safeFilename, fileBytes, {
        cacheControl: "3600",
        upsert: false,
        contentType: file.type,
      });

    if (error) {
      console.error("[Admin Media Upload Error]:", error.message);
      return NextResponse.json({ error: "Gagal mengunggah berkas ke penyimpanan media." }, { status: 500 });
    }

    const { data: publicUrlData } = supabase.storage
      .from("website-media")
      .getPublicUrl(data.path);

    return NextResponse.json({
      success: true,
      file: {
        path: data.path,
        publicUrl: publicUrlData.publicUrl,
      },
    });
  } catch {
    return NextResponse.json({ error: "Terjadi kesalahan saat mengunggah berkas." }, { status: 500 });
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
        { error: "Peran Editor tidak memiliki izin untuk menghapus berkas media." },
        { status: 403 }
      );
    }

    const { supabase } = auth;

    // Gunakan query param "name" (konsisten dengan admin/media page.tsx)
    const filename = request.nextUrl.searchParams.get("name") ||
                     request.nextUrl.searchParams.get("filename");

    if (!filename) {
      return NextResponse.json({ error: "Nama berkas wajib disertakan." }, { status: 400 });
    }

    // Sanitasi: pastikan tidak ada path traversal (hanya nama berkas, bukan path)
    const safeFilename = filename.replace(/[/\\]/g, "");
    if (!safeFilename || safeFilename !== filename) {
      return NextResponse.json({ error: "Nama berkas tidak valid." }, { status: 400 });
    }

    const { error } = await supabase.storage
      .from("website-media")
      .remove([safeFilename]);

    if (error) {
      console.error("[Admin Media DELETE Error]:", error.message);
      return NextResponse.json({ error: "Gagal menghapus berkas media." }, { status: 500 });
    }

    return NextResponse.json({ success: true, message: "Berkas berhasil dihapus." });
  } catch {
    return NextResponse.json({ error: "Terjadi kesalahan saat menghapus berkas." }, { status: 500 });
  }
}
