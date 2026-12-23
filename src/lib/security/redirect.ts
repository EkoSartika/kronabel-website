const DEFAULT_ADMIN_PATH = "/admin";

/**
 * Memvalidasi dan menormalkan parameter redirect `next` agar hanya menerima
 * rute internal di bawah `/admin`. Menolak URL eksternal, protocol-relative (`//`),
 * backslash (`\`), variasi percent-encoding, karakter kontrol, maupun `@`.
 */
export function sanitizeAdminNextPath(
  rawNext: string | null | undefined,
  fallback: string = DEFAULT_ADMIN_PATH
): string {
  if (!rawNext || typeof rawNext !== "string") {
    return fallback;
  }

  let candidate = rawNext.trim();
  if (!candidate) {
    return fallback;
  }

  // Tolak karakter kontrol atau whitespace tersembunyi sebelum maupun sesudah decode
  if (/[\u0000-\u001f\u007f]/.test(candidate)) {
    return fallback;
  }

  // Deteksi multi-encoding atau encoding berbahaya (%2f, %5c, %40, %00, dll.)
  let decoded = candidate;
  for (let i = 0; i < 3; i += 1) {
    if (decoded.includes("\\") || decoded.includes("@")) {
      return fallback;
    }
    try {
      const nextDecoded = decodeURIComponent(decoded);
      if (nextDecoded === decoded) {
        break;
      }
      decoded = nextDecoded.trim();
    } catch {
      return fallback;
    }
    if (/[\u0000-\u001f\u007f]/.test(decoded)) {
      return fallback;
    }
  }

  // Tolak semua bentuk protocol-relative, scheme eksternal, atau backslash
  if (
    !decoded.startsWith("/") ||
    decoded.startsWith("//") ||
    candidate.startsWith("//") ||
    candidate.includes("\\") ||
    decoded.includes("\\") ||
    decoded.includes("@") ||
    decoded.includes("://")
  ) {
    return fallback;
  }

  // Parse dengan origin dummy untuk memastikan path tetap same-origin & canonical
  try {
    const base = new URL("https://kronabel.local");
    const parsed = new URL(candidate, base);
    if (parsed.origin !== base.origin) {
      return fallback;
    }

    const normalizedPath = parsed.pathname;
    if (
      normalizedPath !== "/admin" &&
      !normalizedPath.startsWith("/admin/")
    ) {
      return fallback;
    }

    // Tolak traversal path atau rute auth loop
    if (
      normalizedPath.includes("..") ||
      normalizedPath === "/admin/login" ||
      normalizedPath === "/admin/setup"
    ) {
      return fallback;
    }

    return `${normalizedPath}${parsed.search}`;
  } catch {
    return fallback;
  }
}
