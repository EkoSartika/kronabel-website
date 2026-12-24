import { NextResponse, type NextRequest } from "next/server";
import { requireAdminPermission } from "@/lib/auth/admin-api";
import {
  deleteFeedbackById,
  queryFeedbackForAdmin,
  updateFeedbackStatus,
} from "@/lib/db/repositories/feedback";

const VALID_STATUSES = new Set(["baru", "dibaca", "diproses", "selesai"]);

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdminPermission(request.headers, "feedback:read");
    if (!auth.ok) {
      return auth.response;
    }

    const searchParams = request.nextUrl.searchParams;
    const category = searchParams.get("category");
    const status = searchParams.get("status");
    const search = searchParams.get("search");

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

    const { items, total, unreadCount } = await queryFeedbackForAdmin(auth.db, auth.user.role, {
      category,
      status,
      search,
      limit,
      offset,
    });

    return NextResponse.json({
      feedback: items,
      feedbacks: items,
      total,
      unreadCount,
      page,
      offset,
      limit,
      totalPages: Math.ceil(total / limit),
    });
  } catch (err: unknown) {
    console.error("[Admin Feedback GET Error]:", err instanceof Error ? err.message : String(err));
    return NextResponse.json({ error: "Gagal memuat daftar masukan." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await requireAdminPermission(request.headers, "feedback:update");
    if (!auth.ok) {
      return auth.response;
    }

    let body: { id?: unknown; status?: unknown };
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Format payload JSON tidak valid." }, { status: 400 });
    }

    const id = typeof body?.id === "string" ? body.id.trim() : "";
    const status = typeof body?.status === "string" ? body.status.trim() : "";

    if (!id || !VALID_STATUSES.has(status)) {
      return NextResponse.json({ error: "ID dan status masukan tidak valid." }, { status: 400 });
    }

    const updated = await updateFeedbackStatus(auth.db, auth.user.role, id, status);
    if (!updated) {
      return NextResponse.json({ error: "Masukan tidak ditemukan." }, { status: 404 });
    }

    return NextResponse.json({ success: true, feedback: updated });
  } catch (err: unknown) {
    console.error("[Admin Feedback PATCH Error]:", err instanceof Error ? err.message : String(err));
    return NextResponse.json({ error: "Gagal memperbarui status masukan." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await requireAdminPermission(request.headers, "feedback:delete");
    if (!auth.ok) {
      return auth.response;
    }

    const id = request.nextUrl.searchParams.get("id")?.trim() || "";
    if (!id) {
      return NextResponse.json({ error: "ID masukan wajib disertakan." }, { status: 400 });
    }

    const deleted = await deleteFeedbackById(auth.db, auth.user.role, id);
    if (!deleted) {
      return NextResponse.json({ error: "Masukan tidak ditemukan." }, { status: 404 });
    }

    return NextResponse.json({ success: true, message: "Masukan berhasil dihapus." });
  } catch (err: unknown) {
    console.error("[Admin Feedback DELETE Error]:", err instanceof Error ? err.message : String(err));
    return NextResponse.json({ error: "Gagal menghapus masukan." }, { status: 500 });
  }
}
