import React from "react";
import Link from "next/link";
import Image from "next/image";
import { SITE_CONFIG } from "@/config/site";

interface BrandLogoProps {
  className?: string;
  showBadge?: boolean;
  size?: "sm" | "md" | "lg";
  brandName?: string;
  brandSubtitle?: string;
  logoSrc?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  className = "",
  showBadge = true,
  size = "md",
  brandName = SITE_CONFIG.brandName,
  brandSubtitle = SITE_CONFIG.brandSubtitle,
  logoSrc = "/logo-kronabel.png",
}) => {
  const pixelSizes = {
    sm: 32,
    md: 40,
    lg: 48,
  };

  const iconClasses = {
    sm: "w-8 h-8",
    md: "w-10 h-10",
    lg: "w-12 h-12",
  };

  const textSizes = {
    sm: "text-lg",
    md: "text-xl",
    lg: "text-2xl",
  };

  return (
    <Link
      href="/"
      className={`inline-flex items-center gap-2.5 font-bold tracking-tight text-forest-900 transition-opacity hover:opacity-90 ${className}`}
    >
      <div className={`relative ${iconClasses[size]} shrink-0 flex items-center justify-center drop-shadow-sm`}>
        {logoSrc === "/logo-kronabel.png" ? (
          <Image
            src="/logo-kronabel.png"
            alt={`Logo Resmi ${brandName}`}
            width={pixelSizes[size]}
            height={pixelSizes[size]}
            className="h-full w-full object-contain"
            priority
          />
        ) : (
          <Image
            src={logoSrc}
            alt={`Logo Resmi ${brandName}`}
            width={pixelSizes[size]}
            height={pixelSizes[size]}
            className="h-full w-full object-contain"
            priority
          />
        )}
      </div>

      <div className="flex flex-col">
        <span className={`font-black tracking-wider text-forest-950 ${textSizes[size]}`}>
          {brandName}
        </span>
        {showBadge && brandSubtitle && (
          <span className="hidden text-[10px] font-medium tracking-normal text-slate-500 sm:inline-block">
            {brandSubtitle}
          </span>
        )}
      </div>
    </Link>
  );
};
