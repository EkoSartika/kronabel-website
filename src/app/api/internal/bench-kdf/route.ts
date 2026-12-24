import { createHash, scrypt, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

const SYNTHETIC_BENCH_INPUT = "kronabel-phase14a-synthetic-vector-no-user-input";

async function resolveBenchSecret(): Promise<string> {
  const fromProcess = process.env.BENCH_PROBE_SECRET?.trim();
  if (fromProcess) return fromProcess;

  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const context = await getCloudflareContext({ async: true });
    const fromCf = (context?.env as { BENCH_PROBE_SECRET?: string } | undefined)
      ?.BENCH_PROBE_SECRET?.trim();
    if (fromCf) return fromCf;
  } catch {
    // Abaikan jika di luar runtime Cloudflare
  }

  return "";
}

function constantTimeEquals(provided: string, expected: string): boolean {
  const a = createHash("sha256").update(provided, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
}

async function runPbkdf2Sha256_100k(): Promise<{ durationMs: number; derivedBytes: number }> {
  const enc = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const t0 = performance.now();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(SYNTHETIC_BENCH_INPUT),
    { name: "PBKDF2" },
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt,
      iterations: 100_000,
    },
    key,
    256
  );
  const t1 = performance.now();
  return {
    durationMs: Number((t1 - t0).toFixed(3)),
    derivedBytes: bits.byteLength,
  };
}

function scryptAsync(
  input: string,
  salt: Uint8Array,
  keylen: number,
  options: { N: number; r: number; p: number; maxmem: number }
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(input, salt, keylen, options, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

async function runScrypt_16384(): Promise<{ durationMs: number; derivedBytes: number }> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const t0 = performance.now();
  const buf = await scryptAsync(SYNTHETIC_BENCH_INPUT, salt, 32, {
    N: 16_384,
    r: 8,
    p: 1,
    maxmem: 32 * 1024 * 1024,
  });
  const t1 = performance.now();
  return {
    durationMs: Number((t1 - t0).toFixed(3)),
    derivedBytes: buf.byteLength,
  };
}

export async function POST(request: NextRequest) {
  const expectedSecret = await resolveBenchSecret();
  if (!expectedSecret) {
    return NextResponse.json(
      { error: "Temporary benchmark probe secret is not configured." },
      { status: 503 }
    );
  }

  const providedSecret = request.headers.get("x-bench-secret")?.trim() || "";
  if (!providedSecret || !constantTimeEquals(providedSecret, expectedSecret)) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  let algo: "pbkdf2" | "scrypt" = "pbkdf2";
  try {
    const body = (await request.json()) as { algo?: unknown };
    if (body?.algo === "scrypt") {
      algo = "scrypt";
    } else if (body?.algo && body.algo !== "pbkdf2") {
      return NextResponse.json(
        { error: "Unsupported algorithm. Use 'pbkdf2' or 'scrypt'." },
        { status: 400 }
      );
    }
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (algo === "pbkdf2") {
    const res = await runPbkdf2Sha256_100k();
    return NextResponse.json({
      ok: true,
      algo: "pbkdf2-hmac-sha256",
      params: { iterations: 100_000, hash: "SHA-256", keyBits: 256 },
      durationMs: res.durationMs,
      derivedBytes: res.derivedBytes,
    });
  }

  const res = await runScrypt_16384();
  return NextResponse.json({
    ok: true,
    algo: "scrypt",
    params: { N: 16_384, r: 8, p: 1, keyBytes: 32 },
    durationMs: res.durationMs,
    derivedBytes: res.derivedBytes,
  });
}
