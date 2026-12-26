"use client";

import React from "react";
import { ArrowDown, ArrowUp, Plus, Save, Trash2 } from "lucide-react";
import type {
  PrivacyCmsContent,
  PrivacySectionEntry,
  PrivacySectionIcon,
} from "@/lib/cms/structured-content";

interface PrivacyCmsEditorProps {
  value: PrivacyCmsContent;
  status: "published" | "draft";
  saving: boolean;
  onChange: (next: PrivacyCmsContent) => void;
  onStatusChange: (status: "published" | "draft") => void;
  onSave: () => void;
}

const ICON_OPTIONS: Array<{ value: PrivacySectionIcon; label: string }> = [
  { value: "hard-drive", label: "Perangkat Lokal (Hard Drive)" },
  { value: "globe", label: "Website & Jaringan (Globe)" },
  { value: "download", label: "Unduhan & Distribusi (Download)" },
  { value: "heart", label: "Donasi Sukarela (Heart)" },
  { value: "shield", label: "Keamanan & Privasi (Shield)" },
  { value: "file", label: "Dokumen & Kebijakan (File)" },
];

export const PrivacyCmsEditor: React.FC<PrivacyCmsEditorProps> = ({
  value,
  status,
  saving,
  onChange,
  onStatusChange,
  onSave,
}) => {
  const updateSection = (idx: number, patch: Partial<PrivacySectionEntry>) => {
    const nextSections = value.sections.map((sec, i) => (i === idx ? { ...sec, ...patch } : sec));
    onChange({ ...value, sections: nextSections });
  };

  const addSection = () => {
    const nextIndex = value.sections.length + 1;
    const newSec: PrivacySectionEntry = {
      id: `bagian-privasi-${Date.now().toString(36)}`,
      icon: "shield",
      title: `${nextIndex}. Bagian Kebijakan Baru`,
      description: "",
      items: ["Poin kebijakan privasi baru."],
      note: "",
    };
    onChange({ ...value, sections: [...value.sections, newSec] });
  };

  const removeSection = (idx: number) => {
    onChange({ ...value, sections: value.sections.filter((_, i) => i !== idx) });
  };

  const moveSection = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= value.sections.length) return;
    const next = [...value.sections];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    onChange({ ...value, sections: next });
  };

  return (
    <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm space-y-6">
      {/* Header Editor */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Kebijakan Privasi (/privasi)</h2>
          <p className="text-xs text-slate-500">
            Kelola informasi transparansi privasi, prinsip offline-first, dan seluruh bagian kebijakan.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <select
            aria-label="Status publikasi halaman Privasi"
            value={status}
            onChange={(e) => onStatusChange(e.target.value === "draft" ? "draft" : "published")}
            className="text-xs font-bold px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-700"
          >
            <option value="published">Published</option>
            <option value="draft">Draft</option>
          </select>
          <button
            type="button"
            onClick={onSave}
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-forest-900 hover:bg-forest-800 text-white font-bold text-xs shadow-sm transition-all disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? "Menyimpan..." : "Simpan Halaman Privasi"}</span>
          </button>
        </div>
      </div>

      {/* Bagian 1: Header & Tanggal Pembaruan */}
      <div className="space-y-4">
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
          Header Halaman Privasi
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="privacy-badge" className="text-xs font-bold text-slate-700 block">
              Label Lencana Atas
            </label>
            <input
              id="privacy-badge"
              type="text"
              value={value.badge}
              onChange={(e) => onChange({ ...value, badge: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="privacy-title" className="text-xs font-bold text-slate-700 block">
              Judul Halaman
            </label>
            <input
              id="privacy-title"
              type="text"
              value={value.title}
              onChange={(e) => onChange({ ...value, title: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="privacy-updated" className="text-xs font-bold text-slate-700 block">
              Tanggal Pembaruan
            </label>
            <input
              id="privacy-updated"
              type="text"
              value={value.lastUpdated}
              onChange={(e) => onChange({ ...value, lastUpdated: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="privacy-subtitle" className="text-xs font-bold text-slate-700 block">
            Subjudul Halaman
          </label>
          <textarea
            id="privacy-subtitle"
            rows={2}
            value={value.subtitle}
            onChange={(e) => onChange({ ...value, subtitle: e.target.value })}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none leading-relaxed"
          />
        </div>
      </div>

      {/* Bagian 2: Prinsip Privasi */}
      <div className="pt-4 border-t border-slate-100 space-y-4">
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
          Kotak Prinsip Privasi
        </h3>
        <div className="space-y-1.5">
          <label htmlFor="privacy-principle-title" className="text-xs font-bold text-slate-700 block">
            Judul Prinsip Privasi
          </label>
          <input
            id="privacy-principle-title"
            type="text"
            value={value.principleTitle}
            onChange={(e) => onChange({ ...value, principleTitle: e.target.value })}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="privacy-principle-desc" className="text-xs font-bold text-slate-700 block">
            Deskripsi Prinsip Privasi
          </label>
          <textarea
            id="privacy-principle-desc"
            rows={2}
            value={value.principleDescription}
            onChange={(e) => onChange({ ...value, principleDescription: e.target.value })}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none leading-relaxed"
          />
        </div>
      </div>

      {/* Bagian 3: Daftar Bagian Kebijakan Privasi */}
      <div className="pt-4 border-t border-slate-100 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
              Daftar Bagian Kebijakan Privasi ({value.sections.length})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Setiap baris pada daftar poin mendukung format &ldquo;Judul Poin: Penjelasan&rdquo; agar tebal otomatis.
            </p>
          </div>
          <button
            type="button"
            onClick={addSection}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-xs font-bold transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Bagian</span>
          </button>
        </div>

        <div className="space-y-4">
          {value.sections.map((section, idx) => (
            <div
              key={`${section.id}-${idx}`}
              className="p-4 sm:p-5 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/70">
                <span className="text-xs font-bold text-slate-600">
                  Bagian #{idx + 1}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => moveSection(idx, -1)}
                    disabled={idx === 0}
                    aria-label={`Naikkan Bagian ${idx + 1}`}
                    className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 disabled:opacity-40"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveSection(idx, 1)}
                    disabled={idx === value.sections.length - 1}
                    aria-label={`Turunkan Bagian ${idx + 1}`}
                    className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 disabled:opacity-40"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeSection(idx)}
                    aria-label={`Hapus Bagian ${idx + 1}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-semibold"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="md:col-span-2 space-y-1">
                  <label
                    htmlFor={`privacy-sec-title-${idx}`}
                    className="text-xs font-semibold text-slate-700 block"
                  >
                    Judul Bagian
                  </label>
                  <input
                    id={`privacy-sec-title-${idx}`}
                    type="text"
                    value={section.title}
                    onChange={(e) => updateSection(idx, { title: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor={`privacy-sec-icon-${idx}`}
                    className="text-xs font-semibold text-slate-700 block"
                  >
                    Ikon Bagian
                  </label>
                  <select
                    id={`privacy-sec-icon-${idx}`}
                    value={section.icon}
                    onChange={(e) =>
                      updateSection(idx, { icon: e.target.value as PrivacySectionIcon })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                  >
                    {ICON_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`privacy-sec-desc-${idx}`}
                  className="text-xs font-semibold text-slate-700 block"
                >
                  Deskripsi / Paragraf Pembuka
                </label>
                <textarea
                  id={`privacy-sec-desc-${idx}`}
                  rows={2}
                  value={section.description}
                  onChange={(e) => updateSection(idx, { description: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none leading-relaxed"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`privacy-sec-items-${idx}`}
                  className="text-xs font-semibold text-slate-700 block"
                >
                  Daftar Poin (1 poin per baris)
                </label>
                <textarea
                  id={`privacy-sec-items-${idx}`}
                  rows={Math.max(3, Math.min(8, section.items.length + 1))}
                  value={section.items.join("\n")}
                  onChange={(e) =>
                    updateSection(idx, {
                      items: e.target.value.split(/\r?\n/),
                    })
                  }
                  onBlur={(e) =>
                    updateSection(idx, {
                      items: e.target.value
                        .split(/\r?\n/)
                        .map((line) => line.trim())
                        .filter((line) => line.length > 0),
                    })
                  }
                  placeholder="Satu baris per poin..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none leading-relaxed"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`privacy-sec-note-${idx}`}
                  className="text-xs font-semibold text-slate-700 block"
                >
                  Isi Tambahan / Catatan Bawah (Opsional)
                </label>
                <textarea
                  id={`privacy-sec-note-${idx}`}
                  rows={2}
                  value={section.note || ""}
                  onChange={(e) => updateSection(idx, { note: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none leading-relaxed"
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Bagian 4: Penutup & Kontak Privasi */}
      <div className="pt-4 border-t border-slate-100 space-y-4">
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
          Kotak Penutup (Pertanyaan Privasi)
        </h3>
        <div className="space-y-1.5">
          <label htmlFor="privacy-closing-title" className="text-xs font-bold text-slate-700 block">
            Judul Penutup
          </label>
          <input
            id="privacy-closing-title"
            type="text"
            value={value.closingTitle}
            onChange={(e) => onChange({ ...value, closingTitle: e.target.value })}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="privacy-closing-desc" className="text-xs font-bold text-slate-700 block">
            Isi Keterangan Penutup
          </label>
          <textarea
            id="privacy-closing-desc"
            rows={2}
            value={value.closingDescription}
            onChange={(e) => onChange({ ...value, closingDescription: e.target.value })}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none leading-relaxed"
          />
        </div>
      </div>
    </div>
  );
};
