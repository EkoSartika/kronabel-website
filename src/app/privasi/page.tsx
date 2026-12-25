import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck, HardDrive, Globe, Download, Heart, Lock, CheckCircle2 } from "lucide-react";
import { SITE_CONFIG } from "@/config/site";

export const metadata: Metadata = {
  title: `Kebijakan Privasi — ${SITE_CONFIG.brandName} Bel Sekolah Offline`,
  description: `Kebijakan privasi resmi ${SITE_CONFIG.brandName}. Jaminan 100% offline, bebas telemetri, tanpa pelacakan data, dan keamanan database jadwal sekolah lokal.`,
  alternates: {
    canonical: `${SITE_CONFIG.siteUrl}/privasi`,
  },
  openGraph: {
    title: `Kebijakan Privasi — ${SITE_CONFIG.brandName} Bel Sekolah Offline`,
    description: `Kebijakan privasi resmi ${SITE_CONFIG.brandName}. Jaminan 100% offline tanpa telemetri untuk seluruh sekolah.`,
    url: `${SITE_CONFIG.siteUrl}/privasi`,
    images: [
      {
        url: "/images/screenshot_real_compact.png",
        width: 1280,
        height: 720,
        alt: `Kebijakan Privasi ${SITE_CONFIG.brandName}`,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `Kebijakan Privasi — ${SITE_CONFIG.brandName}`,
    description: `Prinsip privasi 100% offline-first aplikasi bel sekolah otomatis Windows KRONABEL.`,
    images: ["/images/screenshot_real_compact.png"],
  },
};

export default function PrivacyPage() {
  return (
    <div className="py-12 sm:py-16">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="text-center max-w-2xl mx-auto mb-12">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-100 text-emerald-900 text-xs font-semibold uppercase tracking-wider mb-4 border border-emerald-200">
            <Lock className="w-4 h-4 text-emerald-700" />
            Transparansi Privasi
          </div>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-slate-900 tracking-tight">
            Kebijakan Privasi
          </h1>
          <p className="mt-4 text-base sm:text-lg text-slate-600 leading-relaxed">
            Penjelasan pengelolaan data pada aplikasi desktop dan website resmi KRONABEL.
          </p>
          <p className="mt-2 text-xs text-slate-400">Pembaruan Terakhir: 25 Desember 2026</p>
        </div>

        {/* Overview Box */}
        <div className="bg-emerald-50/70 rounded-3xl p-6 sm:p-8 border border-emerald-200/80 mb-10">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-bold text-emerald-950">Prinsip Offline-First KRONABEL</h2>
              <p className="text-xs sm:text-sm text-emerald-900/90 mt-1 leading-relaxed">
                Aplikasi desktop KRONABEL berjalan <strong>100% offline</strong>. Jadwal, profil, dan audio sekolah tidak dikirim maupun dijual ke pihak ketiga.
              </p>
            </div>
          </div>
        </div>

        {/* Detailed Sections */}
        <div className="space-y-8 text-sm text-slate-700 leading-relaxed">
          {/* Bagian 1: Data Aplikasi Desktop */}
          <section className="bg-white rounded-3xl p-7 sm:p-9 shadow-sm border border-slate-200 space-y-4">
            <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
              <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold">
                <HardDrive className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-slate-900">1. Data Aplikasi Desktop (Lokal)</h3>
            </div>
            <ul className="list-disc list-inside space-y-2 text-slate-600 pl-1 text-xs sm:text-sm">
              <li>
                <strong>Database Jadwal &amp; Profil:</strong> Konfigurasi jadwal, profil, dan riwayat bel disimpan lokal pada SQLite (<code className="bg-slate-100 px-1 py-0.5 rounded font-mono text-xs">bel_sekolah.db</code>).
              </li>
              <li>
                <strong>Berkas Audio Bel:</strong> Berkas suara MP3/WAV tersimpan di folder lokal komputer pengguna.
              </li>
              <li>
                <strong>Tanpa Telemetri:</strong> Aplikasi desktop tidak mengumpulkan analitik atau pelacakan penggunaan.
              </li>
              <li>
                <strong>Tanpa Koneksi Internet:</strong> Seluruh penjadwalan dan pemutaran bel berjalan tanpa internet.
              </li>
            </ul>
          </section>

          {/* Bagian 2: Data Pengunjung Website */}
          <section className="bg-white rounded-3xl p-7 sm:p-9 shadow-sm border border-slate-200 space-y-4">
            <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
              <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-800 flex items-center justify-center font-bold">
                <Globe className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-slate-900">2. Data Pengunjung Website</h3>
            </div>
            <ul className="list-disc list-inside space-y-2 text-slate-600 pl-1 text-xs sm:text-sm">
              <li>
                <strong>Infrastruktur Website:</strong> Server dan jaringan Cloudflare mencatat log teknis standar (alamat IP, jenis peramban, waktu akses, dan URL) untuk keamanan serta keandalan layanan.
              </li>
              <li>
                <strong>Formulir Saran &amp; Masukan:</strong> Nama, email (opsional), isi masukan, dan hash alamat IP dicatat hanya untuk menindaklanjuti masukan serta pencegahan spam.
              </li>
              <li>
                <strong>Layanan Pihak Ketiga:</strong> Website memuat skrip Google AdSense dan tautan ke GitHub serta Saweria sesuai kebijakan privasi masing-masing layanan.
              </li>
            </ul>
          </section>

          {/* Bagian 3: Unduhan & Distribusi Berkas */}
          <section className="bg-white rounded-3xl p-7 sm:p-9 shadow-sm border border-slate-200 space-y-4">
            <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
              <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-800 flex items-center justify-center font-bold">
                <Download className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-slate-900">3. Unduhan Berkas (GitHub Releases)</h3>
            </div>
            <p>
              Installer resmi (<code className="bg-slate-100 px-1 py-0.5 rounded font-mono text-xs">.exe</code>) didistribusikan melalui <strong>GitHub Releases</strong> dan dilengkapi checksum SHA-256 agar pengguna dapat memverifikasi keaslian berkas sebelum dijalankan.
            </p>
          </section>

          {/* Bagian 4: Donasi Sukarela */}
          <section className="bg-white rounded-3xl p-7 sm:p-9 shadow-sm border border-slate-200 space-y-4">
            <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
              <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center font-bold">
                <Heart className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-slate-900">4. Donasi Sukarela (Saweria)</h3>
            </div>
            <ul className="list-disc list-inside space-y-2 text-slate-600 pl-1 text-xs sm:text-sm">
              <li>
                Pembayaran sukarela diproses sepenuhnya oleh platform <strong>Saweria</strong> beserta mitra pembayarannya.
              </li>
              <li>
                Pengembang KRONABEL tidak menerima, menyimpan, atau mengakses nomor rekening, kartu, maupun data pembayaran donatur.
              </li>
            </ul>
          </section>

          {/* Bagian 5: Pertanyaan & Kontak */}
          <section className="bg-slate-50 rounded-3xl p-7 sm:p-9 border border-slate-200 space-y-2">
            <h3 className="text-base font-bold text-slate-900">Pertanyaan Privasi</h3>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Pertanyaan seputar privasi atau penggunaan aplikasi dapat diajukan melalui halaman <Link href="/masukan" className="text-emerald-800 font-semibold underline">Saran &amp; Masukan</Link> atau dipelajari di <Link href="/panduan" className="text-emerald-800 font-semibold underline">Panduan Penggunaan</Link>.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}

