import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { requireAdminPermission } from "@/lib/auth/admin-api";
import {
  listSiteContentsForAdmin,
  saveSiteContentWithHistory,
} from "@/lib/db/repositories/content";
import { validateAndSanitizeCmsPayload } from "@/lib/cms/structured-content";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdminPermission(request.headers, "content:read");
    if (!auth.ok) {
      return auth.response;
    }

    const page = request.nextUrl.searchParams.get("page");
    const contents = await listSiteContentsForAdmin(auth.db, auth.user.role, page);
    return NextResponse.json({ contents });
  } catch (err: unknown) {
    console.error("[Admin Content GET Error]:", err instanceof Error ? err.message : String(err));
    return NextResponse.json({ error: "Gagal memuat daftar konten." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAdminPermission(request.headers, "content:write");
    if (!auth.ok) {
      return auth.response;
    }

    let body: {
      key?: unknown;
      page?: unknown;
      section?: unknown;
      title?: unknown;
      content?: unknown;
      status?: unknown;
    };
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Format payload JSON tidak valid." }, { status: 400 });
    }

    const { key, page, section, title, content, status } = body || {};
    if (
      typeof key !== "string" ||
      !key.trim() ||
      typeof page !== "string" ||
      !page.trim() ||
      typeof section !== "string" ||
      !section.trim() ||
      !content ||
      typeof content !== "object" ||
      Array.isArray(content)
    ) {
      return NextResponse.json(
        { error: "Parameter key, page, section, dan objek content wajib diisi." },
        { status: 400 }
      );
    }

    const sanitizedContent = validateAndSanitizeCmsPayload(
      key.trim(),
      content as Record<string, unknown>
    );

    const saved = await saveSiteContentWithHistory(auth.db, auth.user.id, auth.user.role, {
      key,
      page,
      section,
      title: typeof title === "string" ? title : null,
      content: sanitizedContent,
      status: status === "draft" ? "draft" : "published",
    });

    try {
      revalidatePath("/", "layout");
      revalidatePath("/tentang");
      revalidatePath("/unduh");
      revalidatePath("/riwayat-versi");
      revalidatePath("/panduan");
      revalidatePath("/masukan");
      revalidatePath("/dukungan");
      revalidatePath("/privasi");
    } catch {
      // Abaikan jika dipanggil di luar konteks request cache
    }

    return NextResponse.json({ success: true, data: saved });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.startsWith("INVALID_INPUT:")) {
      return NextResponse.json({ error: message.replace("INVALID_INPUT:", "").trim() }, { status: 400 });
    }
    console.error("[Admin Content POST Error]:", message);
    return NextResponse.json(
      { error: "Gagal menyimpan pembaruan konten ke database." },
      { status: 500 }
    );
  }
}
