import { timingSafeEqual, createHash } from "node:crypto";

export interface SetupSecretCheckResult {
  valid: boolean;
  configured: boolean;
  reason?: string;
}

/**
 * Memeriksa kunci setup administrator secara fail-closed dan constant-time.
 * Jika `ADMIN_SETUP_SECRET` belum dikonfigurasi pada environment server,
 * endpoint setup wajib menolak permintaan secara default.
 */
export function verifySetupSecret(
  providedSecret: unknown,
  configuredSecret: string | undefined
): SetupSecretCheckResult {
  const expected = typeof configuredSecret === "string" ? configuredSecret.trim() : "";
  if (!expected) {
    return {
      valid: false,
      configured: false,
      reason:
        "ADMIN_SETUP_SECRET belum dikonfigurasi di server. Setup administrator dinonaktifkan sampai token rahasia diatur pada Environment Variables.",
    };
  }

  if (typeof providedSecret !== "string" || providedSecret.trim() === "") {
    return {
      valid: false,
      configured: true,
      reason: "Token rahasia inisialisasi (ADMIN_SETUP_SECRET) wajib diisi.",
    };
  }

  const providedDigest = createHash("sha256").update(providedSecret.trim(), "utf8").digest();
  const expectedDigest = createHash("sha256").update(expected, "utf8").digest();

  const matches = timingSafeEqual(providedDigest, expectedDigest);
  if (!matches) {
    return {
      valid: false,
      configured: true,
      reason: "Token rahasia inisialisasi (ADMIN_SETUP_SECRET) tidak valid.",
    };
  }

  return { valid: true, configured: true };
}
