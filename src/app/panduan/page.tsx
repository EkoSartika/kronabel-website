import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { AlertCircle, CheckCircle2, ChevronRight, Volume2 } from "lucide-react";
import { SITE_CONFIG } from "@/config/site";
import { buildPublicOpenGraph, getGlobalBrandIdentity } from "@/lib/cms/global-config";
import { getPublicPageContent } from "@/lib/cms/public-content";
import { DEFAULT_GUIDE_CONTENT, sanitizeGuideContent } from "@/lib/cms/structured-content";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const brand = await getGlobalBrandIdentity();
  const brandName = brand.brandName || SITE_CONFIG.brandName;
  return {
    title: `Panduan Penggunaan Software Bel Sekolah Otomatis - ${brandName}`,
    description: `Dokumentasi dan petunjuk lengkap penggunaan aplikasi bel sekolah otomatis Windows ${brandName}. Panduan instalasi, jadwal harian/Ramadan/ujian, pustaka audio MP3/WAV, dan solusi masalah.`,
    alternates: {
      canonical: `${SITE_CONFIG.siteUrl}/panduan`,
    },
    openGraph: buildPublicOpenGraph({
      brandName,
      title: `Panduan Penggunaan Software Bel Sekolah Otomatis - ${brandName}`,
      description: `Dokumentasi lengkap penggunaan aplikasi bel sekolah otomatis ${brandName}. Panduan instalasi, multi-profil jadwal, dan audio bel sekolah.`,
      url: `${SITE_CONFIG.siteUrl}/panduan`,
      imageAlt: `Panduan Penggunaan ${brandName}`,
    }),
    twitter: {
      card: "summary_large_image",
      title: `Panduan Penggunaan Software Bel Sekolah Otomatis - ${brandName}`,
      description: `Dokumentasi panduan instalasi dan operasional bel sekolah otomatis Windows KRONABEL.`,
      images: ["/images/screenshot_real_compact.png"],
    },
  };
}

function getHighlightToneClasses(tone?: "slate" | "amber" | "emerald"): string {
  if (tone === "amber") return "bg-amber-50/70 border-amber-200 text-amber-950";
  if (tone === "emerald") return "bg-emerald-50 border-emerald-200 text-emerald-950";
  return "bg-slate-50 border-slate-200 text-slate-900";
}

function getCardToneClasses(tone?: "neutral" | "amber" | "emerald"): string {
  if (tone === "amber") return "bg-amber-50/40 border-amber-200/90";
  if (tone === "emerald") return "bg-emerald-50/60 border-emerald-200";
  return "bg-slate-50 border-slate-200";
}

export default async function GuidePage() {
  const rawGuide = await getPublicPageContent("guide.header", DEFAULT_GUIDE_CONTENT);
  const guide = sanitizeGuideContent(rawGuide);

  return (
    <div className="py-12 sm:py-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="text-center max-w-3xl mx-auto mb-14">
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-slate-900 tracking-tight">
            {guide.title}
          </h1>
          {guide.subtitle && (
            <p className="mt-4 text-base sm:text-lg text-slate-600 leading-relaxed">
              {guide.subtitle}
            </p>
          )}
        </div>

        {/* Layout: Sidebar Nav + Content */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Quick Index Sidebar (Sticky on Desktop) */}
          <div className="lg:col-span-4 lg:sticky lg:top-24">
            <div className="bg-white rounded-3xl p-6 shadow-sm border border-slate-200">
              <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-4">
                {guide.sidebarTitle}
              </h3>
              <nav className="space-y-1">
                {guide.sections.map((s) => (
                  <a
                    key={s.id}
                    href={`#${s.id}`}
                    className="group flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium text-slate-700 hover:text-emerald-900 hover:bg-emerald-50 transition-colors"
                  >
                    <span className="truncate">{s.title}</span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-emerald-700 transition-colors shrink-0 ml-2" />
                  </a>
                ))}
              </nav>

              <div className="mt-6 pt-5 border-t border-slate-100">
                <div className="bg-emerald-50/70 rounded-2xl p-4 border border-emerald-100 text-xs text-emerald-950">
                  <p className="font-semibold mb-1">{guide.sidebarCtaTitle}</p>
                  <p className="text-slate-600 mb-3">{guide.sidebarCtaDescription}</p>
                  <Link
                    href="/unduh"
                    className="inline-flex items-center gap-1.5 font-bold text-emerald-800 hover:text-emerald-950 hover:underline"
                  >
                    {guide.sidebarCtaLinkText} &rarr;
                  </Link>
                </div>
              </div>
            </div>
          </div>

          {/* Detailed Content Columns */}
          <div className="lg:col-span-8 space-y-12">
            {guide.sections.length === 0 ? (
              <div className="bg-white rounded-3xl p-8 text-center text-sm text-slate-500 border border-slate-200">
                Belum ada bab panduan yang dipublikasikan.
              </div>
            ) : (
              guide.sections.map((sec) => (
                <section
                  key={sec.id}
                  id={sec.id}
                  className="bg-white rounded-3xl p-7 sm:p-9 shadow-sm border border-slate-200 scroll-mt-24"
                >
                  <div className="mb-6 pb-4 border-b border-slate-100">
                    <h2 className="text-xl sm:text-2xl font-bold text-slate-900">{sec.title}</h2>
                    {sec.subtitle && <p className="text-xs text-slate-500 mt-1">{sec.subtitle}</p>}
                  </div>

                  <div className="space-y-5 text-sm text-slate-700 leading-relaxed">
                    {sec.imageUrl && (
                      <figure className="rounded-2xl overflow-hidden border border-slate-200 bg-slate-50 p-3">
                        <Image
                          src={sec.imageUrl}
                          alt={sec.imageCaption || sec.title}
                          width={1200}
                          height={675}
                          unoptimized={sec.imageUrl.startsWith("/api/media/")}
                          className="w-full max-h-96 object-contain rounded-xl mx-auto"
                        />
                        {sec.imageCaption && (
                          <figcaption className="mt-2 text-center text-xs text-slate-500">
                            {sec.imageCaption}
                          </figcaption>
                        )}
                      </figure>
                    )}

                    {sec.paragraphs.map((p, pIdx) => (
                      <p key={pIdx} className="text-slate-700">
                        {p}
                      </p>
                    ))}

                    {sec.codeEntries && sec.codeEntries.length > 0 && (
                      <div className="bg-slate-900 text-slate-100 rounded-2xl p-4 font-mono text-xs overflow-x-auto">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-emerald-400">
                          {sec.codeEntries.map((ce, ceIdx) => (
                            <div key={ceIdx}>
                              {ce.code} : {ce.label}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {sec.steps && sec.steps.length > 0 && (
                      <div>
                        {sec.stepsTitle && (
                          <h3 className="text-base font-bold text-slate-900 mb-2">{sec.stepsTitle}</h3>
                        )}
                        <ol className="list-decimal list-inside space-y-2 text-slate-600 pl-1">
                          {sec.steps.map((step, stIdx) => (
                            <li key={stIdx}>{step}</li>
                          ))}
                        </ol>
                      </div>
                    )}

                    {sec.secondarySteps && sec.secondarySteps.length > 0 && (
                      <div>
                        {sec.secondaryStepsTitle && (
                          <h3 className="text-base font-bold text-slate-900 mb-2">
                            {sec.secondaryStepsTitle}
                          </h3>
                        )}
                        <ol className="list-decimal list-inside space-y-2 text-slate-600 pl-1">
                          {sec.secondarySteps.map((step, stIdx) => (
                            <li key={stIdx}>{step}</li>
                          ))}
                        </ol>
                      </div>
                    )}

                    {sec.bullets && sec.bullets.length > 0 && (
                      <ul className="list-disc list-inside space-y-1.5 text-slate-600 pl-1">
                        {sec.bullets.map((b, bIdx) => (
                          <li key={bIdx}>{b}</li>
                        ))}
                      </ul>
                    )}

                    {sec.cards && sec.cards.length > 0 && (
                      <div
                        className={`grid grid-cols-1 ${
                          sec.cardsColumns === 2 ? "sm:grid-cols-2" : ""
                        } gap-4`}
                      >
                        {sec.cards.map((card, cIdx) => (
                          <div
                            key={cIdx}
                            className={`p-4 sm:p-5 rounded-2xl border space-y-2 ${getCardToneClasses(card.tone)}`}
                          >
                            <h3 className="font-bold text-slate-900 flex items-center gap-2 text-sm">
                              {card.tone === "amber" && card.items && (
                                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                              )}
                              {sec.id === "audio" && card.tone === "emerald" && (
                                <Volume2 className="w-4 h-4 text-emerald-700 shrink-0" />
                              )}
                              <span>{card.title}</span>
                            </h3>
                            {card.description && (
                              <p className="text-xs text-slate-600 leading-relaxed">{card.description}</p>
                            )}
                            {card.items && card.items.length > 0 && (
                              <ul className="list-disc list-inside space-y-1 text-xs text-slate-600 pl-2">
                                {card.items.map((item, iIdx) => (
                                  <li key={iIdx}>{item}</li>
                                ))}
                              </ul>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {sec.highlightBody && (
                      <div className={`p-4 rounded-2xl border text-xs ${getHighlightToneClasses(sec.highlightTone)}`}>
                        {sec.highlightTitle && (
                          <h4 className="font-bold text-xs uppercase tracking-wider mb-1 flex items-center gap-1.5">
                            {sec.highlightTone === "slate" && (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            )}
                            <span>{sec.highlightTitle}</span>
                          </h4>
                        )}
                        <p className="leading-relaxed opacity-90">{sec.highlightBody}</p>
                      </div>
                    )}

                    {sec.closingText && <p className="text-sm text-slate-700">{sec.closingText}</p>}
                  </div>
                </section>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
