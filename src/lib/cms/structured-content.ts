import { SITE_CONFIG } from "@/config/site";
import { validateAndSanitizeHomeFooterPayload } from "@/lib/cms/home-footer-content";

const SAFE_STATIC_IMAGE_PATH_REGEX = /^\/[a-zA-Z0-9/_-]+\.(?:png|jpg|jpeg|webp)$/i;
const SAFE_MEDIA_ROUTE_REGEX = /^\/api\/media\/[a-zA-Z0-9._-]+$/;
const SAFE_SLUG_REGEX = /^[a-z0-9][a-z0-9-]{0,47}$/;

export interface DownloadCmsContent {
  title: string;
  subtitle: string;
  latestVersion: string;
  releaseDate: string;
  architecture: string;
  installerTitle: string;
  installerBadge: string;
  installerFilename: string;
  installerDownloadUrl: string;
  installerSize: string;
  installerSha256: string;
  githubReleaseUrl: string;
  ctaGuideTitle: string;
  ctaGuideButtonText: string;
}

export interface SupportCmsContent {
  supportStatus: "active" | "inactive";
  saweriaUrl: string;
  badge: string;
  title: string;
  subtitle: string;
  cardTitle: string;
  cardDescription: string;
  buttonText: string;
  disclaimer: string;
}

export type PrivacySectionIcon = "hard-drive" | "globe" | "download" | "heart" | "shield" | "file";

export interface PrivacySectionEntry {
  id: string;
  icon: PrivacySectionIcon;
  title: string;
  description: string;
  items: string[];
  note?: string;
}

export interface PrivacyCmsContent {
  badge: string;
  title: string;
  subtitle: string;
  lastUpdated: string;
  principleTitle: string;
  principleDescription: string;
  sections: PrivacySectionEntry[];
  closingTitle: string;
  closingDescription: string;
}

export interface AboutCmsContent {
  title: string;
  subtitle: string;
  purposeTitle: string;
  paragraph1: string;
  paragraph2: string;
  ctaTitle: string;
  ctaDownloadText: string;
  ctaGuideText: string;
}

export interface FeedbackCmsContent {
  badge: string;
  title: string;
  subtitle: string;
  instructionText: string;
  submitButtonText: string;
  successTitle: string;
  successMessage: string;
  successButtonText: string;
  privacyNote: string;
}

export type ChangelogBadgeTone = "latest" | "stable" | "feature" | "foundation";

export interface ChangelogChangeGroup {
  category: string;
  items: string[];
}

export interface ChangelogVersionEntry {
  version: string;
  date: string;
  badge: string;
  badgeTone: ChangelogBadgeTone;
  isLatest: boolean;
  title: string;
  summary: string;
  changes: ChangelogChangeGroup[];
}

export interface ChangelogCmsContent {
  title: string;
  subtitle: string;
  latestVersion: string;
  latestDate: string;
  footerNote: string;
  versions: ChangelogVersionEntry[];
}

export interface GuideChapterCard {
  title: string;
  description?: string;
  tone?: "neutral" | "amber" | "emerald";
  items?: string[];
}

export interface GuideCodeEntry {
  code: string;
  label: string;
}

export interface GuideSectionEntry {
  id: string;
  title: string;
  subtitle: string;
  paragraphs: string[];
  stepsTitle?: string;
  steps?: string[];
  secondaryStepsTitle?: string;
  secondarySteps?: string[];
  bullets?: string[];
  highlightTitle?: string;
  highlightBody?: string;
  highlightTone?: "slate" | "amber" | "emerald";
  cards?: GuideChapterCard[];
  cardsColumns?: 1 | 2;
  codeEntries?: GuideCodeEntry[];
  closingText?: string;
  imageUrl?: string;
  imageCaption?: string;
}

export interface GuideCmsContent {
  title: string;
  subtitle: string;
  sidebarTitle: string;
  sidebarCtaTitle: string;
  sidebarCtaDescription: string;
  sidebarCtaLinkText: string;
  sections: GuideSectionEntry[];
}

function cleanText(raw: unknown, maxLen: number, fallback = ""): string {
  if (typeof raw !== "string") return fallback;
  const cleaned = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  return cleaned.slice(0, maxLen);
}

function cleanStringArray(raw: unknown, maxItems: number, maxItemLen: number): string[] {
  if (!Array.isArray(raw)) return [];
  const result: string[] = [];
  for (const item of raw) {
    if (result.length >= maxItems) break;
    const cleaned = cleanText(item, maxItemLen);
    if (cleaned.length > 0) result.push(cleaned);
  }
  return result;
}

export function sanitizeCmsImagePath(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes("\0") || trimmed.includes("\\") || trimmed.includes("..")) {
    return "";
  }
  let candidate = trimmed;
  if (!trimmed.startsWith("/")) {
    try {
      const parsed = new URL(trimmed);
      const canonicalOrigin = new URL(SITE_CONFIG.siteUrl).origin;
      if (parsed.origin !== canonicalOrigin || !parsed.pathname.startsWith("/api/media/")) {
        return "";
      }
      candidate = parsed.pathname;
    } catch {
      return "";
    }
  }
  if (candidate.startsWith("//") || candidate.includes("?") || candidate.includes("#")) {
    return "";
  }
  if (SAFE_STATIC_IMAGE_PATH_REGEX.test(candidate) || SAFE_MEDIA_ROUTE_REGEX.test(candidate)) {
    return candidate;
  }
  return "";
}

export function sanitizeSafeHttpUrl(raw: unknown, fallback: string): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:") return parsed.toString();
  } catch {
    return fallback;
  }
  return fallback;
}

export function slugifyChapterId(raw: unknown, index: number): string {
  if (typeof raw === "string") {
    const normalized = raw
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48);
    if (SAFE_SLUG_REGEX.test(normalized)) {
      return normalized;
    }
  }
  return `bab-${index + 1}`;
}

export const DEFAULT_DOWNLOAD_CONTENT: DownloadCmsContent = {
  title: `Unduh ${SITE_CONFIG.appName} v${SITE_CONFIG.release.latestVersion}`,
  subtitle: "Gratis, bebas iklan, dan berjalan 100% offline di komputer sekolah.",
  latestVersion: SITE_CONFIG.release.latestVersion,
  releaseDate: SITE_CONFIG.release.releaseDate,
  architecture: SITE_CONFIG.release.architecture,
  installerTitle: "Windows Setup Installer",
  installerBadge: "Installer",
  installerFilename: SITE_CONFIG.release.installer.filename,
  installerDownloadUrl: SITE_CONFIG.release.installer.downloadUrl,
  installerSize: SITE_CONFIG.release.installer.size,
  installerSha256: SITE_CONFIG.release.installer.sha256,
  githubReleaseUrl: SITE_CONFIG.release.githubReleaseUrl,
  ctaGuideTitle: "Butuh Panduan Penggunaan?",
  ctaGuideButtonText: "Buka Panduan Penggunaan",
};

export const DEFAULT_SUPPORT_CONTENT: SupportCmsContent = {
  supportStatus: SITE_CONFIG.donation.status,
  saweriaUrl: SITE_CONFIG.donation.url,
  badge: "Dukungan Pengembang",
  title: `Dukung Pengembangan ${SITE_CONFIG.brandName}`,
  subtitle: "KRONABEL gratis untuk sekolah di Indonesia tanpa batas waktu dan biaya lisensi.",
  cardTitle: "Dukungan Sukarela Pengembang",
  cardDescription: `Jika ${SITE_CONFIG.brandName} membantu jadwal bel di sekolah Anda, dukungan sukarela dapat disalurkan melalui Saweria.`,
  buttonText: "Dukung KRONABEL",
  disclaimer: "Dukungan bersifat sukarela. Aplikasi KRONABEL tetap gratis untuk seluruh pengguna.",
};

export const DEFAULT_PRIVACY_CONTENT: PrivacyCmsContent = {
  badge: "Transparansi Privasi",
  title: "Kebijakan Privasi",
  subtitle: "Penjelasan pengelolaan data pada aplikasi desktop dan website resmi KRONABEL.",
  lastUpdated: "25 Desember 2026",
  principleTitle: "Prinsip Offline-First KRONABEL",
  principleDescription:
    "Aplikasi desktop KRONABEL berjalan 100% offline. Jadwal, profil, dan audio sekolah tidak dikirim maupun dijual ke pihak ketiga.",
  sections: [
    {
      id: "data-aplikasi-desktop",
      icon: "hard-drive",
      title: "1. Data Aplikasi Desktop (Lokal)",
      description: "",
      items: [
        "Database Jadwal & Profil: Konfigurasi jadwal, profil, dan riwayat bel disimpan lokal pada SQLite (bel_sekolah.db).",
        "Berkas Audio Bel: Berkas suara MP3/WAV tersimpan di folder lokal komputer pengguna.",
        "Tanpa Telemetri: Aplikasi desktop tidak mengumpulkan analitik atau pelacakan penggunaan.",
        "Tanpa Koneksi Internet: Seluruh penjadwalan dan pemutaran bel berjalan tanpa internet.",
      ],
    },
    {
      id: "data-pengunjung-website",
      icon: "globe",
      title: "2. Data Pengunjung Website",
      description: "",
      items: [
        "Infrastruktur Website: Server dan jaringan Cloudflare mencatat log teknis standar (alamat IP, jenis peramban, waktu akses, dan URL) untuk keamanan serta keandalan layanan.",
        "Formulir Saran & Masukan: Nama, email (opsional), isi masukan, dan hash alamat IP dicatat hanya untuk menindaklanjuti masukan serta pencegahan spam.",
        "Layanan Pihak Ketiga: Website memuat skrip Google AdSense dan tautan ke GitHub serta Saweria sesuai kebijakan privasi masing-masing layanan.",
      ],
    },
    {
      id: "unduhan-berkas",
      icon: "download",
      title: "3. Unduhan Berkas (GitHub Releases)",
      description:
        "Installer resmi (.exe) didistribusikan melalui GitHub Releases dan dilengkapi checksum SHA-256 agar pengguna dapat memverifikasi keaslian berkas sebelum dijalankan.",
      items: [],
    },
    {
      id: "donasi-sukarela",
      icon: "heart",
      title: "4. Donasi Sukarela (Saweria)",
      description: "",
      items: [
        "Pembayaran sukarela diproses sepenuhnya oleh platform Saweria beserta mitra pembayarannya.",
        "Pengembang KRONABEL tidak menerima, menyimpan, atau mengakses nomor rekening, kartu, maupun data pembayaran donatur.",
      ],
    },
  ],
  closingTitle: "Pertanyaan Privasi",
  closingDescription:
    "Pertanyaan seputar privasi atau penggunaan aplikasi dapat diajukan melalui halaman Saran & Masukan atau dipelajari di Panduan Penggunaan.",
};

export const DEFAULT_ABOUT_CONTENT: AboutCmsContent = {
  title: `Mengenal ${SITE_CONFIG.brandName}`,
  subtitle: "Aplikasi bel sekolah otomatis berbasis Windows untuk mendukung ketertiban jadwal belajar di sekolah.",
  purposeTitle: "Latar Belakang & Tujuan",
  paragraph1:
    "Ketepatan jam pelajaran membantu menjaga kedisiplinan sekolah. Pemukulan bel manual oleh petugas piket rentan terlambat, sementara perangkat bel khusus sering kali mahal dan rumit diatur.",
  paragraph2: `${SITE_CONFIG.brandName} dipasang langsung di komputer ruang piket atau ruang guru. Hubungkan output audio komputer ke amplifier sekolah agar seluruh jadwal bel berbunyi otomatis setiap hari.`,
  ctaTitle: "Unduh dan Pasang KRONABEL",
  ctaDownloadText: "Halaman Unduhan",
  ctaGuideText: "Pelajari Panduan",
};

export const DEFAULT_FEEDBACK_CONTENT: FeedbackCmsContent = {
  badge: "Saran & Masukan",
  title: `Saran & Masukan ${SITE_CONFIG.brandName}`,
  subtitle: "Kirim saran, laporan kendala, atau permintaan fitur untuk pengembangan KRONABEL.",
  instructionText:
    "Untuk laporan bug, cantumkan spesifikasi Windows (misal Windows 10 64-bit) dan nama file audio yang digunakan jika relevan.",
  submitButtonText: "Kirimkan Masukan Sekarang",
  successTitle: "Terima Kasih Atas Masukan Anda!",
  successMessage:
    "Pesan Anda telah berhasil tersimpan dan akan segera ditinjau oleh tim pengembang untuk penyempurnaan rilis KRONABEL berikutnya.",
  successButtonText: "Kirim Masukan Lainnya",
  privacyNote:
    "Nama dan email bersifat opsional dan hanya dipakai untuk menindaklanjuti masukan teknis, tanpa dibagikan kepada pihak luar.",
};

export const DEFAULT_CHANGELOG_CONTENT: ChangelogCmsContent = {
  title: `Riwayat Versi ${SITE_CONFIG.brandName}`,
  subtitle: "Catatan pembaruan fitur, perbaikan, dan integritas setiap rilis KRONABEL.",
  latestVersion: SITE_CONFIG.release.latestVersion,
  latestDate: SITE_CONFIG.release.releaseDate,
  footerNote: "Setiap rilis dilengkapi nilai hash SHA-256 untuk verifikasi keaslian berkas sebelum dijalankan.",
  versions: [
    {
      version: "1.2.5",
      date: "23 Desember 2026",
      badge: "Rilis Terbaru (Stabil)",
      badgeTone: "latest",
      isLatest: true,
      title: "Peningkatan Keamanan Data, Multi-DPI & Uninstall",
      summary:
        "Rilis stabilisasi Windows 10 dan Windows 11 (64-bit) dengan perbaikan uninstall, perlindungan data pengguna saat upgrade, dukungan Display Scaling, serta konsolidasi distribusi khusus Setup Installer (.exe).",
      changes: [
        {
          category: "Installer, Upgrade & Uninstall (PT-08)",
          items: [
            "Menutup proses KRONABEL.exe secara otomatis sebelum uninstall agar tidak ada berkas yang terkunci.",
            "Mempertahankan AppId instalasi agar upgrade berjalan menimpa versi lama tanpa entri ganda di Windows.",
            "Menjadikan KRONABEL_Setup_v1.2.5.exe sebagai paket rilis resmi tunggal (paket Portable ZIP ditiadakan mulai v1.2.5).",
          ],
        },
        {
          category: "Integritas Data & Pengaturan Audio",
          items: [
            "Melindungi folder data pengguna (%APPDATA%\\KRONABEL) berisi database jadwal, profil, riwayat, suara kustom, dan background.",
            "Memuat volume audio tersimpan saat startup, menerapkan kebijakan interupsi audio, dan opsi konfirmasi bel manual.",
            "Mempertahankan dukungan speaker eksternal jack 3,5 mm, pemilihan output otomatis/manual, Segarkan Perangkat, dan Tes Suara.",
          ],
        },
        {
          category: "Multi-DPI & Scheduler",
          items: [
            "Penyesuaian DPI Awareness agar tampilan tetap rapi pada Windows Display Scaling 100%–175%.",
            "Penyempurnaan penjadwal agar perubahan jadwal di hari yang sama tetap berbunyi tepat satu kali.",
          ],
        },
        {
          category: "Paket Distribusi Resmi v1.2.5",
          items: [
            "Windows Setup Installer: KRONABEL_Setup_v1.2.5.exe (45.67 MB / 47.884.739 bytes, SHA-256: 115776e7f45b9fb9dff54117bd5db622e07590cefdd4c15aa806ece8f4c58122).",
            "Tersedia melalui halaman unduhan resmi di GitHub Releases.",
          ],
        },
      ],
    },
    {
      version: "1.2.4",
      date: "2 November 2026",
      badge: "Stabil",
      badgeTone: "stable",
      isLatest: false,
      title: "Penyeragaman Identitas Resmi Kronabel",
      summary:
        "Penyeragaman nama aplikasi menjadi Kronabel pada Windows Installed Apps, Start Menu, Desktop Shortcut, dan berkas biner KRONABEL.exe dengan migrasi data pengguna otomatis.",
      changes: [
        {
          category: "Identitas Produk Kronabel",
          items: [
            "Penamaan konsisten sebagai 'Kronabel' pada Windows Installed Apps, Start Menu, Desktop Shortcut, dan KRONABEL.exe.",
            "Opsi shortcut Desktop dan jalankan otomatis saat Windows menyala dicentang secara default pada installer.",
          ],
        },
        {
          category: "Kompatibilitas Upgrade & Data",
          items: [
            "Mempertahankan AppId Inno Setup asli agar upgrade dari versi sebelumnya tidak membuat entri ganda.",
            "Migrasi otomatis database jadwal, audio kustom, dan cadangan ke direktori data pengguna KRONABEL.",
          ],
        },
        {
          category: "Audio & Pengujian",
          items: [
            "Mempertahankan dukungan speaker eksternal jack 3,5 mm dan 143 pengujian otomatis pada Windows 10 & 11 64-bit.",
          ],
        },
        {
          category: "Paket Distribusi v1.2.4",
          items: [
            "Setup Installer: KRONABEL_Setup_v1.2.4.exe (45.64 MB, SHA-256: d0357d41e21ba1d8b862bce1e539962d051274ecde6b5535fd5e436021f163ab).",
            "Portable ZIP: KRONABEL_Portable_v1.2.4.zip (79.80 MB, SHA-256: 82a82b4c6dbd282d382319e973de5c9bd0461a6d8ab7c4aba1eaea7fba6b7761).",
          ],
        },
      ],
    },
    {
      version: "1.2.3",
      date: "2 November 2026",
      badge: "Stabil",
      badgeTone: "stable",
      isLatest: false,
      title: "Perutean Audio Output & Dukungan Speaker Eksternal",
      summary:
        "Penambahan deteksi dinamis perangkat audio (QMediaDevices), dukungan perutean speaker eksternal jack 3,5 mm, pengaturan output audio, dan tombol Tes Suara.",
      changes: [
        {
          category: "Perutean Audio Dinamis",
          items: [
            "Deteksi otomatis saat jack speaker eksternal 3,5 mm dipasang tanpa perlu merestart aplikasi.",
            "Pemilihan output otomatis maupun manual, termasuk fallback ke output default Windows jika perangkat terputus.",
          ],
        },
        {
          category: "Pengaturan Audio Baru",
          items: [
            "Dropdown pemilihan perangkat speaker, tombol 'Segarkan Perangkat', dan tombol 'Tes Suara' di panel Setting.",
            "Teruji langsung menggunakan speaker eksternal jack 3,5 mm serta 143 pengujian otomatis.",
          ],
        },
        {
          category: "Distribusi Rilis v1.2.3",
          items: [
            "Setup Installer v1.2.3 (45.63 MB, SHA-256: 5e66fa7ed82894a7a0bcb6f0ca5d0531d2bb9d5fddd337fdbc01cd1f4bf86603).",
            "Portable ZIP v1.2.3 (79.81 MB, SHA-256: bb6b0d925fc860f25e5407619d029a854a2e2671f726b7d0747f4c50dd76c0ba).",
          ],
        },
      ],
    },
    {
      version: "1.2.2",
      date: "29 Oktober 2026",
      badge: "Stabil",
      badgeTone: "stable",
      isLatest: false,
      title: "Pencatatan Jadwal Terlewat & Perapihan Tampilan",
      summary:
        "Memperkuat pencatatan jadwal otomatis yang terlewat (missed), sinkronisasi status pemutar audio, serta perapihan tata letak panel utama.",
      changes: [
        {
          category: "Audio, Scheduler & Tampilan",
          items: [
            "Pencatatan status 'missed' saat jadwal bertepatan dengan bel manual serta proteksi timer scheduler.",
            "Penataan ulang header utama dan peningkatan kontras tombol bel manual (BEL A–BEL N, TES 1–TES 5).",
          ],
        },
      ],
    },
    {
      version: "1.2.1",
      date: "29 Oktober 2026",
      badge: "Rilis Fitur",
      badgeTone: "feature",
      isLatest: false,
      title: "Sistem Interupsi Audio Terpusat",
      summary:
        "Mengimplementasikan kontrol satu audio aktif sehingga bel manual dapat menghentikan audio sebelumnya secara langsung tanpa suara bertumpuk.",
      changes: [
        {
          category: "Fitur & Stabilitas",
          items: [
            "Tombol bel manual menghentikan audio yang sedang berjalan dan langsung memutar nada baru.",
            "Tombol Stop menghentikan audio tanpa mematikan scheduler otomatis, dan tombol manual tetap aktif saat scheduler OFF.",
          ],
        },
      ],
    },
    {
      version: "1.2.0",
      date: "29 Oktober 2026",
      badge: "Fondasi Modern",
      badgeTone: "foundation",
      isLatest: false,
      title: "Pembaruan Arsitektur Windows 10 / 11 (64-bit)",
      summary:
        "Pembaruan inti aplikasi agar berjalan optimal di Windows 10 dan Windows 11 64-bit menggunakan Python 3.11 dan PySide6.",
      changes: [
        {
          category: "Arsitektur & Build",
          items: [
            "Menggunakan Python 3.11.9 dan PySide6 (Qt 6.12 native) dengan pemakaian RAM standby ~60 MB.",
            "Penambahan verifikasi checksum SHA-256 otomatis untuk setiap berkas rilis.",
          ],
        },
      ],
    },
  ],
};

export const DEFAULT_GUIDE_CONTENT: GuideCmsContent = {
  title: `Panduan Penggunaan ${SITE_CONFIG.brandName}`,
  subtitle: "Petunjuk pemasangan, pengaturan jadwal, audio, dan penanganan kendala untuk operator sekolah.",
  sidebarTitle: "Daftar Isi Panduan",
  sidebarCtaTitle: "Butuh installer aplikasi?",
  sidebarCtaDescription: `Unduh versi terbaru v${SITE_CONFIG.release.latestVersion} langsung dari halaman unduh.`,
  sidebarCtaLinkText: "Buka Halaman Unduh",
  sections: [
    {
      id: "instalasi",
      title: "1. Instalasi & Setup Pertama",
      subtitle: "Pemasangan di Windows 10 atau Windows 11 (64-bit)",
      paragraphs: [],
      stepsTitle: "Instalasi Awal Menggunakan Setup Installer (.exe)",
      steps: [
        "Unduh file KRONABEL_Setup_v1.2.5.exe.",
        "Klik dua kali pada file tersebut. Jika muncul layar biru Windows Defender SmartScreen, klik More info lalu klik Run anyway.",
        "Ikuti wizard instalasi Inno Setup. Anda dapat memilih opsi untuk membuat ikon di Desktop dan menjalankan KRONABEL saat Windows menyala.",
        "Klik Finish dan aplikasi akan langsung berjalan.",
      ],
      secondaryStepsTitle: "Pembaruan Versi (Upgrade dari Versi Sebelumnya)",
      secondarySteps: [
        "Jalankan file KRONABEL_Setup_v1.2.5.exe secara langsung tanpa perlu menghapus instalasi lama secara manual.",
        "Installer akan menutup proses KRONABEL yang sedang aktif secara aman sebelum memperbarui berkas aplikasi.",
        "Seluruh jadwal bel, profil, suara kustom, background, dan riwayat di %APPDATA%\\KRONABEL tetap terjaga dan tidak terhapus.",
      ],
      highlightTitle: "Pengaturan Daya Komputer",
      highlightBody:
        "Agar bel berbunyi sepanjang hari sekolah, atur opsi Sleep Windows ke Never di Settings -> System -> Power & sleep. Layar boleh mati, tetapi komputer harus tetap aktif.",
      highlightTone: "slate",
    },
    {
      id: "jadwal",
      title: "2. Pengaturan Jam & Jadwal Bel",
      subtitle: "Menyusun jadwal masuk, pergantian jam, dan pulang",
      paragraphs: ["Jam digital aplikasi tersinkronisasi dengan jam Windows dan menampilkan tabel jadwal hari berjalan."],
      stepsTitle: "Langkah Mengatur Jadwal:",
      steps: [
        "Klik tombol Setting di jendela utama.",
        "Masukkan PIN administrator jika proteksi PIN diaktifkan.",
        "Buka tab Kelola Jadwal, lalu pilih Hari dan Profil.",
        "Masukkan Waktu format 24 jam (misal: 07:00).",
        "Pilih Audio Bel (contoh: [BEL A] Masuk Kelas) dan keterangan kegiatan.",
        "Klik Tambah / Simpan Jadwal.",
      ],
      highlightTitle: "Jadwal Berikutnya",
      highlightBody: "Panel jadwal otomatis menampilkan bel terdekat beserta hitung mundurnya.",
      highlightTone: "amber",
    },
    {
      id: "profil",
      title: "3. Penggunaan Multi-Profil",
      subtitle: "Ganti profil jadwal dalam satu klik tanpa menghapus jadwal reguler",
      paragraphs: ["Setiap profil menyimpan daftar jadwal secara terpisah sesuai kebutuhan kegiatan sekolah:"],
      cardsColumns: 2,
      cards: [
        { title: "Profil Reguler", description: "Jadwal kegiatan belajar harian standar.", tone: "neutral" },
        { title: "Profil Khusus Ramadan", description: "Jadwal dengan durasi jam belajar lebih pendek selama Ramadan.", tone: "neutral" },
        { title: "Profil Ujian / Asesmen", description: "Jadwal khusus pelaksanaan PAS, PAT, atau ujian sekolah.", tone: "neutral" },
        { title: "Profil Kustom Bebas", description: "Profil tambahan untuk acara khusus seperti classmeeting.", tone: "neutral" },
      ],
      closingText:
        'Cara Mengganti Profil: Klik tombol "Profil: [Nama Profil]" di pojok kanan atas jendela utama, atau pilih melalui menu Setting.',
    },
    {
      id: "audio",
      title: "4. Pustaka Audio Berkode & Uji Suara",
      subtitle: "Mengenal kode nada bel dan memasukkan rekaman audio kustom",
      paragraphs: [
        "Aplikasi telah dilengkapi nada bel narasi bahasa Indonesia yang jelas dan sopan dengan kode huruf:",
        "Menambahkan Nada Bel Sendiri: Anda dapat menambahkan rekaman suara guru, sirine darurat, lagu kebangsaan, atau mars sekolah ke dalam format MP3/WAV melalui tab Kelola Audio di menu Setting. File audio akan otomatis terdaftar dan dapat dipetakan ke jadwal atau tombol uji coba.",
      ],
      codeEntries: [
        { code: "BEL A", label: "Masuk Kelas Jam Ke-1" },
        { code: "BEL B", label: "Masuk Jam Ke-2" },
        { code: "BEL C", label: "Masuk Jam Ke-3" },
        { code: "BEL D", label: "Masuk Jam Ke-4" },
        { code: "BEL E", label: "Masuk Jam Ke-5" },
        { code: "BEL F", label: "Masuk Jam Ke-6" },
        { code: "BEL G", label: "Masuk Jam Ke-7" },
        { code: "BEL H", label: "Masuk Jam Ke-8" },
        { code: "BEL I", label: "Masuk Jam Ke-9 / Ke-10" },
        { code: "BEL J", label: "Waktu Istirahat Pertama" },
        { code: "BEL K", label: "Waktu Istirahat Kedua" },
        { code: "BEL L", label: "Persiapan Upacara Bendera" },
        { code: "BEL M", label: "Waktu Pulang Sekolah" },
        { code: "BEL N", label: "Doa Bersama / Penutup" },
      ],
      highlightTitle: "Tombol TES Suara (TES 1 s/d TES 5)",
      highlightBody:
        "Di baris bawah panel bel manual terdapat tombol khusus TES 1 sampai TES 5. Gunakan tombol ini untuk menguji volume amplifier sekolah sebelum jam masuk tiba, tanpa harus mengubah jadwal yang sudah ada.",
      highlightTone: "emerald",
      cardsColumns: 1,
      cards: [
        {
          title: "Pengaturan Perangkat Output Audio",
          tone: "emerald",
          items: [
            "Mode Otomatis (Default): Suara dialirkan ke speaker eksternal saat kabel jack 3,5 mm terpasang.",
            "Pilihan Manual: Pilih speaker tertentu di menu Setting. Jika kabel dicabut, suara kembali ke default Windows.",
            "Segarkan Perangkat & Tes Suara: Pindai ulang perangkat yang baru terpasang dan uji volume speaker target.",
          ],
        },
      ],
    },
    {
      id: "manual",
      title: "5. Bel Manual & Interupsi Audio",
      subtitle: "Aturan pemutaran bel manual dan pencatatan jadwal terlewat",
      paragraphs: ["Panel Bel Manual menyediakan tombol cepat BEL A–BEL N dan tombol uji TES 1–TES 5."],
      cardsColumns: 1,
      cards: [
        {
          title: "Aturan Pemutaran Audio:",
          tone: "neutral",
          items: [
            "Satu Audio Aktif: Hanya satu nada bel yang diputar pada satu waktu.",
            "Interupsi Instan: Menekan tombol bel manual lain menghentikan audio yang sedang berjalan.",
            "Jadwal Terlewat: Jika bel manual aktif saat jadwal tiba, jadwal tersebut dilewati dan dicatat di log riwayat.",
          ],
        },
      ],
    },
    {
      id: "kontrol",
      title: "6. Tombol Stop & Kontrol Scheduler ON/OFF",
      subtitle: "Menghentikan audio atau menjeda jadwal otomatis",
      paragraphs: [],
      cardsColumns: 2,
      cards: [
        {
          title: "Tombol Stop",
          description: "Menghentikan audio yang sedang diputar seketika tanpa mematikan penjadwal otomatis.",
          tone: "amber",
        },
        {
          title: "Scheduler ON / OFF",
          description: "Matikan (OFF) saat hari libur agar jadwal otomatis tidak berbunyi. Bel manual tetap bisa digunakan.",
          tone: "emerald",
        },
      ],
    },
    {
      id: "backup",
      title: "7. Backup & Restore Database",
      subtitle: "Mencadangkan jadwal sekolah atau memindahkannya ke komputer lain",
      paragraphs: ["Jadwal, profil, dan pengaturan disimpan di database SQLite bel_sekolah.db."],
      cardsColumns: 1,
      cards: [
        {
          title: "Backup Database",
          description: "Buka Setting -> Database -> Backup Database, lalu simpan berkas cadangan di flashdisk atau folder aman.",
          tone: "neutral",
        },
        {
          title: "Restore Database",
          description: "Buka Setting -> Database -> Restore Database, lalu pilih berkas cadangan untuk memulihkan seluruh jadwal.",
          tone: "neutral",
        },
      ],
    },
    {
      id: "troubleshoot",
      title: "8. Solusi Masalah (Troubleshooting)",
      subtitle: "Langkah penanganan kendala teknis yang umum ditemui",
      paragraphs: [],
      cardsColumns: 1,
      cards: [
        {
          title: "Audio bel tidak terdengar",
          tone: "amber",
          items: [
            "Periksa kabel jack 3,5 mm dari komputer ke amplifier sekolah.",
            "Pastikan amplifier menyala dan volume input tidak nol atau mute.",
            "Buka Setting -> Audio & Pemutaran Bel, pilih perangkat output (Otomatis atau speaker eksternal), klik Segarkan Perangkat, lalu Tes Suara.",
            "Pastikan volume Windows taskbar minimal 80%.",
            "Uji bunyi memakai tombol TES 1 di panel utama.",
          ],
        },
        {
          title: "Jam aplikasi tidak sesuai jam sekolah",
          tone: "amber",
          items: [
            "KRONABEL mengikuti waktu sistem Windows. Buka Settings -> Time & Language -> Date & time.",
            "Aktifkan Set time automatically dan pilih zona waktu sesuai wilayah (WIB UTC+07:00, WITA UTC+08:00, WIT UTC+09:00).",
            "Klik Sync now untuk menyinkronkan jam komputer.",
          ],
        },
        {
          title: "Jadwal bel terlewat saat komputer ditinggal",
          tone: "amber",
          items: [
            "Penyebab umum: Windows masuk mode Sleep atau Hibernasi saat komputer tidak dipakai.",
            'Solusi: Di Windows Power & Sleep, ubah "When plugged in, PC goes to sleep after" menjadi Never.',
          ],
        },
      ],
    },
  ],
};

const SAFE_SHA256_REGEX = /^[a-fA-F0-9]{64}$/;
const VALID_PRIVACY_ICONS = new Set<PrivacySectionIcon>([
  "hard-drive",
  "globe",
  "download",
  "heart",
  "shield",
  "file",
]);

function normalizeSha256(raw: unknown, fallback: string): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim().toLowerCase();
  if (SAFE_SHA256_REGEX.test(trimmed)) {
    return trimmed;
  }
  return fallback;
}

export function sanitizeDownloadContent(raw: unknown): DownloadCmsContent {
  const rec = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const fallback = DEFAULT_DOWNLOAD_CONTENT;
  const rawVersion = typeof rec.latestVersion === "string" ? cleanText(rec.latestVersion, 32).replace(/^v/i, "") : "";
  return {
    title: typeof rec.title === "string" ? cleanText(rec.title, 160) : fallback.title,
    subtitle: typeof rec.subtitle === "string" ? cleanText(rec.subtitle, 400) : fallback.subtitle,
    latestVersion: rawVersion || fallback.latestVersion,
    releaseDate:
      typeof rec.releaseDate === "string" ? cleanText(rec.releaseDate, 60, fallback.releaseDate) : fallback.releaseDate,
    architecture:
      typeof rec.architecture === "string" ? cleanText(rec.architecture, 80, fallback.architecture) : fallback.architecture,
    installerTitle:
      typeof rec.installerTitle === "string" ? cleanText(rec.installerTitle, 120, fallback.installerTitle) : fallback.installerTitle,
    installerBadge:
      typeof rec.installerBadge === "string" ? cleanText(rec.installerBadge, 60, fallback.installerBadge) : fallback.installerBadge,
    installerFilename:
      typeof rec.installerFilename === "string"
        ? cleanText(rec.installerFilename, 120, fallback.installerFilename)
        : fallback.installerFilename,
    installerDownloadUrl: sanitizeSafeHttpUrl(rec.installerDownloadUrl, fallback.installerDownloadUrl),
    installerSize:
      typeof rec.installerSize === "string" ? cleanText(rec.installerSize, 40, fallback.installerSize) : fallback.installerSize,
    installerSha256: normalizeSha256(rec.installerSha256, fallback.installerSha256),
    githubReleaseUrl: sanitizeSafeHttpUrl(rec.githubReleaseUrl, fallback.githubReleaseUrl),
    ctaGuideTitle:
      typeof rec.ctaGuideTitle === "string" ? cleanText(rec.ctaGuideTitle, 160) : fallback.ctaGuideTitle,
    ctaGuideButtonText:
      typeof rec.ctaGuideButtonText === "string"
        ? cleanText(rec.ctaGuideButtonText, 80, fallback.ctaGuideButtonText)
        : fallback.ctaGuideButtonText,
  };
}

export function sanitizeSupportContent(raw: unknown): SupportCmsContent {
  const rec = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const fallback = DEFAULT_SUPPORT_CONTENT;
  const pickNonEmpty = (val: unknown, maxLen: number, def: string) => {
    const cleaned = cleanText(val, maxLen);
    return cleaned || def;
  };
  return {
    supportStatus: rec.supportStatus === "inactive" ? "inactive" : "active",
    saweriaUrl: sanitizeSafeHttpUrl(rec.saweriaUrl, fallback.saweriaUrl),
    badge: typeof rec.badge === "string" ? cleanText(rec.badge, 80) : fallback.badge,
    title: pickNonEmpty(rec.title, 160, fallback.title),
    subtitle: typeof rec.subtitle === "string" ? cleanText(rec.subtitle, 400) : fallback.subtitle,
    cardTitle: pickNonEmpty(rec.cardTitle, 160, fallback.cardTitle),
    cardDescription:
      typeof rec.cardDescription === "string" ? cleanText(rec.cardDescription, 600) : fallback.cardDescription,
    buttonText: pickNonEmpty(rec.buttonText, 80, fallback.buttonText),
    disclaimer: typeof rec.disclaimer === "string" ? cleanText(rec.disclaimer, 400) : fallback.disclaimer,
  };
}

export function sanitizePrivacyContent(raw: unknown): PrivacyCmsContent {
  const rec = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const fallback = DEFAULT_PRIVACY_CONTENT;
  const pickNonEmpty = (val: unknown, maxLen: number, def: string) => {
    const cleaned = cleanText(val, maxLen);
    return cleaned || def;
  };

  let sections: PrivacySectionEntry[] = fallback.sections;
  if (Array.isArray(rec.sections)) {
    const seenIds = new Set<string>();
    const cleanedSections: PrivacySectionEntry[] = [];
    for (let idx = 0; idx < rec.sections.length; idx++) {
      if (cleanedSections.length >= 25) break;
      const sRaw = rec.sections[idx];
      if (!sRaw || typeof sRaw !== "object" || Array.isArray(sRaw)) continue;
      const sRec = sRaw as Record<string, unknown>;
      const title = cleanText(sRec.title, 180);
      if (!title) continue;

      let id = slugifyChapterId(sRec.id, idx);
      while (seenIds.has(id)) {
        id = `${id.slice(0, 42)}-${idx + 1}`;
      }
      seenIds.add(id);

      const rawIcon = typeof sRec.icon === "string" ? sRec.icon.trim() : "";
      const icon: PrivacySectionIcon = VALID_PRIVACY_ICONS.has(rawIcon as PrivacySectionIcon)
        ? (rawIcon as PrivacySectionIcon)
        : "shield";

      const description = cleanText(sRec.description, 1500);
      const items = cleanStringArray(sRec.items, 30, 600);
      const note = cleanText(sRec.note, 800);

      cleanedSections.push({
        id,
        icon,
        title,
        description,
        items,
        ...(note ? { note } : {}),
      });
    }
    sections = cleanedSections;
  }

  return {
    badge: typeof rec.badge === "string" ? cleanText(rec.badge, 80) : fallback.badge,
    title: pickNonEmpty(rec.title, 160, fallback.title),
    subtitle: typeof rec.subtitle === "string" ? cleanText(rec.subtitle, 400) : fallback.subtitle,
    lastUpdated: typeof rec.lastUpdated === "string" ? cleanText(rec.lastUpdated, 80) : fallback.lastUpdated,
    principleTitle:
      typeof rec.principleTitle === "string" ? cleanText(rec.principleTitle, 160) : fallback.principleTitle,
    principleDescription:
      typeof rec.principleDescription === "string"
        ? cleanText(rec.principleDescription, 1000)
        : fallback.principleDescription,
    sections,
    closingTitle:
      typeof rec.closingTitle === "string" ? cleanText(rec.closingTitle, 160) : fallback.closingTitle,
    closingDescription:
      typeof rec.closingDescription === "string"
        ? cleanText(rec.closingDescription, 800)
        : fallback.closingDescription,
  };
}

export function sanitizeAboutContent(raw: unknown): AboutCmsContent {
  const rec = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const fallback = DEFAULT_ABOUT_CONTENT;
  return {
    title: typeof rec.title === "string" ? cleanText(rec.title, 160, fallback.title) : fallback.title,
    subtitle: typeof rec.subtitle === "string" ? cleanText(rec.subtitle, 400) : fallback.subtitle,
    purposeTitle:
      typeof rec.purposeTitle === "string" ? cleanText(rec.purposeTitle, 160, fallback.purposeTitle) : fallback.purposeTitle,
    paragraph1: typeof rec.paragraph1 === "string" ? cleanText(rec.paragraph1, 1500) : fallback.paragraph1,
    paragraph2: typeof rec.paragraph2 === "string" ? cleanText(rec.paragraph2, 1500) : fallback.paragraph2,
    ctaTitle: typeof rec.ctaTitle === "string" ? cleanText(rec.ctaTitle, 160, fallback.ctaTitle) : fallback.ctaTitle,
    ctaDownloadText:
      typeof rec.ctaDownloadText === "string"
        ? cleanText(rec.ctaDownloadText, 80, fallback.ctaDownloadText)
        : fallback.ctaDownloadText,
    ctaGuideText:
      typeof rec.ctaGuideText === "string" ? cleanText(rec.ctaGuideText, 80, fallback.ctaGuideText) : fallback.ctaGuideText,
  };
}

export function sanitizeFeedbackContent(raw: unknown): FeedbackCmsContent {
  const rec = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const fallback = DEFAULT_FEEDBACK_CONTENT;
  const pickNonEmpty = (val: unknown, maxLen: number, def: string) => {
    const cleaned = cleanText(val, maxLen);
    return cleaned || def;
  };
  return {
    badge: typeof rec.badge === "string" ? cleanText(rec.badge, 60) : fallback.badge,
    title: pickNonEmpty(rec.title, 160, fallback.title),
    subtitle: typeof rec.subtitle === "string" ? cleanText(rec.subtitle, 400) : fallback.subtitle,
    instructionText:
      typeof rec.instructionText === "string" ? cleanText(rec.instructionText, 400) : fallback.instructionText,
    submitButtonText: pickNonEmpty(rec.submitButtonText, 80, fallback.submitButtonText),
    successTitle: pickNonEmpty(rec.successTitle, 160, fallback.successTitle),
    successMessage: pickNonEmpty(rec.successMessage, 600, fallback.successMessage),
    successButtonText: pickNonEmpty(rec.successButtonText, 80, fallback.successButtonText),
    privacyNote: typeof rec.privacyNote === "string" ? cleanText(rec.privacyNote, 400) : fallback.privacyNote,
  };
}

export function sanitizeChangelogContent(raw: unknown): ChangelogCmsContent {
  const rec = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const fallback = DEFAULT_CHANGELOG_CONTENT;

  let versions: ChangelogVersionEntry[] = fallback.versions;
  if (Array.isArray(rec.versions)) {
    const cleanedVersions: ChangelogVersionEntry[] = [];
    for (const vRaw of rec.versions) {
      if (cleanedVersions.length >= 40) break;
      if (!vRaw || typeof vRaw !== "object" || Array.isArray(vRaw)) continue;
      const vRec = vRaw as Record<string, unknown>;
      const version = cleanText(vRec.version, 32);
      const title = cleanText(vRec.title, 200);
      if (!version || !title) continue;

      const rawTone = cleanText(vRec.badgeTone, 20);
      const badgeTone: ChangelogBadgeTone =
        rawTone === "latest" || rawTone === "stable" || rawTone === "feature" || rawTone === "foundation"
          ? rawTone
          : vRec.isLatest === true
            ? "latest"
            : "stable";

      const changes: ChangelogChangeGroup[] = [];
      if (Array.isArray(vRec.changes)) {
        for (const cRaw of vRec.changes) {
          if (changes.length >= 15) break;
          if (!cRaw || typeof cRaw !== "object" || Array.isArray(cRaw)) continue;
          const cRec = cRaw as Record<string, unknown>;
          const category = cleanText(cRec.category, 140) || "Pembaruan";
          const items = cleanStringArray(cRec.items, 30, 600);
          changes.push({ category, items });
        }
      }

      cleanedVersions.push({
        version,
        date: cleanText(vRec.date, 60) || "-",
        badge: cleanText(vRec.badge, 60) || (vRec.isLatest === true ? "Rilis Terbaru (Stabil)" : "Stabil"),
        badgeTone,
        isLatest: Boolean(vRec.isLatest),
        title,
        summary: cleanText(vRec.summary, 1000),
        changes,
      });
    }
    versions = cleanedVersions;
  }

  const latestEntry = versions.find((v) => v.isLatest) || versions[0];

  return {
    title: typeof rec.title === "string" ? cleanText(rec.title, 160, fallback.title) : fallback.title,
    subtitle: typeof rec.subtitle === "string" ? cleanText(rec.subtitle, 400) : fallback.subtitle,
    latestVersion:
      typeof rec.latestVersion === "string" && cleanText(rec.latestVersion, 32)
        ? cleanText(rec.latestVersion, 32)
        : latestEntry?.version || fallback.latestVersion,
    latestDate:
      typeof rec.latestDate === "string" && cleanText(rec.latestDate, 60)
        ? cleanText(rec.latestDate, 60)
        : latestEntry?.date || fallback.latestDate,
    footerNote: typeof rec.footerNote === "string" ? cleanText(rec.footerNote, 300) : fallback.footerNote,
    versions,
  };
}

export function sanitizeGuideContent(raw: unknown): GuideCmsContent {
  const rec = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const fallback = DEFAULT_GUIDE_CONTENT;

  let sections: GuideSectionEntry[] = fallback.sections;
  if (Array.isArray(rec.sections)) {
    const seenIds = new Set<string>();
    const cleanedSections: GuideSectionEntry[] = [];
    for (let idx = 0; idx < rec.sections.length; idx++) {
      if (cleanedSections.length >= 30) break;
      const sRaw = rec.sections[idx];
      if (!sRaw || typeof sRaw !== "object" || Array.isArray(sRaw)) continue;
      const sRec = sRaw as Record<string, unknown>;
      const title = cleanText(sRec.title, 200);
      if (!title) continue;

      let id = slugifyChapterId(sRec.id, idx);
      while (seenIds.has(id)) {
        id = `${id.slice(0, 42)}-${idx + 1}`;
      }
      seenIds.add(id);

      const cards: GuideChapterCard[] = [];
      if (Array.isArray(sRec.cards)) {
        for (const cRaw of sRec.cards) {
          if (cards.length >= 16) break;
          if (!cRaw || typeof cRaw !== "object" || Array.isArray(cRaw)) continue;
          const cRec = cRaw as Record<string, unknown>;
          const cardTitle = cleanText(cRec.title, 160);
          if (!cardTitle) continue;
          const rawTone = cleanText(cRec.tone, 20);
          const tone = rawTone === "amber" || rawTone === "emerald" ? rawTone : "neutral";
          const description = cleanText(cRec.description, 800);
          const items = cleanStringArray(cRec.items, 20, 600);
          cards.push({
            title: cardTitle,
            ...(description ? { description } : {}),
            tone,
            ...(items.length > 0 ? { items } : {}),
          });
        }
      }

      const codeEntries: GuideCodeEntry[] = [];
      if (Array.isArray(sRec.codeEntries)) {
        for (const ceRaw of sRec.codeEntries) {
          if (codeEntries.length >= 30) break;
          if (!ceRaw || typeof ceRaw !== "object" || Array.isArray(ceRaw)) continue;
          const ceRec = ceRaw as Record<string, unknown>;
          const code = cleanText(ceRec.code, 24);
          const label = cleanText(ceRec.label, 120);
          if (code && label) codeEntries.push({ code, label });
        }
      }

      const rawHTone = cleanText(sRec.highlightTone, 20);
      const highlightTone = rawHTone === "amber" || rawHTone === "emerald" ? rawHTone : "slate";

      const imageUrl = sanitizeCmsImagePath(sRec.imageUrl);
      const imageCaption = cleanText(sRec.imageCaption, 200);

      cleanedSections.push({
        id,
        title,
        subtitle: cleanText(sRec.subtitle, 240),
        paragraphs: cleanStringArray(sRec.paragraphs, 12, 1500),
        ...(cleanText(sRec.stepsTitle, 160) ? { stepsTitle: cleanText(sRec.stepsTitle, 160) } : {}),
        ...(cleanStringArray(sRec.steps, 25, 600).length > 0
          ? { steps: cleanStringArray(sRec.steps, 25, 600) }
          : {}),
        ...(cleanText(sRec.secondaryStepsTitle, 160)
          ? { secondaryStepsTitle: cleanText(sRec.secondaryStepsTitle, 160) }
          : {}),
        ...(cleanStringArray(sRec.secondarySteps, 25, 600).length > 0
          ? { secondarySteps: cleanStringArray(sRec.secondarySteps, 25, 600) }
          : {}),
        ...(cleanStringArray(sRec.bullets, 25, 600).length > 0
          ? { bullets: cleanStringArray(sRec.bullets, 25, 600) }
          : {}),
        ...(cleanText(sRec.highlightTitle, 160) ? { highlightTitle: cleanText(sRec.highlightTitle, 160) } : {}),
        ...(cleanText(sRec.highlightBody, 1000) ? { highlightBody: cleanText(sRec.highlightBody, 1000) } : {}),
        highlightTone,
        ...(cards.length > 0 ? { cards } : {}),
        cardsColumns: sRec.cardsColumns === 2 ? 2 : 1,
        ...(codeEntries.length > 0 ? { codeEntries } : {}),
        ...(cleanText(sRec.closingText, 600) ? { closingText: cleanText(sRec.closingText, 600) } : {}),
        ...(imageUrl ? { imageUrl } : {}),
        ...(imageUrl && imageCaption ? { imageCaption } : {}),
      });
    }
    sections = cleanedSections;
  }

  return {
    title: typeof rec.title === "string" ? cleanText(rec.title, 160, fallback.title) : fallback.title,
    subtitle: typeof rec.subtitle === "string" ? cleanText(rec.subtitle, 400) : fallback.subtitle,
    sidebarTitle:
      typeof rec.sidebarTitle === "string" ? cleanText(rec.sidebarTitle, 80, fallback.sidebarTitle) : fallback.sidebarTitle,
    sidebarCtaTitle:
      typeof rec.sidebarCtaTitle === "string"
        ? cleanText(rec.sidebarCtaTitle, 120, fallback.sidebarCtaTitle)
        : fallback.sidebarCtaTitle,
    sidebarCtaDescription:
      typeof rec.sidebarCtaDescription === "string"
        ? cleanText(rec.sidebarCtaDescription, 240, fallback.sidebarCtaDescription)
        : fallback.sidebarCtaDescription,
    sidebarCtaLinkText:
      typeof rec.sidebarCtaLinkText === "string"
        ? cleanText(rec.sidebarCtaLinkText, 80, fallback.sidebarCtaLinkText)
        : fallback.sidebarCtaLinkText,
    sections,
  };
}

export function validateAndSanitizeCmsPayload(
  key: string,
  content: Record<string, unknown>
): Record<string, unknown> {
  if (key === "download.header") {
    if (!cleanText(content.title, 160)) {
      throw new Error("INVALID_INPUT: Judul halaman Unduh wajib diisi.");
    }
    if (
      typeof content.latestVersion === "string" &&
      !cleanText(content.latestVersion, 32).replace(/^v/i, "")
    ) {
      throw new Error("INVALID_INPUT: Versi rilis pada halaman Unduh wajib diisi.");
    }
    if (
      typeof content.installerDownloadUrl === "string" &&
      content.installerDownloadUrl.trim() &&
      sanitizeSafeHttpUrl(content.installerDownloadUrl, "") === ""
    ) {
      throw new Error("INVALID_INPUT: URL installer harus menggunakan protokol https:// yang valid.");
    }
    if (
      typeof content.githubReleaseUrl === "string" &&
      content.githubReleaseUrl.trim() &&
      sanitizeSafeHttpUrl(content.githubReleaseUrl, "") === ""
    ) {
      throw new Error("INVALID_INPUT: URL GitHub Release harus menggunakan protokol https:// yang valid.");
    }
    if (
      typeof content.installerSha256 === "string" &&
      content.installerSha256.trim() &&
      !SAFE_SHA256_REGEX.test(content.installerSha256.trim())
    ) {
      throw new Error("INVALID_INPUT: Checksum SHA-256 installer harus terdiri dari 64 karakter heksadesimal.");
    }
    return sanitizeDownloadContent(content) as unknown as Record<string, unknown>;
  }

  if (key === "support.intro") {
    if (!cleanText(content.title, 160)) {
      throw new Error("INVALID_INPUT: Judul halaman Dukungan wajib diisi.");
    }
    if (!cleanText(content.buttonText, 80)) {
      throw new Error("INVALID_INPUT: Label tombol Dukungan wajib diisi.");
    }
    if (
      typeof content.saweriaUrl === "string" &&
      content.saweriaUrl.trim() &&
      sanitizeSafeHttpUrl(content.saweriaUrl, "") === ""
    ) {
      throw new Error("INVALID_INPUT: URL Saweria harus menggunakan protokol https:// yang valid.");
    }
    return sanitizeSupportContent(content) as unknown as Record<string, unknown>;
  }

  if (key === "privacy.header") {
    if (!cleanText(content.title, 160)) {
      throw new Error("INVALID_INPUT: Judul halaman Privasi wajib diisi.");
    }
    if (content.sections !== undefined && !Array.isArray(content.sections)) {
      throw new Error("INVALID_INPUT: Field sections pada Kebijakan Privasi harus berupa array.");
    }
    if (Array.isArray(content.sections)) {
      for (const s of content.sections) {
        if (!s || typeof s !== "object" || Array.isArray(s) || !cleanText((s as Record<string, unknown>).title, 180)) {
          throw new Error("INVALID_INPUT: Setiap bagian kebijakan privasi wajib memiliki judul.");
        }
      }
    }
    return sanitizePrivacyContent(content) as unknown as Record<string, unknown>;
  }

  if (key === "about.intro") {
    return sanitizeAboutContent(content) as unknown as Record<string, unknown>;
  }

  if (key === "feedback.intro") {
    if (!cleanText(content.title, 160)) {
      throw new Error("INVALID_INPUT: Judul halaman Saran wajib diisi.");
    }
    if (!cleanText(content.submitButtonText, 80)) {
      throw new Error("INVALID_INPUT: Label tombol kirim pada halaman Saran wajib diisi.");
    }
    return sanitizeFeedbackContent(content) as unknown as Record<string, unknown>;
  }

  if (key === "changelog.header") {
    if (content.versions !== undefined && !Array.isArray(content.versions)) {
      throw new Error("INVALID_INPUT: Field versions pada Riwayat Versi harus berupa array.");
    }
    if (Array.isArray(content.versions)) {
      for (const v of content.versions) {
        if (!v || typeof v !== "object" || Array.isArray(v)) {
          throw new Error("INVALID_INPUT: Setiap item versi harus berupa objek.");
        }
        const vr = v as Record<string, unknown>;
        if (!cleanText(vr.version, 32) || !cleanText(vr.title, 200)) {
          throw new Error("INVALID_INPUT: Setiap versi wajib memiliki nomor versi dan judul pembaruan.");
        }
      }
    }
    return sanitizeChangelogContent(content) as unknown as Record<string, unknown>;
  }

  if (key === "guide.header") {
    if (content.sections !== undefined && !Array.isArray(content.sections)) {
      throw new Error("INVALID_INPUT: Field sections pada Panduan harus berupa array.");
    }
    if (Array.isArray(content.sections)) {
      for (const s of content.sections) {
        if (!s || typeof s !== "object" || Array.isArray(s)) {
          throw new Error("INVALID_INPUT: Setiap bab panduan harus berupa objek.");
        }
        const sr = s as Record<string, unknown>;
        if (!cleanText(sr.title, 200)) {
          throw new Error("INVALID_INPUT: Setiap bab panduan wajib memiliki judul.");
        }
        if (typeof sr.imageUrl === "string" && sr.imageUrl.trim() && !sanitizeCmsImagePath(sr.imageUrl)) {
          throw new Error(
            "INVALID_INPUT: URL gambar panduan tidak valid. Gunakan path /images/... atau /api/media/..."
          );
        }
      }
    }
    return sanitizeGuideContent(content) as unknown as Record<string, unknown>;
  }

  const homeFooterSanitized = validateAndSanitizeHomeFooterPayload(key, content);
  if (homeFooterSanitized !== null) {
    return homeFooterSanitized;
  }

  return content;
}
