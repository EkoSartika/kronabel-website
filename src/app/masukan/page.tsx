import type { Metadata } from "next";
import { FeedbackForm } from "@/components/FeedbackForm";
import { SITE_CONFIG } from "@/config/site";
import { buildPublicOpenGraph, getGlobalBrandIdentity } from "@/lib/cms/global-config";
import { getPublicPageContent } from "@/lib/cms/public-content";
import {
  DEFAULT_FEEDBACK_CONTENT,
  sanitizeFeedbackContent,
  type FeedbackCmsContent,
} from "@/lib/cms/structured-content";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const brand = await getGlobalBrandIdentity();
  const brandName = brand.brandName || SITE_CONFIG.brandName;
  return {
    title: `Kirim Saran & Masukan - ${brandName} Bel Sekolah Otomatis`,
    description: `Sampaikan saran, kritik, laporan kendala teknis, atau usulan fitur untuk pengembangan aplikasi bel sekolah otomatis Windows ${brandName}.`,
    alternates: {
      canonical: `${SITE_CONFIG.siteUrl}/masukan`,
    },
    openGraph: buildPublicOpenGraph({
      brandName,
      title: `Kirim Saran & Masukan - ${brandName} Bel Sekolah Otomatis`,
      description: `Sampaikan saran, kritik, atau usulan fitur untuk pengembangan software bel sekolah otomatis ${brandName}.`,
      url: `${SITE_CONFIG.siteUrl}/masukan`,
      imageAlt: `Saran & Masukan ${brandName}`,
    }),
    twitter: {
      card: "summary_large_image",
      title: `Saran & Masukan - ${brandName}`,
      description: `Formulir umpan balik dan laporan kendala aplikasi bel sekolah otomatis Windows KRONABEL.`,
      images: ["/images/screenshot_real_compact.png"],
    },
  };
}

export default async function MasukanPage() {
  const [rawContent, brand] = await Promise.all([
    getPublicPageContent<FeedbackCmsContent>("feedback.intro", DEFAULT_FEEDBACK_CONTENT),
    getGlobalBrandIdentity(),
  ]);
  const content = sanitizeFeedbackContent(rawContent);
  return <FeedbackForm content={content} brandName={brand.brandName} />;
}
