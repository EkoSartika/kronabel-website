import { NextResponse, type NextRequest } from "next/server";
import type { R2Bucket } from "@/types/cloudflare-bindings";
import { requireAdminPermission } from "@/lib/auth/admin-api";
import {
  findAllMediaReferencesInD1,
  findMediaReferencesInD1,
} from "@/lib/db/repositories/media-references";
import {
  MAX_MEDIA_FILE_SIZE_BYTES,
  MAX_MEDIA_MULTIPART_REQUEST_BYTES,
  validateMediaMetadata,
} from "@/lib/security/media-validation";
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

    const [media, referenceMap] = await Promise.all([
      listR2Media(storage.bucket),
      findAllMediaReferencesInD1(auth.db),
    ]);

    const enrichedMedia = media.map((item) => {
      const refs = referenceMap.get(item.name) || [];
      return {
        ...item,
        inUse: refs.length > 0,
        usedIn: refs,
      };
    });

    return NextResponse.json({ media: enrichedMedia });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    if (
      message.startsWith("STORAGE_LIST_LIMIT:") ||
      message.startsWith("STORAGE_PAGINATION_ERROR:") ||
      message.startsWith("STORAGE_ERROR:") ||
      message.startsWith("REFERENCE_CHECK_FAILED:")
    ) {
      console.error("[Admin Media GET Fail-Closed]:", message);
      return NextResponse.json(
        {
          error: "Gagal memuat daftar media secara utuh dan aman.",
          code: message.split(":")[0],
        },
        { status: 503 }
      );
    }
    console.error("[Admin Media GET Error]:", message);
    return NextResponse.json({ error: "Terjadi kesalahan saat memuat daftar media." }, { status: 500 });
  }
}

type BoundedParseResult =
  | { ok: true; formData: FormData }
  | { ok: false; response: NextResponse };

/**
 * M-01: Membaca dan memvalidasi stream multipart secara bertahap dengan batas total
 * `MAX_MEDIA_MULTIPART_REQUEST_BYTES` (5 MB berkas + 256 KB overhead multipart)
 * sebelum parser multipart mengumpulkan isi body tanpa batas ke memori Worker.
 */
async function parseBoundedMultipartFormData(
  request: NextRequest
): Promise<BoundedParseResult> {
  // 1. Pre-check Content-Length sebelum membaca body apabila header tersedia
  const rawContentLength = request.headers.get("content-length");
  if (rawContentLength !== null) {
    const trimmedLen = rawContentLength.trim();
    if (!/^\d+$/.test(trimmedLen)) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Header Content-Length tidak valid.", code: "INVALID_INPUT" },
          { status: 400 }
        ),
      };
    }
    const parsedLen = Number(trimmedLen);
    if (!Number.isSafeInteger(parsedLen) || parsedLen <= 0) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Ukuran permintaan unggah tidak valid.", code: "INVALID_INPUT" },
          { status: 400 }
        ),
      };
    }
    if (parsedLen > MAX_MEDIA_MULTIPART_REQUEST_BYTES) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            error: "Ukuran permintaan unggah melebihi batas maksimal 5 MB.",
            code: "PAYLOAD_TOO_LARGE",
          },
          { status: 413 }
        ),
      };
    }
  }

  if (request.signal?.aborted) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Permintaan unggah dibatalkan sebelum diproses.", code: "REQUEST_ABORTED" },
        { status: 400 }
      ),
    };
  }

  const contentType = (request.headers.get("content-type") || "").trim();
  const bodyStream = request.body;

  if (!bodyStream || typeof bodyStream.getReader !== "function") {
    if (typeof Request !== "undefined" && request instanceof Request) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Body permintaan unggah kosong atau tidak tersedia.", code: "INVALID_INPUT" },
          { status: 400 }
        ),
      };
    }
    try {
      const formData = await request.formData();
      return { ok: true, formData };
    } catch {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Payload formulir multipart tidak valid.", code: "INVALID_INPUT" },
          { status: 400 }
        ),
      };
    }
  }

  if (!contentType.toLowerCase().includes("multipart/form-data")) {
    await bodyStream.cancel().catch(() => {});
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Header Content-Type harus multipart/form-data.", code: "INVALID_INPUT" },
        { status: 400 }
      ),
    };
  }

  let reader: ReadableStreamDefaultReader<Uint8Array>;
  try {
    reader = bodyStream.getReader();
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Aliran data unggahan tidak dapat dibaca.", code: "STREAM_ERROR" },
        { status: 400 }
      ),
    };
  }

  type StreamFailureKind = "none" | "too_large" | "empty" | "aborted" | "stream_error";
  let totalBytes = 0;
  const streamState: { failureKind: StreamFailureKind } = { failureKind: "none" };

  const onAbort = () => {
    streamState.failureKind = "aborted";
    void reader.cancel("REQUEST_ABORTED").catch(() => {});
  };
  request.signal?.addEventListener?.("abort", onAbort, { once: true });

  const getFailureKind = (): StreamFailureKind => streamState.failureKind;

  const boundedStream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (getFailureKind() === "aborted" || request.signal?.aborted) {
        streamState.failureKind = "aborted";
        await reader.cancel("REQUEST_ABORTED").catch(() => {});
        controller.error(new Error("REQUEST_ABORTED"));
        return;
      }

      try {
        while (true) {
          const { done, value } = await reader.read();

          if (getFailureKind() === "aborted" || request.signal?.aborted) {
            streamState.failureKind = "aborted";
            await reader.cancel("REQUEST_ABORTED").catch(() => {});
            controller.error(new Error("REQUEST_ABORTED"));
            return;
          }

          if (done) {
            if (totalBytes === 0) {
              streamState.failureKind = "empty";
              controller.error(new Error("EMPTY_BODY"));
              return;
            }
            controller.close();
            return;
          }

          if (!value || value.byteLength === 0) {
            continue;
          }

          if (totalBytes + value.byteLength > MAX_MEDIA_MULTIPART_REQUEST_BYTES) {
            streamState.failureKind = "too_large";
            await reader.cancel("PAYLOAD_TOO_LARGE").catch(() => {});
            controller.error(new Error("PAYLOAD_TOO_LARGE"));
            return;
          }

          totalBytes += value.byteLength;
          controller.enqueue(value);
          return;
        }
      } catch {
        if (streamState.failureKind === "none") {
          streamState.failureKind = request.signal?.aborted ? "aborted" : "stream_error";
        }
        await reader.cancel().catch(() => {});
        controller.error(new Error(streamState.failureKind.toUpperCase()));
      }
    },
    async cancel(reason) {
      await reader.cancel(reason).catch(() => {});
    },
  });

  try {
    const parserResponse = new Response(boundedStream, {
      headers: { "content-type": contentType },
    });
    const formData = await parserResponse.formData();
    return { ok: true, formData };
  } catch {
    if (streamState.failureKind === "too_large") {
      return {
        ok: false,
        response: NextResponse.json(
          {
            error: "Ukuran permintaan unggah melebihi batas maksimal 5 MB.",
            code: "PAYLOAD_TOO_LARGE",
          },
          { status: 413 }
        ),
      };
    }
    if (streamState.failureKind === "empty") {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Body permintaan unggah kosong.", code: "INVALID_INPUT" },
          { status: 400 }
        ),
      };
    }
    if (streamState.failureKind === "aborted" || request.signal?.aborted) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Permintaan unggah dibatalkan sebelum selesai.", code: "REQUEST_ABORTED" },
          { status: 400 }
        ),
      };
    }
    if (streamState.failureKind === "stream_error") {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Terjadi gangguan saat membaca aliran berkas unggahan.", code: "STREAM_ERROR" },
          { status: 400 }
        ),
      };
    }
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Payload formulir multipart tidak valid.", code: "INVALID_INPUT" },
        { status: 400 }
      ),
    };
  } finally {
    request.signal?.removeEventListener?.("abort", onAbort);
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

    const parsedForm = await parseBoundedMultipartFormData(request);
    if (!parsedForm.ok) {
      return parsedForm.response;
    }
    const formData = parsedForm.formData;

    const fileEntry = formData.get("file");
    if (
      !fileEntry ||
      typeof fileEntry !== "object" ||
      typeof (fileEntry as File).arrayBuffer !== "function"
    ) {
      return NextResponse.json(
        { error: "Berkas tidak ditemukan dalam formulir.", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const file = fileEntry as File;

    // S-01: Validasi ukuran file, MIME, dan ekstensi sebelum membaca buffer biner
    const preCheck = validateMediaMetadata({
      mimeType: file.type || "",
      fileName: file.name || "",
      sizeBytes: typeof file.size === "number" ? file.size : 0,
    });

    if (!preCheck.valid) {
      const status = preCheck.errorCode === "PAYLOAD_TOO_LARGE" ? 413 : 400;
      return NextResponse.json(
        {
          error: preCheck.error || "Berkas media tidak valid.",
          code: preCheck.errorCode || "INVALID_INPUT",
        },
        { status }
      );
    }

    const fileBytes = new Uint8Array(await file.arrayBuffer());

    // Defense-in-depth: jangan mengandalkan Content-Length maupun file.size klien
    if (fileBytes.byteLength <= 0) {
      return NextResponse.json(
        { error: "Berkas gambar kosong atau rusak.", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }
    if (fileBytes.byteLength > MAX_MEDIA_FILE_SIZE_BYTES) {
      return NextResponse.json(
        { error: "Ukuran berkas melebihi batas maksimal 5 MB.", code: "PAYLOAD_TOO_LARGE" },
        { status: 413 }
      );
    }

    const uploaded = await uploadR2Media(storage.bucket, {
      bytes: fileBytes,
      mimeType: file.type || "",
      fileName: file.name || "",
      sizeBytes: fileBytes.byteLength,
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
    if (message.startsWith("PAYLOAD_TOO_LARGE:")) {
      return NextResponse.json(
        { error: message.replace("PAYLOAD_TOO_LARGE:", "").trim(), code: "PAYLOAD_TOO_LARGE" },
        { status: 413 }
      );
    }
    if (message.startsWith("INVALID_INPUT:")) {
      return NextResponse.json(
        { error: message.replace("INVALID_INPUT:", "").trim(), code: "INVALID_INPUT" },
        { status: 400 }
      );
    }
    if (message.startsWith("CONFLICT:")) {
      return NextResponse.json(
        { error: message.replace("CONFLICT:", "").trim(), code: "CONFLICT" },
        { status: 409 }
      );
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
      return NextResponse.json(
        { error: "Nama berkas wajib disertakan.", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const safeFilename = sanitizeMediaKey(filename);
    if (!safeFilename) {
      return NextResponse.json(
        { error: "Nama berkas tidak valid.", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    // S-02: Periksa referensi published/draft/settings sebelum delete (fail-closed)
    const activeReferences = await findMediaReferencesInD1(auth.db, safeFilename);
    if (activeReferences.length > 0) {
      return NextResponse.json(
        {
          error: `Berkas media masih digunakan oleh konten/pengaturan (${activeReferences.join(", ")}) dan tidak dapat dihapus.`,
          code: "MEDIA_IN_USE",
          referencedBy: activeReferences,
        },
        { status: 409 }
      );
    }

    const deleted = await deleteR2MediaObject(storage.bucket, safeFilename, auth.user.role, {
      checkReferences: (key) => findMediaReferencesInD1(auth.db, key),
    });
    if (!deleted) {
      return NextResponse.json(
        { error: "Berkas media tidak ditemukan.", code: "NOT_FOUND" },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, message: "Berkas berhasil dihapus." });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.startsWith("MEDIA_IN_USE:")) {
      return NextResponse.json(
        {
          error: message.replace("MEDIA_IN_USE:", "").trim(),
          code: "MEDIA_IN_USE",
        },
        { status: 409 }
      );
    }
    if (message.startsWith("REFERENCE_CHECK_FAILED:")) {
      console.error("[Admin Media DELETE Fail-Closed]:", message);
      return NextResponse.json(
        {
          error: "Gagal memeriksa referensi media di database; penghapusan dibatalkan demi keamanan data.",
          code: "REFERENCE_CHECK_FAILED",
        },
        { status: 503 }
      );
    }
    if (message.startsWith("FORBIDDEN:")) {
      return NextResponse.json(
        { error: message.replace("FORBIDDEN:", "").trim(), code: "FORBIDDEN" },
        { status: 403 }
      );
    }
    if (message.startsWith("INVALID_INPUT:")) {
      return NextResponse.json(
        { error: message.replace("INVALID_INPUT:", "").trim(), code: "INVALID_INPUT" },
        { status: 400 }
      );
    }
    console.error("[Admin Media DELETE Error]:", message);
    return NextResponse.json({ error: "Terjadi kesalahan saat menghapus berkas." }, { status: 500 });
  }
}
