import type { Metadata } from "next";
import Link from "next/link";
import { Compass, ArrowRight } from "lucide-react";
import { SITE_CONFIG } from "@/config/site";
import { getPublicPageContent } from "@/lib/cms/public-content";
import { DEFAULT_ABOUT_CONTENT, sanitizeAboutContent } from "@/lib/cms/structured-content";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `Tentang ${SITE_CONFIG.brandName} — Software Bel Sekolah Otomatis Gratis`,
  description: `Mengenal ${SITE_CONFIG.brandName}, aplikasi bel sekolah otomatis Windows gratis dan 100% offline untuk mendukung ketertiban jadwal sekolah.`,
  alternates: {
    canonical: `${SITE_CONFIG.siteUrl}/tentang`,
  },
  openGraph: {
    title: `Tentang ${SITE_CONFIG.brandName} — Software Bel Sekolah Otomatis Gratis`,
    description: `Mengenal ${SITE_CONFIG.brandName}, aplikasi bel sekolah otomatis Windows gratis dan offline untuk sekolah.`,
    url: `${SITE_CONFIG.siteUrl}/tentang`,
    images: [
      {
        url: "/images/screenshot_real_compact.png",
        width: 1280,
        height: 720,
        alt: `Tentang ${SITE_CONFIG.brandName}`,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `Tentang ${SITE_CONFIG.brandName} — Software Bel Sekolah Otomatis`,
    description: `Aplikasi bel sekolah otomatis Windows gratis dan offline untuk ketertiban jadwal sekolah.`,
    images: ["/images/screenshot_real_compact.png"],
  },
};

export default async function AboutPage() {
  const rawIntro = await getPublicPageContent("about.intro", DEFAULT_ABOUT_CONTENT);
  const intro = sanitizeAboutContent(rawIntro);
  const brandToken = SITE_CONFIG.brandName;
  const titleParts = intro.title.includes(brandToken) ? intro.title.split(brandToken) : null;

  return (
    <div className="py-10 sm:py-16">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="text-center max-w-3xl mx-auto mb-10 sm:mb-12">
          <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black text-slate-900 tracking-tight">
            {titleParts ? (
              <>
                {titleParts[0]}
                <span className="relative inline-block">
                  <span className="bg-gradient-to-r from-forest-950 via-emerald-800 to-forest-900 bg-clip-text text-transparent">
                    {brandToken}
                  </span>
                  <span className="absolute -bottom-1.5 left-0 right-0 h-1 rounded-full bg-gradient-to-r from-emerald-600 via-gold-400 to-emerald-700"></span>
                </span>
                {titleParts.slice(1).join(brandToken)}
              </>
            ) : (
              intro.title
            )}
          </h1>
          {intro.subtitle && (
            <p className="mt-6 text-base sm:text-lg text-slate-600 leading-relaxed max-w-2xl mx-auto">
              {intro.subtitle}
            </p>
          )}
        </div>

        {/* Latar Belakang & Tujuan */}
        <div className="bg-white rounded-3xl p-5 sm:p-8 lg:p-10 shadow-sm border border-slate-200 mb-8 space-y-4">
          <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold shrink-0">
              <Compass className="w-5 h-5" />
            </div>
            <h2 className="text-xl font-bold text-slate-900">{intro.purposeTitle}</h2>
          </div>
          {intro.paragraph1 && (
            <p className="text-sm sm:text-base text-slate-700 leading-relaxed">{intro.paragraph1}</p>
          )}
          {intro.paragraph2 && (
            <p className="text-sm sm:text-base text-slate-700 leading-relaxed">{intro.paragraph2}</p>
          )}
        </div>

        {/* CTA Bawah */}
        <div className="bg-emerald-950 rounded-3xl p-6 sm:p-9 text-white text-center space-y-4">
          <h3 className="text-xl sm:text-2xl font-bold tracking-tight">{intro.ctaTitle}</h3>
          <div className="pt-1 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              href="/unduh"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] rounded-xl bg-amber-400 text-slate-950 font-bold text-sm hover:bg-amber-300 transition-colors shadow"
            >
              <span>{intro.ctaDownloadText}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/panduan"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] rounded-xl bg-emerald-900 text-white font-semibold text-sm hover:bg-emerald-800 transition-colors border border-emerald-800"
            >
              {intro.ctaGuideText}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
