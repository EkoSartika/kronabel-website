import React from "react";
import { SITE_CONFIG } from "@/config/site";
import { getGlobalBrandIdentity, getGlobalDownloadConfig } from "@/lib/cms/global-config";

function buildStructuredData(params: {
  brandName: string;
  brandSubtitle: string;
  logoUrl: string;
  latestVersion: string;
  downloadUrl: string;
  installerSize: string;
}) {
  const { brandName, brandSubtitle, logoUrl, latestVersion, downloadUrl, installerSize } = params;
  const resolvedLogoUrl = logoUrl.startsWith("https://")
    ? logoUrl
    : `${SITE_CONFIG.siteUrl}${logoUrl.startsWith("/") ? logoUrl : `/${logoUrl}`}`;

  return [
    // 1. SoftwareApplication Schema
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      "name": brandName,
      "alternateName": `${brandSubtitle} ${brandName}`,
      "operatingSystem": SITE_CONFIG.targetOS,
      "applicationCategory": "EducationalApplication",
      "applicationSubCategory": "School Bell Scheduler",
      "softwareVersion": latestVersion,
      "datePublished": "2026-12-23",
      "inLanguage": "id-ID",
      "offers": {
        "@type": "Offer",
        "price": "0",
        "priceCurrency": "IDR",
        "availability": "https://schema.org/InStock",
      },
      "description":
        "Aplikasi bel sekolah otomatis desktop Windows untuk membunyikan jadwal pelajaran secara presisi, handal, dan bekerja 100% offline.",
      "downloadUrl": downloadUrl,
      "fileFormat": "application/x-msdownload",
      "fileSize": installerSize,
      "screenshot": `${SITE_CONFIG.siteUrl}/images/screenshot_real_compact.png`,
      "url": SITE_CONFIG.siteUrl,
      "author": {
        "@type": "Organization",
        "name": brandName,
        "url": SITE_CONFIG.siteUrl,
      },
    },
    // 2. Organization Schema
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      "name": brandName,
      "url": SITE_CONFIG.siteUrl,
      "logo": resolvedLogoUrl,
      "description":
        "Pengembang perangkat lunak bel sekolah otomatis Windows gratis dan mandiri untuk institusi pendidikan di Indonesia.",
    },
    // 3. WebSite Schema
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      "name": brandName,
      "url": SITE_CONFIG.siteUrl,
      "inLanguage": "id-ID",
      "description": SITE_CONFIG.description,
    },
  ];
}

const SERIALIZED_STRUCTURED_DATA = JSON.stringify(
  buildStructuredData({
    brandName: SITE_CONFIG.brandName,
    brandSubtitle: SITE_CONFIG.brandSubtitle,
    logoUrl: "/logo-kronabel.png",
    latestVersion: SITE_CONFIG.release.latestVersion,
    downloadUrl: SITE_CONFIG.release.installer.downloadUrl,
    installerSize: SITE_CONFIG.release.installer.size,
  })
);

export async function JsonLd() {
  const [brand, download] = await Promise.all([
    getGlobalBrandIdentity(),
    getGlobalDownloadConfig(),
  ]);

  const isDefault =
    brand.brandName === SITE_CONFIG.brandName &&
    brand.brandSubtitle === SITE_CONFIG.brandSubtitle &&
    brand.logoUrl === "/logo-kronabel.png" &&
    download.latestVersion === SITE_CONFIG.release.latestVersion &&
    download.installerDownloadUrl === SITE_CONFIG.release.installer.downloadUrl &&
    download.installerSize === SITE_CONFIG.release.installer.size;

  const serialized = isDefault
    ? SERIALIZED_STRUCTURED_DATA
    : JSON.stringify(
        buildStructuredData({
          brandName: brand.brandName,
          brandSubtitle: brand.brandSubtitle || SITE_CONFIG.brandSubtitle,
          logoUrl: brand.logoUrl || "/logo-kronabel.png",
          latestVersion: download.latestVersion,
          downloadUrl: download.installerDownloadUrl,
          installerSize: download.installerSize,
        })
      );

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: serialized,
      }}
    />
  );
}
