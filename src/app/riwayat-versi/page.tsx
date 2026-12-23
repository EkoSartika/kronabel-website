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
      title: "Pengerasan Keamanan Data, Responsivitas Multi-DPI & Perbaikan Uninstall",
      summary:
        "Rilis stabilisasi menyeluruh untuk Windows 10 dan Windows 11 (64-bit) yang menyempurnakan keandalan proses uninstall dan upgrade, perlindungan migrasi data pengguna, adaptasi tata letak lintas resolusi serta Windows Display Scaling, keandalan penjadwalan bel, dan konsolidasi distribusi resmi melalui Windows Setup Installer (.exe).",
      changes: [
        {
          category: "Keandalan Installer, Upgrade & Uninstall (Perbaikan PT-08)",
          items: [
            "Penyempurnaan mekanisme uninstall pada Inno Setup agar menutup proses KRONABEL.exe yang berjalan secara aman sebelum membersihkan direktori instalasi sehingga tidak ada berkas sisa yang terkunci.",
            "Mempertahankan AppId instalasi resmi sehingga upgrade dari versi sebelumnya berjalan in-place tanpa membuat entri ganda di Windows Installed Apps.",
            "Konsolidasi distribusi resmi khusus menggunakan Windows Setup Installer (KRONABEL_Setup_v1.2.5.exe); paket Portable ZIP ditiadakan mulai versi v1.2.5 sesuai keputusan rilis resmi.",
          ],
        },
        {
          category: "Integritas Data, Backup & Pengaturan Audio",
          items: [
            "Pengamanan penuh direktori data pengguna (%APPDATA%\\KRONABEL) mencakup database SQLite, profil jadwal, riwayat bel, suara kustom, dan background saat upgrade maupun uninstall.",
            "Pemuatan volume audio tersimpan saat startup, penerapan kebijakan antrean/interupsi pemutaran (interrupt, queue, reject), dan opsi konfirmasi bel manual.",
            "Mempertahankan seluruh dukungan speaker eksternal jack 3,5 mm, pemilihan output otomatis maupun manual, Segarkan Perangkat, dan Tes Suara.",
          ],
        },
        {
          category: "Responsivitas Multi-DPI & Ketepatan Scheduler",
          items: [
            "Penyesuaian DPI Awareness dan layout Qt responsif agar proporsi tampilan tetap rapi pada berbagai resolusi layar serta Display Scaling Windows (100%–175%).",
            "Penyempurnaan jendela toleransi scheduler dan idempotensi jadwal harian agar perubahan jam bel di hari yang sama tetap berbunyi tepat satu kali.",
          ],
        },
        {
          category: "Paket Distribusi Resmi v1.2.5",
          items: [
            "Paket Setup Installer Resmi: KRONABEL_Setup_v1.2.5.exe (45.67 MB / 47.884.739 bytes, SHA-256: 115776e7f45b9fb9dff54117bd5db622e07590cefdd4c15aa806ece8f4c58122).",
            "Distribusi resmi tersedia secara eksklusif melalui installer Windows (.exe) bebas biaya lisensi di GitHub Releases.",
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
      title: "Rebranding Identitas Resmi Kronabel & Penyelarasan Ekosistem Windows",
      summary:
        "Penyelarasan menyeluruh nama aplikasi menjadi Kronabel pada seluruh sistem operasi Windows (Windows Installed Apps, Add or Remove Programs, Start Menu, Desktop Shortcut, dan jendela aplikasi), pengaktifan kedua checkbox installer secara default, pembaruan nama berkas biner KRONABEL.exe, pemeliharaan kompatibilitas upgrade in-place tanpa entri ganda, serta migrasi data pengguna otomatis tanpa kehilangan jadwal maupun audio.",
      changes: [
        {
          category: "Rebranding Identitas Produk Kronabel",
          items: [
            "Penyelarasan nama aplikasi pada daftar Windows Installed Apps dan Add or Remove Programs menjadi 'Kronabel version 1.2.4' dengan keterangan 'Aplikasi Bel Otomatis Sekolah'.",
            "Pembaruan shortcut Windows Start Menu dan Desktop Shortcut menjadi 'Kronabel'.",
            "Konfigurasi Inno Setup Installer: kedua opsi 'Create a desktop shortcut' dan 'Jalankan KRONABEL saat komputer Windows dinyalakan' otomatis tercentang (checked by default).",
            "Penyesuaian tata letak dashboard: tulisan logo merek KRONABEL diposisikan di tengah horizontal panel kiri sejajar vertikal dengan pusat jam digital.",
            "Penyelarasan biner executable mandiri utama menjadi KRONABEL.exe dengan metadata Windows lengkap (ProductName: Kronabel, FileDescription: Kronabel — Aplikasi Bel Otomatis Sekolah).",
          ],
        },
        {
          category: "Kompatibilitas Upgrade & Preservasi Data (Zero Data Loss)",
          items: [
            "Mempertahankan AppId Inno Setup asli sehingga proses upgrade dari v1.2.3 atau versi lebih lama berjalan mulus menggantikan entri lama tanpa duplikasi instalasi.",
            "Migrasi otomatis data persisten: database SQLite (jadwal, profil, riwayat, dan kata sandi), folder suara kustom, dan cadangan dari direktori lama secara transparan disalin ke direktori pengguna KRONABEL baru.",
            "Penyelarasan registri autostart Windows (HKCU Run) ke entri KRONABEL dengan pembersihan otomatis registri startup lama.",
          ],
        },
        {
          category: "Pemeliharaan Fitur Audio Eksternal & Stabilitas",
          items: [
            "Mempertahankan 100% kapabilitas perutean audio jack 3,5 mm speaker eksternal teruji fisik dari v1.2.3.",
            "Pilihan perangkat output audio otomatis dan manual, pemindai dinamis QMediaDevices, Segarkan Perangkat, dan Tes Suara tetap aktif optimal.",
            "143 pengujian otomatis terverifikasi 100% PASS pada lingkungan Windows 10 & 11 64-bit.",
          ],
        },
        {
          category: "Paket Distribusi Resmi v1.2.4",
          items: [
            "Paket Setup Installer: KRONABEL_Setup_v1.2.4.exe (45.64 MB, SHA-256: d0357d41e21ba1d8b862bce1e539962d051274ecde6b5535fd5e436021f163ab).",
            "Paket Portable ZIP: KRONABEL_Portable_v1.2.4.zip (79.80 MB, SHA-256: 82a82b4c6dbd282d382319e973de5c9bd0461a6d8ab7c4aba1eaea7fba6b7761).",
            "Distribusi resmi mandiri bebas biaya lisensi untuk sekolah-sekolah di seluruh Indonesia.",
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
      title: "Pembaruan Perutean Audio Output & Dukungan Speaker Eksternal",
      summary:
        "Pembaruan kritis pada subsistem audio yang mengatasi perutean perangkat output saat kabel speaker eksternal (jack 3,5 mm) dipasang, menambahkan deteksi dinamis QMediaDevices, serta menyediakan panel pengaturan perangkat audio dan tombol tes suara fisik.",
      changes: [
        {
          category: "Perutean Audio Dinamis & Jack Detection",
          items: [
            "Perbaikan pengalihan output audio Windows: mengatasi masalah audio bel yang sebelumnya tidak teralihkan saat jack dipasang.",
            "Deteksi perubahan perangkat audio saat aplikasi berjalan melalui integrasi sinyal audioOutputsChanged (QMediaDevices) tanpa perlu menutup aplikasi.",
            "Dukungan pemilihan speaker eksternal melalui jack 3,5 mm dengan pengalihan otomatis maupun manual.",
            "Sinkronisasi otomatis QAudioOutput sebelum setiap pemutaran bel, menjamin suara mengalir tepat ke speaker eksternal aktif.",
            "Fallback cerdas ke output default Windows apabila perangkat audio manual yang dipilih terputus dari komputer.",
          ],
        },
        {
          category: "Antarmuka Pengaturan Audio Baru",
          items: [
            "Pengaturan output audio otomatis (mengikuti default Windows) dan manual.",
            "Dropdown pilihan perangkat output audio yang terdeteksi pada sistem Windows.",
            "Tombol 'Segarkan Perangkat' untuk memindai ulang perangkat audio fisik secara instan.",
            "Tombol 'Tes Suara' yang benar-benar memutar suara bel ke perangkat output yang sedang dipilih.",
          ],
        },
        {
          category: "Stabilitas & Pengujian Fisik (Terkonfirmasi Nyata)",
          items: [
            "Pengujian fisik speaker eksternal berhasil: dikonfirmasi secara langsung menggunakan kabel jack audio 3,5 mm bahwa suara bel berbunyi jernih dan lantang ke pengeras suara luar.",
            "Penyempurnaan stabilitas pemutaran audio: mempertahankan arsitektur Single Active Audio Controller v1.2.1 dan pencegahan bentrokan audio ganda.",
            "143 pengujian otomatis terverifikasi 100% PASS pada lingkungan Windows 10 & 11 64-bit.",
          ],
        },
        {
          category: "Integritas & Distribusi Rilis",
          items: [
            "Paket Setup Installer v1.2.3 (45.63 MB, SHA-256: 5e66fa7ed82894a7a0bcb6f0ca5d0531d2bb9d5fddd337fdbc01cd1f4bf86603).",
            "Paket Portable ZIP v1.2.3 (79.81 MB, SHA-256: bb6b0d925fc860f25e5407619d029a854a2e2671f726b7d0747f4c50dd76c0ba).",
            "Distribusi resmi mandiri bebas biaya langganan untuk sekolah-sekolah di Indonesia.",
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
      title: "Penyempurnaan Operasional & Notifikasi Jadwal Terlewat",
      summary:
        "Rilis pemeliharaan dan stabilitas yang memperkuat mekanisme notifikasi jadwal otomatis yang terlewat (missed), sinkronisasi status pemutaran audio, serta pembersihan tata letak visual antarmuka.",
      changes: [
        {
          category: "Penyempurnaan Audio & Scheduler",
          items: [
            "Pencatatan status 'missed' yang konsisten saat jadwal otomatis tiba bersamaan dengan bel manual yang sedang dibunyikan operator.",
            "Sinkronisasi status pemutar audio terpusat (single active audio controller) guna memastikan tidak ada audio hantu yang tertinggal di memori.",
            "Proteksi timer scheduler agar tetap aktif dan menghitung mundur tepat waktu setelah interupsi manual, pemencetan tombol Stop, maupun saat selesai pemutaran audio.",
          ],
        },
        {
          category: "Pembaruan Antarmuka & Visual",
          items: [
            "Penghapusan aset gambar latar transparan di sebelah kiri judul aplikasi yang menimpa jam digital pada resolusi tertentu.",
            "Penataan ulang proporsi judul header utama agar selaras dengan kotak jam digital dan tabel jadwal.",
            "Peningkatan kontras teks pada tombol bel manual (BEL A – BEL N dan TES 1 – TES 5).",
          ],
        },
        {
          category: "Integritas & Distribusi",
          items: [
            "Paket Setup Installer v1.2.2 (45.63 MB, SHA-256 terverifikasi).",
            "Paket Portable ZIP v1.2.2 (79.80 MB, SHA-256 terverifikasi).",
            "Verifikasi kompatibilitas penuh pada Windows 10 dan Windows 11 edisi 64-bit.",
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
      title: "Sistem Interupsi dan Prioritas Audio Bel Terpusat",
      summary:
        "Implementasi arsitektur Single Active Audio Controller yang memungkinkan tombol bel manual saling menginterupsi audio sebelumnya secara instan dan tanpa jeda.",
      changes: [
        {
          category: "Fitur Baru",
          items: [
            "Sistem interupsi audio cerdas: memencet tombol bel manual lain seketika menghentikan audio yang sedang diputar dan langsung membunyikan audio yang baru dipilih.",
            "Aturan prioritas: maksimal satu audio bel aktif pada satu waktu, menghilangkan gangguan suara bertumpuk (overlapping audio).",
            "Integrasi tombol Stop darurat yang menghentikan audio tanpa mengganggu siklus penjadwal otomatis di latar belakang.",
            "Scheduler OFF tetap mengizinkan operator menekan tombol bel manual secara bebas.",
          ],
        },
        {
          category: "Stabilitas",
          items: [
            "Pencegahan kondisi race condition saat dua tombol ditekan secara cepat berturut-turut.",
            "Penguncian status UI yang responsif saat media player sedang menginisialisasi berkas audio.",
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
      title: "Penyelarasan Modern Windows 10 / Windows 11 (64-bit)",
      summary:
        "Penyegaran arsitektur inti aplikasi untuk berfokus penuh pada Windows 10 dan Windows 11 64-bit menggunakan Python 3.11 dan PySide6 modern.",
      changes: [
        {
          category: "Pembaruan Arsitektur",
          items: [
            "Peralihan menyeluruh ke stack modern Python 3.11.9 dan PySide6 (Qt 6.12 native).",
            "Pembersihan modul compatibility legacy yang berpotensi menimbulkan inkonsistensi loader DLL.",
            "Peningkatan efisiensi memori RAM standby menjadi ~60 MB.",
          ],
        },
        {
          category: "Sistem Distribusi",
          items: [
            "Pembangunan skrip otomatisasi build_release.py untuk menghasilkan Setup Inno Installer dan Portable ZIP secara serentak.",
            "Pencatatan checksum hash SHA-256 otomatis pada setiap proses rilis untuk menjamin transparansi integritas berkas.",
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
            Transparansi setiap pembaruan kode, fitur baru, dan perbaikan kestabilan aplikasi Bel Sekolah Otomatis.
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
                          <span>{item}</span>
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
            Seluruh berkas biner dan hash SHA-256 diverifikasi menggunakan skrip build release otomatis internal. Memastikan keamanan integritas 100% bebas dari berkas asing.
          </p>
        </div>
      </div>
    </div>
  );
}

