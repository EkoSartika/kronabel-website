import React from "react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { SITE_CONFIG } from "@/config/site";
import { FaqSection } from "@/components/FaqSection";
import {
  DEFAULT_HERO_PREVIEW_IMAGE,
  getPublicPageContent,
  resolveSafeHeroPreviewImage,
} from "@/lib/cms/public-content";
import {
  Download,
  Heart,
  Clock,
  Calendar,
  Volume2,
  Sliders,
  ShieldCheck,
  History,
  Archive,
  ChevronDown,
  Laptop,
  Sparkles,
  BellRing,
  HelpCircle,
} from "lucide-react";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `${SITE_CONFIG.appName} — Aplikasi Bel Sekolah Otomatis Windows (Gratis & Offline)`,
  description: `Download ${SITE_CONFIG.appName} v${SITE_CONFIG.release.latestVersion}, software bel sekolah otomatis gratis untuk PC Windows 10 & 11 (64-bit). Bekerja 100% offline, mendukung speaker internal & eksternal jack 3,5 mm, deteksi audio dinamis, multi-profil, dan tanpa biaya langganan.`,
  alternates: {
    canonical: SITE_CONFIG.siteUrl,
  },
  openGraph: {
    title: `${SITE_CONFIG.appName} — Aplikasi Bel Sekolah Otomatis Windows`,
    description: `Download ${SITE_CONFIG.appName} v${SITE_CONFIG.release.latestVersion} gratis untuk Windows 10 & 11. Bekerja 100% offline dengan dukungan speaker eksternal jack 3,5 mm, audio MP3/WAV, dan multi-profil.`,
    url: SITE_CONFIG.siteUrl,
    images: [
      {
        url: "/images/screenshot_real_compact.png",
        width: 1280,
        height: 720,
        alt: "Antarmuka Aplikasi Bel Sekolah Otomatis KRONABEL",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE_CONFIG.appName} — Aplikasi Bel Sekolah Otomatis Windows`,
    description: `Software bel sekolah otomatis gratis untuk Windows 10 & 11 (64-bit). Mendukung speaker eksternal jack 3,5 mm, 100% offline, dan tanpa biaya langganan.`,
    images: ["/images/screenshot_real_compact.png"],
  },
};

export default async function HomePage() {
  const heroContent = await getPublicPageContent("home.hero", {
    heading: SITE_CONFIG.brandName,
    tagline: `“${SITE_CONFIG.tagline}”`,
    description: SITE_CONFIG.description,
    ctaDownloadText: `Unduh Gratis (v${SITE_CONFIG.release.latestVersion})`,
    ctaDownloadHref: "/unduh",
    ctaSupportText: "Dukung Pengembang",
    ctaSupportHref: "/dukungan",
    previewImage: DEFAULT_HERO_PREVIEW_IMAGE,
  });

  const safePreviewImage = await resolveSafeHeroPreviewImage(heroContent.previewImage);

  const faqs = [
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
  ];

  return (
    <div className="flex flex-col">
      {/* ========================================================================= */}
      {/* 1. HERO SECTION                                                          */}
      {/* ========================================================================= */}
      <section className="relative overflow-hidden border-b border-forest-900/10 bg-gradient-to-b from-ivory-100 via-ivory-50 to-ivory-50 pb-14 pt-10 sm:pb-20 sm:pt-16 lg:pb-28 lg:pt-20">
        {/* Decorative background subtle glow */}
        <div className="pointer-events-none absolute left-1/2 top-0 w-full max-w-[800px] -translate-x-1/2 transform">
          <div className="h-[340px] w-full rounded-full bg-gradient-to-tr from-gold-300/15 via-forest-300/10 to-transparent blur-3xl sm:h-[480px]" />
        </div>

        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-8">
            {/* Left Content */}
            <div className="space-y-6 text-center lg:col-span-7 lg:text-left">
              {/* Title & Tagline */}
              <div className="space-y-2">
                <h1 className="text-[2rem] leading-tight font-black tracking-tight text-forest-950 sm:text-5xl lg:text-6xl">
                  {heroContent.heading || SITE_CONFIG.appName}
                </h1>
                <p className="text-lg sm:text-2xl font-bold tracking-tight text-emerald-800">
                  Aplikasi Bel Sekolah Otomatis Windows
                </p>
                <p className="text-base sm:text-lg font-medium text-slate-500 italic">
                  &ldquo;{(heroContent.tagline || SITE_CONFIG.tagline).replace(/^[“"']+|[”"']+$/g, "")}&rdquo;
                </p>
              </div>

              {/* Description */}
              <p className="mx-auto max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg lg:mx-0">
                {heroContent.description || SITE_CONFIG.description}
              </p>

              {/* CTA Buttons */}
              <div className="flex flex-col items-center justify-center gap-3 pt-3 sm:flex-row lg:justify-start">
                <Link
                  href={heroContent.ctaDownloadHref || "/unduh"}
                  className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-forest-900 px-7 py-3.5 text-base font-bold text-white shadow-lg shadow-forest-900/20 transition-all hover:bg-forest-800 hover:shadow-xl sm:w-auto"
                >
                  <Download className="h-5 w-5" />
                  <span>{heroContent.ctaDownloadText || `Unduh Gratis (v${SITE_CONFIG.release.latestVersion})`}</span>
                </Link>

                <Link
                  href={heroContent.ctaSupportHref || "/dukungan"}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border-1.5 border-gold-600/50 bg-gold-100 px-6 py-3.5 text-base font-bold text-gold-950 transition-all hover:bg-gold-200 sm:w-auto"
                >
                  <Heart className="h-5 w-5 fill-gold-600 text-gold-600" />
                  <span>{heroContent.ctaSupportText || "Dukung Pengembang"}</span>
                </Link>
              </div>
            </div>

            {/* Right Visual: Interface Showcase */}
            <div className="lg:col-span-5">
              <div className="relative mx-auto max-w-md lg:max-w-none">
                {/* Visual Card Frame */}
                <div className="relative rounded-2xl border-2 border-gold-accent/40 bg-forest-dark p-3 shadow-2xl ring-1 ring-black/10">
                  <div className="relative overflow-hidden rounded-xl border border-gold-accent/30 bg-forest-950">
                    {/* Actual Screenshot from Desktop App */}
                    <Image
                      src={safePreviewImage}
                      alt="Tampilan Antarmuka Panel Utama KRONABEL"
                      width={945}
                      height={497}
                      className="h-auto w-full object-contain"
                      priority
                    />
                  </div>

                  {/* Floating Highlight Badge */}
                  <div className="absolute -bottom-4 -left-4 hidden rounded-xl border border-gold-accent/40 bg-ivory-50/95 p-3.5 shadow-xl backdrop-blur sm:flex sm:items-center sm:gap-3">
                    <div className="rounded-lg bg-forest-900 p-2 text-gold-400">
                      <BellRing className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-forest-950">Interupsi Cepat</div>
                      <div className="text-[11px] text-slate-500">Manual langsung membunyikan bel baru</div>
                    </div>
                  </div>

                  {/* Floating Clock Badge */}
                  <div className="absolute right-2 top-2 rounded-xl border border-forest-800 bg-forest-900/95 px-2.5 py-1 text-[11px] font-bold text-gold-300 shadow-md sm:-right-3 sm:-top-3 sm:px-3 sm:py-1.5 sm:text-xs">
                    Panel Ringkas 740×380 px
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 2. NILAI UNGGULAN & MANFAAT                                               */}
      {/* ========================================================================= */}
      <section className="bg-ivory-50 py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-gold-700">
              Keunggulan Utama
            </h2>
            <p className="mt-2 text-2xl font-black tracking-tight text-forest-950 sm:text-3xl lg:text-4xl">
              Didesain Khusus untuk Efisiensi Sekolah Indonesia
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {/* Card 1 */}
            <div className="rounded-2xl border border-forest-900/10 bg-white p-6 shadow-soft transition-all hover:border-gold-accent/50 hover:shadow-card">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-forest-100 text-forest-800">
                <Clock className="h-6 w-6" />
              </div>
              <h3 className="mt-4 text-base font-bold text-forest-950">
                Tepat Waktu & Akurat
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                Sinkron dengan jam sistem Windows untuk ketepatan waktu hingga detik.
              </p>
            </div>

            {/* Card 2 */}
            <div className="rounded-2xl border border-forest-900/10 bg-white p-6 shadow-soft transition-all hover:border-gold-accent/50 hover:shadow-card">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-forest-100 text-forest-800">
                <Laptop className="h-6 w-6" />
              </div>
              <h3 className="mt-4 text-base font-bold text-forest-950">
                100% Offline Standalone
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                Berjalan tanpa internet. Data jadwal dan audio tersimpan lokal di komputer.
              </p>
            </div>

            {/* Card 3 */}
            <div className="rounded-2xl border border-forest-900/10 bg-white p-6 shadow-soft transition-all hover:border-gold-accent/50 hover:shadow-card">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gold-100 text-gold-800">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <h3 className="mt-4 text-base font-bold text-forest-950">
                Tanpa Biaya Langganan
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                Gratis digunakan oleh sekolah tanpa biaya lisensi atau batas uji coba.
              </p>
            </div>

            {/* Card 4 */}
            <div className="rounded-2xl border border-forest-900/10 bg-white p-6 shadow-soft transition-all hover:border-gold-accent/50 hover:shadow-card">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-forest-100 text-forest-800">
                <Sliders className="h-6 w-6" />
              </div>
              <h3 className="mt-4 text-base font-bold text-forest-950">
                Panel Ringkas Kompak
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                Jendela berukuran 740×380 px agar tidak mengganggu pekerjaan lain di komputer.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 3. FITUR-FITUR UTAMA YANG BENAR-BENAR TERSEDIA                           */}
      {/* ========================================================================= */}
      <section className="border-t border-forest-900/10 bg-ivory-muted/60 py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-forest-800">
              Fitur Utama v{SITE_CONFIG.release.latestVersion}
            </h2>
            <p className="mt-2 text-2xl font-black tracking-tight text-forest-950 sm:text-3xl lg:text-4xl">
              Fitur Lengkap Aplikasi Desktop
            </p>
            <p className="mx-auto mt-3 max-w-2xl text-sm text-slate-600">
              Seluruh fitur di bawah ini tersedia langsung pada aplikasi desktop KRONABEL.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3">
            {/* Feature 1 */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-soft">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-forest-900 text-gold-400">
                  <Calendar className="h-5 w-5" />
                </div>
                <h3 className="text-base font-bold text-forest-950">Jadwal Bel Otomatis</h3>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-slate-600">
                Atur jadwal harian masuk, istirahat, dan pulang untuk hari Senin–Sabtu.
              </p>
            </div>

            {/* Feature 2 */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-soft">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-forest-900 text-gold-400">
                  <Sliders className="h-5 w-5" />
                </div>
                <h3 className="text-base font-bold text-forest-950">Multi-Profil Jadwal</h3>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-slate-600">
                Ganti profil jadwal dalam satu klik untuk hari reguler, Ramadan, atau ujian.
              </p>
            </div>

            {/* Feature 3 */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-soft">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gold-600 text-white">
                  <BellRing className="h-5 w-5" />
                </div>
                <h3 className="text-base font-bold text-forest-950">Sistem Interupsi Audio</h3>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-slate-600">
                Bel manual langsung menghentikan audio yang sedang berjalan agar suara tidak bertumpuk.
              </p>
            </div>

            {/* Feature 4 */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-soft">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-forest-900 text-gold-400">
                  <Volume2 className="h-5 w-5" />
                </div>
                <h3 className="text-base font-bold text-forest-950">Pustaka Lagu Berkode</h3>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-slate-600">
                Mendukung format MP3 dan WAV dengan kode tombol cepat (BEL A–BEL N).
              </p>
            </div>

            {/* Feature 5 */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-soft">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-forest-900 text-gold-400">
                  <History className="h-5 w-5" />
                </div>
                <h3 className="text-base font-bold text-forest-950">Log & Notifikasi Terlewat</h3>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-slate-600">
                Mencatat riwayat pemutaran bel dan memberi tanda jika jadwal otomatis terlewat.
              </p>
            </div>

            {/* Feature 6 */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-soft">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-forest-900 text-gold-400">
                  <Archive className="h-5 w-5" />
                </div>
                <h3 className="text-base font-bold text-forest-950">Backup & Restore Mandiri</h3>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-slate-600">
                Cadangkan dan pulihkan database jadwal secara mandiri untuk pemindahan ke komputer lain.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 4. CARA KERJA APLIKASI (3 LANGKAH)                                        */}
      {/* ========================================================================= */}
      <section className="bg-ivory-50 py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-gold-700">
              Cara Penggunaan
            </h2>
            <p className="mt-2 text-2xl font-black tracking-tight text-forest-950 sm:text-3xl lg:text-4xl">
              Cara Menggunakan KRONABEL
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-8 md:grid-cols-3">
            {/* Step 1 */}
            <div className="relative rounded-2xl border border-forest-900/10 bg-white p-6 text-center shadow-soft">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-forest-900 text-xl font-black text-gold-400 shadow">
                1
              </div>
              <h3 className="mt-5 text-lg font-bold text-forest-950">Pasang di Komputer</h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                Unduh installer resmi (.exe), lalu jalankan instalasi di komputer Windows.
              </p>
            </div>

            {/* Step 2 */}
            <div className="relative rounded-2xl border border-forest-900/10 bg-white p-6 text-center shadow-soft">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-forest-900 text-xl font-black text-gold-400 shadow">
                2
              </div>
              <h3 className="mt-5 text-lg font-bold text-forest-950">Atur Jam & Lagu Bel</h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                Buka menu Setting untuk menyusun jadwal harian dan memilih file audio MP3 atau WAV.
              </p>
            </div>

            {/* Step 3 */}
            <div className="relative rounded-2xl border border-forest-900/10 bg-white p-6 text-center shadow-soft">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-forest-900 text-xl font-black text-gold-400 shadow">
                3
              </div>
              <h3 className="mt-5 text-lg font-bold text-forest-950">Aktifkan Mesin (ON)</h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                Klik tombol ON agar aplikasi menjalankan jadwal bel otomatis tepat waktu.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 5. PERSYARATAN SISTEM                                                     */}
      {/* ========================================================================= */}
      <section className="border-t border-forest-900/10 bg-forest-950 py-14 text-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <span className="rounded-full bg-forest-800 px-3 py-1 text-xs font-bold text-gold-400">
                Spesifikasi
              </span>
              <h2 className="mt-3 text-2xl font-black tracking-tight sm:text-3xl">
                Persyaratan Sistem Komputer
              </h2>
            </div>

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:col-span-8">
              <div className="rounded-xl border border-forest-800 bg-forest-900/60 p-4">
                <div className="text-[11px] font-bold text-gold-400">Sistem Operasi</div>
                <div className="mt-1 text-sm font-black">Windows 10 / 11 64-bit</div>
              </div>

              <div className="rounded-xl border border-forest-800 bg-forest-900/60 p-4">
                <div className="text-[11px] font-bold text-gold-400">Memori (RAM)</div>
                <div className="mt-1 text-sm font-black">Min. 2 GB</div>
                <div className="text-[10px] text-slate-400">Rekomendasi 4 GB</div>
              </div>

              <div className="rounded-xl border border-forest-800 bg-forest-900/60 p-4">
                <div className="text-[11px] font-bold text-gold-400">Penyimpanan</div>
                <div className="mt-1 text-sm font-black">~150 MB</div>
              </div>

              <div className="rounded-xl border border-forest-800 bg-forest-900/60 p-4">
                <div className="text-[11px] font-bold text-gold-400">Perangkat Suara</div>
                <div className="mt-1 text-sm font-black">Audio Out</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 6. PERTANYAAN UMUM (FAQ)                                                  */}
      {/* ========================================================================= */}
      <section className="bg-ivory-50 py-16 sm:py-20">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-gold-700">
              Tanya Jawab
            </h2>
            <p className="mt-2 text-2xl font-black tracking-tight text-forest-950 sm:text-3xl lg:text-4xl">
              Pertanyaan yang Sering Diajukan
            </p>
          </div>

          <FaqSection faqs={faqs} />
        </div>
      </section>
    </div>
  );
}

