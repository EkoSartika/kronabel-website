import type { Metadata } from "next";
import Link from "next/link";
import { History, Tag, CheckCircle2, ShieldCheck, Download, Sparkles, AlertCircle } from "lucide-react";
import { SITE_CONFIG } from "@/config/site";

export const metadata: Metadata = {
  title: `Riwayat Versi & Pembaruan Aplikasi Bel Sekolah - ${SITE_CONFIG.brandName}`,
  description: `Catatan rilis dan riwayat pembaruan resmi ${SITE_CONFIG.brandName} (${SITE_CONFIG.brandSubtitle}) versi v${SITE_CONFIG.release.latestVersion}. Dukungan speaker eksternal jack 3,5 mm terkonfirmasi pengujian fisik, perutean audio dinamis, dan stabilitas bel sekolah otomatis Windows.`,
  alternates: {
    canonical: `${SITE_CONFIG.siteUrl}/riwayat-versi`,
  },
  openGraph: {
    title: `Riwayat Versi & Pembaruan Aplikasi Bel Sekolah - ${SITE_CONFIG.brandName}`,
    description: `Catatan rilis resmi ${SITE_CONFIG.brandName} v${SITE_CONFIG.release.latestVersion}. Stabilitas scheduler dan audio bel sekolah otomatis.`,
    url: `${SITE_CONFIG.siteUrl}/riwayat-versi`,
    images: [
      {
        url: "/images/screenshot_real_compact.png",
        width: 1280,
        height: 720,
        alt: `Catatan Rilis ${SITE_CONFIG.brandName}`,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `Riwayat Versi Bel Sekolah Otomatis - ${SITE_CONFIG.brandName}`,
    description: `Catatan pembaruan dan peningkatan fitur bel sekolah otomatis Windows KRONABEL.`,
    images: ["/images/screenshot_real_compact.png"],
  },
};

export default function ChangelogPage() {
  const versions = [
    {
      version: "1.2.5",
      date: "23 Desember 2026",
      badge: "Rilis Terbaru (Stabil)",
      badgeColor: "bg-emerald-100 text-emerald-900 border-emerald-300",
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
      badgeColor: "bg-slate-100 text-slate-800 border-slate-300",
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
      badgeColor: "bg-slate-100 text-slate-800 border-slate-300",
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
      badgeColor: "bg-slate-100 text-slate-800 border-slate-300",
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
      badgeColor: "bg-amber-100 text-amber-900 border-amber-300",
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
      badgeColor: "bg-slate-100 text-slate-800 border-slate-300",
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
  ];

  return (
    <div className="py-12 sm:py-16">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="text-center max-w-3xl mx-auto mb-14">
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-slate-900 tracking-tight">
            Riwayat Versi {SITE_CONFIG.brandName}
          </h1>
          <p className="mt-4 text-base sm:text-lg text-slate-600 leading-relaxed">
            Catatan pembaruan fitur, perbaikan, dan integritas setiap rilis KRONABEL.
          </p>
        </div>

        {/* Timeline List */}
        <div className="space-y-10">
          {versions.map((ver, idx) => (
            <div
              key={ver.version}
              className={`relative bg-white rounded-3xl p-7 sm:p-9 shadow-sm border ${
                ver.isLatest ? "border-emerald-700 shadow-md ring-1 ring-emerald-700/20" : "border-slate-200"
              }`}
            >
              {/* Header Card */}
              <div className="flex flex-wrap items-center justify-between gap-4 mb-5 pb-5 border-b border-slate-100">
                <div className="flex items-center gap-3">
                  <div className="h-10 min-w-[4.75rem] px-3.5 rounded-2xl bg-emerald-800 text-amber-300 flex items-center justify-center font-bold font-mono text-sm tracking-wide whitespace-nowrap shadow-inner shrink-0">
                    v{ver.version}
                  </div>
                  <div>
                    <h2 className="text-xl sm:text-2xl font-bold text-slate-900">{ver.title}</h2>
                    <p className="text-xs text-slate-500 mt-0.5">Dirilis pada {ver.date}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${ver.badgeColor}`}
                  >
                    {ver.isLatest && <Sparkles className="w-3.5 h-3.5 text-emerald-700" />}
                    {ver.badge}
                  </span>
                  {ver.isLatest && (
                    <Link
                      href="/unduh"
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 transition-colors shadow-sm"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Unduh v{ver.version}
                    </Link>
                  )}
                </div>
              </div>

              {/* Summary */}
              <p className="text-slate-600 text-sm leading-relaxed mb-6 italic bg-slate-50 p-4 rounded-2xl border border-slate-100">
                &ldquo;{ver.summary}&rdquo;
              </p>

              {/* Changes Sections */}
              <div className="space-y-6">
                {ver.changes.map((group, gIdx) => (
                  <div key={gIdx} className="space-y-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      {group.category}
                    </h3>
                    <ul className="space-y-2">
                      {group.items.map((item, iIdx) => (
                        <li key={iIdx} className="flex items-start gap-2.5 text-sm text-slate-700 leading-relaxed">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                          <span className="min-w-0 [overflow-wrap:anywhere]">{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Footer Note */}
        <div className="mt-12 text-center text-xs text-slate-500 max-w-xl mx-auto">
          <p>
            Setiap rilis dilengkapi nilai hash SHA-256 untuk verifikasi keaslian berkas sebelum dijalankan.
          </p>
        </div>
      </div>
    </div>
  );
}

