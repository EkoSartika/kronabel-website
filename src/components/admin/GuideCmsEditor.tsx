"use client";

import React, { useState } from "react";
import {
  Save,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  ChevronDown,
  ChevronRight,
  Image as ImageIcon,
} from "lucide-react";
import type {
  GuideChapterCard,
  GuideCmsContent,
  GuideSectionEntry,
} from "@/lib/cms/structured-content";

interface GuideCmsEditorProps {
  value: GuideCmsContent;
  status: "published" | "draft";
  saving: boolean;
  onChange: (next: GuideCmsContent) => void;
  onStatusChange: (status: "published" | "draft") => void;
  onSave: () => void;
}

export function GuideCmsEditor({
  value,
  status,
  saving,
  onChange,
  onStatusChange,
  onSave,
}: GuideCmsEditorProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const updateSections = (sections: GuideSectionEntry[]) => {
    onChange({ ...value, sections });
  };

  const handleAddSection = () => {
    const idx = value.sections.length + 1;
    const newSec: GuideSectionEntry = {
      id: `bab-${idx}`,
      title: `${idx}. Bab Panduan Baru`,
      subtitle: "Subjudul singkat bab panduan",
      paragraphs: ["Penjelasan ringkas panduan."],
      stepsTitle: "Langkah Penggunaan:",
      steps: ["Langkah pertama."],
    };
    const next = [...value.sections, newSec];
    updateSections(next);
    setOpenIndex(next.length - 1);
  };

  const handleMoveSection = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= value.sections.length) return;
    const next = [...value.sections];
    [next[idx], next[target]] = [next[target], next[idx]];
    updateSections(next);
    setOpenIndex(target);
  };

  const handleRemoveSection = (idx: number) => {
    updateSections(value.sections.filter((_, i) => i !== idx));
    setOpenIndex(null);
  };

  const handlePatchSection = (idx: number, patch: Partial<GuideSectionEntry>) => {
    updateSections(value.sections.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  return (
    <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Editor Panduan &amp; Dokumentasi</h2>
          <p className="text-xs text-slate-500">
            Kelola pengantar, bab, urutan bab, isi, langkah penggunaan, kartu, dan gambar pendukung.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <select
            aria-label="Status Publikasi Panduan"
            value={status}
            onChange={(e) => onStatusChange(e.target.value as "published" | "draft")}
            className="text-xs font-bold px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-slate-700"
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
            <span>{saving ? "Menyimpan..." : "Simpan Panduan"}</span>
          </button>
        </div>
      </div>

      {/* Header Pengantar */}
      <div className="space-y-4">
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-slate-700 block">Judul Halaman Panduan</label>
          <input
            type="text"
            value={value.title}
            onChange={(e) => onChange({ ...value, title: e.target.value })}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
          />
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-slate-700 block">Deskripsi Pengantar</label>
          <textarea
            rows={2}
            value={value.subtitle}
            onChange={(e) => onChange({ ...value, subtitle: e.target.value })}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none leading-relaxed"
          />
        </div>
      </div>

      {/* Daftar Bab Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
        <h3 className="text-sm font-bold text-slate-900">
          Bab Panduan ({value.sections.length})
        </h3>
        <button
          type="button"
          onClick={handleAddSection}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-900 text-xs font-bold transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Tambah Bab</span>
        </button>
      </div>

      {/* Daftar Bab Accordion */}
      <div className="space-y-3">
        {value.sections.map((sec, idx) => {
          const isExpanded = openIndex === idx;
          const cards = sec.cards || [];
          return (
            <div key={idx} className="rounded-2xl border border-slate-200 bg-slate-50/70 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-white border-b border-slate-100">
                <button
                  type="button"
                  onClick={() => setOpenIndex(isExpanded ? null : idx)}
                  className="flex items-center gap-2 text-left min-w-0 flex-1"
                >
                  {isExpanded ? (
                    <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                  )}
                  <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 shrink-0">
                    #{sec.id}
                  </span>
                  <span className="text-sm font-bold text-slate-900 truncate">{sec.title}</span>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    aria-label="Naikkan urutan bab"
                    onClick={() => handleMoveSection(idx, -1)}
                    disabled={idx === 0}
                    className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Turunkan urutan bab"
                    onClick={() => handleMoveSection(idx, 1)}
                    disabled={idx === value.sections.length - 1}
                    className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Hapus bab"
                    onClick={() => handleRemoveSection(idx)}
                    className="p-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {isExpanded && (
                <div className="p-4 sm:p-5 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-600 block">Slug / ID Anchor</label>
                      <input
                        type="text"
                        value={sec.id}
                        onChange={(e) => handlePatchSection(idx, { id: e.target.value })}
                        placeholder="contoh: instalasi"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono"
                      />
                    </div>
                    <div className="md:col-span-2 space-y-1">
                      <label className="text-[11px] font-bold text-slate-600 block">Judul Bab</label>
                      <input
                        type="text"
                        value={sec.title}
                        onChange={(e) => handlePatchSection(idx, { title: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600 block">Subjudul Bab</label>
                    <input
                      type="text"
                      value={sec.subtitle}
                      onChange={(e) => handlePatchSection(idx, { subtitle: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600 block">
                      Isi Panduan / Paragraf (pisahkan antar paragraf dengan baris baru)
                    </label>
                    <textarea
                      rows={Math.max(2, (sec.paragraphs || []).length + 1)}
                      value={(sec.paragraphs || []).join("\n")}
                      onChange={(e) => handlePatchSection(idx, { paragraphs: e.target.value.split("\n") })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs leading-relaxed"
                    />
                  </div>

                  {/* Langkah-langkah Penggunaan */}
                  <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-600 block">Judul Langkah Penggunaan</label>
                        <input
                          type="text"
                          value={sec.stepsTitle || ""}
                          onChange={(e) => handlePatchSection(idx, { stepsTitle: e.target.value })}
                          placeholder="Langkah Mengatur..."
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-600 block">Judul Langkah Tambahan (Opsional)</label>
                        <input
                          type="text"
                          value={sec.secondaryStepsTitle || ""}
                          onChange={(e) => handlePatchSection(idx, { secondaryStepsTitle: e.target.value })}
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-slate-500 block">
                          Daftar Langkah Utama (1 langkah per baris)
                        </label>
                        <textarea
                          rows={4}
                          value={(sec.steps || []).join("\n")}
                          onChange={(e) => handlePatchSection(idx, { steps: e.target.value.split("\n") })}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs leading-relaxed"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-slate-500 block">
                          Daftar Langkah Tambahan (1 langkah per baris)
                        </label>
                        <textarea
                          rows={4}
                          value={(sec.secondarySteps || []).join("\n")}
                          onChange={(e) => handlePatchSection(idx, { secondarySteps: e.target.value.split("\n") })}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs leading-relaxed"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Kotak Sorotan & Gambar Pendukung */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2">
                      <span className="text-xs font-bold text-slate-700 block">Kotak Catatan (Opsional)</span>
                      <input
                        type="text"
                        value={sec.highlightTitle || ""}
                        onChange={(e) => handlePatchSection(idx, { highlightTitle: e.target.value })}
                        placeholder="Judul catatan"
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                      />
                      <textarea
                        rows={2}
                        value={sec.highlightBody || ""}
                        onChange={(e) => handlePatchSection(idx, { highlightBody: e.target.value })}
                        placeholder="Isi catatan penting"
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                      />
                    </div>

                    <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2">
                      <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                        <ImageIcon className="w-3.5 h-3.5 text-emerald-700" />
                        Gambar Pendukung (Opsional)
                      </span>
                      <input
                        type="text"
                        value={sec.imageUrl || ""}
                        onChange={(e) => handlePatchSection(idx, { imageUrl: e.target.value })}
                        placeholder="/images/contoh.png atau /api/media/nama.png"
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-mono"
                      />
                      <input
                        type="text"
                        value={sec.imageCaption || ""}
                        onChange={(e) => handlePatchSection(idx, { imageCaption: e.target.value })}
                        placeholder="Keterangan gambar"
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                      />
                    </div>
                  </div>

                  {/* Kartu Sub-bagian / Troubleshooting */}
                  <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-700">
                        Sub-kartu / Daftar Solusi ({cards.length})
                      </span>
                      <div className="flex items-center gap-2">
                        <select
                          value={sec.cardsColumns || 1}
                          onChange={(e) =>
                            handlePatchSection(idx, { cardsColumns: Number(e.target.value) === 2 ? 2 : 1 })
                          }
                          className="px-2 py-1 rounded-lg border border-slate-200 text-[11px]"
                        >
                          <option value={1}>1 Kolom</option>
                          <option value={2}>2 Kolom</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            handlePatchSection(idx, {
                              cards: [
                                ...cards,
                                { title: "Judul Kartu Baru", description: "Deskripsi kartu.", tone: "neutral" },
                              ],
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 hover:bg-slate-100 text-xs font-bold text-slate-700"
                        >
                          <Plus className="w-3 h-3" /> Tambah Kartu
                        </button>
                      </div>
                    </div>

                    {cards.map((card, cIdx) => (
                      <div key={cIdx} className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={card.title}
                            onChange={(e) => {
                              const nextCards: GuideChapterCard[] = cards.map((c, j) =>
                                j === cIdx ? { ...c, title: e.target.value } : c
                              );
                              handlePatchSection(idx, { cards: nextCards });
                            }}
                            className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold"
                          />
                          <select
                            value={card.tone || "neutral"}
                            onChange={(e) => {
                              const tone = e.target.value as "neutral" | "amber" | "emerald";
                              const nextCards: GuideChapterCard[] = cards.map((c, j) =>
                                j === cIdx ? { ...c, tone } : c
                              );
                              handlePatchSection(idx, { cards: nextCards });
                            }}
                            className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                          >
                            <option value="neutral">Netral</option>
                            <option value="amber">Amber</option>
                            <option value="emerald">Hijau</option>
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              handlePatchSection(idx, { cards: cards.filter((_, j) => j !== cIdx) })
                            }
                            className="p-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50"
                            aria-label="Hapus kartu"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <input
                          type="text"
                          value={card.description || ""}
                          onChange={(e) => {
                            const nextCards: GuideChapterCard[] = cards.map((c, j) =>
                              j === cIdx ? { ...c, description: e.target.value } : c
                            );
                            handlePatchSection(idx, { cards: nextCards });
                          }}
                          placeholder="Deskripsi singkat (opsional)"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                        />
                        <textarea
                          rows={2}
                          value={(card.items || []).join("\n")}
                          onChange={(e) => {
                            const rawLines = e.target.value;
                            const items = rawLines ? rawLines.split("\n") : [];
                            const nextCards: GuideChapterCard[] = cards.map((c, j) =>
                              j === cIdx ? { ...c, items } : c
                            );
                            handlePatchSection(idx, { cards: nextCards });
                          }}
                          placeholder="Daftar poin (1 poin per baris, opsional)"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
