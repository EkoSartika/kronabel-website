"use client";

import React from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandLogo } from "@/components/BrandLogo";
import {
  DEFAULT_FOOTER_CONTENT,
  sanitizeFooterContent,
  type FooterCmsContent,
} from "@/lib/cms/home-footer-content";
import { Heart } from "lucide-react";

interface FooterProps {
  content?: Partial<FooterCmsContent>;
}

export const Footer: React.FC<FooterProps> = ({ content }) => {
  const pathname = usePathname();

  if (pathname?.startsWith("/admin")) {
    return null;
  }

  const cms = content ? sanitizeFooterContent(content) : DEFAULT_FOOTER_CONTENT;

  return (
    <footer className="border-t border-forest-900/10 bg-ivory-muted pt-14 pb-10 text-slate-600">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-4 lg:gap-12">
          {/* Kolom 1: Identitas Merek & Gambar Aplikasi */}
          <div className="md:col-span-2 space-y-4">
            <BrandLogo
              size="md"
              brandName={cms.brandName}
              brandSubtitle={cms.brandSubtitle}
              logoSrc={cms.logoUrl}
            />

            <div className="pt-2">
              <Link
                href={cms.appImageHref || "/unduh"}
                className="group block overflow-hidden rounded-xl border border-forest-900/15 bg-white p-1.5 shadow-sm transition-all hover:border-forest-900/30 hover:shadow-md max-w-sm"
              >
                <div className="relative aspect-[16/9] w-full overflow-hidden rounded-lg bg-forest-950">
                  <Image
                    src={cms.appImageUrl}
                    alt={cms.appImageAlt}
                    fill
                    sizes="(max-width: 768px) 100vw, 380px"
                    className="object-cover object-top transition-transform duration-300 group-hover:scale-105"
                  />
                </div>
              </Link>
            </div>
          </div>

          {/* Kolom 2: Navigasi Footer */}
          <div>
            <h4 className="text-xs font-black uppercase tracking-wider text-forest-950">
              {cms.navTitle}
            </h4>
            <ul className="mt-4 space-y-2.5 text-sm font-medium">
              {cms.navLinks.map((link, idx) => (
                <li key={`${link.href}-${idx}`}>
                  <Link href={link.href} className="hover:text-forest-900 transition-colors">
                    {link.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Kolom 3: Dukungan Pengembang */}
          <div>
            <h4 className="text-xs font-black uppercase tracking-wider text-forest-950">
              {cms.supportTitle}
            </h4>
            {cms.supportDescription && (
              <p className="mt-4 text-xs leading-relaxed text-slate-600">
                {cms.supportDescription}
              </p>
            )}
            <div className="mt-4">
              <a
                href={cms.saweriaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-gold-600/30 bg-gold-100/80 px-3.5 py-2 text-xs font-bold text-gold-900 hover:bg-gold-200 transition-all shadow-sm"
              >
                <Heart className="h-3.5 w-3.5 fill-gold-600 text-gold-600" />
                <span>{cms.supportButtonText}</span>
              </a>
            </div>
          </div>
        </div>

        {/* Hak Cipta */}
        <div className="mt-12 border-t border-slate-200/80 pt-6 text-xs text-slate-500">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <p>{cms.copyrightText}</p>
          </div>
        </div>
      </div>
    </footer>
  );
};
