import { cache } from "react";
import type { Metadata } from "next";
import { SITE_CONFIG } from "@/config/site";
import { getPublicPageContent } from "@/lib/cms/public-content";
import {
  DEFAULT_FOOTER_CONTENT,
  sanitizeFooterContent,
  type FooterCmsContent,
} from "@/lib/cms/home-footer-content";
import {
  DEFAULT_DOWNLOAD_CONTENT,
  DEFAULT_SUPPORT_CONTENT,
  sanitizeDownloadContent,
  sanitizeSupportContent,
  type DownloadCmsContent,
  type SupportCmsContent,
} from "@/lib/cms/structured-content";

/**
 * Single Source of Truth identitas merek global website (`footer.general`).
 * Di-deduplikasi per request via React `cache()` sehingga RootLayout,
 * generateMetadata(), Navbar, Footer, JsonLd, dan halaman sub-rute berbagi 1 pembacaan D1.
 */
export const getGlobalBrandIdentity = cache(async (): Promise<FooterCmsContent> => {
  const raw = await getPublicPageContent("footer.general", DEFAULT_FOOTER_CONTENT);
  return sanitizeFooterContent(raw);
});

export const getGlobalDownloadConfig = cache(async (): Promise<DownloadCmsContent> => {
  const raw = await getPublicPageContent("download.header", DEFAULT_DOWNLOAD_CONTENT);
  return sanitizeDownloadContent(raw);
});

export const getGlobalSupportConfig = cache(async (): Promise<SupportCmsContent> => {
  const raw = await getPublicPageContent("support.intro", DEFAULT_SUPPORT_CONTENT);
  return sanitizeSupportContent(raw);
});

/**
 * Membangun objek `openGraph` konsisten agar `og:site_name`, `og:type`, dan `og:locale`
 * dari `footer.general` tidak tertimpa oleh definisi `openGraph` per-halaman Next.js.
 */
export function buildPublicOpenGraph(params: {
  brandName: string;
  title: string;
  description: string;
  url: string;
  imageAlt: string;
}): NonNullable<Metadata["openGraph"]> {
  return {
    type: "website",
    locale: "id_ID",
    siteName: params.brandName,
    title: params.title,
    description: params.description,
    url: params.url,
    images: [
      {
        url: "/images/screenshot_real_compact.png",
        width: 1280,
        height: 720,
        alt: params.imageAlt,
      },
    ],
  };
}
