"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Heart, X } from "lucide-react";
import {
  DONATION_POPUP_COPY,
  getSafeDonationUrl,
  markDonationPopupSeen,
  shouldShowDonationPopup,
} from "@/lib/ui/donation-popup";

// Penanda modul in-memory mencegah kemunculan ulang saat navigasi SPA jika sessionStorage dibatasi
let hasShownInSessionMemory = false;

export function resetDonationPopupMemoryForTests(): void {
  hasShownInSessionMemory = false;
}

function getSafeSessionStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export const DonationSupportPopup: React.FC<{
  enabled?: boolean;
  saweriaUrl?: string;
  brandName?: string;
}> = ({ enabled = true, saweriaUrl, brandName }) => {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const storage = getSafeSessionStorage();
    if (
      !shouldShowDonationPopup({
        pathname,
        storage,
        shownInMemory: hasShownInSessionMemory,
      })
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      const currentStorage = getSafeSessionStorage();
      if (
        !shouldShowDonationPopup({
          pathname,
          storage: currentStorage,
          shownInMemory: hasShownInSessionMemory,
        })
      ) {
        return;
      }

      hasShownInSessionMemory = true;
      markDonationPopupSeen(currentStorage);
      previousFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setIsOpen(true);
    }, 350);

    return () => {
      window.clearTimeout(timer);
    };
  }, [pathname, enabled]);

  useEffect(() => {
    if (!isOpen) return;

    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        markDonationPopupSeen(getSafeSessionStorage());
        hasShownInSessionMemory = true;
        setIsOpen(false);
        previousFocusRef.current?.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const handleDismiss = () => {
    hasShownInSessionMemory = true;
    markDonationPopupSeen(getSafeSessionStorage());
    setIsOpen(false);
    previousFocusRef.current?.focus();
  };

  if (!enabled || pathname?.startsWith("/admin") || !isOpen) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center p-3 sm:items-center sm:p-4">
      {/* Lapisan latar belakang non-intrusif; klik untuk menutup */}
      <div
        aria-hidden="true"
        onClick={handleDismiss}
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px] transition-opacity motion-reduce:transition-none"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="donation-popup-title"
        aria-describedby="donation-popup-desc"
        className="relative z-10 max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-gold-600/35 bg-white p-5 shadow-2xl ring-1 ring-black/5 transition-all motion-reduce:transition-none motion-reduce:animate-none sm:rounded-3xl sm:p-7"
      >
        {/* Tombol Tutup X */}
        <button
          ref={closeButtonRef}
          type="button"
          onClick={handleDismiss}
          aria-label={DONATION_POPUP_COPY.closeAriaLabel}
          className="absolute right-3 top-3 inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-forest-700 motion-reduce:transition-none"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Konten Utama */}
        <div className="space-y-4 pr-6">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-900">
            <Heart className="h-3.5 w-3.5 fill-amber-600 text-amber-600" />
            <span>{DONATION_POPUP_COPY.badge}</span>
          </div>

          <h2
            id="donation-popup-title"
            className="text-xl font-extrabold tracking-tight text-forest-950 sm:text-2xl"
          >
            {brandName ? `Dukung Pengembangan ${brandName}` : DONATION_POPUP_COPY.title}
          </h2>
        </div>

        <p
          id="donation-popup-desc"
          className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-[15px]"
        >
          {DONATION_POPUP_COPY.message}
        </p>

        {/* Tombol Aksi */}
        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row-reverse sm:items-center sm:gap-3">
          <a
            href={getSafeDonationUrl(saweriaUrl)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleDismiss}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-sm transition-colors hover:bg-amber-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 motion-reduce:transition-none sm:flex-1"
          >
            <Heart className="h-4 w-4 fill-slate-950 text-slate-950" />
            <span>{DONATION_POPUP_COPY.ctaLabel}</span>
            <ArrowUpRight className="h-4 w-4 text-slate-950" />
          </a>

          <button
            type="button"
            onClick={handleDismiss}
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-950 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 motion-reduce:transition-none sm:w-auto"
          >
            {DONATION_POPUP_COPY.dismissLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
