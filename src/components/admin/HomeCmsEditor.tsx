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
} from "lucide-react";
import type {
  HomeAdvantageTone,
  HomeAdvantagesCmsContent,
  HomeCardIcon,
  HomeCtaBottomCmsContent,
  HomeFaqCmsContent,
  HomeFeaturesCmsContent,
  HomeHeroCmsContent,
  HomeRequirementsCmsContent,
  HomeStepsCmsContent,
} from "@/lib/cms/home-footer-content";

type PublishStatus = "published" | "draft";

export interface HomeSectionStates {
  hero: { data: HomeHeroCmsContent; status: PublishStatus };
  advantages: { data: HomeAdvantagesCmsContent; status: PublishStatus };
  features: { data: HomeFeaturesCmsContent; status: PublishStatus };
  steps: { data: HomeStepsCmsContent; status: PublishStatus };
  requirements: { data: HomeRequirementsCmsContent; status: PublishStatus };
  faq: { data: HomeFaqCmsContent; status: PublishStatus };
  ctaBottom: { data: HomeCtaBottomCmsContent; status: PublishStatus };
}

interface HomeCmsEditorProps {
  sections: HomeSectionStates;
  savingKey: string | null;
  onChangeSection: <K extends keyof HomeSectionStates>(key: K, next: HomeSectionStates[K]) => void;
  onSaveSection: (
    key: string,
    section: string,
    title: string,
    content: Record<string, unknown>,
    status: PublishStatus
  ) => void;
}

const ICON_OPTIONS: Array<{ value: HomeCardIcon; label: string }> = [
  { value: "clock", label: "Jam / Ketepatan" },
  { value: "laptop", label: "Laptop / Offline" },
  { value: "shield", label: "Perisai / Gratis" },
  { value: "sliders", label: "Pengaturan / Panel" },
  { value: "calendar", label: "Kalender / Jadwal" },
  { value: "bell", label: "Bel / Notifikasi" },
  { value: "volume", label: "Audio / Speaker" },
  { value: "history", label: "Riwayat / Log" },
  { value: "archive", label: "Arsip / Backup" },
  { value: "sparkles", label: "Sorotan / Unggulan" },
  { value: "check", label: "Centang / Terverifikasi" },
];

const LOCAL_HOME_IMAGE_PRESETS = [
  "/images/screenshot_real_compact.png",
  "/images/app_preview_main.png",
  "/images/app_preview_admin.png",
];

function reorderList<T>(list: T[], idx: number, dir: -1 | 1): T[] {
  const target = idx + dir;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  [next[idx], next[target]] = [next[target], next[idx]];
  return next;
}

function SectionToolbar({
  title,
  subtitle,
  status,
  saving,
  saveLabel,
  isOpen,
  onToggleOpen,
  onStatusChange,
  onSave,
}: {
  title: string;
  subtitle: string;
  status: PublishStatus;
  saving: boolean;
  saveLabel: string;
  isOpen: boolean;
  onToggleOpen: () => void;
  onStatusChange: (status: PublishStatus) => void;
  onSave: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 bg-slate-50/70 border-b border-slate-100">
      <button
        type="button"
        onClick={onToggleOpen}
        className="flex items-center gap-2.5 text-left min-w-0"
      >
        {isOpen ? (
          <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
        ) : (
          <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
        )}
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900">{title}</h2>
          <p className="text-xs text-slate-500">{subtitle}</p>
        </div>
      </button>

      <div className="flex items-center gap-2.5">
        <select
          aria-label={`Status publikasi ${title}`}
          value={status}
          onChange={(e) => onStatusChange(e.target.value === "draft" ? "draft" : "published")}
          className="text-xs font-bold px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700"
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
          <span>{saving ? "Menyimpan..." : saveLabel}</span>
        </button>
      </div>
    </div>
  );
}

function ItemReorderActions({
  index,
  total,
  label,
  onMove,
  onRemove,
}: {
  index: number;
  total: number;
  label: string;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
}) {
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => onMove(-1)}
        disabled={index === 0}
        aria-label={`Naikkan ${label}`}
        className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40"
      >
        <ArrowUp className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => onMove(1)}
        disabled={index === total - 1}
        aria-label={`Turunkan ${label}`}
        className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40"
      >
        <ArrowDown className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Hapus ${label}`}
        className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

export function HomeCmsEditor({
  sections,
  savingKey,
  onChangeSection,
  onSaveSection,
}: HomeCmsEditorProps) {
  const [openKey, setOpenKey] = useState<keyof HomeSectionStates | "all">("hero");
  const isSectionOpen = (k: keyof HomeSectionStates) => openKey === "all" || openKey === k;
  const toggleSection = (k: keyof HomeSectionStates) => setOpenKey(openKey === k ? "all" : k);

  const hero = sections.hero;
  const adv = sections.advantages;
  const feat = sections.features;
  const steps = sections.steps;
  const reqs = sections.requirements;
  const faq = sections.faq;
  const cta = sections.ctaBottom;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <p className="text-xs text-slate-500">
          Kelola seluruh 7 section halaman Beranda (<code>/</code>). Simpan per section sesuai kebutuhan.
        </p>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["hero", "1. Hero"],
              ["advantages", "2. Keunggulan"],
              ["features", "3. Fitur"],
              ["steps", "4. Cara Pakai"],
              ["requirements", "5. Spesifikasi"],
              ["faq", "6. FAQ"],
              ["ctaBottom", "7. CTA Bawah"],
              ["all", "Buka Semua"],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setOpenKey(k)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                openKey === k
                  ? "bg-emerald-900 text-white border-emerald-900"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {/* 1. HERO SECTION */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <SectionToolbar
          title="1. Hero Section"
          subtitle="Konten khusus Hero halaman Beranda (/). Identitas merek global (Navbar, Logo, Footer) dikelola di tab Footer."
          status={hero.status}
          saving={savingKey === "home.hero"}
          saveLabel="Simpan Hero"
          isOpen={isSectionOpen("hero")}
          onToggleOpen={() => toggleSection("hero")}
          onStatusChange={(status) => onChangeSection("hero", { ...hero, status })}
          onSave={() =>
            onSaveSection(
              "home.hero",
              "hero",
              "Hero Section Beranda",
              hero.data as unknown as Record<string, unknown>,
              hero.status
            )
          }
        />
        {isSectionOpen("hero") && (
          <div className="p-6 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">Judul Utama Hero</label>
                <input
                  type="text"
                  value={hero.data.heading}
                  onChange={(e) =>
                    onChangeSection("hero", { ...hero, data: { ...hero.data, heading: e.target.value } })
                  }
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">Sub-judul Windows</label>
                <input
                  type="text"
                  value={hero.data.subheadline}
                  onChange={(e) =>
                    onChangeSection("hero", { ...hero, data: { ...hero.data, subheadline: e.target.value } })
                  }
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">Tagline</label>
                <input
                  type="text"
                  value={hero.data.tagline}
                  onChange={(e) =>
                    onChangeSection("hero", { ...hero, data: { ...hero.data, tagline: e.target.value } })
                  }
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 block">Deskripsi Pembuka</label>
              <textarea
                rows={2}
                value={hero.data.description}
                onChange={(e) =>
                  onChangeSection("hero", { ...hero, data: { ...hero.data, description: e.target.value } })
                }
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm leading-relaxed"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">Teks Tombol Utama</label>
                <input
                  type="text"
                  value={hero.data.ctaDownloadText}
                  onChange={(e) =>
                    onChangeSection("hero", { ...hero, data: { ...hero.data, ctaDownloadText: e.target.value } })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">URL Tombol Utama</label>
                <input
                  type="text"
                  value={hero.data.ctaDownloadHref}
                  onChange={(e) =>
                    onChangeSection("hero", { ...hero, data: { ...hero.data, ctaDownloadHref: e.target.value } })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">Teks Tombol Sekunder</label>
                <input
                  type="text"
                  value={hero.data.ctaSupportText}
                  onChange={(e) =>
                    onChangeSection("hero", { ...hero, data: { ...hero.data, ctaSupportText: e.target.value } })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">URL Tombol Sekunder</label>
                <input
                  type="text"
                  value={hero.data.ctaSupportHref}
                  onChange={(e) =>
                    onChangeSection("hero", { ...hero, data: { ...hero.data, ctaSupportHref: e.target.value } })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">Path Gambar Pratinjau Hero</label>
                <input
                  type="text"
                  value={hero.data.previewImage}
                  onChange={(e) =>
                    onChangeSection("hero", { ...hero, data: { ...hero.data, previewImage: e.target.value } })
                  }
                  placeholder="/images/screenshot_real_compact.png"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-mono"
                />
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {LOCAL_HOME_IMAGE_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() =>
                        onChangeSection("hero", { ...hero, data: { ...hero.data, previewImage: preset } })
                      }
                      className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-mono text-slate-700"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">Badge Kanan Atas</label>
                  <input
                    type="text"
                    value={hero.data.badgeTopRight}
                    onChange={(e) =>
                      onChangeSection("hero", { ...hero, data: { ...hero.data, badgeTopRight: e.target.value } })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">Badge Bawah Judul</label>
                  <input
                    type="text"
                    value={hero.data.badgeBottomTitle}
                    onChange={(e) =>
                      onChangeSection("hero", { ...hero, data: { ...hero.data, badgeBottomTitle: e.target.value } })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">Badge Bawah Keterangan</label>
                  <input
                    type="text"
                    value={hero.data.badgeBottomSubtitle}
                    onChange={(e) =>
                      onChangeSection("hero", { ...hero, data: { ...hero.data, badgeBottomSubtitle: e.target.value } })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 2. KEUNGGULAN UTAMA */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <SectionToolbar
          title="2. Keunggulan Utama"
          subtitle={`Kartu keunggulan pada Beranda (${adv.data.items.length} item)`}
          status={adv.status}
          saving={savingKey === "home.advantages"}
          saveLabel="Simpan Keunggulan"
          isOpen={isSectionOpen("advantages")}
          onToggleOpen={() => toggleSection("advantages")}
          onStatusChange={(status) => onChangeSection("advantages", { ...adv, status })}
          onSave={() =>
            onSaveSection(
              "home.advantages",
              "advantages",
              "Keunggulan Utama Beranda",
              adv.data as unknown as Record<string, unknown>,
              adv.status
            )
          }
        />
        {isSectionOpen("advantages") && (
          <div className="p-6 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">Label Kecil (Eyebrow)</label>
                <input
                  type="text"
                  value={adv.data.eyebrow}
                  onChange={(e) =>
                    onChangeSection("advantages", { ...adv, data: { ...adv.data, eyebrow: e.target.value } })
                  }
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">Judul Section</label>
                <input
                  type="text"
                  value={adv.data.title}
                  onChange={(e) =>
                    onChangeSection("advantages", { ...adv, data: { ...adv.data, title: e.target.value } })
                  }
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-xs font-bold text-slate-700">Daftar Kartu Keunggulan ({adv.data.items.length})</span>
              <button
                type="button"
                onClick={() =>
                  onChangeSection("advantages", {
                    ...adv,
                    data: {
                      ...adv.data,
                      items: [
                        ...adv.data.items,
                        { icon: "sparkles", tone: "forest", title: "Keunggulan Baru", description: "Deskripsi singkat keunggulan." },
                      ],
                    },
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold hover:bg-emerald-100"
              >
                <Plus className="w-3.5 h-3.5" /> Tambah Kartu
              </button>
            </div>

            <div className="space-y-3">
              {adv.data.items.map((item, idx) => (
                <div key={idx} className="p-4 rounded-2xl border border-slate-200 bg-slate-50/40 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-slate-700">Kartu #{idx + 1}</span>
                    <ItemReorderActions
                      index={idx}
                      total={adv.data.items.length}
                      label={`keunggulan ${idx + 1}`}
                      onMove={(dir) =>
                        onChangeSection("advantages", {
                          ...adv,
                          data: { ...adv.data, items: reorderList(adv.data.items, idx, dir) },
                        })
                      }
                      onRemove={() =>
                        onChangeSection("advantages", {
                          ...adv,
                          data: { ...adv.data, items: adv.data.items.filter((_, i) => i !== idx) },
                        })
                      }
                    />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                    <input
                      type="text"
                      placeholder="Judul kartu"
                      value={item.title}
                      onChange={(e) => {
                        const next = adv.data.items.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x));
                        onChangeSection("advantages", { ...adv, data: { ...adv.data, items: next } });
                      }}
                      className="md:col-span-2 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                    />
                    <select
                      aria-label={`Ikon keunggulan ${idx + 1}`}
                      value={item.icon}
                      onChange={(e) => {
                        const next = adv.data.items.map((x, i) =>
                          i === idx ? { ...x, icon: e.target.value as HomeCardIcon } : x
                        );
                        onChangeSection("advantages", { ...adv, data: { ...adv.data, items: next } });
                      }}
                      className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                    >
                      {ICON_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                    <select
                      aria-label={`Warna kartu keunggulan ${idx + 1}`}
                      value={item.tone}
                      onChange={(e) => {
                        const next = adv.data.items.map((x, i) =>
                          i === idx ? { ...x, tone: e.target.value as HomeAdvantageTone } : x
                        );
                        onChangeSection("advantages", { ...adv, data: { ...adv.data, items: next } });
                      }}
                      className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                    >
                      <option value="forest">Hijau Forest</option>
                      <option value="gold">Emas Gold</option>
                    </select>
                  </div>
                  <textarea
                    rows={2}
                    placeholder="Deskripsi kartu"
                    value={item.description}
                    onChange={(e) => {
                      const next = adv.data.items.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x));
                      onChangeSection("advantages", { ...adv, data: { ...adv.data, items: next } });
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 3. FITUR UTAMA */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <SectionToolbar
          title="3. Fitur Utama"
          subtitle={`Daftar fitur desktop yang ditampilkan di Beranda (${feat.data.items.length} fitur)`}
          status={feat.status}
          saving={savingKey === "home.features"}
          saveLabel="Simpan Fitur"
          isOpen={isSectionOpen("features")}
          onToggleOpen={() => toggleSection("features")}
          onStatusChange={(status) => onChangeSection("features", { ...feat, status })}
          onSave={() =>
            onSaveSection(
              "home.features",
              "features",
              "Fitur Utama Beranda",
              feat.data as unknown as Record<string, unknown>,
              feat.status
            )
          }
        />
        {isSectionOpen("features") && (
          <div className="p-6 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">Label Kecil (Eyebrow)</label>
                <input
                  type="text"
                  value={feat.data.eyebrow}
                  onChange={(e) =>
                    onChangeSection("features", { ...feat, data: { ...feat.data, eyebrow: e.target.value } })
                  }
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">Judul Section</label>
                <input
                  type="text"
                  value={feat.data.title}
                  onChange={(e) =>
                    onChangeSection("features", { ...feat, data: { ...feat.data, title: e.target.value } })
                  }
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 block">Subjudul Pengantar</label>
              <input
                type="text"
                value={feat.data.subtitle}
                onChange={(e) =>
                  onChangeSection("features", { ...feat, data: { ...feat.data, subtitle: e.target.value } })
                }
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-xs font-bold text-slate-700">Daftar Kartu Fitur ({feat.data.items.length})</span>
              <button
                type="button"
                onClick={() =>
                  onChangeSection("features", {
                    ...feat,
                    data: {
                      ...feat.data,
                      items: [
                        ...feat.data.items,
                        { icon: "calendar", tone: "forest", title: "Fitur Baru", description: "Penjelasan fitur aplikasi desktop." },
                      ],
                    },
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold hover:bg-emerald-100"
              >
                <Plus className="w-3.5 h-3.5" /> Tambah Fitur
              </button>
            </div>

            <div className="space-y-3">
              {feat.data.items.map((item, idx) => (
                <div key={idx} className="p-4 rounded-2xl border border-slate-200 bg-slate-50/40 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-slate-700">Fitur #{idx + 1}</span>
                    <ItemReorderActions
                      index={idx}
                      total={feat.data.items.length}
                      label={`fitur ${idx + 1}`}
                      onMove={(dir) =>
                        onChangeSection("features", {
                          ...feat,
                          data: { ...feat.data, items: reorderList(feat.data.items, idx, dir) },
                        })
                      }
                      onRemove={() =>
                        onChangeSection("features", {
                          ...feat,
                          data: { ...feat.data, items: feat.data.items.filter((_, i) => i !== idx) },
                        })
                      }
                    />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                    <input
                      type="text"
                      placeholder="Judul fitur"
                      value={item.title}
                      onChange={(e) => {
                        const next = feat.data.items.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x));
                        onChangeSection("features", { ...feat, data: { ...feat.data, items: next } });
                      }}
                      className="md:col-span-2 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                    />
                    <select
                      aria-label={`Ikon fitur ${idx + 1}`}
                      value={item.icon}
                      onChange={(e) => {
                        const next = feat.data.items.map((x, i) =>
                          i === idx ? { ...x, icon: e.target.value as HomeCardIcon } : x
                        );
                        onChangeSection("features", { ...feat, data: { ...feat.data, items: next } });
                      }}
                      className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                    >
                      {ICON_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                    <select
                      aria-label={`Warna fitur ${idx + 1}`}
                      value={item.tone}
                      onChange={(e) => {
                        const next = feat.data.items.map((x, i) =>
                          i === idx ? { ...x, tone: e.target.value as HomeAdvantageTone } : x
                        );
                        onChangeSection("features", { ...feat, data: { ...feat.data, items: next } });
                      }}
                      className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                    >
                      <option value="forest">Hijau Forest</option>
                      <option value="gold">Emas Gold</option>
                    </select>
                  </div>
                  <textarea
                    rows={2}
                    placeholder="Deskripsi fitur"
                    value={item.description}
                    onChange={(e) => {
                      const next = feat.data.items.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x));
                      onChangeSection("features", { ...feat, data: { ...feat.data, items: next } });
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 4. CARA MENGGUNAKAN */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <SectionToolbar
          title="4. Cara Menggunakan"
          subtitle={`Langkah penggunaan ringkas (${steps.data.items.length} langkah)`}
          status={steps.status}
          saving={savingKey === "home.steps"}
          saveLabel="Simpan Langkah"
          isOpen={isSectionOpen("steps")}
          onToggleOpen={() => toggleSection("steps")}
          onStatusChange={(status) => onChangeSection("steps", { ...steps, status })}
          onSave={() =>
            onSaveSection(
              "home.steps",
              "steps",
              "Cara Menggunakan Beranda",
              steps.data as unknown as Record<string, unknown>,
              steps.status
            )
          }
        />
        {isSectionOpen("steps") && (
          <div className="p-6 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">Label Kecil (Eyebrow)</label>
                <input
                  type="text"
                  value={steps.data.eyebrow}
                  onChange={(e) =>
                    onChangeSection("steps", { ...steps, data: { ...steps.data, eyebrow: e.target.value } })
                  }
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">Judul Section</label>
                <input
                  type="text"
                  value={steps.data.title}
                  onChange={(e) =>
                    onChangeSection("steps", { ...steps, data: { ...steps.data, title: e.target.value } })
                  }
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-xs font-bold text-slate-700">Daftar Langkah ({steps.data.items.length})</span>
              <button
                type="button"
                onClick={() =>
                  onChangeSection("steps", {
                    ...steps,
                    data: {
                      ...steps.data,
                      items: [
                        ...steps.data.items,
                        { title: "Langkah Baru", description: "Keterangan langkah penggunaan." },
                      ],
                    },
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold hover:bg-emerald-100"
              >
                <Plus className="w-3.5 h-3.5" /> Tambah Langkah
              </button>
            </div>

            <div className="space-y-3">
              {steps.data.items.map((item, idx) => (
                <div key={idx} className="p-4 rounded-2xl border border-slate-200 bg-slate-50/40 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-slate-700">Langkah {idx + 1}</span>
                    <ItemReorderActions
                      index={idx}
                      total={steps.data.items.length}
                      label={`langkah ${idx + 1}`}
                      onMove={(dir) =>
                        onChangeSection("steps", {
                          ...steps,
                          data: { ...steps.data, items: reorderList(steps.data.items, idx, dir) },
                        })
                      }
                      onRemove={() =>
                        onChangeSection("steps", {
                          ...steps,
                          data: { ...steps.data, items: steps.data.items.filter((_, i) => i !== idx) },
                        })
                      }
                    />
                  </div>
                  <input
                    type="text"
                    placeholder="Judul langkah"
                    value={item.title}
                    onChange={(e) => {
                      const next = steps.data.items.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x));
                      onChangeSection("steps", { ...steps, data: { ...steps.data, items: next } });
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                  />
                  <textarea
                    rows={2}
                    placeholder="Deskripsi langkah"
                    value={item.description}
                    onChange={(e) => {
                      const next = steps.data.items.map((x, i) =>
                        i === idx ? { ...x, description: e.target.value } : x
                      );
                      onChangeSection("steps", { ...steps, data: { ...steps.data, items: next } });
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 5. PERSYARATAN SISTEM */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <SectionToolbar
          title="5. Persyaratan Sistem"
          subtitle={`Daftar spesifikasi komputer (${reqs.data.items.length} item)`}
          status={reqs.status}
          saving={savingKey === "home.requirements"}
          saveLabel="Simpan Spesifikasi"
          isOpen={isSectionOpen("requirements")}
          onToggleOpen={() => toggleSection("requirements")}
          onStatusChange={(status) => onChangeSection("requirements", { ...reqs, status })}
          onSave={() =>
            onSaveSection(
              "home.requirements",
              "requirements",
              "Persyaratan Sistem Beranda",
              reqs.data as unknown as Record<string, unknown>,
              reqs.status
            )
          }
        />
        {isSectionOpen("requirements") && (
          <div className="p-6 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">Badge</label>
                <input
                  type="text"
                  value={reqs.data.badge}
                  onChange={(e) =>
                    onChangeSection("requirements", { ...reqs, data: { ...reqs.data, badge: e.target.value } })
                  }
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">Judul Section</label>
                <input
                  type="text"
                  value={reqs.data.title}
                  onChange={(e) =>
                    onChangeSection("requirements", { ...reqs, data: { ...reqs.data, title: e.target.value } })
                  }
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-xs font-bold text-slate-700">Item Spesifikasi ({reqs.data.items.length})</span>
              <button
                type="button"
                onClick={() =>
                  onChangeSection("requirements", {
                    ...reqs,
                    data: {
                      ...reqs.data,
                      items: [...reqs.data.items, { label: "Komponen", value: "Spesifikasi" }],
                    },
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold hover:bg-emerald-100"
              >
                <Plus className="w-3.5 h-3.5" /> Tambah Spesifikasi
              </button>
            </div>

            <div className="space-y-2.5">
              {reqs.data.items.map((item, idx) => (
                <div key={idx} className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/40 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-slate-700">Item #{idx + 1}</span>
                    <ItemReorderActions
                      index={idx}
                      total={reqs.data.items.length}
                      label={`spesifikasi ${idx + 1}`}
                      onMove={(dir) =>
                        onChangeSection("requirements", {
                          ...reqs,
                          data: { ...reqs.data, items: reorderList(reqs.data.items, idx, dir) },
                        })
                      }
                      onRemove={() =>
                        onChangeSection("requirements", {
                          ...reqs,
                          data: { ...reqs.data, items: reqs.data.items.filter((_, i) => i !== idx) },
                        })
                      }
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      type="text"
                      placeholder="Label (mis. Memori RAM)"
                      value={item.label}
                      onChange={(e) => {
                        const next = reqs.data.items.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x));
                        onChangeSection("requirements", { ...reqs, data: { ...reqs.data, items: next } });
                      }}
                      className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                    />
                    <input
                      type="text"
                      placeholder="Nilai utama (mis. Min. 2 GB)"
                      value={item.value}
                      onChange={(e) => {
                        const next = reqs.data.items.map((x, i) => (i === idx ? { ...x, value: e.target.value } : x));
                        onChangeSection("requirements", { ...reqs, data: { ...reqs.data, items: next } });
                      }}
                      className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                    />
                    <input
                      type="text"
                      placeholder="Catatan opsional"
                      value={item.note || ""}
                      onChange={(e) => {
                        const next = reqs.data.items.map((x, i) => (i === idx ? { ...x, note: e.target.value } : x));
                        onChangeSection("requirements", { ...reqs, data: { ...reqs.data, items: next } });
                      }}
                      className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 6. TANYA JAWAB (FAQ) */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <SectionToolbar
          title="6. Tanya Jawab (FAQ)"
          subtitle={`Pertanyaan yang sering diajukan (${faq.data.items.length} FAQ)`}
          status={faq.status}
          saving={savingKey === "home.faq"}
          saveLabel="Simpan FAQ"
          isOpen={isSectionOpen("faq")}
          onToggleOpen={() => toggleSection("faq")}
          onStatusChange={(status) => onChangeSection("faq", { ...faq, status })}
          onSave={() =>
            onSaveSection(
              "home.faq",
              "faq",
              "FAQ Beranda",
              faq.data as unknown as Record<string, unknown>,
              faq.status
            )
          }
        />
        {isSectionOpen("faq") && (
          <div className="p-6 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">Label Kecil (Eyebrow)</label>
                <input
                  type="text"
                  value={faq.data.eyebrow}
                  onChange={(e) =>
                    onChangeSection("faq", { ...faq, data: { ...faq.data, eyebrow: e.target.value } })
                  }
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">Judul Section</label>
                <input
                  type="text"
                  value={faq.data.title}
                  onChange={(e) =>
                    onChangeSection("faq", { ...faq, data: { ...faq.data, title: e.target.value } })
                  }
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-xs font-bold text-slate-700">Daftar FAQ ({faq.data.items.length})</span>
              <button
                type="button"
                onClick={() =>
                  onChangeSection("faq", {
                    ...faq,
                    data: {
                      ...faq.data,
                      items: [...faq.data.items, { q: "Pertanyaan baru?", a: "Jawaban ringkas." }],
                    },
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold hover:bg-emerald-100"
              >
                <Plus className="w-3.5 h-3.5" /> Tambah FAQ
              </button>
            </div>

            <div className="space-y-3">
              {faq.data.items.map((item, idx) => (
                <div key={idx} className="p-4 rounded-2xl border border-slate-200 bg-slate-50/40 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-slate-700">FAQ #{idx + 1}</span>
                    <ItemReorderActions
                      index={idx}
                      total={faq.data.items.length}
                      label={`FAQ ${idx + 1}`}
                      onMove={(dir) =>
                        onChangeSection("faq", {
                          ...faq,
                          data: { ...faq.data, items: reorderList(faq.data.items, idx, dir) },
                        })
                      }
                      onRemove={() =>
                        onChangeSection("faq", {
                          ...faq,
                          data: { ...faq.data, items: faq.data.items.filter((_, i) => i !== idx) },
                        })
                      }
                    />
                  </div>
                  <input
                    type="text"
                    placeholder="Pertanyaan"
                    value={item.q}
                    onChange={(e) => {
                      const next = faq.data.items.map((x, i) => (i === idx ? { ...x, q: e.target.value } : x));
                      onChangeSection("faq", { ...faq, data: { ...faq.data, items: next } });
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                  />
                  <textarea
                    rows={2}
                    placeholder="Jawaban"
                    value={item.a}
                    onChange={(e) => {
                      const next = faq.data.items.map((x, i) => (i === idx ? { ...x, a: e.target.value } : x));
                      onChangeSection("faq", { ...faq, data: { ...faq.data, items: next } });
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 7. CTA BAGIAN BAWAH (OPSIONAL) */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <SectionToolbar
          title="7. CTA Bagian Bawah (Opsional)"
          subtitle={cta.data.enabled ? "Ditampilkan di bawah FAQ pada Beranda" : "Nonaktif (disembunyikan dari Beranda)"}
          status={cta.status}
          saving={savingKey === "home.cta_bottom"}
          saveLabel="Simpan CTA Bawah"
          isOpen={isSectionOpen("ctaBottom")}
          onToggleOpen={() => toggleSection("ctaBottom")}
          onStatusChange={(status) => onChangeSection("ctaBottom", { ...cta, status })}
          onSave={() =>
            onSaveSection(
              "home.cta_bottom",
              "cta_bottom",
              "CTA Bawah Beranda",
              cta.data as unknown as Record<string, unknown>,
              cta.status
            )
          }
        />
        {isSectionOpen("ctaBottom") && (
          <div className="p-6 space-y-4">
            <label className="inline-flex items-center gap-2.5 text-xs font-bold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={cta.data.enabled}
                onChange={(e) =>
                  onChangeSection("ctaBottom", { ...cta, data: { ...cta.data, enabled: e.target.checked } })
                }
                className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
              />
              <span>Tampilkan section CTA bagian bawah pada halaman Beranda (/)</span>
            </label>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 block">Judul CTA</label>
              <input
                type="text"
                value={cta.data.title}
                onChange={(e) =>
                  onChangeSection("ctaBottom", { ...cta, data: { ...cta.data, title: e.target.value } })
                }
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 block">Deskripsi CTA</label>
              <textarea
                rows={2}
                value={cta.data.description}
                onChange={(e) =>
                  onChangeSection("ctaBottom", { ...cta, data: { ...cta.data, description: e.target.value } })
                }
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">Teks Tombol 1</label>
                <input
                  type="text"
                  value={cta.data.primaryButtonText}
                  onChange={(e) =>
                    onChangeSection("ctaBottom", { ...cta, data: { ...cta.data, primaryButtonText: e.target.value } })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">URL Tombol 1</label>
                <input
                  type="text"
                  value={cta.data.primaryButtonHref}
                  onChange={(e) =>
                    onChangeSection("ctaBottom", { ...cta, data: { ...cta.data, primaryButtonHref: e.target.value } })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">Teks Tombol 2</label>
                <input
                  type="text"
                  value={cta.data.secondaryButtonText}
                  onChange={(e) =>
                    onChangeSection("ctaBottom", {
                      ...cta,
                      data: { ...cta.data, secondaryButtonText: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">URL Tombol 2</label>
                <input
                  type="text"
                  value={cta.data.secondaryButtonHref}
                  onChange={(e) =>
                    onChangeSection("ctaBottom", {
                      ...cta,
                      data: { ...cta.data, secondaryButtonHref: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
