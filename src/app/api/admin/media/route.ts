import { NextResponse, type NextRequest } from "next/server";
import type { R2Bucket } from "@/types/cloudflare-bindings";
import { requireAdminPermission } from "@/lib/auth/admin-api";
import {
  deleteR2MediaObject,
  listR2Media,
  resolveR2Bucket,
  sanitizeMediaKey,
  uploadR2Media,
} from "@/lib/storage/r2";

async function resolveStorageOrUnavailable(): Promise<
  { ok: true; bucket: R2Bucket } | { ok: false; response: NextResponse }
> {
  const bucket = await resolveR2Bucket();
  if (!bucket) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: "Penyimpanan media Cloudflare R2 belum tersedia pada lingkungan ini.",
          code: "STORAGE_UNAVAILABLE",
        },
        { status: 503 }
      ),
    };
  }
  return { ok: true, bucket };
}

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdminPermission(request.headers, "media:list");
    if (!auth.ok) {
      return auth.response;
    }

    const storage = await resolveStorageOrUnavailable();
    if (!storage.ok) {
      return storage.response;
    }

    const media = await listR2Media(storage.bucket);
    return NextResponse.json({ media });
  } catch (err: unknown) {
    console.error("[Admin Media GET Error]:", err instanceof Error ? err.message : String(err));
    return NextResponse.json({ error: "Terjadi kesalahan saat memuat daftar media." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAdminPermission(request.headers, "media:upload");
    if (!auth.ok) {
      return auth.response;
    }

    const storage = await resolveStorageOrUnavailable();
    if (!storage.ok) {
      return storage.response;
    }

    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "Berkas tidak ditemukan dalam formulir." }, { status: 400 });
    }

    const fileBytes = new Uint8Array(await file.arrayBuffer());
    const uploaded = await uploadR2Media(storage.bucket, {
      bytes: fileBytes,
      mimeType: file.type,
      fileName: file.name,
      sizeBytes: file.size,
      uploadedBy: auth.user.email,
    });

    return NextResponse.json({
      success: true,
      file: {
        path: uploaded.path,
        publicUrl: uploaded.publicUrl,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.startsWith("INVALID_INPUT:")) {
      return NextResponse.json({ error: message.replace("INVALID_INPUT:", "").trim() }, { status: 400 });
    }
    if (message.startsWith("CONFLICT:")) {
      return NextResponse.json({ error: message.replace("CONFLICT:", "").trim() }, { status: 409 });
    }
    console.error("[Admin Media POST Error]:", message);
    return NextResponse.json({ error: "Terjadi kesalahan saat mengunggah berkas." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await requireAdminPermission(request.headers, "media:delete");
    if (!auth.ok) {
      return auth.response;
    }

    const storage = await resolveStorageOrUnavailable();
    if (!storage.ok) {
      return storage.response;
    }

    const filename =
      request.nextUrl.searchParams.get("name") ||
      request.nextUrl.searchParams.get("filename");

    if (!filename) {
      return NextResponse.json({ error: "Nama berkas wajib disertakan." }, { status: 400 });
    }

    const safeFilename = sanitizeMediaKey(filename);
    if (!safeFilename) {
      return NextResponse.json({ error: "Nama berkas tidak valid." }, { status: 400 });
    }

    const deleted = await deleteR2MediaObject(storage.bucket, safeFilename, auth.user.role);
    if (!deleted) {
      return NextResponse.json({ error: "Berkas media tidak ditemukan." }, { status: 404 });
    }

    return NextResponse.json({ success: true, message: "Berkas berhasil dihapus." });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[Admin Media DELETE Error]:", message);
    return NextResponse.json({ error: "Terjadi kesalahan saat menghapus berkas." }, { status: 500 });
  }
}
