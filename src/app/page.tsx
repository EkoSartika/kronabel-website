import React from "react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { SITE_CONFIG } from "@/config/site";
import { FaqSection } from "@/components/FaqSection";
import {
  buildPublicOpenGraph,
  getGlobalBrandIdentity,
  getGlobalDownloadConfig,
} from "@/lib/cms/global-config";
import {
  getPublicPageContent,
  resolveSafeHeroPreviewImage,
} from "@/lib/cms/public-content";
import {
  DEFAULT_HOME_ADVANTAGES_CONTENT,
  DEFAULT_HOME_CTA_BOTTOM_CONTENT,
  DEFAULT_HOME_FAQ_CONTENT,
  DEFAULT_HOME_FEATURES_CONTENT,
  DEFAULT_HOME_HERO_CONTENT,
  DEFAULT_HOME_REQUIREMENTS_CONTENT,
  DEFAULT_HOME_STEPS_CONTENT,
  sanitizeHomeAdvantagesContent,
  sanitizeHomeCtaBottomContent,
  sanitizeHomeFaqContent,
  sanitizeHomeFeaturesContent,
  sanitizeHomeHeroContent,
  sanitizeHomeRequirementsContent,
  sanitizeHomeStepsContent,
  type HomeCardIcon,
} from "@/lib/cms/home-footer-content";
import {
  Download,
  Heart,
  Clock,
  Calendar,
  Volume2,
  Sliders,
  ShieldCheck,
  History,
  Archive,
  Laptop,
  Sparkles,
  BellRing,
  CheckCircle2,
  ArrowRight,
} from "lucide-react";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const [brand, dl] = await Promise.all([
    getGlobalBrandIdentity(),
    getGlobalDownloadConfig(),
  ]);
  const brandName = brand.brandName || SITE_CONFIG.brandName;
  const ver = dl.latestVersion || SITE_CONFIG.release.latestVersion;
  return {
    title: `${brandName} — Aplikasi Bel Sekolah Otomatis Windows (Gratis & Offline)`,
    description: `Download ${brandName} v${ver}, software bel sekolah otomatis gratis untuk PC Windows 10 & 11 (64-bit). Bekerja 100% offline, mendukung speaker internal & eksternal jack 3,5 mm, deteksi audio dinamis, multi-profil, dan tanpa biaya langganan.`,
    alternates: {
      canonical: SITE_CONFIG.siteUrl,
    },
    openGraph: buildPublicOpenGraph({
      brandName,
      title: `${brandName} — Aplikasi Bel Sekolah Otomatis Windows`,
      description: `Download ${brandName} v${ver} gratis untuk Windows 10 & 11. Bekerja 100% offline dengan dukungan speaker eksternal jack 3,5 mm, audio MP3/WAV, dan multi-profil.`,
      url: SITE_CONFIG.siteUrl,
      imageAlt: `Antarmuka Aplikasi Bel Sekolah Otomatis ${brandName}`,
    }),
    twitter: {
      card: "summary_large_image",
      title: `${brandName} — Aplikasi Bel Sekolah Otomatis Windows`,
      description: `Software bel sekolah otomatis gratis untuk Windows 10 & 11 (64-bit). Mendukung speaker eksternal jack 3,5 mm, 100% offline, dan tanpa biaya langganan.`,
      images: ["/images/screenshot_real_compact.png"],
    },
  };
}

const ICON_COMPONENTS: Record<HomeCardIcon, React.ComponentType<{ className?: string }>> = {
  clock: Clock,
  laptop: Laptop,
  shield: ShieldCheck,
  sliders: Sliders,
  calendar: Calendar,
  bell: BellRing,
  volume: Volume2,
  history: History,
  archive: Archive,
  sparkles: Sparkles,
  check: CheckCircle2,
};

export default async function HomePage() {
  const [
    rawHero,
    rawAdvantages,
    rawFeatures,
    rawSteps,
    rawRequirements,
    rawFaq,
    rawCtaBottom,
  ] = await Promise.all([
    getPublicPageContent("home.hero", DEFAULT_HOME_HERO_CONTENT),
    getPublicPageContent("home.advantages", DEFAULT_HOME_ADVANTAGES_CONTENT),
    getPublicPageContent("home.features", DEFAULT_HOME_FEATURES_CONTENT),
    getPublicPageContent("home.steps", DEFAULT_HOME_STEPS_CONTENT),
    getPublicPageContent("home.requirements", DEFAULT_HOME_REQUIREMENTS_CONTENT),
    getPublicPageContent("home.faq", DEFAULT_HOME_FAQ_CONTENT),
    getPublicPageContent("home.cta_bottom", DEFAULT_HOME_CTA_BOTTOM_CONTENT),
  ]);

  const heroContent = sanitizeHomeHeroContent(rawHero);
  const advantagesContent = sanitizeHomeAdvantagesContent(rawAdvantages);
  const featuresContent = sanitizeHomeFeaturesContent(rawFeatures);
  const stepsContent = sanitizeHomeStepsContent(rawSteps);
  const requirementsContent = sanitizeHomeRequirementsContent(rawRequirements);
  const faqContent = sanitizeHomeFaqContent(rawFaq);
  const ctaBottomContent = sanitizeHomeCtaBottomContent(rawCtaBottom);

  const safePreviewImage = await resolveSafeHeroPreviewImage(heroContent.previewImage);

  return (
    <div className="flex flex-col">
      {/* ========================================================================= */}
      {/* 1. HERO SECTION                                                          */}
      {/* ========================================================================= */}
      <section className="relative overflow-hidden border-b border-forest-900/10 bg-gradient-to-b from-ivory-100 via-ivory-50 to-ivory-50 pb-14 pt-10 sm:pb-20 sm:pt-16 lg:pb-28 lg:pt-20">
        <div className="pointer-events-none absolute left-1/2 top-0 w-full max-w-[800px] -translate-x-1/2 transform">
          <div className="h-[340px] w-full rounded-full bg-gradient-to-tr from-gold-300/15 via-forest-300/10 to-transparent blur-3xl sm:h-[480px]" />
        </div>

        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-8">
            <div className="space-y-6 text-center lg:col-span-7 lg:text-left">
              <div className="space-y-2">
                <h1 className="text-[2rem] leading-tight font-black tracking-tight text-forest-950 sm:text-5xl lg:text-6xl">
                  {heroContent.heading || SITE_CONFIG.appName}
                </h1>
                {heroContent.subheadline && (
                  <p className="text-lg sm:text-2xl font-bold tracking-tight text-emerald-800">
                    {heroContent.subheadline}
                  </p>
                )}
                {heroContent.tagline && (
                  <p className="text-base sm:text-lg font-medium text-slate-500 italic">
                    &ldquo;{heroContent.tagline.replace(/^[“"']+|[”"']+$/g, "")}&rdquo;
                  </p>
                )}
              </div>

              {heroContent.description && (
                <p className="mx-auto max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg lg:mx-0">
                  {heroContent.description}
                </p>
              )}

              <div className="flex flex-col items-center justify-center gap-3 pt-3 sm:flex-row lg:justify-start">
                <Link
                  href={heroContent.ctaDownloadHref || "/unduh"}
                  className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-forest-900 px-7 py-3.5 text-base font-bold text-white shadow-lg shadow-forest-900/20 transition-all hover:bg-forest-800 hover:shadow-xl sm:w-auto"
                >
                  <Download className="h-5 w-5" />
                  <span>{heroContent.ctaDownloadText}</span>
                </Link>

                <Link
                  href={heroContent.ctaSupportHref || "/dukungan"}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border-1.5 border-gold-600/50 bg-gold-100 px-6 py-3.5 text-base font-bold text-gold-950 transition-all hover:bg-gold-200 sm:w-auto"
                >
                  <Heart className="h-5 w-5 fill-gold-600 text-gold-600" />
                  <span>{heroContent.ctaSupportText}</span>
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="relative mx-auto max-w-md lg:max-w-none">
                <div className="relative rounded-2xl border-2 border-gold-accent/40 bg-forest-dark p-3 shadow-2xl ring-1 ring-black/10">
                  <div className="relative overflow-hidden rounded-xl border border-gold-accent/30 bg-forest-950">
                    <Image
                      src={safePreviewImage}
                      alt="Tampilan Antarmuka Panel Utama KRONABEL"
                      width={945}
                      height={497}
                      className="h-auto w-full object-contain"
                      priority
                    />
                  </div>

                  {(heroContent.badgeBottomTitle || heroContent.badgeBottomSubtitle) && (
                    <div className="absolute -bottom-4 -left-4 hidden rounded-xl border border-gold-accent/40 bg-ivory-50/95 p-3.5 shadow-xl backdrop-blur sm:flex sm:items-center sm:gap-3">
                      <div className="rounded-lg bg-forest-900 p-2 text-gold-400">
                        <BellRing className="h-5 w-5" />
                      </div>
                      <div>
                        {heroContent.badgeBottomTitle && (
                          <div className="text-xs font-bold text-forest-950">
                            {heroContent.badgeBottomTitle}
                          </div>
                        )}
                        {heroContent.badgeBottomSubtitle && (
                          <div className="text-[11px] text-slate-500">
                            {heroContent.badgeBottomSubtitle}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {heroContent.badgeTopRight && (
                    <div className="absolute right-2 top-2 rounded-xl border border-forest-800 bg-forest-900/95 px-2.5 py-1 text-[11px] font-bold text-gold-300 shadow-md sm:-right-3 sm:-top-3 sm:px-3 sm:py-1.5 sm:text-xs">
                      {heroContent.badgeTopRight}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 2. KEUNGGULAN UTAMA                                                       */}
      {/* ========================================================================= */}
      <section className="bg-ivory-50 py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            {advantagesContent.eyebrow && (
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-gold-700">
                {advantagesContent.eyebrow}
              </h2>
            )}
            <p className="mt-2 text-2xl font-black tracking-tight text-forest-950 sm:text-3xl lg:text-4xl">
              {advantagesContent.title}
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {advantagesContent.items.map((item, idx) => {
              const IconComp = ICON_COMPONENTS[item.icon] || Clock;
              const isGold = item.tone === "gold";
              return (
                <div
                  key={`${item.title}-${idx}`}
                  className="rounded-2xl border border-forest-900/10 bg-white p-6 shadow-soft transition-all hover:border-gold-accent/50 hover:shadow-card"
                >
                  <div
                    className={`flex h-12 w-12 items-center justify-center rounded-xl ${
                      isGold ? "bg-gold-100 text-gold-800" : "bg-forest-100 text-forest-800"
                    }`}
                  >
                    <IconComp className="h-6 w-6" />
                  </div>
                  <h3 className="mt-4 text-base font-bold text-forest-950">{item.title}</h3>
                  {item.description && (
                    <p className="mt-2 text-xs leading-relaxed text-slate-600">{item.description}</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 3. FITUR-FITUR UTAMA                                                      */}
      {/* ========================================================================= */}
      <section className="border-t border-forest-900/10 bg-ivory-muted/60 py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            {featuresContent.eyebrow && (
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-forest-800">
                {featuresContent.eyebrow}
              </h2>
            )}
            <p className="mt-2 text-2xl font-black tracking-tight text-forest-950 sm:text-3xl lg:text-4xl">
              {featuresContent.title}
            </p>
            {featuresContent.subtitle && (
              <p className="mx-auto mt-3 max-w-2xl text-sm text-slate-600">
                {featuresContent.subtitle}
              </p>
            )}
          </div>

          <div className="mt-12 grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3">
            {featuresContent.items.map((item, idx) => {
              const IconComp = ICON_COMPONENTS[item.icon] || Calendar;
              const isGold = item.tone === "gold";
              return (
                <div
                  key={`${item.title}-${idx}`}
                  className="rounded-2xl border border-slate-200 bg-white p-6 shadow-soft"
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`flex h-10 w-10 items-center justify-center rounded-lg ${
                        isGold ? "bg-gold-600 text-white" : "bg-forest-900 text-gold-400"
                      }`}
                    >
                      <IconComp className="h-5 w-5" />
                    </div>
                    <h3 className="text-base font-bold text-forest-950">{item.title}</h3>
                  </div>
                  {item.description && (
                    <p className="mt-3 text-xs leading-relaxed text-slate-600">{item.description}</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 4. CARA MENGGUNAKAN                                                       */}
      {/* ========================================================================= */}
      <section className="bg-ivory-50 py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            {stepsContent.eyebrow && (
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-gold-700">
                {stepsContent.eyebrow}
              </h2>
            )}
            <p className="mt-2 text-2xl font-black tracking-tight text-forest-950 sm:text-3xl lg:text-4xl">
              {stepsContent.title}
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-8 md:grid-cols-3">
            {stepsContent.items.map((step, idx) => (
              <div
                key={`${step.title}-${idx}`}
                className="relative rounded-2xl border border-forest-900/10 bg-white p-6 text-center shadow-soft"
              >
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-forest-900 text-xl font-black text-gold-400 shadow">
                  {idx + 1}
                </div>
                <h3 className="mt-5 text-lg font-bold text-forest-950">{step.title}</h3>
                {step.description && (
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">{step.description}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 5. PERSYARATAN SISTEM                                                     */}
      {/* ========================================================================= */}
      <section className="border-t border-forest-900/10 bg-forest-950 py-14 text-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            <div className="lg:col-span-4">
              {requirementsContent.badge && (
                <span className="rounded-full bg-forest-800 px-3 py-1 text-xs font-bold text-gold-400">
                  {requirementsContent.badge}
                </span>
              )}
              <h2 className="mt-3 text-2xl font-black tracking-tight sm:text-3xl">
                {requirementsContent.title}
              </h2>
            </div>

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:col-span-8">
              {requirementsContent.items.map((req, idx) => (
                <div
                  key={`${req.label}-${idx}`}
                  className="rounded-xl border border-forest-800 bg-forest-900/60 p-4"
                >
                  <div className="text-[11px] font-bold text-gold-400">{req.label}</div>
                  <div className="mt-1 text-sm font-black">{req.value}</div>
                  {req.note && <div className="text-[10px] text-slate-400">{req.note}</div>}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 6. PERTANYAAN UMUM (FAQ)                                                  */}
      {/* ========================================================================= */}
      <section className="bg-ivory-50 py-16 sm:py-20">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            {faqContent.eyebrow && (
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-gold-700">
                {faqContent.eyebrow}
              </h2>
            )}
            <p className="mt-2 text-2xl font-black tracking-tight text-forest-950 sm:text-3xl lg:text-4xl">
              {faqContent.title}
            </p>
          </div>

          <FaqSection faqs={faqContent.items} />
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 7. CTA BAGIAN BAWAH (AKTIF BILA DIAKTIFKAN DI CMS)                        */}
      {/* ========================================================================= */}
      {ctaBottomContent.enabled && (
        <section className="bg-gradient-to-br from-forest-950 via-forest-900 to-emerald-950 py-14 text-white border-t border-forest-800">
          <div className="mx-auto max-w-4xl px-4 text-center sm:px-6 lg:px-8">
            <h2 className="text-2xl font-black tracking-tight sm:text-3xl">
              {ctaBottomContent.title}
            </h2>
            {ctaBottomContent.description && (
              <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-slate-200 sm:text-base">
                {ctaBottomContent.description}
              </p>
            )}
            <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link
                href={ctaBottomContent.primaryButtonHref || "/unduh"}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gold-500 px-6 py-3 text-sm font-bold text-forest-950 shadow-lg transition hover:bg-gold-400 sm:w-auto"
              >
                <Download className="h-4 w-4" />
                <span>{ctaBottomContent.primaryButtonText}</span>
              </Link>
              <Link
                href={ctaBottomContent.secondaryButtonHref || "/panduan"}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 px-6 py-3 text-sm font-bold text-white transition hover:bg-white/20 sm:w-auto"
              >
                <span>{ctaBottomContent.secondaryButtonText}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
