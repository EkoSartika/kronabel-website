import { NextResponse, type NextRequest } from "next/server";
import type { AdminRole } from "@/types/cms";
import { requireAdminPermission } from "@/lib/auth/admin-api";
import {
  createAdminUser,
  listPublicAdminUsers,
  updateAdminUserRoleOrActive,
} from "@/lib/db/repositories/admin-users";

const VALID_ROLES = new Set<AdminRole>(["superadmin", "admin", "editor"]);
const ACCESS_MANAGED_HASH_MARKER = "!CF_ACCESS_MANAGED!";
const ACCESS_MANAGED_SALT_MARKER = "none";
const ACCESS_MANAGED_ALGO_MARKER = "cloudflare-access-rs256";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdminPermission(request.headers, "users:read");
    if (!auth.ok) {
      return auth.response;
    }

    const users = await listPublicAdminUsers(auth.db, auth.user.role);
    return NextResponse.json({ users });
  } catch (err: unknown) {
    console.error("[Admin Users GET Error]:", err instanceof Error ? err.message : String(err));
    return NextResponse.json({ error: "Gagal memuat daftar akun pengelola." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAdminPermission(request.headers, "users:manage");
    if (!auth.ok) {
      return auth.response;
    }

    let body: { email?: unknown; username?: unknown; role?: unknown };
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Format payload JSON tidak valid." }, { status: 400 });
    }

    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const username = typeof body?.username === "string" ? body.username.trim() : "";
    const role = typeof body?.role === "string" ? (body.role.trim() as AdminRole) : ("" as AdminRole);

    if (!email || !username || !VALID_ROLES.has(role)) {
      return NextResponse.json(
        { error: "Parameter email, username, dan role (superadmin/admin/editor) wajib valid." },
        { status: 400 }
      );
    }

    const created = await createAdminUser(auth.db, auth.user.role, {
      email,
      username,
      role,
      passwordHash: ACCESS_MANAGED_HASH_MARKER,
      passwordSalt: ACCESS_MANAGED_SALT_MARKER,
      passwordAlgo: ACCESS_MANAGED_ALGO_MARKER,
    });

    return NextResponse.json({ success: true, user: created }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.startsWith("INVALID_INPUT:")) {
      return NextResponse.json({ error: message.replace("INVALID_INPUT:", "").trim() }, { status: 400 });
    }
    if (message.toLowerCase().includes("unique")) {
      return NextResponse.json(
        { error: "Email atau username sudah terdaftar pada akun pengelola lain." },
        { status: 409 }
      );
    }
    console.error("[Admin Users POST Error]:", message);
    return NextResponse.json({ error: "Gagal menambahkan akun pengelola." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await requireAdminPermission(request.headers, "users:manage");
    if (!auth.ok) {
      return auth.response;
    }

    let body: { id?: unknown; role?: unknown; is_active?: unknown };
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Format payload JSON tidak valid." }, { status: 400 });
    }

    const id = typeof body?.id === "string" ? body.id.trim() : "";
    if (!id) {
      return NextResponse.json({ error: "ID akun pengelola wajib disertakan." }, { status: 400 });
    }

    const patch: { role?: AdminRole; is_active?: boolean } = {};
    if (body.role !== undefined) {
      if (typeof body.role !== "string" || !VALID_ROLES.has(body.role as AdminRole)) {
        return NextResponse.json({ error: "Nilai role tidak valid." }, { status: 400 });
      }
      patch.role = body.role as AdminRole;
    }
    if (body.is_active !== undefined) {
      if (typeof body.is_active !== "boolean") {
        return NextResponse.json({ error: "Nilai is_active harus berupa boolean." }, { status: 400 });
      }
      patch.is_active = body.is_active;
    }

    if (patch.role === undefined && patch.is_active === undefined) {
      return NextResponse.json({ error: "Tidak ada perubahan yang dikirim." }, { status: 400 });
    }

    const updated = await updateAdminUserRoleOrActive(
      auth.db,
      auth.user.id,
      auth.user.role,
      id,
      patch
    );

    if (!updated) {
      return NextResponse.json({ error: "Akun pengelola tidak ditemukan." }, { status: 404 });
    }

    return NextResponse.json({ success: true, user: updated });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.startsWith("FORBIDDEN:")) {
      return NextResponse.json({ error: message.replace("FORBIDDEN:", "").trim() }, { status: 403 });
    }
    console.error("[Admin Users PATCH Error]:", message);
    return NextResponse.json({ error: "Gagal memperbarui akun pengelola." }, { status: 500 });
  }
}
