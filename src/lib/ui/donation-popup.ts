import { SITE_CONFIG } from "@/config/site";

export const DONATION_POPUP_SESSION_KEY = "kronabel:donation_popup_seen:v1";

export const DONATION_POPUP_COPY = {
  badge: "Sukarela & Tanpa Kewajiban",
  title: `Dukung Pengembangan ${SITE_CONFIG.brandName}`,
  message:
    "Terima kasih telah menggunakan KRONABEL. Jika aplikasi ini bermanfaat, Anda dapat mendukung pengembangannya agar KRONABEL terus berkembang. Dukungan sepenuhnya sukarela dan tidak ada kewajiban untuk berdonasi.",
  ctaLabel: "Dukung Pengembang",
  dismissLabel: "Nanti Saja",
  closeAriaLabel: "Tutup pop-up dukungan",
} as const;

export interface SessionStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * Menentukan apakah pop-up dukungan harus ditampilkan pada kunjungan halaman saat ini.
 * Mengembalikan `false` pada area admin (`/admin*`), saat sudah tampil di memori sesi SPA,
 * atau saat `sessionStorage` sudah mencatat kemunculan sebelumnya pada sesi browser yang sama.
 */
export function shouldShowDonationPopup(params: {
  pathname: string | null | undefined;
  storage: SessionStorageLike | null | undefined;
  shownInMemory: boolean;
}): boolean {
  const { pathname, storage, shownInMemory } = params;
  if (pathname && pathname.startsWith("/admin")) {
    return false;
  }
  if (shownInMemory) {
    return false;
  }
  if (storage) {
    try {
      if (storage.getItem(DONATION_POPUP_SESSION_KEY) === "1") {
        return false;
      }
    } catch {
      // Abaikan kegagalan akses sessionStorage (misal mode privat ketat) dan andalkan shownInMemory
    }
  }
  return true;
}

/**
 * Mencatat status penayangan pop-up dukungan ke `sessionStorage` secara aman tanpa melempar error.
 */
export function markDonationPopupSeen(storage: SessionStorageLike | null | undefined): void {
  if (!storage) return;
  try {
    storage.setItem(DONATION_POPUP_SESSION_KEY, "1");
  } catch {
    // Abaikan jika penyimpanan sesi tidak tersedia
  }
}

/**
 * Memastikan URL tujuan CTA donasi tetap menggunakan origin HTTPS yang aman,
 * dengan fallback ke SITE_CONFIG.donation.url.
 */
export function getSafeDonationUrl(overrideUrl?: string): string {
  if (typeof overrideUrl === "string" && overrideUrl.trim()) {
    try {
      const parsed = new URL(overrideUrl.trim());
      if (parsed.protocol === "https:") {
        return parsed.toString();
      }
    } catch {
      return SITE_CONFIG.donation.url;
    }
  }
  return SITE_CONFIG.donation.url;
}
