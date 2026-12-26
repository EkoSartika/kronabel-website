import type { Metadata } from "next";
import Link from "next/link";
import { Heart, Coffee, CheckCircle2, ArrowUpRight, Info } from "lucide-react";
import { SITE_CONFIG } from "@/config/site";
import { buildPublicOpenGraph, getGlobalBrandIdentity } from "@/lib/cms/global-config";
import { getPublicPageContent } from "@/lib/cms/public-content";
import {
  DEFAULT_SUPPORT_CONTENT,
  sanitizeSupportContent,
} from "@/lib/cms/structured-content";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const brand = await getGlobalBrandIdentity();
  const brandName = brand.brandName || SITE_CONFIG.brandName;
  return {
    title: `Dukungan Pengembang Aplikasi Bel Sekolah - ${brandName}`,
    description: `Dukung pengembangan mandiri ${brandName} secara sukarela via Saweria. Aplikasi bel sekolah otomatis ini tetap 100% gratis tanpa biaya lisensi maupun langganan.`,
    alternates: {
      canonical: `${SITE_CONFIG.siteUrl}/dukungan`,
    },
    openGraph: buildPublicOpenGraph({
      brandName,
      title: `Dukungan Pengembang Aplikasi Bel Sekolah - ${brandName}`,
      description: `Dukung pengembangan mandiri ${brandName}. Software bel sekolah otomatis 100% gratis untuk pendidikan.`,
      url: `${SITE_CONFIG.siteUrl}/dukungan`,
      imageAlt: `Dukungan Pengembang ${brandName}`,
    }),
    twitter: {
      card: "summary_large_image",
      title: `Dukungan Pengembang Bel Sekolah - ${brandName}`,
      description: `Dukungan sukarela untuk keberlanjutan pengembangan aplikasi bel sekolah otomatis gratis KRONABEL.`,
      images: ["/images/screenshot_real_compact.png"],
    },
  };
}

export default async function DonationPage() {
  const rawSupport = await getPublicPageContent("support.intro", DEFAULT_SUPPORT_CONTENT);
  const support = sanitizeSupportContent(rawSupport);
  const isSupportActive = support.supportStatus !== "inactive";

  return (
    <div className="py-10 sm:py-16">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="text-center max-w-2xl mx-auto mb-8 sm:mb-12">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-100 text-amber-950 text-xs font-semibold uppercase tracking-wider mb-4 border border-amber-200">
            <Heart className="w-4 h-4 text-amber-600 fill-amber-600" />
            {support.badge || "Dukungan Pengembang"}
          </div>
          <h1 className="text-2xl sm:text-4xl lg:text-5xl font-extrabold text-slate-900 tracking-tight">
            {support.title}
          </h1>
          {support.subtitle && (
            <p className="mt-4 text-base sm:text-lg text-slate-600 leading-relaxed">
              {support.subtitle}
            </p>
          )}
        </div>

        {/* Main Donation Card */}
        <div className="bg-white rounded-3xl p-5 sm:p-10 lg:p-12 shadow-xl border border-slate-200 mb-10 sm:mb-12 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-amber-400/10 rounded-full blur-3xl pointer-events-none -mr-16 -mt-16"></div>

          <div className="max-w-2xl mx-auto text-center space-y-6">
            <div className="w-16 h-16 rounded-3xl bg-amber-100 border border-amber-200 flex items-center justify-center mx-auto text-amber-700 shadow-sm">
              <Coffee className="w-8 h-8" />
            </div>

            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900">
              {support.cardTitle}
            </h2>

            {support.cardDescription && (
              <p className="text-slate-600 text-sm sm:text-base leading-relaxed">
                {support.cardDescription}
              </p>
            )}

            {/* Saweria Action Button atau Status Nonaktif */}
            <div className="pt-2 max-w-md mx-auto space-y-3">
              {isSupportActive ? (
                <>
                  <a
                    href={support.saweriaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-3 w-full sm:w-auto px-8 py-4 rounded-2xl text-base font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 shadow-lg shadow-amber-400/25 transition-all hover:scale-[1.02]"
                  >
                    <Heart className="w-5 h-5 fill-slate-950 text-slate-950" />
                    <span>{support.buttonText}</span>
                    <ArrowUpRight className="w-5 h-5 text-slate-950" />
                  </a>
                  {support.disclaimer && (
                    <p className="text-xs text-slate-600 font-medium leading-relaxed">
                      {support.disclaimer}
                    </p>
                  )}
                  <p className="text-[11px] text-slate-400">
                    Mendukung QRIS, e-wallet, dan transfer bank via Saweria.
                  </p>
                </>
              ) : (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs sm:text-sm text-slate-600 flex items-start gap-2.5 text-left">
                  <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                  <span>
                    Saluran dukungan sukarela sedang dinonaktifkan sementara oleh pengelola. Aplikasi KRONABEL tetap 100% gratis untuk digunakan di sekolah Anda.
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="mt-10 pt-8 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-6 text-center">
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
              <span className="text-emerald-700 font-bold block text-sm mb-1">100% Sukarela</span>
              <p className="text-xs text-slate-500">Tidak ada kewajiban atau nominal tertentu untuk berdonasi.</p>
            </div>
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
              <span className="text-emerald-700 font-bold block text-sm mb-1">Fitur Tetap Lengkap</span>
              <p className="text-xs text-slate-500">Semua sekolah memperoleh seluruh fitur tanpa pembatasan.</p>
            </div>
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
              <span className="text-emerald-700 font-bold block text-sm mb-1">Tanpa Iklan di Aplikasi</span>
              <p className="text-xs text-slate-500">Aplikasi desktop Windows bebas dari iklan atau pop-up berbayar.</p>
            </div>
          </div>
        </div>

        {/* Transparansi: Untuk Apa Dana Sukarela? */}
        <div className="bg-emerald-950 text-white rounded-3xl p-6 sm:p-10 mb-10 sm:mb-12 shadow-sm">
          <h3 className="text-xl sm:text-2xl font-bold mb-4 tracking-tight">
            Penggunaan Dukungan
          </h3>
          <p className="text-sm text-emerald-200/90 leading-relaxed mb-6">
            Dukungan digunakan untuk biaya operasional dan pengembangan aplikasi:
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs sm:text-sm">
            <div className="flex items-start gap-3 bg-emerald-900/50 p-4 rounded-2xl border border-emerald-800">
              <CheckCircle2 className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-white block">Domain & Infrastruktur Website</span>
                <span className="text-emerald-200/80">Biaya domain dan layanan server website dokumentasi.</span>
              </div>
            </div>

            <div className="flex items-start gap-3 bg-emerald-900/50 p-4 rounded-2xl border border-emerald-800">
              <CheckCircle2 className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-white block">Produksi Audio Bel</span>
                <span className="text-emerald-200/80">Pembuatan nada bel dan rekaman pengumuman sekolah.</span>
              </div>
            </div>

            <div className="flex items-start gap-3 bg-emerald-900/50 p-4 rounded-2xl border border-emerald-800">
              <CheckCircle2 className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-white block">Pengujian Perangkat</span>
                <span className="text-emerald-200/80">Uji kompatibilitas pada Windows 10 dan Windows 11.</span>
              </div>
            </div>

            <div className="flex items-start gap-3 bg-emerald-900/50 p-4 rounded-2xl border border-emerald-800">
              <CheckCircle2 className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-white block">Pemeliharaan Kode</span>
                <span className="text-emerald-200/80">Perbaikan bug dan pembaruan fitur berkala.</span>
              </div>
            </div>
          </div>
        </div>

        {/* Pertanyaan Seputar Dukungan Pengembang */}
        <div className="space-y-4">
          <h3 className="text-xl font-bold text-slate-900 mb-4">Pertanyaan Seputar Dukungan</h3>
          
          <div className="bg-white p-6 rounded-2xl border border-slate-200">
            <h4 className="font-bold text-slate-900 text-sm mb-1">
              Apakah sekolah wajib membayar untuk memakai KRONABEL?
            </h4>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Tidak. Aplikasi KRONABEL gratis untuk sekolah negeri, swasta, madrasah, dan pesantren tanpa batas waktu.
            </p>
          </div>

          <div className="bg-white p-6 rounded-2xl border border-slate-200">
            <h4 className="font-bold text-slate-900 text-sm mb-1">
              Bagaimana jika sekolah ingin memberikan dukungan resmi institusi?
            </h4>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Dukungan dapat disalurkan melalui tautan Saweria di atas, atau hubungi pengembang melalui halaman Masukan jika memerlukan konfirmasi administrasi.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
