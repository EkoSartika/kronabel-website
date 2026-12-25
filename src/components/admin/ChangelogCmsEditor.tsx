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
  Sparkles,
  ArrowUpDown,
} from "lucide-react";
import type {
  ChangelogBadgeTone,
  ChangelogCmsContent,
  ChangelogVersionEntry,
} from "@/lib/cms/structured-content";

interface ChangelogCmsEditorProps {
  value: ChangelogCmsContent;
  status: "published" | "draft";
  saving: boolean;
  onChange: (next: ChangelogCmsContent) => void;
  onStatusChange: (status: "published" | "draft") => void;
  onSave: () => void;
}

function compareSemverDesc(a: string, b: string): number {
  const pa = a.split(".").map((n) => parseInt(n.replace(/[^0-9]/g, ""), 10) || 0);
  const pb = b.split(".").map((n) => parseInt(n.replace(/[^0-9]/g, ""), 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const diff = (pb[i] ?? 0) - (pa[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function ChangelogCmsEditor({
  value,
  status,
  saving,
  onChange,
  onStatusChange,
  onSave,
}: ChangelogCmsEditorProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const updateVersions = (versions: ChangelogVersionEntry[]) => {
    const latest = versions.find((v) => v.isLatest) || versions[0];
    onChange({
      ...value,
      latestVersion: latest?.version || value.latestVersion,
      latestDate: latest?.date || value.latestDate,
      versions,
    });
  };

  const handleAddVersion = () => {
    const newVersion: ChangelogVersionEntry = {
      version: "1.2.6",
      date: "Tanggal Rilis",
      badge: "Stabil",
      badgeTone: "stable",
      isLatest: false,
      title: "Judul Pembaruan Baru",
      summary: "Ringkasan pembaruan aplikasi.",
      changes: [{ category: "Pembaruan Utama", items: ["Rincian perubahan pertama."] }],
    };
    const next = [newVersion, ...value.versions];
    updateVersions(next);
    setOpenIndex(0);
  };

  const handleMoveVersion = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= value.versions.length) return;
    const next = [...value.versions];
    [next[idx], next[target]] = [next[target], next[idx]];
    updateVersions(next);
    setOpenIndex(target);
  };

  const handleSortBySemver = () => {
    const next = [...value.versions].sort((a, b) => compareSemverDesc(a.version, b.version));
    updateVersions(next);
    setOpenIndex(0);
  };

  const handleRemoveVersion = (idx: number) => {
    const next = value.versions.filter((_, i) => i !== idx);
    updateVersions(next);
    setOpenIndex(null);
  };

  const handlePatchVersion = (idx: number, patch: Partial<ChangelogVersionEntry>) => {
    const next = value.versions.map((v, i) => (i === idx ? { ...v, ...patch } : v));
    updateVersions(next);
  };

  const handleSetLatest = (idx: number) => {
    const next = value.versions.map((v, i) => ({
      ...v,
      isLatest: i === idx,
      badge: i === idx ? v.badge || "Rilis Terbaru (Stabil)" : v.isLatest ? "Stabil" : v.badge,
      badgeTone: (i === idx ? "latest" : v.badgeTone === "latest" ? "stable" : v.badgeTone) as ChangelogBadgeTone,
    }));
    updateVersions(next);
  };

  return (
    <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Riwayat Versi &amp; Catatan Rilis</h2>
          <p className="text-xs text-slate-500">
            Kelola pengantar, daftar versi, kelompok perubahan, status rilis terbaru, dan urutannya.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <select
            aria-label="Status Publikasi Riwayat Versi"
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
            <span>{saving ? "Menyimpan..." : "Simpan Riwayat Versi"}</span>
          </button>
        </div>
      </div>

      {/* Intro & Footer */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-slate-700 block">Judul Halaman Changelog</label>
          <input
            type="text"
            value={value.title}
            onChange={(e) => onChange({ ...value, title: e.target.value })}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
          />
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-slate-700 block">Catatan Kaki (Footer Note)</label>
          <input
            type="text"
            value={value.footerNote}
            onChange={(e) => onChange({ ...value, footerNote: e.target.value })}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
          />
        </div>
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

      {/* Version List Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
        <h3 className="text-sm font-bold text-slate-900">
          Daftar Versi ({value.versions.length})
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSortBySemver}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold transition-colors"
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            <span>Urutkan Terbaru &rarr; Terlama</span>
          </button>
          <button
            type="button"
            onClick={handleAddVersion}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-900 text-xs font-bold transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Versi</span>
          </button>
        </div>
      </div>

      {/* Versions Accordion */}
      <div className="space-y-3">
        {value.versions.map((ver, idx) => {
          const isExpanded = openIndex === idx;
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
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-emerald-800 text-amber-300 shrink-0">
                    v{ver.version}
                  </span>
                  <span className="text-sm font-bold text-slate-900 truncate">{ver.title}</span>
                  {ver.isLatest && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-900 shrink-0">
                      <Sparkles className="w-3 h-3" /> Terbaru
                    </span>
                  )}
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!ver.isLatest && (
                    <button
                      type="button"
                      onClick={() => handleSetLatest(idx)}
                      className="px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-[11px] font-bold hover:bg-emerald-100"
                    >
                      Tandai Terbaru
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="Naikkan urutan versi"
                    onClick={() => handleMoveVersion(idx, -1)}
                    disabled={idx === 0}
                    className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Turunkan urutan versi"
                    onClick={() => handleMoveVersion(idx, 1)}
                    disabled={idx === value.versions.length - 1}
                    className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Hapus versi"
                    onClick={() => handleRemoveVersion(idx)}
                    className="p-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {isExpanded && (
                <div className="p-4 sm:p-5 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-600 block">Nomor Versi</label>
                      <input
                        type="text"
                        value={ver.version}
                        onChange={(e) => handlePatchVersion(idx, { version: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-600 block">Tanggal Rilis</label>
                      <input
                        type="text"
                        value={ver.date}
                        onChange={(e) => handlePatchVersion(idx, { date: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-600 block">Label Status (Badge)</label>
                      <input
                        type="text"
                        value={ver.badge}
                        onChange={(e) => handlePatchVersion(idx, { badge: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-600 block">Gaya Status</label>
                      <select
                        value={ver.badgeTone}
                        onChange={(e) =>
                          handlePatchVersion(idx, { badgeTone: e.target.value as ChangelogBadgeTone })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                      >
                        <option value="latest">Terbaru (Hijau)</option>
                        <option value="stable">Stabil (Abu)</option>
                        <option value="feature">Fitur (Kuning)</option>
                        <option value="foundation">Fondasi (Abu)</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600 block">Judul Pembaruan</label>
                    <input
                      type="text"
                      value={ver.title}
                      onChange={(e) => handlePatchVersion(idx, { title: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600 block">Ringkasan Pembaruan</label>
                    <textarea
                      rows={2}
                      value={ver.summary}
                      onChange={(e) => handlePatchVersion(idx, { summary: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs leading-relaxed"
                    />
                  </div>

                  {/* Kelompok Perubahan */}
                  <div className="space-y-3 pt-2 border-t border-slate-200">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-700">
                        Kelompok Perubahan ({ver.changes.length})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handlePatchVersion(idx, {
                            changes: [...ver.changes, { category: "Kategori Baru", items: ["Rincian baru"] }],
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-xs font-bold text-slate-700"
                      >
                        <Plus className="w-3 h-3" /> Tambah Kelompok
                      </button>
                    </div>

                    {ver.changes.map((group, gIdx) => (
                      <div key={gIdx} className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2.5">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={group.category}
                            onChange={(e) => {
                              const nextGroups = ver.changes.map((g, j) =>
                                j === gIdx ? { ...g, category: e.target.value } : g
                              );
                              handlePatchVersion(idx, { changes: nextGroups });
                            }}
                            placeholder="Nama Kelompok Perubahan"
                            className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-800"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const nextGroups = ver.changes.filter((_, j) => j !== gIdx);
                              handlePatchVersion(idx, { changes: nextGroups });
                            }}
                            className="p-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50"
                            aria-label="Hapus kelompok"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[11px] font-semibold text-slate-500 block">
                            Daftar Rincian (satu poin per baris)
                          </label>
                          <textarea
                            rows={Math.max(2, group.items.length + 1)}
                            value={group.items.join("\n")}
                            onChange={(e) => {
                              const items = e.target.value.split("\n");
                              const nextGroups = ver.changes.map((g, j) =>
                                j === gIdx ? { ...g, items } : g
                              );
                              handlePatchVersion(idx, { changes: nextGroups });
                            }}
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs leading-relaxed font-sans"
                          />
                        </div>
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
