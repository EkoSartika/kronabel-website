import type { Metadata } from "next";
import Link from "next/link";
import {
  ShieldCheck,
  HardDrive,
  Globe,
  Download,
  Heart,
  Lock,
  FileText,
} from "lucide-react";
import { SITE_CONFIG } from "@/config/site";
import { buildPublicOpenGraph, getGlobalBrandIdentity } from "@/lib/cms/global-config";
import { getPublicPageContent } from "@/lib/cms/public-content";
import {
  DEFAULT_PRIVACY_CONTENT,
  sanitizePrivacyContent,
  type PrivacySectionIcon,
} from "@/lib/cms/structured-content";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const brand = await getGlobalBrandIdentity();
  const brandName = brand.brandName || SITE_CONFIG.brandName;
  return {
    title: `Kebijakan Privasi — ${brandName} Bel Sekolah Offline`,
    description: `Kebijakan privasi resmi ${brandName}. Jaminan 100% offline, bebas telemetri, tanpa pelacakan data, dan keamanan database jadwal sekolah lokal.`,
    alternates: {
      canonical: `${SITE_CONFIG.siteUrl}/privasi`,
    },
    openGraph: buildPublicOpenGraph({
      brandName,
      title: `Kebijakan Privasi — ${brandName} Bel Sekolah Offline`,
      description: `Kebijakan privasi resmi ${brandName}. Jaminan 100% offline tanpa telemetri untuk seluruh sekolah.`,
      url: `${SITE_CONFIG.siteUrl}/privasi`,
      imageAlt: `Kebijakan Privasi ${brandName}`,
    }),
    twitter: {
      card: "summary_large_image",
      title: `Kebijakan Privasi — ${brandName}`,
      description: `Prinsip privasi 100% offline-first aplikasi bel sekolah otomatis Windows KRONABEL.`,
      images: ["/images/screenshot_real_compact.png"],
    },
  };
}

function renderSectionIcon(icon: PrivacySectionIcon) {
  switch (icon) {
    case "hard-drive":
      return {
        node: <HardDrive className="w-5 h-5" />,
        boxClass: "bg-emerald-100 text-emerald-800",
      };
    case "globe":
      return {
        node: <Globe className="w-5 h-5" />,
        boxClass: "bg-slate-100 text-slate-800",
      };
    case "download":
      return {
        node: <Download className="w-5 h-5" />,
        boxClass: "bg-slate-100 text-slate-800",
      };
    case "heart":
      return {
        node: <Heart className="w-5 h-5" />,
        boxClass: "bg-amber-100 text-amber-800",
      };
    case "file":
      return {
        node: <FileText className="w-5 h-5" />,
        boxClass: "bg-slate-100 text-slate-800",
      };
    case "shield":
    default:
      return {
        node: <ShieldCheck className="w-5 h-5" />,
        boxClass: "bg-emerald-100 text-emerald-800",
      };
  }
}

function renderPolicyBullet(text: string) {
  const colonIdx = text.indexOf(":");
  if (colonIdx > 0 && colonIdx <= 48) {
    const label = text.slice(0, colonIdx + 1);
    const body = text.slice(colonIdx + 1).trim();
    if (body) {
      return (
        <>
          <strong>{label}</strong> {body}
        </>
      );
    }
  }
  return text;
}

export default async function PrivacyPage() {
  const rawPrivacy = await getPublicPageContent("privacy.header", DEFAULT_PRIVACY_CONTENT);
  const privacy = sanitizePrivacyContent(rawPrivacy);

  return (
    <div className="py-12 sm:py-16">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="text-center max-w-2xl mx-auto mb-12">
          {privacy.badge && (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-100 text-emerald-900 text-xs font-semibold uppercase tracking-wider mb-4 border border-emerald-200">
              <Lock className="w-4 h-4 text-emerald-700" />
              {privacy.badge}
            </div>
          )}
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-slate-900 tracking-tight">
            {privacy.title}
          </h1>
          {privacy.subtitle && (
            <p className="mt-4 text-base sm:text-lg text-slate-600 leading-relaxed">
              {privacy.subtitle}
            </p>
          )}
          {privacy.lastUpdated && (
            <p className="mt-2 text-xs text-slate-400">
              Pembaruan Terakhir: {privacy.lastUpdated}
            </p>
          )}
        </div>

        {/* Overview Box: Prinsip Privasi */}
        {(privacy.principleTitle || privacy.principleDescription) && (
          <div className="bg-emerald-50/70 rounded-3xl p-6 sm:p-8 border border-emerald-200/80 mb-10">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                {privacy.principleTitle && (
                  <h2 className="text-base font-bold text-emerald-950">
                    {privacy.principleTitle}
                  </h2>
                )}
                {privacy.principleDescription && (
                  <p className="text-xs sm:text-sm text-emerald-900/90 mt-1 leading-relaxed">
                    {privacy.principleDescription}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Detailed Sections */}
        <div className="space-y-8 text-sm text-slate-700 leading-relaxed">
          {privacy.sections.map((section, idx) => {
            const iconMeta = renderSectionIcon(section.icon);
            return (
              <section
                key={`${section.id}-${idx}`}
                id={section.id}
                className="bg-white rounded-3xl p-7 sm:p-9 shadow-sm border border-slate-200 space-y-4"
              >
                <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold shrink-0 ${iconMeta.boxClass}`}
                  >
                    {iconMeta.node}
                  </div>
                  <h3 className="text-lg font-bold text-slate-900">{section.title}</h3>
                </div>

                {section.description && (
                  <p className="text-slate-600 text-xs sm:text-sm leading-relaxed">
                    {section.description}
                  </p>
                )}

                {section.items.length > 0 && (
                  <ul className="list-disc list-inside space-y-2 text-slate-600 pl-1 text-xs sm:text-sm">
                    {section.items.map((item, itemIdx) => (
                      <li key={itemIdx}>{renderPolicyBullet(item)}</li>
                    ))}
                  </ul>
                )}

                {section.note && (
                  <p className="text-xs text-slate-500 pt-1 border-t border-slate-100 leading-relaxed">
                    {section.note}
                  </p>
                )}
              </section>
            );
          })}

          {/* Bagian Penutup: Pertanyaan & Kontak */}
          {(privacy.closingTitle || privacy.closingDescription) && (
            <section className="bg-slate-50 rounded-3xl p-7 sm:p-9 border border-slate-200 space-y-3">
              {privacy.closingTitle && (
                <h3 className="text-base font-bold text-slate-900">{privacy.closingTitle}</h3>
              )}
              {privacy.closingDescription && (
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {privacy.closingDescription}
                </p>
              )}
              <div className="flex flex-wrap gap-3 pt-1 text-xs font-semibold">
                <Link href="/masukan" className="text-emerald-800 hover:text-emerald-900 underline">
                  Saran &amp; Masukan →
                </Link>
                <Link href="/panduan" className="text-emerald-800 hover:text-emerald-900 underline">
                  Panduan Penggunaan →
                </Link>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
