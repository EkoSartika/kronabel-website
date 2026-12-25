import { SITE_CONFIG } from "@/config/site";

const SAFE_STATIC_IMAGE_PATH_REGEX = /^\/[a-zA-Z0-9/_-]+\.(?:png|jpg|jpeg|webp)$/i;
const SAFE_MEDIA_ROUTE_REGEX = /^\/api\/media\/[a-zA-Z0-9._-]+$/;

export type HomeCardIcon =
  | "clock"
  | "laptop"
  | "shield"
  | "sliders"
  | "calendar"
  | "bell"
  | "volume"
  | "history"
  | "archive"
  | "sparkles"
  | "check";

export type HomeAdvantageTone = "forest" | "gold";

export interface HomeHeroCmsContent {
  heading: string;
  subheadline: string;
  tagline: string;
  description: string;
  ctaDownloadText: string;
  ctaDownloadHref: string;
  ctaSupportText: string;
  ctaSupportHref: string;
  previewImage: string;
  badgeTopRight: string;
  badgeBottomTitle: string;
  badgeBottomSubtitle: string;
}

export interface HomeAdvantageItem {
  icon: HomeCardIcon;
  tone: HomeAdvantageTone;
  title: string;
  description: string;
}

export interface HomeAdvantagesCmsContent {
  eyebrow: string;
  title: string;
  items: HomeAdvantageItem[];
}

export interface HomeFeatureItem {
  icon: HomeCardIcon;
  tone: HomeAdvantageTone;
  title: string;
  description: string;
}

export interface HomeFeaturesCmsContent {
  eyebrow: string;
  title: string;
  subtitle: string;
  items: HomeFeatureItem[];
}

export interface HomeStepItem {
  title: string;
  description: string;
}

export interface HomeStepsCmsContent {
  eyebrow: string;
  title: string;
  items: HomeStepItem[];
}

export interface HomeRequirementItem {
  label: string;
  value: string;
  note?: string;
}

export interface HomeRequirementsCmsContent {
  badge: string;
  title: string;
  items: HomeRequirementItem[];
}

export interface HomeFaqItem {
  q: string;
  a: string;
}

export interface HomeFaqCmsContent {
  eyebrow: string;
  title: string;
  items: HomeFaqItem[];
}

export interface HomeCtaBottomCmsContent {
  enabled: boolean;
  title: string;
  description: string;
  primaryButtonText: string;
  primaryButtonHref: string;
  secondaryButtonText: string;
  secondaryButtonHref: string;
}

export interface FooterNavLinkItem {
  name: string;
  href: string;
}

export interface FooterCmsContent {
  brandName: string;
  brandSubtitle: string;
  logoUrl: string;
  appImageUrl: string;
  appImageHref: string;
  appImageAlt: string;
  navTitle: string;
  navLinks: FooterNavLinkItem[];
  supportTitle: string;
  supportDescription: string;
  supportButtonText: string;
  saweriaUrl: string;
  copyrightText: string;
}

const VALID_ICONS = new Set<HomeCardIcon>([
  "clock",
  "laptop",
  "shield",
  "sliders",
  "calendar",
  "bell",
  "volume",
  "history",
  "archive",
  "sparkles",
  "check",
]);

function cleanText(raw: unknown, maxLen: number, fallback = ""): string {
  if (typeof raw !== "string") return fallback;
  const cleaned = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  return cleaned.slice(0, maxLen);
}

function pickNonEmpty(raw: unknown, maxLen: number, fallback: string): string {
  const cleaned = cleanText(raw, maxLen);
  return cleaned || fallback;
}

export function sanitizeLocalOrMediaImage(raw: unknown, fallback: string): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes("\0") || trimmed.includes("\\") || trimmed.includes("..")) {
    return fallback;
  }
  if (trimmed.startsWith("//") || trimmed.includes("?") || trimmed.includes("#")) {
    return fallback;
  }
  if (SAFE_STATIC_IMAGE_PATH_REGEX.test(trimmed) || SAFE_MEDIA_ROUTE_REGEX.test(trimmed)) {
    return trimmed;
  }
  return fallback;
}

export function sanitizeCmsNavHref(raw: unknown, fallback: string): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes("\0") || trimmed.includes("\\")) return fallback;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed.slice(0, 200);
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    return fallback;
  }
  return fallback;
}

export function sanitizeHttpsUrl(raw: unknown, fallback: string): string {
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

function normalizeIcon(raw: unknown, fallback: HomeCardIcon): HomeCardIcon {
  if (typeof raw === "string" && VALID_ICONS.has(raw as HomeCardIcon)) {
    return raw as HomeCardIcon;
  }
  return fallback;
}

function normalizeTone(raw: unknown, fallback: HomeAdvantageTone): HomeAdvantageTone {
  return raw === "gold" || raw === "forest" ? raw : fallback;
}

export const DEFAULT_HOME_HERO_CONTENT: HomeHeroCmsContent = {
  heading: SITE_CONFIG.brandName,
  subheadline: "Aplikasi Bel Sekolah Otomatis Windows",
  tagline: `“${SITE_CONFIG.tagline}”`,
  description: SITE_CONFIG.description,
  ctaDownloadText: `Unduh Gratis (v${SITE_CONFIG.release.latestVersion})`,
  ctaDownloadHref: "/unduh",
  ctaSupportText: "Dukung Pengembang",
  ctaSupportHref: "/dukungan",
  previewImage: "/images/screenshot_real_compact.png",
  badgeTopRight: "Panel Ringkas 740×380 px",
  badgeBottomTitle: "Interupsi Cepat",
  badgeBottomSubtitle: "Manual langsung membunyikan bel baru",
};

export const DEFAULT_HOME_ADVANTAGES_CONTENT: HomeAdvantagesCmsContent = {
  eyebrow: "Keunggulan Utama",
  title: "Didesain Khusus untuk Efisiensi Sekolah Indonesia",
  items: [
    {
      icon: "clock",
      tone: "forest",
      title: "Tepat Waktu & Akurat",
      description: "Sinkron dengan jam sistem Windows untuk ketepatan waktu hingga detik.",
    },
    {
      icon: "laptop",
      tone: "forest",
      title: "100% Offline Standalone",
      description: "Berjalan tanpa internet. Data jadwal dan audio tersimpan lokal di komputer.",
    },
    {
      icon: "shield",
      tone: "gold",
      title: "Tanpa Biaya Langganan",
      description: "Gratis digunakan oleh sekolah tanpa biaya lisensi atau batas uji coba.",
    },
    {
      icon: "sliders",
      tone: "forest",
      title: "Panel Ringkas Kompak",
      description: "Jendela berukuran 740×380 px agar tidak mengganggu pekerjaan lain di komputer.",
    },
  ],
};

export const DEFAULT_HOME_FEATURES_CONTENT: HomeFeaturesCmsContent = {
  eyebrow: `Fitur Utama v${SITE_CONFIG.release.latestVersion}`,
  title: "Fitur Lengkap Aplikasi Desktop",
  subtitle: "Seluruh fitur di bawah ini tersedia langsung pada aplikasi desktop KRONABEL.",
  items: [
    {
      icon: "calendar",
      tone: "forest",
      title: "Jadwal Bel Otomatis",
      description: "Atur jadwal harian masuk, istirahat, dan pulang untuk hari Senin–Sabtu.",
    },
    {
      icon: "sliders",
      tone: "forest",
      title: "Multi-Profil Jadwal",
      description: "Ganti profil jadwal dalam satu klik untuk hari reguler, Ramadan, atau ujian.",
    },
    {
      icon: "bell",
      tone: "gold",
      title: "Sistem Interupsi Audio",
      description: "Bel manual langsung menghentikan audio yang sedang berjalan agar suara tidak bertumpuk.",
    },
    {
      icon: "volume",
      tone: "forest",
      title: "Pustaka Lagu Berkode",
      description: "Mendukung format MP3 dan WAV dengan kode tombol cepat (BEL A–BEL N).",
    },
    {
      icon: "history",
      tone: "forest",
      title: "Log & Notifikasi Terlewat",
      description: "Mencatat riwayat pemutaran bel dan memberi tanda jika jadwal otomatis terlewat.",
    },
    {
      icon: "archive",
      tone: "forest",
      title: "Backup & Restore Mandiri",
      description: "Cadangkan dan pulihkan database jadwal secara mandiri untuk pemindahan ke komputer lain.",
    },
  ],
};

export const DEFAULT_HOME_STEPS_CONTENT: HomeStepsCmsContent = {
  eyebrow: "Cara Penggunaan",
  title: "Cara Menggunakan KRONABEL",
  items: [
    {
      title: "Pasang di Komputer",
      description: "Unduh installer resmi (.exe), lalu jalankan instalasi di komputer Windows.",
    },
    {
      title: "Atur Jam & Lagu Bel",
      description: "Buka menu Setting untuk menyusun jadwal harian dan memilih file audio MP3 atau WAV.",
    },
    {
      title: "Aktifkan Mesin (ON)",
      description: "Klik tombol ON agar aplikasi menjalankan jadwal bel otomatis tepat waktu.",
    },
  ],
};

export const DEFAULT_HOME_REQUIREMENTS_CONTENT: HomeRequirementsCmsContent = {
  badge: "Spesifikasi",
  title: "Persyaratan Sistem Komputer",
  items: [
    { label: "Sistem Operasi", value: "Windows 10 / 11 64-bit" },
    { label: "Memori (RAM)", value: "Min. 2 GB", note: "Rekomendasi 4 GB" },
    { label: "Penyimpanan", value: "~150 MB" },
    { label: "Perangkat Suara", value: "Audio Out" },
  ],
};

export const DEFAULT_HOME_FAQ_CONTENT: HomeFaqCmsContent = {
  eyebrow: "Tanya Jawab",
  title: "Pertanyaan yang Sering Diajukan",
  items: [
    {
      q: "Apakah KRONABEL gratis digunakan?",
      a: "Ya. KRONABEL gratis digunakan untuk sekolah, madrasah, dan pesantren tanpa biaya lisensi atau langganan.",
    },
    {
      q: "Apakah aplikasi ini memerlukan koneksi internet?",
      a: "Tidak. KRONABEL berjalan 100% offline. Database jadwal dan berkas audio tersimpan lokal di komputer sekolah.",
    },
    {
      q: "Sistem operasi apa saja yang didukung?",
      a: "Windows 10 dan Windows 11 (64-bit) standar tanpa perlu menginstal Python tambahan.",
    },
    {
      q: "Bagaimana format instalasi resmi KRONABEL?",
      a: "Mulai v1.2.5, KRONABEL tersedia dalam format Windows Setup Installer (.exe) agar upgrade, autostart, dan perlindungan data tetap aman.",
    },
    {
      q: "Bagaimana cara menghubungkan ke speaker sekolah?",
      a: "Hubungkan port audio komputer (jack 3,5 mm) ke amplifier sekolah. Perangkat output dapat dipilih otomatis maupun manual di menu Setting, lalu diuji dengan tombol Tes Suara.",
    },
    {
      q: "Bagaimana cara mendukung pengembang?",
      a: "Dukungan sukarela dapat disalurkan melalui halaman Dukungan (Saweria) untuk membantu biaya pemeliharaan dan pengembangan.",
    },
  ],
};

export const DEFAULT_HOME_CTA_BOTTOM_CONTENT: HomeCtaBottomCmsContent = {
  enabled: false,
  title: `Mulai Gunakan ${SITE_CONFIG.brandName} Hari Ini`,
  description:
    "Tingkatkan ketepatan jam pelajaran di sekolah Anda dengan aplikasi bel otomatis yang handal, elegan, dan mudah dikelola.",
  primaryButtonText: "Buka Halaman Unduh",
  primaryButtonHref: "/unduh",
  secondaryButtonText: "Pelajari Panduan",
  secondaryButtonHref: "/panduan",
};

export const DEFAULT_FOOTER_CONTENT: FooterCmsContent = {
  brandName: SITE_CONFIG.brandName,
  brandSubtitle: SITE_CONFIG.brandSubtitle,
  logoUrl: "/logo-kronabel.png",
  appImageUrl: "/images/screenshot_real_compact.png",
  appImageHref: "/unduh",
  appImageAlt: "Tampilan Antarmuka Aplikasi KRONABEL",
  navTitle: "Navigasi Halaman",
  navLinks: SITE_CONFIG.footerNavLinks.map((l) => ({ name: l.name, href: l.href })),
  supportTitle: "Dukungan Pengembang",
  supportDescription:
    "Aplikasi ini dikembangkan untuk memajukan ketertiban operasional sekolah di Indonesia tanpa sistem langganan.",
  supportButtonText: "Dukung Pengembang",
  saweriaUrl: SITE_CONFIG.donation.url,
  copyrightText: `© 2026 ${SITE_CONFIG.brandName}. Semua hak dilindungi.`,
};

export function sanitizeHomeHeroContent(raw: unknown): HomeHeroCmsContent {
  const rec = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const fb = DEFAULT_HOME_HERO_CONTENT;
  return {
    heading: pickNonEmpty(rec.heading, 120, fb.heading),
    subheadline: typeof rec.subheadline === "string" ? cleanText(rec.subheadline, 160) : fb.subheadline,
    tagline: typeof rec.tagline === "string" ? cleanText(rec.tagline, 200) : fb.tagline,
    description: typeof rec.description === "string" ? cleanText(rec.description, 500) : fb.description,
    ctaDownloadText: pickNonEmpty(rec.ctaDownloadText, 80, fb.ctaDownloadText),
    ctaDownloadHref: sanitizeCmsNavHref(rec.ctaDownloadHref, fb.ctaDownloadHref),
    ctaSupportText: pickNonEmpty(rec.ctaSupportText, 80, fb.ctaSupportText),
    ctaSupportHref: sanitizeCmsNavHref(rec.ctaSupportHref, fb.ctaSupportHref),
    previewImage: sanitizeLocalOrMediaImage(rec.previewImage, fb.previewImage),
    badgeTopRight: typeof rec.badgeTopRight === "string" ? cleanText(rec.badgeTopRight, 80) : fb.badgeTopRight,
    badgeBottomTitle:
      typeof rec.badgeBottomTitle === "string" ? cleanText(rec.badgeBottomTitle, 80) : fb.badgeBottomTitle,
    badgeBottomSubtitle:
      typeof rec.badgeBottomSubtitle === "string" ? cleanText(rec.badgeBottomSubtitle, 140) : fb.badgeBottomSubtitle,
  };
}

export function sanitizeHomeAdvantagesContent(raw: unknown): HomeAdvantagesCmsContent {
  const rec = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const fb = DEFAULT_HOME_ADVANTAGES_CONTENT;
  let items: HomeAdvantageItem[] = fb.items;
  if (Array.isArray(rec.items)) {
    const cleaned: HomeAdvantageItem[] = [];
    for (const item of rec.items) {
      if (cleaned.length >= 12) break;
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const ir = item as Record<string, unknown>;
      const title = cleanText(ir.title, 120);
      if (!title) continue;
      cleaned.push({
        icon: normalizeIcon(ir.icon, "clock"),
        tone: normalizeTone(ir.tone, "forest"),
        title,
        description: cleanText(ir.description, 320),
      });
    }
    items = cleaned;
  }
  return {
    eyebrow: typeof rec.eyebrow === "string" ? cleanText(rec.eyebrow, 80) : fb.eyebrow,
    title: pickNonEmpty(rec.title, 160, fb.title),
    items,
  };
}

export function sanitizeHomeFeaturesContent(raw: unknown): HomeFeaturesCmsContent {
  const rec = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const fb = DEFAULT_HOME_FEATURES_CONTENT;
  let items: HomeFeatureItem[] = fb.items;
  if (Array.isArray(rec.items)) {
    const cleaned: HomeFeatureItem[] = [];
    for (const item of rec.items) {
      if (cleaned.length >= 18) break;
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const ir = item as Record<string, unknown>;
      const title = cleanText(ir.title, 120);
      if (!title) continue;
      cleaned.push({
        icon: normalizeIcon(ir.icon, "calendar"),
        tone: normalizeTone(ir.tone, "forest"),
        title,
        description: cleanText(ir.description, 360),
      });
    }
    items = cleaned;
  }
  return {
    eyebrow: typeof rec.eyebrow === "string" ? cleanText(rec.eyebrow, 80) : fb.eyebrow,
    title: pickNonEmpty(rec.title, 160, fb.title),
    subtitle: typeof rec.subtitle === "string" ? cleanText(rec.subtitle, 300) : fb.subtitle,
    items,
  };
}

export function sanitizeHomeStepsContent(raw: unknown): HomeStepsCmsContent {
  const rec = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const fb = DEFAULT_HOME_STEPS_CONTENT;
  let items: HomeStepItem[] = fb.items;
  if (Array.isArray(rec.items)) {
    const cleaned: HomeStepItem[] = [];
    for (const item of rec.items) {
      if (cleaned.length >= 12) break;
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const ir = item as Record<string, unknown>;
      const title = cleanText(ir.title, 120);
      if (!title) continue;
      cleaned.push({
        title,
        description: cleanText(ir.description, 320),
      });
    }
    items = cleaned;
  }
  return {
    eyebrow: typeof rec.eyebrow === "string" ? cleanText(rec.eyebrow, 80) : fb.eyebrow,
    title: pickNonEmpty(rec.title, 160, fb.title),
    items,
  };
}

export function sanitizeHomeRequirementsContent(raw: unknown): HomeRequirementsCmsContent {
  const rec = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const fb = DEFAULT_HOME_REQUIREMENTS_CONTENT;
  let items: HomeRequirementItem[] = fb.items;
  if (Array.isArray(rec.items)) {
    const cleaned: HomeRequirementItem[] = [];
    for (const item of rec.items) {
      if (cleaned.length >= 12) break;
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const ir = item as Record<string, unknown>;
      const label = cleanText(ir.label, 80);
      const value = cleanText(ir.value, 120);
      if (!label || !value) continue;
      const note = cleanText(ir.note, 120);
      cleaned.push({
        label,
        value,
        ...(note ? { note } : {}),
      });
    }
    items = cleaned;
  }
  return {
    badge: typeof rec.badge === "string" ? cleanText(rec.badge, 60) : fb.badge,
    title: pickNonEmpty(rec.title, 160, fb.title),
    items,
  };
}

export function sanitizeHomeFaqContent(raw: unknown): HomeFaqCmsContent {
  const rec = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const fb = DEFAULT_HOME_FAQ_CONTENT;
  let items: HomeFaqItem[] = fb.items;
  if (Array.isArray(rec.items)) {
    const cleaned: HomeFaqItem[] = [];
    for (const item of rec.items) {
      if (cleaned.length >= 25) break;
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const ir = item as Record<string, unknown>;
      const q = cleanText(ir.q, 240);
      const a = cleanText(ir.a, 1000);
      if (!q || !a) continue;
      cleaned.push({ q, a });
    }
    items = cleaned;
  }
  return {
    eyebrow: typeof rec.eyebrow === "string" ? cleanText(rec.eyebrow, 80) : fb.eyebrow,
    title: pickNonEmpty(rec.title, 160, fb.title),
    items,
  };
}

export function sanitizeHomeCtaBottomContent(raw: unknown): HomeCtaBottomCmsContent {
  const rec = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const fb = DEFAULT_HOME_CTA_BOTTOM_CONTENT;
  return {
    enabled: typeof rec.enabled === "boolean" ? rec.enabled : fb.enabled,
    title: pickNonEmpty(rec.title, 160, fb.title),
    description: typeof rec.description === "string" ? cleanText(rec.description, 400) : fb.description,
    primaryButtonText: pickNonEmpty(rec.primaryButtonText, 80, fb.primaryButtonText),
    primaryButtonHref: sanitizeCmsNavHref(rec.primaryButtonHref, fb.primaryButtonHref),
    secondaryButtonText: pickNonEmpty(rec.secondaryButtonText, 80, fb.secondaryButtonText),
    secondaryButtonHref: sanitizeCmsNavHref(rec.secondaryButtonHref, fb.secondaryButtonHref),
  };
}

export function sanitizeFooterContent(raw: unknown): FooterCmsContent {
  const rec = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const fb = DEFAULT_FOOTER_CONTENT;

  let navLinks: FooterNavLinkItem[] = fb.navLinks;
  if (Array.isArray(rec.navLinks)) {
    const cleaned: FooterNavLinkItem[] = [];
    for (const item of rec.navLinks) {
      if (cleaned.length >= 16) break;
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const ir = item as Record<string, unknown>;
      const name = cleanText(ir.name, 80);
      const href = sanitizeCmsNavHref(ir.href, "");
      if (!name || !href) continue;
      cleaned.push({ name, href });
    }
    navLinks = cleaned;
  }

  return {
    brandName: pickNonEmpty(rec.brandName, 80, fb.brandName),
    brandSubtitle: typeof rec.brandSubtitle === "string" ? cleanText(rec.brandSubtitle, 120) : fb.brandSubtitle,
    logoUrl: sanitizeLocalOrMediaImage(rec.logoUrl, fb.logoUrl),
    appImageUrl: sanitizeLocalOrMediaImage(rec.appImageUrl, fb.appImageUrl),
    appImageHref: sanitizeCmsNavHref(rec.appImageHref, fb.appImageHref),
    appImageAlt: pickNonEmpty(rec.appImageAlt, 160, fb.appImageAlt),
    navTitle: pickNonEmpty(rec.navTitle, 80, fb.navTitle),
    navLinks,
    supportTitle: pickNonEmpty(rec.supportTitle, 80, fb.supportTitle),
    supportDescription:
      typeof rec.supportDescription === "string" ? cleanText(rec.supportDescription, 400) : fb.supportDescription,
    supportButtonText: pickNonEmpty(rec.supportButtonText, 80, fb.supportButtonText),
    saweriaUrl: sanitizeHttpsUrl(rec.saweriaUrl, fb.saweriaUrl),
    copyrightText: pickNonEmpty(rec.copyrightText, 160, fb.copyrightText),
  };
}

export function validateAndSanitizeHomeFooterPayload(
  key: string,
  content: Record<string, unknown>
): Record<string, unknown> | null {
  if (key === "home.hero") {
    if (!cleanText(content.heading, 120)) {
      throw new Error("INVALID_INPUT: Judul utama Hero wajib diisi.");
    }
    if (
      typeof content.previewImage === "string" &&
      content.previewImage.trim() &&
      sanitizeLocalOrMediaImage(content.previewImage, "") === ""
    ) {
      throw new Error("INVALID_INPUT: Gambar Hero harus berupa path aset lokal /images/... atau /logo-kronabel.png.");
    }
    return sanitizeHomeHeroContent(content) as unknown as Record<string, unknown>;
  }

  if (key === "home.advantages") {
    if (!cleanText(content.title, 160)) {
      throw new Error("INVALID_INPUT: Judul section Keunggulan Utama wajib diisi.");
    }
    if (content.items !== undefined && !Array.isArray(content.items)) {
      throw new Error("INVALID_INPUT: Daftar Keunggulan Utama harus berupa array.");
    }
    if (Array.isArray(content.items)) {
      for (const item of content.items) {
        if (!item || typeof item !== "object" || Array.isArray(item) || !cleanText((item as Record<string, unknown>).title, 120)) {
          throw new Error("INVALID_INPUT: Setiap kartu Keunggulan Utama wajib memiliki judul.");
        }
      }
    }
    return sanitizeHomeAdvantagesContent(content) as unknown as Record<string, unknown>;
  }

  if (key === "home.features") {
    if (!cleanText(content.title, 160)) {
      throw new Error("INVALID_INPUT: Judul section Fitur Utama wajib diisi.");
    }
    if (content.items !== undefined && !Array.isArray(content.items)) {
      throw new Error("INVALID_INPUT: Daftar Fitur Utama harus berupa array.");
    }
    if (Array.isArray(content.items)) {
      for (const item of content.items) {
        if (!item || typeof item !== "object" || Array.isArray(item) || !cleanText((item as Record<string, unknown>).title, 120)) {
          throw new Error("INVALID_INPUT: Setiap kartu Fitur Utama wajib memiliki judul.");
        }
      }
    }
    return sanitizeHomeFeaturesContent(content) as unknown as Record<string, unknown>;
  }

  if (key === "home.steps") {
    if (!cleanText(content.title, 160)) {
      throw new Error("INVALID_INPUT: Judul section Cara Menggunakan wajib diisi.");
    }
    if (content.items !== undefined && !Array.isArray(content.items)) {
      throw new Error("INVALID_INPUT: Daftar langkah Cara Menggunakan harus berupa array.");
    }
    if (Array.isArray(content.items)) {
      for (const item of content.items) {
        if (!item || typeof item !== "object" || Array.isArray(item) || !cleanText((item as Record<string, unknown>).title, 120)) {
          throw new Error("INVALID_INPUT: Setiap langkah Cara Menggunakan wajib memiliki judul.");
        }
      }
    }
    return sanitizeHomeStepsContent(content) as unknown as Record<string, unknown>;
  }

  if (key === "home.requirements") {
    if (!cleanText(content.title, 160)) {
      throw new Error("INVALID_INPUT: Judul Persyaratan Sistem wajib diisi.");
    }
    if (content.items !== undefined && !Array.isArray(content.items)) {
      throw new Error("INVALID_INPUT: Daftar Persyaratan Sistem harus berupa array.");
    }
    if (Array.isArray(content.items)) {
      for (const item of content.items) {
        const rec = item as Record<string, unknown>;
        if (!item || typeof item !== "object" || Array.isArray(item) || !cleanText(rec.label, 80) || !cleanText(rec.value, 120)) {
          throw new Error("INVALID_INPUT: Setiap item Persyaratan Sistem wajib memiliki label dan nilai.");
        }
      }
    }
    return sanitizeHomeRequirementsContent(content) as unknown as Record<string, unknown>;
  }

  if (key === "home.faq") {
    if (!cleanText(content.title, 160)) {
      throw new Error("INVALID_INPUT: Judul section Tanya Jawab (FAQ) wajib diisi.");
    }
    if (content.items !== undefined && !Array.isArray(content.items)) {
      throw new Error("INVALID_INPUT: Daftar FAQ harus berupa array.");
    }
    if (Array.isArray(content.items)) {
      for (const item of content.items) {
        const rec = item as Record<string, unknown>;
        if (!item || typeof item !== "object" || Array.isArray(item) || !cleanText(rec.q, 240) || !cleanText(rec.a, 1000)) {
          throw new Error("INVALID_INPUT: Setiap item FAQ wajib memiliki pertanyaan dan jawaban.");
        }
      }
    }
    return sanitizeHomeFaqContent(content) as unknown as Record<string, unknown>;
  }

  if (key === "home.cta_bottom") {
    if (!cleanText(content.title, 160)) {
      throw new Error("INVALID_INPUT: Judul CTA bagian bawah wajib diisi.");
    }
    return sanitizeHomeCtaBottomContent(content) as unknown as Record<string, unknown>;
  }

  if (key === "footer.general") {
    if (!cleanText(content.brandName, 80) || !cleanText(content.copyrightText, 160)) {
      throw new Error("INVALID_INPUT: Nama merek dan teks hak cipta Footer wajib diisi.");
    }
    if (typeof content.logoUrl === "string" && content.logoUrl.trim() && sanitizeLocalOrMediaImage(content.logoUrl, "") === "") {
      throw new Error("INVALID_INPUT: Path logo Footer tidak valid. Gunakan /logo-kronabel.png atau /images/...");
    }
    if (typeof content.appImageUrl === "string" && content.appImageUrl.trim() && sanitizeLocalOrMediaImage(content.appImageUrl, "") === "") {
      throw new Error("INVALID_INPUT: Path gambar aplikasi Footer tidak valid. Gunakan /images/...");
    }
    if (typeof content.saweriaUrl === "string" && content.saweriaUrl.trim() && sanitizeHttpsUrl(content.saweriaUrl, "") === "") {
      throw new Error("INVALID_INPUT: URL Saweria Footer harus menggunakan protokol https:// yang valid.");
    }
    if (content.navLinks !== undefined && !Array.isArray(content.navLinks)) {
      throw new Error("INVALID_INPUT: Daftar link navigasi Footer harus berupa array.");
    }
    if (Array.isArray(content.navLinks)) {
      for (const link of content.navLinks) {
        const lr = link as Record<string, unknown>;
        if (!link || typeof link !== "object" || Array.isArray(link) || !cleanText(lr.name, 80) || !sanitizeCmsNavHref(lr.href, "")) {
          throw new Error("INVALID_INPUT: Setiap link navigasi Footer wajib memiliki label dan path/URL https:// valid.");
        }
      }
    }
    return sanitizeFooterContent(content) as unknown as Record<string, unknown>;
  }

  return null;
}
