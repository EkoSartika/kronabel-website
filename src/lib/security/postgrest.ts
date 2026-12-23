/**
 * Membersihkan kata kunci pencarian sebelum disisipkan ke filter PostgREST `.or(...ilike...)`
 * untuk mencegah manipulasi operator logika (koma, tanda kurung, titik, wildcard berlebih).
 */
export function sanitizePostgrestSearch(rawSearch: string | null | undefined): string {
  if (!rawSearch || typeof rawSearch !== "string") {
    return "";
  }

  return rawSearch
    .trim()
    // Hapus karakter sintaks PostgREST filter (.or, operator, wildcard SQL, quote)
    .replace(/[(),.%*\\'"`:;!?]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}
