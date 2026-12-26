"use client";

import React from "react";
import { Save, Plus, Trash2, ArrowUp, ArrowDown } from "lucide-react";
import type { FooterCmsContent, FooterNavLinkItem } from "@/lib/cms/home-footer-content";

interface FooterCmsEditorProps {
  value: FooterCmsContent;
  status: "published" | "draft";
  saving: boolean;
  onChange: (next: FooterCmsContent) => void;
  onStatusChange: (status: "published" | "draft") => void;
  onSave: () => void;
}

const FOOTER_LOGO_PRESETS = ["/logo-kronabel.png", "/icon-192.png", "/images/app_icon.png"];
const FOOTER_APP_IMAGE_PRESETS = [
  "/images/screenshot_real_compact.png",
  "/images/app_preview_main.png",
  "/images/app_preview_admin.png",
];

function moveLink(items: FooterNavLinkItem[], idx: number, dir: -1 | 1): FooterNavLinkItem[] {
  const target = idx + dir;
  if (target < 0 || target >= items.length) return items;
  const next = [...items];
  [next[idx], next[target]] = [next[target], next[idx]];
  return next;
}

export function FooterCmsEditor({
  value,
  status,
  saving,
  onChange,
  onStatusChange,
  onSave,
}: FooterCmsEditorProps) {
  return (
    <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Editor Footer &amp; Identitas Merek Global</h2>
          <p className="text-xs text-slate-500">
            Sumber utama (Single Source of Truth) identitas merek pada Navbar, Footer, dan metadata global, beserta navigasi, dukungan Saweria, dan hak cipta.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <select
            aria-label="Status publikasi Footer"
            value={status}
            onChange={(e) => onStatusChange(e.target.value === "draft" ? "draft" : "published")}
            className="text-xs font-bold px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-700"
          >
            <option value="published">Published</option>
            <option value="draft">Draft</option>
          </select>
          <button
            type="button"
            onClick={onSave}
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-forest-900 hover:bg-forest-800 text-white font-bold text-xs shadow-sm transition-all disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? "Menyimpan..." : "Simpan Footer"}</span>
          </button>
        </div>
      </div>

      {/* Identitas Merek & Logo */}
      <div className="space-y-4">
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
          Identitas Merek &amp; Logo
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="footer-brand-name" className="text-xs font-bold text-slate-700 block">
              Nama Merek
            </label>
            <input
              id="footer-brand-name"
              type="text"
              value={value.brandName}
              onChange={(e) => onChange({ ...value, brandName: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="footer-brand-subtitle" className="text-xs font-bold text-slate-700 block">
              Tagline / Subjudul Merek
            </label>
            <input
              id="footer-brand-subtitle"
              type="text"
              value={value.brandSubtitle}
              onChange={(e) => onChange({ ...value, brandSubtitle: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="footer-logo-url" className="text-xs font-bold text-slate-700 block">
            Path Logo Resmi
          </label>
          <input
            id="footer-logo-url"
            type="text"
            value={value.logoUrl}
            onChange={(e) => onChange({ ...value, logoUrl: e.target.value })}
            placeholder="/logo-kronabel.png"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-mono"
          />
          <div className="flex flex-wrap gap-1.5 pt-1">
            {FOOTER_LOGO_PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => onChange({ ...value, logoUrl: p })}
                className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-mono text-slate-700"
              >
                {p}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Gambar Aplikasi */}
      <div className="space-y-4 pt-3 border-t border-slate-100">
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
          Gambar Aplikasi di Footer
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2 space-y-1.5">
            <label htmlFor="footer-app-img" className="text-xs font-bold text-slate-700 block">
              Path Gambar Aplikasi
            </label>
            <input
              id="footer-app-img"
              type="text"
              value={value.appImageUrl}
              onChange={(e) => onChange({ ...value, appImageUrl: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-mono"
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {FOOTER_APP_IMAGE_PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => onChange({ ...value, appImageUrl: p })}
                  className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-mono text-slate-700"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="footer-app-href" className="text-xs font-bold text-slate-700 block">
              Tautan Saat Gambar Diklik
            </label>
            <input
              id="footer-app-href"
              type="text"
              value={value.appImageHref}
              onChange={(e) => onChange({ ...value, appImageHref: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-mono"
            />
            <label htmlFor="footer-app-alt" className="text-xs font-bold text-slate-700 block pt-2">
              Teks Alt Gambar
            </label>
            <input
              id="footer-app-alt"
              type="text"
              value={value.appImageAlt}
              onChange={(e) => onChange({ ...value, appImageAlt: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs"
            />
          </div>
        </div>
      </div>

      {/* Kolom Dukungan Pengembang */}
      <div className="space-y-4 pt-3 border-t border-slate-100">
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
          Kolom Dukungan Pengembang
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="footer-support-title" className="text-xs font-bold text-slate-700 block">
              Judul Kolom Dukungan
            </label>
            <input
              id="footer-support-title"
              type="text"
              value={value.supportTitle}
              onChange={(e) => onChange({ ...value, supportTitle: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="footer-support-btn" className="text-xs font-bold text-slate-700 block">
              Teks Tombol Dukungan
            </label>
            <input
              id="footer-support-btn"
              type="text"
              value={value.supportButtonText}
              onChange={(e) => onChange({ ...value, supportButtonText: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="footer-saweria-url" className="text-xs font-bold text-slate-700 block">
              URL Saweria
            </label>
            <input
              id="footer-saweria-url"
              type="url"
              value={value.saweriaUrl}
              onChange={(e) => onChange({ ...value, saweriaUrl: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-mono"
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="footer-support-desc" className="text-xs font-bold text-slate-700 block">
            Deskripsi Dukungan Pengembang
          </label>
          <textarea
            id="footer-support-desc"
            rows={2}
            value={value.supportDescription}
            onChange={(e) => onChange({ ...value, supportDescription: e.target.value })}
            className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
          />
        </div>
      </div>

      {/* Navigasi Footer */}
      <div className="space-y-4 pt-3 border-t border-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
            Navigasi Footer ({value.navLinks.length} tautan)
          </h3>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...value,
                navLinks: [...value.navLinks, { name: "Link Baru", href: "/" }],
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold hover:bg-emerald-100"
          >
            <Plus className="w-3.5 h-3.5" /> Tambah Link
          </button>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="footer-nav-title" className="text-xs font-bold text-slate-700 block">
            Judul Navigasi Footer
          </label>
          <input
            id="footer-nav-title"
            type="text"
            value={value.navTitle}
            onChange={(e) => onChange({ ...value, navTitle: e.target.value })}
            className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
          />
        </div>

        <div className="space-y-2.5">
          {value.navLinks.map((link, idx) => (
            <div key={idx} className="p-3 rounded-2xl border border-slate-200 bg-slate-50/40 flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
              <input
                type="text"
                aria-label={`Label link footer ${idx + 1}`}
                placeholder="Label link"
                value={link.name}
                onChange={(e) => {
                  const next = value.navLinks.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x));
                  onChange({ ...value, navLinks: next });
                }}
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
              />
              <input
                type="text"
                aria-label={`URL link footer ${idx + 1}`}
                placeholder="/route atau https://..."
                value={link.href}
                onChange={(e) => {
                  const next = value.navLinks.map((x, i) => (i === idx ? { ...x, href: e.target.value } : x));
                  onChange({ ...value, navLinks: next });
                }}
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono"
              />
              <div className="flex items-center gap-1 self-end sm:self-auto">
                <button
                  type="button"
                  onClick={() => onChange({ ...value, navLinks: moveLink(value.navLinks, idx, -1) })}
                  disabled={idx === 0}
                  aria-label={`Naikkan link footer ${idx + 1}`}
                  className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onChange({ ...value, navLinks: moveLink(value.navLinks, idx, 1) })}
                  disabled={idx === value.navLinks.length - 1}
                  aria-label={`Turunkan link footer ${idx + 1}`}
                  className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChange({ ...value, navLinks: value.navLinks.filter((_, i) => i !== idx) })
                  }
                  aria-label={`Hapus link footer ${idx + 1}`}
                  className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Hak Cipta */}
      <div className="space-y-1.5 pt-3 border-t border-slate-100">
        <label htmlFor="footer-copyright" className="text-xs font-bold text-slate-700 block">
          Teks Hak Cipta (Copyright)
        </label>
        <input
          id="footer-copyright"
          type="text"
          value={value.copyrightText}
          onChange={(e) => onChange({ ...value, copyrightText: e.target.value })}
          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
        />
      </div>
    </div>
  );
}
