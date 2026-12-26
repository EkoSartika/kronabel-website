import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Download, Sparkles } from "lucide-react";
import { SITE_CONFIG } from "@/config/site";
import {
  buildPublicOpenGraph,
  getGlobalBrandIdentity,
  getGlobalDownloadConfig,
} from "@/lib/cms/global-config";
import { getPublicPageContent } from "@/lib/cms/public-content";
import {
  DEFAULT_CHANGELOG_CONTENT,
  sanitizeChangelogContent,
  type ChangelogBadgeTone,
} from "@/lib/cms/structured-content";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const [brand, dl] = await Promise.all([
    getGlobalBrandIdentity(),
    getGlobalDownloadConfig(),
  ]);
  const brandName = brand.brandName || SITE_CONFIG.brandName;
  const brandSubtitle = brand.brandSubtitle || SITE_CONFIG.brandSubtitle;
  const ver = dl.latestVersion || SITE_CONFIG.release.latestVersion;
  return {
    title: `Riwayat Versi & Pembaruan Aplikasi Bel Sekolah - ${brandName}`,
    description: `Catatan rilis dan riwayat pembaruan resmi ${brandName} (${brandSubtitle}) versi v${ver}. Dukungan speaker eksternal jack 3,5 mm terkonfirmasi pengujian fisik, perutean audio dinamis, dan stabilitas bel sekolah otomatis Windows.`,
    alternates: {
      canonical: `${SITE_CONFIG.siteUrl}/riwayat-versi`,
    },
    openGraph: buildPublicOpenGraph({
      brandName,
      title: `Riwayat Versi & Pembaruan Aplikasi Bel Sekolah - ${brandName}`,
      description: `Catatan rilis resmi ${brandName} v${ver}. Stabilitas scheduler dan audio bel sekolah otomatis.`,
      url: `${SITE_CONFIG.siteUrl}/riwayat-versi`,
      imageAlt: `Catatan Rilis ${brandName}`,
    }),
    twitter: {
      card: "summary_large_image",
      title: `Riwayat Versi Bel Sekolah Otomatis - ${brandName}`,
      description: `Catatan pembaruan dan peningkatan fitur bel sekolah otomatis Windows KRONABEL.`,
      images: ["/images/screenshot_real_compact.png"],
    },
  };
}

function getBadgeStyle(tone: ChangelogBadgeTone, isLatest: boolean): string {
  if (tone === "latest" || isLatest) return "bg-emerald-100 text-emerald-900 border-emerald-300";
  if (tone === "feature") return "bg-amber-100 text-amber-900 border-amber-300";
  return "bg-slate-100 text-slate-800 border-slate-300";
}

export default async function ChangelogPage() {
  const rawChangelog = await getPublicPageContent("changelog.header", DEFAULT_CHANGELOG_CONTENT);
  const changelog = sanitizeChangelogContent(rawChangelog);

  return (
    <div className="py-12 sm:py-16">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="text-center max-w-3xl mx-auto mb-14">
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-slate-900 tracking-tight">
            {changelog.title}
          </h1>
          {changelog.subtitle && (
            <p className="mt-4 text-base sm:text-lg text-slate-600 leading-relaxed">
              {changelog.subtitle}
            </p>
          )}
        </div>

        {/* Timeline List */}
        {changelog.versions.length === 0 ? (
          <div className="bg-white rounded-3xl p-8 text-center text-sm text-slate-500 border border-slate-200">
            Belum ada catatan rilis yang dipublikasikan.
          </div>
        ) : (
          <div className="space-y-10">
            {changelog.versions.map((ver, idx) => (
              <div
                key={`${ver.version}-${idx}`}
                className={`relative bg-white rounded-3xl p-7 sm:p-9 shadow-sm border ${
                  ver.isLatest ? "border-emerald-700 shadow-md ring-1 ring-emerald-700/20" : "border-slate-200"
                }`}
              >
                {/* Header Card */}
                <div className="flex flex-wrap items-center justify-between gap-4 mb-5 pb-5 border-b border-slate-100">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-10 min-w-[4.75rem] px-3.5 rounded-2xl bg-emerald-800 text-amber-300 flex items-center justify-center font-bold font-mono text-sm tracking-wide whitespace-nowrap shadow-inner shrink-0">
                      v{ver.version}
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-xl sm:text-2xl font-bold text-slate-900">{ver.title}</h2>
                      <p className="text-xs text-slate-500 mt-0.5">Dirilis pada {ver.date}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${getBadgeStyle(
                        ver.badgeTone,
                        ver.isLatest
                      )}`}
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
                {ver.summary && (
                  <p className="text-slate-600 text-sm leading-relaxed mb-6 italic bg-slate-50 p-4 rounded-2xl border border-slate-100">
                    &ldquo;{ver.summary}&rdquo;
                  </p>
                )}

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
        )}

        {/* Footer Note */}
        {changelog.footerNote && (
          <div className="mt-12 text-center text-xs text-slate-500 max-w-xl mx-auto">
            <p>{changelog.footerNote}</p>
          </div>
        )}
      </div>
    </div>
  );
}
