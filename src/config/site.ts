/**
 * Konfigurasi Terpusat Website Resmi KRONABEL
 * Memudahkan perubahan nama merek, versi rilis, URL unduhan, dan tautan dukungan.
 */

export const SITE_CONFIG = {
  appName: "Kronabel",
  brandName: "KRONABEL",
  brandSubtitle: "Aplikasi Bel Sekolah Otomatis",
  siteUrl: "https://kronabel.vercel.app",
  tagline: "Bel Otomatis, Waktu Lebih Teratur.",
  description:
    "Kelola jadwal bel sekolah secara praktis melalui aplikasi Windows yang mudah digunakan. Gratis, tanpa biaya langganan, dan bekerja 100% offline.",
  targetOS: "Windows 10 & Windows 11 (64-bit)",
  author: "Pengembang Kronabel",

  // Dukungan Pengembang (Saweria)
  donation: {
    platform: "Saweria",
    url: "https://saweria.co/sartikamuhammadeko",
    status: "active" as const,
    description:
      "KRONABEL 100% gratis digunakan untuk seluruh sekolah di Indonesia tanpa biaya lisensi maupun langganan. Jika Anda merasa aplikasi ini bermanfaat, Anda dapat memberikan dukungan untuk keberlanjutan pengembangan.",
  },

  // Konfigurasi Rilis Resmi (Distribusi via GitHub Releases)
  release: {
    latestVersion: "1.2.5",
    releaseDate: "23 Desember 2026",
    framework: "Python 3.11.9 + PySide6 (Qt 6.12 Native)",
    architecture: "Windows x64 (64-bit)",
    githubReleaseUrl: "https://github.com/EkoSartika/kronabel/releases/tag/v1.2.5",
    repositoryUrl: "https://github.com/EkoSartika/kronabel",

    // Paket Installer Windows (Satu-satunya paket distribusi resmi mulai v1.2.5)
    installer: {
      filename: "KRONABEL_Setup_v1.2.5.exe",
      size: "45.67 MB",
      sha256: "115776e7f45b9fb9dff54117bd5db622e07590cefdd4c15aa806ece8f4c58122",
      downloadUrl:
        "https://github.com/EkoSartika/kronabel/releases/download/v1.2.5/KRONABEL_Setup_v1.2.5.exe",
    },
  },

  // Navigasi Utama Header
  navLinks: [
    { name: "Beranda", href: "/" },
    { name: "Panduan", href: "/panduan" },
    { name: "Riwayat Versi", href: "/riwayat-versi" },
    { name: "Tentang", href: "/tentang" },
    { name: "Unduh", href: "/unduh" },
  ],

  // Navigasi Footer
  footerNavLinks: [
    { name: "Beranda", href: "/" },
    { name: "Panduan Penggunaan", href: "/panduan" },
    { name: "Riwayat Versi (Changelog)", href: "/riwayat-versi" },
    { name: "Tentang KRONABEL", href: "/tentang" },
    { name: "Saran & Masukan", href: "/masukan" },
    { name: "Kebijakan Privasi", href: "/privasi" },
    { name: "Pusat Unduhan", href: "/unduh" },
  ],
};
