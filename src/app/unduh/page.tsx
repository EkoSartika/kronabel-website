import type { Metadata } from "next";
import Link from "next/link";
import { Download, CheckCircle2, Laptop, HelpCircle, ExternalLink, ShieldCheck } from "lucide-react";
import { SITE_CONFIG } from "@/config/site";
import { CopyHashButton, PowerShellVerifyBox } from "@/components/DownloadHelper";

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
        <div className="text-center max-w-3xl mx-auto mb-10 sm:mb-14">
          <h1 className="text-2xl sm:text-4xl lg:text-5xl font-extrabold text-slate-900 tracking-tight">
            Unduh {SITE_CONFIG.appName} <span className="text-emerald-800">v{release.latestVersion}</span>
          </h1>
          <p className="mt-4 text-base sm:text-lg text-slate-600 leading-relaxed">
            Gratis tanpa batasan durasi, tanpa iklan terselubung, dan berjalan langsung secara lokal (offline) di komputer Windows sekolah Anda.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-xs sm:text-sm text-slate-500 font-medium">
            <span>Rilis: {release.releaseDate}</span>
            <span>•</span>
            <span>{release.architecture}</span>
            <span>•</span>
            <span>{release.framework}</span>
          </div>
        </div>

        {/* Tautan Menuju GitHub Release Resmi */}
        <div className="mb-10 max-w-4xl mx-auto rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
          <div className="flex items-center gap-3">
            <span className="flex h-3 w-3 rounded-full bg-emerald-600 animate-pulse shrink-0" />
            <div>
              <p className="text-sm font-bold text-slate-900">
                Distribusi Resmi via GitHub Releases
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                KRONABEL v{release.latestVersion} ({SITE_CONFIG.targetOS}) dengan verifikasi hash SHA-256 mandiri.
              </p>
            </div>
          </div>
          <a
            href={release.githubReleaseUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full sm:w-auto shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl text-xs sm:text-sm font-bold text-emerald-900 bg-white border border-emerald-300 hover:bg-emerald-100/60 transition-colors shadow-sm"
          >
            <span>Buka Halaman GitHub Release</span>
            <ExternalLink className="w-4 h-4 text-emerald-700" />
          </a>
        </div>

        {/* Paket Unduhan Resmi Tunggal: Windows Setup Installer (.exe) */}
        <div className="max-w-3xl mx-auto mb-14 sm:mb-16 space-y-6">
          <div className="relative bg-white rounded-3xl p-5 pt-7 sm:p-9 shadow-xl border-2 border-emerald-800/80 flex flex-col justify-between">
            <div className="absolute -top-3.5 left-4 sm:left-8 max-w-[calc(100%-2rem)] truncate bg-emerald-800 text-amber-300 px-3.5 sm:px-4 py-1 rounded-full text-[11px] sm:text-xs font-bold tracking-wide shadow-md">
              Paket Resmi Sekolah • Setup Installer
            </div>

            <div>
              <div className="flex flex-wrap items-start justify-between gap-2 mb-4 mt-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <Laptop className="w-6 h-6 text-emerald-800 shrink-0" />
                    <h2 className="text-xl sm:text-2xl font-bold text-slate-900">Windows Setup Installer</h2>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-500 mt-1 break-words">
                    Paket instalasi resmi tunggal berformat{" "}
                    <code className="inline-block max-w-full font-mono text-[11px] sm:text-xs bg-slate-100 px-1.5 py-0.5 rounded break-words align-middle">
                      {release.installer.filename}
                    </code>
                  </p>
                </div>
                <span className="shrink-0 text-xs font-mono font-semibold px-2.5 py-1 bg-slate-100 text-slate-700 rounded-lg">
                  {release.installer.size}
                </span>
              </div>

              <p className="text-slate-600 text-sm leading-relaxed mb-6">
                Paket instalasi resmi untuk komputer piket atau kantor sekolah. Dilengkapi wizard instalasi Inno Setup, pintasan Desktop &amp; Start Menu, dukungan upgrade aman tanpa kehilangan jadwal maupun audio, serta proses uninstall yang bersih.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6 text-sm text-slate-700">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Ikon desktop dan menu Start otomatis</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Opsi Autostart saat Windows menyala</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Data jadwal, audio &amp; riwayat tetap aman saat upgrade</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Mendukung speaker eksternal jack 3,5 mm</span>
                </div>
              </div>
            </div>

            <div>
              {release.installer.downloadUrl ? (
                <>
                  <a
                    href={release.installer.downloadUrl}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 sm:px-6 py-3.5 sm:py-4 min-h-[48px] rounded-xl text-sm sm:text-base font-semibold text-white text-center bg-emerald-800 hover:bg-emerald-900 shadow-lg shadow-emerald-900/20 transition-all hover:scale-[1.01]"
                  >
                    <Download className="w-5 h-5 shrink-0" />
                    <span>Unduh Setup Installer ({release.installer.size})</span>
                  </a>
                  <p className="mt-2.5 text-center text-xs text-slate-500 font-medium">
                    Distribusi Resmi &bull; Versi v{release.latestVersion} ({release.releaseDate}) &bull; Windows 10 &amp; 11 (64-bit)
                  </p>
                  <div className="mt-4 pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div className="text-slate-500 font-mono text-[11px] truncate" title={release.installer.sha256}>
                      <span className="font-semibold text-slate-700">SHA-256: </span>
                      <span className="text-slate-600">{release.installer.sha256.substring(0, 12)}...{release.installer.sha256.substring(release.installer.sha256.length - 8)}</span>
                    </div>
                    <CopyHashButton hash={release.installer.sha256} label="Salin Hash" />
                  </div>
                </>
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

          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-600">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <p>
                Mulai versi <strong>v1.2.5</strong>, distribusi resmi KRONABEL hanya tersedia dalam format <strong>Windows Setup Installer (.exe)</strong> untuk menjamin konsistensi upgrade, autostart, dan keamanan data sekolah.
              </p>
            </div>
            {release.githubReleaseUrl && (
              <a
                href={release.githubReleaseUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 inline-flex items-center gap-1.5 font-semibold text-emerald-800 hover:text-emerald-950 underline underline-offset-2"
              >
                <span>Halaman Rilis GitHub</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>

        {/* Persyaratan Sistem Lengkap */}
        <div className="bg-white rounded-3xl p-5 sm:p-8 lg:p-10 shadow-sm border border-slate-200 mb-12 sm:mb-16">
          <div className="max-w-2xl mb-8">
            <h3 className="text-xl sm:text-2xl font-bold text-slate-900">Spesifikasi Komputer yang Dibutuhkan</h3>
            <p className="text-sm text-slate-500 mt-1">
              Dirancang sangat ringan agar dapat berjalan lancar di komputer sekolah dengan spesifikasi standar sekalipun.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block mb-1">Sistem Operasi</span>
              <p className="text-base font-bold text-slate-900">Windows 10 / 11</p>
              <p className="text-xs text-slate-600 mt-1">Edisi 64-bit (x64 Architecture). Pembaruan resmi Microsoft.</p>
            </div>

            <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block mb-1">Memori RAM</span>
              <p className="text-base font-bold text-slate-900">2 GB (Min) / 4 GB+</p>
              <p className="text-xs text-slate-600 mt-1">Penggunaan RAM aplikasi hanya berkisar ~60 MB saat standby.</p>
            </div>

            <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block mb-1">Penyimpanan Hard Disk</span>
              <p className="text-base font-bold text-slate-900">150 MB Ruang Bebas</p>
              <p className="text-xs text-slate-600 mt-1">Termasuk seluruh pustaka audio default bel dan database SQLite.</p>
            </div>

            <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block mb-1">Keluaran Suara</span>
              <p className="text-base font-bold text-slate-900">Internal & Eksternal 3,5 mm</p>
              <p className="text-xs text-slate-600 mt-1">Dukungan speaker eksternal via jack 3,5 mm terkonfirmasi uji fisik. Terhubung ke amplifier sekolah.</p>
            </div>
          </div>
        </div>

        {/* Butuh bantuan lebih lanjut? */}
        <div className="bg-emerald-950 rounded-3xl p-6 sm:p-10 text-white flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="max-w-2xl text-center md:text-left">
            <h3 className="text-xl sm:text-2xl font-bold tracking-tight">Butuh panduan langkah demi langkah?</h3>
            <p className="text-emerald-200/90 text-sm mt-2 leading-relaxed">
              Pelajari cara mengatur jam pelajaran, menambahkan jadwal kustom, memasukkan audio bel baru, serta mengelola backup database di halaman panduan lengkap kami.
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

