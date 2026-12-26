import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { DonationSupportPopup } from "@/components/DonationSupportPopup";
import { JsonLd } from "@/components/JsonLd";
import { SITE_CONFIG } from "@/config/site";
import {
  getGlobalBrandIdentity,
  getGlobalDownloadConfig,
  getGlobalSupportConfig,
} from "@/lib/cms/global-config";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

// Single Source of Truth identitas merek global berasal dari CMS "footer.general"
export async function generateMetadata(): Promise<Metadata> {
  const brand = await getGlobalBrandIdentity();
  const brandName = brand.brandName || SITE_CONFIG.brandName;
  const brandSubtitle = brand.brandSubtitle || SITE_CONFIG.brandSubtitle;
  const logoUrl = brand.logoUrl || "/logo-kronabel.png";

  return {
    metadataBase: new URL(SITE_CONFIG.siteUrl),
    title: {
      default: `${brandName} — ${brandSubtitle} Windows (Gratis & Offline)`,
      template: `%s | ${brandName}`,
    },
    description: `${brandSubtitle} untuk PC Windows 10 & 11 (64-bit). ${SITE_CONFIG.description}`,
    keywords: [
      "aplikasi bel sekolah otomatis",
      "software bel sekolah otomatis",
      "aplikasi bel sekolah gratis",
      "bel sekolah otomatis Windows",
      "aplikasi bel sekolah offline",
      "download aplikasi bel sekolah",
      "bel sekolah otomatis",
      "jadwal bel sekolah",
      "bel sekolah MP3 WAV",
      brandName,
    ],
    authors: [{ name: SITE_CONFIG.author }],
    creator: SITE_CONFIG.author,
    publisher: brandName,
    formatDetection: {
      email: false,
      address: false,
      telephone: false,
    },
    alternates: {
      canonical: SITE_CONFIG.siteUrl,
    },
    icons: {
      icon: [
        { url: "/favicon.ico", sizes: "any" },
        { url: "/icon-48.png", sizes: "48x48", type: "image/png" },
        { url: "/icon-96.png", sizes: "96x96", type: "image/png" },
        { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
        { url: "/logo-kronabel.png", type: "image/png" },
      ],
      shortcut: "/favicon.ico",
      apple: [
        { url: "/apple-icon.png", sizes: "180x180", type: "image/png" },
        { url: "/logo-kronabel.png" },
      ],
    },
    openGraph: {
      type: "website",
      locale: "id_ID",
      url: SITE_CONFIG.siteUrl,
      siteName: brandName,
      title: `${brandName} — ${brandSubtitle} Windows`,
      description: `Download ${brandName}, software bel sekolah otomatis gratis untuk Windows 10 & 11 (64-bit). 100% offline, presisi, mendukung MP3/WAV, dan tanpa biaya langganan.`,
      images: [
        {
          url: "/images/screenshot_real_compact.png",
          width: 1280,
          height: 720,
          alt: `Antarmuka Aplikasi Bel Sekolah Otomatis ${brandName} Windows`,
        },
        {
          url: logoUrl,
          width: 1254,
          height: 1254,
          alt: `Logo Resmi ${brandName}`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: `${brandName} — ${brandSubtitle} Windows`,
      description: `Software bel sekolah otomatis gratis untuk Windows 10 & 11 (64-bit). Bekerja 100% offline, praktis, dan tanpa biaya langganan.`,
      images: ["/images/screenshot_real_compact.png"],
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-video-preview": -1,
        "max-image-preview": "large",
        "max-snippet": -1,
      },
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [footerContent, downloadContent, supportContent] = await Promise.all([
    getGlobalBrandIdentity(),
    getGlobalDownloadConfig(),
    getGlobalSupportConfig(),
  ]);
  const supportEnabled = supportContent.supportStatus !== "inactive";

  return (
    <html lang="id" className={`scroll-smooth ${inter.variable}`}>
      <head>
        {/* Google AdSense */}
        <script
          async
          src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-2430722067128619"
          crossOrigin="anonymous"
        />
        <JsonLd />
      </head>
      <body className="min-h-screen bg-ivory-50 text-slate-800 antialiased flex flex-col justify-between selection:bg-gold-200 selection:text-gold-900">
        <Navbar
          brandName={footerContent.brandName}
          brandSubtitle={footerContent.brandSubtitle}
          logoUrl={footerContent.logoUrl}
          latestVersion={downloadContent.latestVersion}
          supportEnabled={supportEnabled}
        />
        <main className="flex-grow">{children}</main>
        <Footer content={footerContent} />
        <DonationSupportPopup
          enabled={supportEnabled}
          saweriaUrl={supportContent.saweriaUrl}
          brandName={footerContent.brandName}
        />
      </body>
    </html>
  );
}
