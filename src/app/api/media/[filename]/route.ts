import { NextResponse, type NextRequest } from "next/server";
import { getR2MediaObject, resolveR2Bucket } from "@/lib/storage/r2";

export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ filename: string }> }
) {
  try {
    const bucket = await resolveR2Bucket();
    if (!bucket) {
      return NextResponse.json(
        {
          error: "Penyimpanan media Cloudflare R2 belum tersedia pada lingkungan ini.",
          code: "STORAGE_UNAVAILABLE",
        },
        { status: 503 }
      );
    }

    const resolvedParams = await context.params;
    const rawFilename = resolvedParams?.filename || "";

    let mediaResult: Awaited<ReturnType<typeof getR2MediaObject>>;
    try {
      mediaResult = await getR2MediaObject(bucket, rawFilename);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      if (message.startsWith("INVALID_INPUT:")) {
        return NextResponse.json(
          { error: message.replace("INVALID_INPUT:", "").trim(), code: "INVALID_INPUT" },
          { status: 400 }
        );
      }
      if (message.startsWith("FORBIDDEN_MEDIA_TYPE:")) {
        return NextResponse.json(
          { error: message.replace("FORBIDDEN_MEDIA_TYPE:", "").trim(), code: "FORBIDDEN_MEDIA_TYPE" },
          { status: 403 }
        );
      }
      throw err;
    }

    if (!mediaResult) {
      return NextResponse.json(
        { error: "Berkas media tidak ditemukan.", code: "NOT_FOUND" },
        { status: 404 }
      );
    }

    return new NextResponse(mediaResult.object.body as BodyInit, {
      status: 200,
      headers: mediaResult.headers,
    });
  } catch (err: unknown) {
    console.error("[Public Media GET Error]:", err instanceof Error ? err.message : String(err));
    return NextResponse.json(
      { error: "Gagal mengambil berkas media." },
      { status: 500 }
    );
  }
}
