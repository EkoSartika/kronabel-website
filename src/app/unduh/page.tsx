import type { Metadata } from "next";
import Link from "next/link";
import { Download, Laptop, HelpCircle, ExternalLink } from "lucide-react";
import { SITE_CONFIG } from "@/config/site";
import {
  buildPublicOpenGraph,
  getGlobalBrandIdentity,
  getGlobalDownloadConfig,
} from "@/lib/cms/global-config";
import { getPublicPageContent } from "@/lib/cms/public-content";
import { DEFAULT_DOWNLOAD_CONTENT, sanitizeDownloadContent } from "@/lib/cms/structured-content";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const [brand, dl] = await Promise.all([
    getGlobalBrandIdentity(),
    getGlobalDownloadConfig(),
  ]);
  const brandName = brand.brandName || SITE_CONFIG.brandName;
  const ver = dl.latestVersion || SITE_CONFIG.release.latestVersion;
  return {
    title: `Download Aplikasi Bel Sekolah Otomatis Windows - ${brandName}`,
    description: `Download aplikasi bel sekolah otomatis gratis ${brandName} v${ver} untuk Windows 10 & 11 (64-bit). Tersedia paket resmi Windows Setup Installer (.exe) siap pakai 100% offline tanpa biaya langganan.`,
    alternates: {
      canonical: `${SITE_CONFIG.siteUrl}/unduh`,
    },
    openGraph: buildPublicOpenGraph({
      brandName,
      title: `Download Aplikasi Bel Sekolah Otomatis Windows - ${brandName}`,
      description: `Download ${brandName} v${ver} gratis untuk Windows 10 & 11 (64-bit). Paket resmi Windows Setup Installer (.exe) offline.`,
      url: `${SITE_CONFIG.siteUrl}/unduh`,
      imageAlt: `Download ${brandName} Aplikasi Bel Sekolah Otomatis`,
    }),
    twitter: {
      card: "summary_large_image",
      title: `Download Aplikasi Bel Sekolah Otomatis - ${brandName}`,
      description: `Download software bel sekolah gratis untuk Windows 10 & 11 (64-bit). 100% offline dan tanpa lisensi berbayar.`,
      images: ["/images/screenshot_real_compact.png"],
    },
  };
}

export default async function DownloadPage() {
  const rawDownload = await getPublicPageContent("download.header", DEFAULT_DOWNLOAD_CONTENT);
  const content = sanitizeDownloadContent(rawDownload);
  const versionSuffix = ` v${content.latestVersion}`;
  const hasVersionSuffix = content.title.endsWith(versionSuffix);
  const titlePrefix = hasVersionSuffix
    ? content.title.slice(0, content.title.length - versionSuffix.length)
    : content.title;

  return (
    <div className="py-10 sm:py-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="text-center max-w-3xl mx-auto mb-8 sm:mb-10">
          <h1 className="text-2xl sm:text-4xl lg:text-5xl font-extrabold text-slate-900 tracking-tight">
            {hasVersionSuffix ? (
              <>
                {titlePrefix}{" "}
                <span className="text-emerald-800">v{content.latestVersion}</span>
              </>
            ) : (
              content.title
            )}
          </h1>
          {content.subtitle && (
            <p className="mt-4 text-base sm:text-lg text-slate-600 leading-relaxed">
              {content.subtitle}
            </p>
          )}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-xs sm:text-sm text-slate-500 font-medium">
            <span>Versi: v{content.latestVersion}</span>
            <span>•</span>
            <span>Rilis: {content.releaseDate}</span>
            <span>•</span>
            <span>{content.architecture}</span>
          </div>
        </div>

        {/* Kartu Installer Resmi */}
        <div className="max-w-3xl mx-auto mb-8 sm:mb-10">
          <div className="relative bg-white rounded-3xl p-5 pt-7 sm:p-9 shadow-xl border-2 border-emerald-800/80 flex flex-col justify-between">
            <div className="absolute -top-3.5 left-4 sm:left-8 max-w-[calc(100%-2rem)] truncate bg-emerald-800 text-amber-300 px-3.5 sm:px-4 py-1 rounded-full text-[11px] sm:text-xs font-bold tracking-wide shadow-md">
              {content.installerBadge}
            </div>

            <div className="flex flex-wrap items-start justify-between gap-2 mb-6 mt-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <Laptop className="w-6 h-6 text-emerald-800 shrink-0" />
                  <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
                    {content.installerTitle}
                  </h2>
                </div>
                <div className="mt-2 break-words">
                  <code className="inline-block max-w-full font-mono text-[11px] sm:text-xs bg-slate-100 px-2 py-1 rounded text-slate-700 break-words align-middle">
                    {content.installerFilename}
                  </code>
                </div>
              </div>
              <span className="shrink-0 text-xs font-mono font-semibold px-2.5 py-1 bg-slate-100 text-slate-700 rounded-lg">
                {content.installerSize}
              </span>
            </div>

            <div className="space-y-3">
              {content.installerDownloadUrl ? (
                <a
                  href={content.installerDownloadUrl}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 sm:px-6 py-3.5 sm:py-4 min-h-[48px] rounded-xl text-sm sm:text-base font-semibold text-white text-center bg-emerald-800 hover:bg-emerald-900 shadow-lg shadow-emerald-900/20 transition-all hover:scale-[1.01]"
                >
                  <Download className="w-5 h-5 shrink-0" />
                  <span>Unduh Setup Installer ({content.installerSize})</span>
                </a>
              ) : (
                <button
                  disabled
                  className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl text-sm font-semibold text-slate-500 bg-slate-100 border border-slate-300 cursor-not-allowed"
                >
                  <Download className="w-4 h-4 text-slate-400" />
                  Unduhan Online Belum Tersedia
                </button>
              )}

              {/* Tautan GitHub Release dari CMS */}
              {content.githubReleaseUrl && (
                <a
                  href={content.githubReleaseUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 sm:px-6 py-3 min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold text-slate-700 hover:text-emerald-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 hover:border-emerald-300 transition-colors"
                >
                  <span>GitHub Release</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </a>
              )}
            </div>
          </div>
        </div>

        {/* CTA Panduan Penggunaan */}
        <div className="max-w-3xl mx-auto bg-emerald-950 rounded-3xl p-5 sm:p-7 text-white flex flex-col sm:flex-row items-center justify-between gap-4">
          <h3 className="text-lg sm:text-xl font-bold tracking-tight text-center sm:text-left">
            {content.ctaGuideTitle}
          </h3>
          <Link
            href="/panduan"
            className="w-full sm:w-auto shrink-0 inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] rounded-xl font-semibold text-sm text-slate-900 bg-amber-400 hover:bg-amber-300 transition-colors shadow-lg shadow-amber-400/20"
          >
            <HelpCircle className="w-4 h-4 text-slate-900 shrink-0" />
            <span>{content.ctaGuideButtonText}</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
