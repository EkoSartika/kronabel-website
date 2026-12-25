import type { Metadata } from "next";
import Link from "next/link";
import { Download, Laptop, HelpCircle } from "lucide-react";
import { SITE_CONFIG } from "@/config/site";

export const metadata: Metadata = {
  title: `Download Aplikasi Bel Sekolah Otomatis Windows - ${SITE_CONFIG.appName}`,
  description: `Download aplikasi bel sekolah otomatis gratis ${SITE_CONFIG.appName} v${SITE_CONFIG.release.latestVersion} untuk Windows 10 & 11 (64-bit). Tersedia paket resmi Windows Setup Installer (.exe) siap pakai 100% offline tanpa biaya langganan.`,
  alternates: {
    canonical: `${SITE_CONFIG.siteUrl}/unduh`,
  },
  openGraph: {
    title: `Download Aplikasi Bel Sekolah Otomatis Windows - ${SITE_CONFIG.appName}`,
    description: `Download ${SITE_CONFIG.appName} v${SITE_CONFIG.release.latestVersion} gratis untuk Windows 10 & 11 (64-bit). Paket resmi Windows Setup Installer (.exe) offline.`,
    url: `${SITE_CONFIG.siteUrl}/unduh`,
    images: [
      {
        url: "/images/screenshot_real_compact.png",
        width: 1280,
        height: 720,
        alt: `Download ${SITE_CONFIG.appName} Aplikasi Bel Sekolah Otomatis`,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `Download Aplikasi Bel Sekolah Otomatis - ${SITE_CONFIG.appName}`,
    description: `Download software bel sekolah gratis untuk Windows 10 & 11 (64-bit). 100% offline dan tanpa lisensi berbayar.`,
    images: ["/images/screenshot_real_compact.png"],
  },
};

export default function DownloadPage() {
  const { release } = SITE_CONFIG;

  return (
    <div className="py-10 sm:py-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="text-center max-w-3xl mx-auto mb-8 sm:mb-12">
          <h1 className="text-2xl sm:text-4xl lg:text-5xl font-extrabold text-slate-900 tracking-tight">
            Unduh {SITE_CONFIG.appName} <span className="text-emerald-800">v{release.latestVersion}</span>
          </h1>
          <p className="mt-4 text-base sm:text-lg text-slate-600 leading-relaxed">
            Gratis, bebas iklan, dan berjalan 100% offline di komputer sekolah.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-xs sm:text-sm text-slate-500 font-medium">
            <span>Rilis: {release.releaseDate}</span>
            <span>•</span>
            <span>{release.architecture}</span>
          </div>
        </div>

        {/* Kartu Installer Resmi */}
        <div className="max-w-3xl mx-auto mb-10 sm:mb-14">
          <div className="relative bg-white rounded-3xl p-5 pt-7 sm:p-9 shadow-xl border-2 border-emerald-800/80 flex flex-col justify-between">
            <div className="absolute -top-3.5 left-4 sm:left-8 max-w-[calc(100%-2rem)] truncate bg-emerald-800 text-amber-300 px-3.5 sm:px-4 py-1 rounded-full text-[11px] sm:text-xs font-bold tracking-wide shadow-md">
              Installer
            </div>

            <div className="flex flex-wrap items-start justify-between gap-2 mb-6 mt-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <Laptop className="w-6 h-6 text-emerald-800 shrink-0" />
                  <h2 className="text-xl sm:text-2xl font-bold text-slate-900">Windows Setup Installer</h2>
                </div>
                <div className="mt-2 break-words">
                  <code className="inline-block max-w-full font-mono text-[11px] sm:text-xs bg-slate-100 px-2 py-1 rounded text-slate-700 break-words align-middle">
                    {release.installer.filename}
                  </code>
                </div>
              </div>
              <span className="shrink-0 text-xs font-mono font-semibold px-2.5 py-1 bg-slate-100 text-slate-700 rounded-lg">
                {release.installer.size}
              </span>
            </div>

            <div>
              {release.installer.downloadUrl ? (
                <a
                  href={release.installer.downloadUrl}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 sm:px-6 py-3.5 sm:py-4 min-h-[48px] rounded-xl text-sm sm:text-base font-semibold text-white text-center bg-emerald-800 hover:bg-emerald-900 shadow-lg shadow-emerald-900/20 transition-all hover:scale-[1.01]"
                >
                  <Download className="w-5 h-5 shrink-0" />
                  <span>Unduh Setup Installer ({release.installer.size})</span>
                </a>
              ) : (
                <div className="space-y-2">
                  <button
                    disabled
                    className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl text-sm font-semibold text-slate-500 bg-slate-100 border border-slate-300 cursor-not-allowed"
                  >
                    <Download className="w-4 h-4 text-slate-400" />
                    Unduhan Online Belum Tersedia
                  </button>
                  <p className="text-xs text-center text-slate-500 leading-relaxed">
                    Tautan cloud publik belum dikonfigurasi. Untuk pengujian lokal, gunakan berkas biner yang telah dibuild: <br />
                    <code className="text-[11px] bg-slate-100 px-1 py-0.5 rounded text-slate-800 font-mono">
                      release\{release.installer.filename}
                    </code>
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Panduan Penggunaan */}
        <div className="max-w-5xl mx-auto bg-emerald-950 rounded-3xl p-6 sm:p-10 text-white flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="max-w-2xl text-center md:text-left">
            <h3 className="text-xl sm:text-2xl font-bold tracking-tight">Butuh Panduan Penggunaan?</h3>
            <p className="text-emerald-200/90 text-sm mt-2 leading-relaxed">
              Pelajari cara mengatur jadwal bel, menambahkan audio, dan mencadangkan database.
            </p>
          </div>
          <Link
            href="/panduan"
            className="w-full md:w-auto shrink-0 inline-flex items-center justify-center gap-2 px-6 py-3.5 min-h-[44px] rounded-xl font-semibold text-slate-900 bg-amber-400 hover:bg-amber-300 transition-colors shadow-lg shadow-amber-400/20"
          >
            <HelpCircle className="w-5 h-5 text-slate-900 shrink-0" />
            <span>Buka Panduan Penggunaan</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

