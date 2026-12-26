"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Globe, Info, Lock } from "lucide-react";
import { SITE_CONFIG } from "@/config/site";

export default function AdminSettingsPage() {
  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
          Konfigurasi Teknis &amp; Pemusatan CMS
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Pengelolaan konten, rilis installer, dukungan Saweria, dan identitas footer telah disatukan di{" "}
          <strong>Kelola Konten</strong> tanpa pengaturan ganda.
        </p>
      </div>

      {/* Pengalihan ke Kelola Konten */}
      <div className="bg-emerald-50/70 rounded-3xl border border-emerald-200 p-6 space-y-4">
        <div className="flex items-start gap-3">
          <Info className="w-5 h-5 text-emerald-800 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h2 className="text-base font-bold text-emerald-950">
              Menu Pengaturan Harian Dipindahkan ke Kelola Konten
            </h2>
            <p className="text-xs sm:text-sm text-emerald-900/90 leading-relaxed">
              Untuk mencegah data ganda antara <code className="font-mono bg-white/70 px-1 rounded">site_settings</code>{" "}
              dan <code className="font-mono bg-white/70 px-1 rounded">site_content</code>, seluruh pengeditan harian
              kini dikelola langsung melalui editor 9 tab:
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <Link
            href="/admin/konten?tab=beranda"
            className="flex items-center justify-between px-4 py-3 rounded-2xl bg-white border border-emerald-200 hover:border-emerald-400 text-xs font-bold text-slate-800 transition-colors"
          >
            <span>Identitas Hero &amp; Beranda</span>
            <ArrowRight className="w-4 h-4 text-emerald-700" />
          </Link>
          <Link
            href="/admin/konten?tab=unduh"
            className="flex items-center justify-between px-4 py-3 rounded-2xl bg-white border border-emerald-200 hover:border-emerald-400 text-xs font-bold text-slate-800 transition-colors"
          >
            <span>Rilis, SHA-256 &amp; Installer (Unduh)</span>
            <ArrowRight className="w-4 h-4 text-emerald-700" />
          </Link>
          <Link
            href="/admin/konten?tab=dukungan"
            className="flex items-center justify-between px-4 py-3 rounded-2xl bg-white border border-emerald-200 hover:border-emerald-400 text-xs font-bold text-slate-800 transition-colors"
          >
            <span>Status Dukungan &amp; Saweria (Dukungan)</span>
            <ArrowRight className="w-4 h-4 text-emerald-700" />
          </Link>
          <Link
            href="/admin/konten?tab=footer"
            className="flex items-center justify-between px-4 py-3 rounded-2xl bg-white border border-emerald-200 hover:border-emerald-400 text-xs font-bold text-slate-800 transition-colors"
          >
            <span>Identitas Merek &amp; Navigasi (Footer)</span>
            <ArrowRight className="w-4 h-4 text-emerald-700" />
          </Link>
        </div>
      </div>

      {/* Konfigurasi Teknis Read-Only */}
      <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-2xs space-y-4">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-slate-700" />
            <h2 className="text-sm font-bold text-slate-900">Konfigurasi Infrastruktur Tetap (Read-Only)</h2>
          </div>
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-semibold">
            <Lock className="w-3 h-3" />
            Terkunci
          </span>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="readonly-prod-domain" className="block text-xs font-semibold text-slate-700">
            Domain Produksi Resmi
          </label>
          <input
            id="readonly-prod-domain"
            type="url"
            value={SITE_CONFIG.siteUrl}
            readOnly
            className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 font-mono text-slate-700 cursor-not-allowed"
          />
          <p className="text-xs text-slate-500">
            Konfigurasi canonical URL, CORS, Cloudflare Access, dan SSL DNS dikelola pada level infrastruktur Worker.
          </p>
        </div>
      </div>
    </div>
  );
}
