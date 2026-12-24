import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { requireAdminPermission } from "@/lib/auth/admin-api";
import {
  getAllSiteSettingsForAdmin,
  upsertSiteSetting,
} from "@/lib/db/repositories/settings";

const PUBLIC_SETTING_KEYS = new Set(["general", "donation", "release"]);
const ALLOWED_SETTING_KEYS = new Set(["general", "donation", "release"]);

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdminPermission(request.headers, "settings:read");
    if (!auth.ok) {
      return auth.response;
    }

    const { settingsMap, raw } = await getAllSiteSettingsForAdmin(auth.db, auth.user.role);
    return NextResponse.json({ settings: settingsMap, raw });
  } catch (err: unknown) {
    console.error("[Admin Settings GET Error]:", err instanceof Error ? err.message : String(err));
    return NextResponse.json({ error: "Gagal memuat pengaturan website." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAdminPermission(request.headers, "settings:write");
    if (!auth.ok) {
      return auth.response;
    }

    let body: {
      key?: unknown;
      value?: unknown;
      description?: unknown;
      is_public?: unknown;
    };
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Format payload JSON tidak valid." }, { status: 400 });
    }

    const { key, value, description, is_public } = body || {};

    if (
      !key ||
      typeof key !== "string" ||
      !ALLOWED_SETTING_KEYS.has(key) ||
      value === undefined ||
      typeof value !== "object" ||
      value === null ||
      Array.isArray(value)
    ) {
      return NextResponse.json(
        {
          error:
            "Parameter key harus berupa 'general', 'donation', atau 'release' dengan value objek JSONB.",
        },
        { status: 400 }
      );
    }

    const resolvedIsPublic =
      typeof is_public === "boolean" ? is_public : PUBLIC_SETTING_KEYS.has(key);

    const setting = await upsertSiteSetting(auth.db, auth.user.id, auth.user.role, {
      key,
      value: value as Record<string, unknown>,
      description: typeof description === "string" ? description : null,
      is_public: resolvedIsPublic,
    });

    try {
      revalidatePath("/", "layout");
    } catch {
      // Abaikan jika di luar cache context
    }

    return NextResponse.json({ success: true, setting });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.startsWith("INVALID_INPUT:")) {
      return NextResponse.json({ error: message.replace("INVALID_INPUT:", "").trim() }, { status: 400 });
    }
    console.error("[Admin Settings POST Error]:", message);
    return NextResponse.json({ error: "Gagal menyimpan pengaturan." }, { status: 500 });
  }
}
