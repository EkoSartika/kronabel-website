"use client";

import React, { useState, useEffect } from "react";
import {
  Save,
  CheckCircle2,
  AlertCircle,
  Eye,
  Home,
  Info,
  BookOpen,
  Download,
  History,
  MessageSquare,
  Heart,
  ShieldCheck,
  Settings,
} from "lucide-react";
import { adminFetch } from "@/lib/auth/admin-fetch";
import { ChangelogCmsEditor } from "@/components/admin/ChangelogCmsEditor";
import { FooterCmsEditor } from "@/components/admin/FooterCmsEditor";
import { GuideCmsEditor } from "@/components/admin/GuideCmsEditor";
import { HomeCmsEditor, type HomeSectionStates } from "@/components/admin/HomeCmsEditor";
import { PrivacyCmsEditor } from "@/components/admin/PrivacyCmsEditor";
import {
  DEFAULT_ABOUT_CONTENT,
  DEFAULT_CHANGELOG_CONTENT,
  DEFAULT_DOWNLOAD_CONTENT,
  DEFAULT_FEEDBACK_CONTENT,
  DEFAULT_GUIDE_CONTENT,
  DEFAULT_PRIVACY_CONTENT,
  DEFAULT_SUPPORT_CONTENT,
  sanitizeAboutContent,
  sanitizeChangelogContent,
  sanitizeDownloadContent,
  sanitizeFeedbackContent,
  sanitizeGuideContent,
  sanitizePrivacyContent,
  sanitizeSupportContent,
  type ChangelogCmsContent,
  type GuideCmsContent,
  type PrivacyCmsContent,
} from "@/lib/cms/structured-content";
import {
  DEFAULT_FOOTER_CONTENT,
  DEFAULT_HOME_ADVANTAGES_CONTENT,
  DEFAULT_HOME_CTA_BOTTOM_CONTENT,
  DEFAULT_HOME_FAQ_CONTENT,
  DEFAULT_HOME_FEATURES_CONTENT,
  DEFAULT_HOME_HERO_CONTENT,
  DEFAULT_HOME_REQUIREMENTS_CONTENT,
  DEFAULT_HOME_STEPS_CONTENT,
  sanitizeFooterContent,
  sanitizeHomeAdvantagesContent,
  sanitizeHomeCtaBottomContent,
  sanitizeHomeFaqContent,
  sanitizeHomeFeaturesContent,
  sanitizeHomeHeroContent,
  sanitizeHomeRequirementsContent,
  sanitizeHomeStepsContent,
  type FooterCmsContent,
} from "@/lib/cms/home-footer-content";

interface SectionContent {
  key: string;
  page: string;
  section: string;
  title: string;
  content: Record<string, unknown>;
  status: "published" | "draft";
}

type CmsTabId =
  | "beranda"
  | "panduan"
  | "riwayat"
  | "tentang"
  | "unduh"
  | "saran"
  | "dukungan"
  | "privasi"
  | "footer";

const VALID_TABS = new Set<CmsTabId>([
  "beranda",
  "panduan",
  "riwayat",
  "tentang",
  "unduh",
  "saran",
  "dukungan",
  "privasi",
  "footer",
]);

export default function AdminContentPage() {
  const [activeTab, setActiveTab] = useState<CmsTabId>("beranda");

  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [alert, setAlert] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const [homeSections, setHomeSections] = useState<HomeSectionStates>(() => ({
    hero: { data: DEFAULT_HOME_HERO_CONTENT, status: "published" },
    advantages: { data: DEFAULT_HOME_ADVANTAGES_CONTENT, status: "published" },
    features: { data: DEFAULT_HOME_FEATURES_CONTENT, status: "published" },
    steps: { data: DEFAULT_HOME_STEPS_CONTENT, status: "published" },
    requirements: { data: DEFAULT_HOME_REQUIREMENTS_CONTENT, status: "published" },
    faq: { data: DEFAULT_HOME_FAQ_CONTENT, status: "published" },
    ctaBottom: { data: DEFAULT_HOME_CTA_BOTTOM_CONTENT, status: "published" },
  }));

  const [guideContent, setGuideContent] = useState<GuideCmsContent>(() => DEFAULT_GUIDE_CONTENT);
  const [guideStatus, setGuideStatus] = useState<"published" | "draft">("published");

  const [changelogContent, setChangelogContent] = useState<ChangelogCmsContent>(
    () => DEFAULT_CHANGELOG_CONTENT
  );
  const [changelogStatus, setChangelogStatus] = useState<"published" | "draft">("published");

  const [aboutIntro, setAboutIntro] = useState({
    ...DEFAULT_ABOUT_CONTENT,
    status: "published" as "published" | "draft",
  });

  const [downloadContent, setDownloadContent] = useState({
    ...DEFAULT_DOWNLOAD_CONTENT,
    status: "published" as "published" | "draft",
  });

  const [feedbackContent, setFeedbackContent] = useState({
    ...DEFAULT_FEEDBACK_CONTENT,
    status: "published" as "published" | "draft",
  });

  const [supportContent, setSupportContent] = useState({
    ...DEFAULT_SUPPORT_CONTENT,
    status: "published" as "published" | "draft",
  });

  const [privacyContent, setPrivacyContent] = useState<PrivacyCmsContent>(
    () => DEFAULT_PRIVACY_CONTENT
  );
  const [privacyStatus, setPrivacyStatus] = useState<"published" | "draft">("published");

  const [footerContent, setFooterContent] = useState<FooterCmsContent>(
    () => DEFAULT_FOOTER_CONTENT
  );
  const [footerStatus, setFooterStatus] = useState<"published" | "draft">("published");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get("tab") as CmsTabId | null;
    if (tabParam && VALID_TABS.has(tabParam)) {
      setActiveTab(tabParam);
    }
  }, []);

  useEffect(() => {
    async function loadSavedContents() {
      try {
        const res = await adminFetch("/api/admin/content");
        if (res.ok) {
          const data = await res.json();
          const contents: SectionContent[] = data.contents || [];

          contents.forEach((item) => {
            if (item.key === "home.hero") {
              setHomeSections((prev) => ({
                ...prev,
                hero: { data: sanitizeHomeHeroContent(item.content), status: item.status },
              }));
            } else if (item.key === "home.advantages") {
              setHomeSections((prev) => ({
                ...prev,
                advantages: {
                  data: sanitizeHomeAdvantagesContent(item.content),
                  status: item.status,
                },
              }));
            } else if (item.key === "home.features") {
              setHomeSections((prev) => ({
                ...prev,
                features: { data: sanitizeHomeFeaturesContent(item.content), status: item.status },
              }));
            } else if (item.key === "home.steps") {
              setHomeSections((prev) => ({
                ...prev,
                steps: { data: sanitizeHomeStepsContent(item.content), status: item.status },
              }));
            } else if (item.key === "home.requirements") {
              setHomeSections((prev) => ({
                ...prev,
                requirements: {
                  data: sanitizeHomeRequirementsContent(item.content),
                  status: item.status,
                },
              }));
            } else if (item.key === "home.faq") {
              setHomeSections((prev) => ({
                ...prev,
                faq: { data: sanitizeHomeFaqContent(item.content), status: item.status },
              }));
            } else if (item.key === "home.cta_bottom") {
              setHomeSections((prev) => ({
                ...prev,
                ctaBottom: {
                  data: sanitizeHomeCtaBottomContent(item.content),
                  status: item.status,
                },
              }));
            } else if (item.key === "guide.header") {
              setGuideContent(sanitizeGuideContent(item.content));
              setGuideStatus(item.status);
            } else if (item.key === "changelog.header") {
              setChangelogContent(sanitizeChangelogContent(item.content));
              setChangelogStatus(item.status);
            } else if (item.key === "about.intro") {
              setAboutIntro({ ...sanitizeAboutContent(item.content), status: item.status });
            } else if (item.key === "download.header") {
              setDownloadContent({ ...sanitizeDownloadContent(item.content), status: item.status });
            } else if (item.key === "feedback.intro") {
              setFeedbackContent({ ...sanitizeFeedbackContent(item.content), status: item.status });
            } else if (item.key === "support.intro") {
              setSupportContent({ ...sanitizeSupportContent(item.content), status: item.status });
            } else if (item.key === "privacy.header") {
              setPrivacyContent(sanitizePrivacyContent(item.content));
              setPrivacyStatus(item.status);
            } else if (item.key === "footer.general") {
              setFooterContent(sanitizeFooterContent(item.content));
              setFooterStatus(item.status);
            }
          });
        }
      } catch {
        // Fallback ke default
      }
    }

    loadSavedContents();
  }, []);

  const saveContent = async (
    key: string,
    page: string,
    section: string,
    title: string,
    content: Record<string, unknown>,
    status: "published" | "draft"
  ) => {
    setSavingKey(key);
    setAlert(null);

    try {
      const res = await adminFetch("/api/admin/content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key,
          page,
          section,
          title,
          content,
          status,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setAlert({ type: "error", message: data.error || "Gagal menyimpan konten." });
      } else {
        setAlert({
          type: "success",
          message: `Konten "${title}" berhasil disimpan (${status.toUpperCase()}). Perubahan akan langsung tampil di website.`,
        });
      }
    } catch {
      setAlert({ type: "error", message: "Gagal terhubung ke server untuk menyimpan konten." });
    } finally {
      setSavingKey(null);
    }
  };

  const tabs: Array<{ id: CmsTabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: "beranda", label: "Beranda", icon: Home },
    { id: "panduan", label: "Panduan", icon: BookOpen },
    { id: "riwayat", label: "Riwayat Versi", icon: History },
    { id: "tentang", label: "Tentang", icon: Info },
    { id: "unduh", label: "Unduh", icon: Download },
    { id: "saran", label: "Saran", icon: MessageSquare },
    { id: "dukungan", label: "Dukungan", icon: Heart },
    { id: "privasi", label: "Privasi", icon: ShieldCheck },
    { id: "footer", label: "Footer", icon: Settings },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
            Editor Konten Website (CMS)
          </h1>
        </div>

        <a
          href="/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:text-emerald-800 shadow-sm transition-colors self-start sm:self-auto"
        >
          <Eye className="w-4 h-4 text-emerald-700" />
          <span>Pratinjau Website</span>
        </a>
      </div>

      {/* Alert Notifications */}
      {alert && (
        <div
          className={`p-4 rounded-2xl border text-xs sm:text-sm flex items-start gap-3 shadow-sm ${
            alert.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-900"
          }`}
        >
          {alert.type === "success" ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          )}
          <p className="leading-relaxed font-medium">{alert.message}</p>
        </div>
      )}

      {/* Tabs Navigation (9 Tab) */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-2 border-b border-slate-200">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition-all ${
                isActive
                  ? "bg-forest-900 text-gold-400 shadow-sm"
                  : "bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-slate-200"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Panels */}
      <div className="space-y-6">
        {/* 1. BERANDA */}
        {activeTab === "beranda" && (
          <HomeCmsEditor
            sections={homeSections}
            savingKey={savingKey}
            onChangeSection={(key, next) =>
              setHomeSections((prev) => ({ ...prev, [key]: next }))
            }
            onSaveSection={(key, section, title, content, status) =>
              saveContent(key, "beranda", section, title, content, status)
            }
          />
        )}

        {/* 2. PANDUAN */}
        {activeTab === "panduan" && (
          <GuideCmsEditor
            value={guideContent}
            status={guideStatus}
            saving={savingKey === "guide.header"}
            onChange={setGuideContent}
            onStatusChange={setGuideStatus}
            onSave={() =>
              saveContent(
                "guide.header",
                "panduan",
                "header",
                "Panduan Penggunaan KRONABEL",
                guideContent as unknown as Record<string, unknown>,
                guideStatus
              )
            }
          />
        )}

        {/* 3. RIWAYAT VERSI */}
        {activeTab === "riwayat" && (
          <ChangelogCmsEditor
            value={changelogContent}
            status={changelogStatus}
            saving={savingKey === "changelog.header"}
            onChange={setChangelogContent}
            onStatusChange={setChangelogStatus}
            onSave={() =>
              saveContent(
                "changelog.header",
                "riwayat-versi",
                "header",
                "Riwayat Versi KRONABEL",
                changelogContent as unknown as Record<string, unknown>,
                changelogStatus
              )
            }
          />
        )}

        {/* 4. TENTANG */}
        {activeTab === "tentang" && (
          <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Konten Halaman Tentang (/tentang)</h2>
                <p className="text-xs text-slate-500">
                  Identitas, profil, latar belakang, tujuan, dan informasi KRONABEL.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <select
                  aria-label="Status publikasi halaman Tentang"
                  value={aboutIntro.status}
                  onChange={(e) =>
                    setAboutIntro({
                      ...aboutIntro,
                      status: e.target.value === "draft" ? "draft" : "published",
                    })
                  }
                  className="text-xs font-bold px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-700"
                >
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                </select>
                <button
                  type="button"
                  onClick={() =>
                    saveContent(
                      "about.intro",
                      "tentang",
                      "intro",
                      "Halaman Tentang KRONABEL",
                      {
                        title: aboutIntro.title,
                        subtitle: aboutIntro.subtitle,
                        purposeTitle: aboutIntro.purposeTitle,
                        paragraph1: aboutIntro.paragraph1,
                        paragraph2: aboutIntro.paragraph2,
                        ctaTitle: aboutIntro.ctaTitle,
                        ctaDownloadText: aboutIntro.ctaDownloadText,
                        ctaGuideText: aboutIntro.ctaGuideText,
                      },
                      aboutIntro.status
                    )
                  }
                  disabled={savingKey === "about.intro"}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-forest-900 hover:bg-forest-800 text-white font-bold text-xs shadow-sm transition-all disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingKey === "about.intro" ? "Menyimpan..." : "Simpan Halaman Tentang"}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="about-title" className="text-xs font-bold text-slate-700 block">
                  Identitas &amp; Judul Halaman
                </label>
                <input
                  id="about-title"
                  type="text"
                  value={aboutIntro.title}
                  onChange={(e) => setAboutIntro({ ...aboutIntro, title: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="about-subtitle" className="text-xs font-bold text-slate-700 block">
                  Profil Singkat / Subjudul Tagline
                </label>
                <input
                  id="about-subtitle"
                  type="text"
                  value={aboutIntro.subtitle}
                  onChange={(e) => setAboutIntro({ ...aboutIntro, subtitle: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="about-purpose-title" className="text-xs font-bold text-slate-700 block">
                Judul Bagian Latar Belakang &amp; Tujuan
              </label>
              <input
                id="about-purpose-title"
                type="text"
                value={aboutIntro.purposeTitle}
                onChange={(e) => setAboutIntro({ ...aboutIntro, purposeTitle: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="about-p1" className="text-xs font-bold text-slate-700 block">
                Paragraf Latar Belakang
              </label>
              <textarea
                id="about-p1"
                rows={3}
                value={aboutIntro.paragraph1}
                onChange={(e) => setAboutIntro({ ...aboutIntro, paragraph1: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none leading-relaxed"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="about-p2" className="text-xs font-bold text-slate-700 block">
                Paragraf Tujuan &amp; Informasi KRONABEL
              </label>
              <textarea
                id="about-p2"
                rows={3}
                value={aboutIntro.paragraph2}
                onChange={(e) => setAboutIntro({ ...aboutIntro, paragraph2: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none leading-relaxed"
              />
            </div>

            <div className="pt-2 border-t border-slate-100 grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="about-cta-title" className="text-xs font-bold text-slate-700 block">
                  Judul CTA Bawah
                </label>
                <input
                  id="about-cta-title"
                  type="text"
                  value={aboutIntro.ctaTitle}
                  onChange={(e) => setAboutIntro({ ...aboutIntro, ctaTitle: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="about-cta-dl" className="text-xs font-bold text-slate-700 block">
                  Teks Tombol Unduhan
                </label>
                <input
                  id="about-cta-dl"
                  type="text"
                  value={aboutIntro.ctaDownloadText}
                  onChange={(e) =>
                    setAboutIntro({ ...aboutIntro, ctaDownloadText: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="about-cta-guide" className="text-xs font-bold text-slate-700 block">
                  Teks Tombol Panduan
                </label>
                <input
                  id="about-cta-guide"
                  type="text"
                  value={aboutIntro.ctaGuideText}
                  onChange={(e) => setAboutIntro({ ...aboutIntro, ctaGuideText: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                />
              </div>
            </div>
          </div>
        )}

        {/* 5. UNDUH */}
        {activeTab === "unduh" && (
          <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Pengaturan Pusat Unduhan (/unduh)</h2>
                <p className="text-xs text-slate-500">
                  Sumber tunggal versi rilis, tanggal rilis, berkas Setup Installer (.exe), SHA-256, GitHub Release, dan CTA panduan.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <select
                  aria-label="Status publikasi halaman Unduh"
                  value={downloadContent.status}
                  onChange={(e) =>
                    setDownloadContent({
                      ...downloadContent,
                      status: e.target.value === "draft" ? "draft" : "published",
                    })
                  }
                  className="text-xs font-bold px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-700"
                >
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                </select>
                <button
                  type="button"
                  onClick={() =>
                    saveContent(
                      "download.header",
                      "unduh",
                      "header",
                      "Pusat Unduhan",
                      {
                        title: downloadContent.title,
                        subtitle: downloadContent.subtitle,
                        latestVersion: downloadContent.latestVersion,
                        releaseDate: downloadContent.releaseDate,
                        architecture: downloadContent.architecture,
                        installerTitle: downloadContent.installerTitle,
                        installerBadge: downloadContent.installerBadge,
                        installerFilename: downloadContent.installerFilename,
                        installerDownloadUrl: downloadContent.installerDownloadUrl,
                        installerSize: downloadContent.installerSize,
                        installerSha256: downloadContent.installerSha256,
                        githubReleaseUrl: downloadContent.githubReleaseUrl,
                        ctaGuideTitle: downloadContent.ctaGuideTitle,
                        ctaGuideButtonText: downloadContent.ctaGuideButtonText,
                      },
                      downloadContent.status
                    )
                  }
                  disabled={savingKey === "download.header"}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-forest-900 hover:bg-forest-800 text-white font-bold text-xs shadow-sm transition-all disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingKey === "download.header" ? "Menyimpan..." : "Simpan Unduhan"}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="unduh-title" className="text-xs font-bold text-slate-700 block">
                  Judul Halaman Unduh
                </label>
                <input
                  id="unduh-title"
                  type="text"
                  value={downloadContent.title}
                  onChange={(e) => setDownloadContent({ ...downloadContent, title: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="unduh-subtitle" className="text-xs font-bold text-slate-700 block">
                  Deskripsi Pengantar
                </label>
                <input
                  id="unduh-subtitle"
                  type="text"
                  value={downloadContent.subtitle}
                  onChange={(e) =>
                    setDownloadContent({ ...downloadContent, subtitle: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                />
              </div>
            </div>

            {/* Metadata Rilis */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
              <div className="space-y-1.5">
                <label htmlFor="unduh-version" className="text-xs font-bold text-slate-700 block">
                  Versi Rilis (contoh: 1.2.5)
                </label>
                <input
                  id="unduh-version"
                  type="text"
                  value={downloadContent.latestVersion}
                  onChange={(e) =>
                    setDownloadContent({ ...downloadContent, latestVersion: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="unduh-date" className="text-xs font-bold text-slate-700 block">
                  Tanggal Rilis
                </label>
                <input
                  id="unduh-date"
                  type="text"
                  value={downloadContent.releaseDate}
                  onChange={(e) =>
                    setDownloadContent({ ...downloadContent, releaseDate: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="unduh-arch" className="text-xs font-bold text-slate-700 block">
                  Arsitektur Target
                </label>
                <input
                  id="unduh-arch"
                  type="text"
                  value={downloadContent.architecture}
                  onChange={(e) =>
                    setDownloadContent({ ...downloadContent, architecture: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                />
              </div>
            </div>

            {/* Detail Paket Installer & SHA-256 */}
            <div className="space-y-4 pt-2 border-t border-slate-100">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
                Paket Installer Resmi &amp; Verifikasi GitHub Releases
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="unduh-inst-title" className="text-xs font-bold text-slate-700 block">
                    Judul Kartu Installer
                  </label>
                  <input
                    id="unduh-inst-title"
                    type="text"
                    value={downloadContent.installerTitle}
                    onChange={(e) =>
                      setDownloadContent({ ...downloadContent, installerTitle: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="unduh-inst-badge" className="text-xs font-bold text-slate-700 block">
                    Label Lencana Kartu
                  </label>
                  <input
                    id="unduh-inst-badge"
                    type="text"
                    value={downloadContent.installerBadge}
                    onChange={(e) =>
                      setDownloadContent({ ...downloadContent, installerBadge: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="md:col-span-2 space-y-1.5">
                  <label htmlFor="unduh-inst-filename" className="text-xs font-bold text-slate-700 block">
                    Nama File Installer (.exe)
                  </label>
                  <input
                    id="unduh-inst-filename"
                    type="text"
                    value={downloadContent.installerFilename}
                    onChange={(e) =>
                      setDownloadContent({ ...downloadContent, installerFilename: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm font-mono focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="unduh-inst-size" className="text-xs font-bold text-slate-700 block">
                    Ukuran Installer
                  </label>
                  <input
                    id="unduh-inst-size"
                    type="text"
                    value={downloadContent.installerSize}
                    onChange={(e) =>
                      setDownloadContent({ ...downloadContent, installerSize: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm font-mono focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="unduh-inst-url" className="text-xs font-bold text-slate-700 block">
                  URL Unduhan Installer (.exe)
                </label>
                <input
                  id="unduh-inst-url"
                  type="url"
                  value={downloadContent.installerDownloadUrl}
                  onChange={(e) =>
                    setDownloadContent({
                      ...downloadContent,
                      installerDownloadUrl: e.target.value,
                    })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-mono focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="unduh-inst-sha" className="text-xs font-bold text-slate-700 block">
                  Checksum SHA-256 Installer (64 karakter hex)
                </label>
                <input
                  id="unduh-inst-sha"
                  type="text"
                  value={downloadContent.installerSha256}
                  onChange={(e) =>
                    setDownloadContent({ ...downloadContent, installerSha256: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-mono focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="unduh-github-url" className="text-xs font-bold text-slate-700 block">
                  URL GitHub Release
                </label>
                <input
                  id="unduh-github-url"
                  type="url"
                  value={downloadContent.githubReleaseUrl}
                  onChange={(e) =>
                    setDownloadContent({ ...downloadContent, githubReleaseUrl: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-mono focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                />
              </div>
            </div>

            {/* CTA Panduan */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
              <div className="space-y-1.5">
                <label htmlFor="unduh-cta-title" className="text-xs font-bold text-slate-700 block">
                  Judul CTA Panduan
                </label>
                <input
                  id="unduh-cta-title"
                  type="text"
                  value={downloadContent.ctaGuideTitle}
                  onChange={(e) =>
                    setDownloadContent({ ...downloadContent, ctaGuideTitle: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="unduh-cta-btn" className="text-xs font-bold text-slate-700 block">
                  Teks Tombol CTA Panduan
                </label>
                <input
                  id="unduh-cta-btn"
                  type="text"
                  value={downloadContent.ctaGuideButtonText}
                  onChange={(e) =>
                    setDownloadContent({ ...downloadContent, ctaGuideButtonText: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                />
              </div>
            </div>
          </div>
        )}

        {/* 6. SARAN & MASUKAN */}
        {activeTab === "saran" && (
          <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Halaman Saran &amp; Masukan (/masukan)</h2>
                <p className="text-xs text-slate-500">
                  Kelola judul, subjudul, petunjuk pengisian, tombol kirim, dan catatan privasi formulir Saran.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <select
                  aria-label="Status publikasi halaman Saran"
                  value={feedbackContent.status}
                  onChange={(e) =>
                    setFeedbackContent({
                      ...feedbackContent,
                      status: e.target.value === "draft" ? "draft" : "published",
                    })
                  }
                  className="text-xs font-bold px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-700"
                >
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                </select>
                <button
                  type="button"
                  onClick={() =>
                    saveContent(
                      "feedback.intro",
                      "masukan",
                      "intro",
                      "Saran & Masukan KRONABEL",
                      {
                        badge: feedbackContent.badge,
                        title: feedbackContent.title,
                        subtitle: feedbackContent.subtitle,
                        instructionText: feedbackContent.instructionText,
                        submitButtonText: feedbackContent.submitButtonText,
                        successTitle: feedbackContent.successTitle,
                        successMessage: feedbackContent.successMessage,
                        successButtonText: feedbackContent.successButtonText,
                        privacyNote: feedbackContent.privacyNote,
                      },
                      feedbackContent.status
                    )
                  }
                  disabled={savingKey === "feedback.intro"}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-forest-900 hover:bg-forest-800 text-white font-bold text-xs shadow-sm transition-all disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingKey === "feedback.intro" ? "Menyimpan..." : "Simpan Halaman Saran"}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="saran-badge" className="text-xs font-bold text-slate-700 block">
                  Label Lencana Atas
                </label>
                <input
                  id="saran-badge"
                  type="text"
                  value={feedbackContent.badge}
                  onChange={(e) => setFeedbackContent({ ...feedbackContent, badge: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="saran-title" className="text-xs font-bold text-slate-700 block">
                  Judul Halaman
                </label>
                <input
                  id="saran-title"
                  type="text"
                  value={feedbackContent.title}
                  onChange={(e) => setFeedbackContent({ ...feedbackContent, title: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="saran-subtitle" className="text-xs font-bold text-slate-700 block">
                Subjudul / Deskripsi Pembuka
              </label>
              <textarea
                id="saran-subtitle"
                rows={2}
                value={feedbackContent.subtitle}
                onChange={(e) => setFeedbackContent({ ...feedbackContent, subtitle: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none leading-relaxed"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="saran-instruction" className="text-xs font-bold text-slate-700 block">
                  Teks Petunjuk Pengisian
                </label>
                <textarea
                  id="saran-instruction"
                  rows={2}
                  value={feedbackContent.instructionText}
                  onChange={(e) =>
                    setFeedbackContent({ ...feedbackContent, instructionText: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none leading-relaxed"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="saran-submit-label" className="text-xs font-bold text-slate-700 block">
                  Label Tombol Kirim
                </label>
                <input
                  id="saran-submit-label"
                  type="text"
                  value={feedbackContent.submitButtonText}
                  onChange={(e) =>
                    setFeedbackContent({ ...feedbackContent, submitButtonText: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 space-y-4">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
                Konfirmasi Setelah Pengiriman &amp; Catatan Privasi
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="saran-success-title" className="text-xs font-bold text-slate-700 block">
                    Judul Konfirmasi Terkirim
                  </label>
                  <input
                    id="saran-success-title"
                    type="text"
                    value={feedbackContent.successTitle}
                    onChange={(e) =>
                      setFeedbackContent({ ...feedbackContent, successTitle: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="saran-success-btn" className="text-xs font-bold text-slate-700 block">
                    Label Tombol Kirim Ulang
                  </label>
                  <input
                    id="saran-success-btn"
                    type="text"
                    value={feedbackContent.successButtonText}
                    onChange={(e) =>
                      setFeedbackContent({ ...feedbackContent, successButtonText: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="saran-success-message" className="text-xs font-bold text-slate-700 block">
                  Teks Konfirmasi Setelah Pengiriman
                </label>
                <textarea
                  id="saran-success-message"
                  rows={2}
                  value={feedbackContent.successMessage}
                  onChange={(e) =>
                    setFeedbackContent({ ...feedbackContent, successMessage: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none leading-relaxed"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="saran-privacy-note" className="text-xs font-bold text-slate-700 block">
                  Catatan Privasi Formulir
                </label>
                <textarea
                  id="saran-privacy-note"
                  rows={2}
                  value={feedbackContent.privacyNote}
                  onChange={(e) =>
                    setFeedbackContent({ ...feedbackContent, privacyNote: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none leading-relaxed"
                />
              </div>
            </div>
          </div>
        )}

        {/* 7. DUKUNGAN */}
        {activeTab === "dukungan" && (
          <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Dukungan Pengembang (/dukungan)</h2>
                <p className="text-xs text-slate-500">
                  Kontrol tunggal status dukungan sukarela, tautan Saweria, deskripsi halaman, dan label tombol CTA.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <select
                  aria-label="Status publikasi halaman Dukungan"
                  value={supportContent.status}
                  onChange={(e) =>
                    setSupportContent({
                      ...supportContent,
                      status: e.target.value === "draft" ? "draft" : "published",
                    })
                  }
                  className="text-xs font-bold px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-700"
                >
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                </select>
                <button
                  type="button"
                  onClick={() =>
                    saveContent(
                      "support.intro",
                      "dukungan",
                      "intro",
                      "Halaman Dukungan Pengembang",
                      {
                        supportStatus: supportContent.supportStatus,
                        saweriaUrl: supportContent.saweriaUrl,
                        badge: supportContent.badge,
                        title: supportContent.title,
                        subtitle: supportContent.subtitle,
                        cardTitle: supportContent.cardTitle,
                        cardDescription: supportContent.cardDescription,
                        buttonText: supportContent.buttonText,
                        disclaimer: supportContent.disclaimer,
                      },
                      supportContent.status
                    )
                  }
                  disabled={savingKey === "support.intro"}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-forest-900 hover:bg-forest-800 text-white font-bold text-xs shadow-sm transition-all disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingKey === "support.intro" ? "Menyimpan..." : "Simpan Dukungan"}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2 space-y-1.5">
                <label htmlFor="support-saweria-url" className="text-xs font-bold text-slate-700 block">
                  URL Saweria
                </label>
                <input
                  id="support-saweria-url"
                  type="url"
                  value={supportContent.saweriaUrl}
                  onChange={(e) =>
                    setSupportContent({ ...supportContent, saweriaUrl: e.target.value })
                  }
                  placeholder="https://saweria.co/sartikamuhammadeko"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="support-status-toggle" className="text-xs font-bold text-slate-700 block">
                  Status Dukungan
                </label>
                <select
                  id="support-status-toggle"
                  value={supportContent.supportStatus}
                  onChange={(e) =>
                    setSupportContent({
                      ...supportContent,
                      supportStatus: e.target.value === "inactive" ? "inactive" : "active",
                    })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-800 focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                >
                  <option value="active">Aktif (Tautan &amp; Pop-up Tampil)</option>
                  <option value="inactive">Nonaktif (Tautan &amp; Pop-up Disembunyikan)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="support-badge" className="text-xs font-bold text-slate-700 block">
                  Label Lencana Atas
                </label>
                <input
                  id="support-badge"
                  type="text"
                  value={supportContent.badge}
                  onChange={(e) => setSupportContent({ ...supportContent, badge: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="support-title" className="text-xs font-bold text-slate-700 block">
                  Judul Halaman
                </label>
                <input
                  id="support-title"
                  type="text"
                  value={supportContent.title}
                  onChange={(e) => setSupportContent({ ...supportContent, title: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="support-subtitle" className="text-xs font-bold text-slate-700 block">
                Subjudul / Deskripsi Halaman
              </label>
              <textarea
                id="support-subtitle"
                rows={2}
                value={supportContent.subtitle}
                onChange={(e) => setSupportContent({ ...supportContent, subtitle: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none leading-relaxed"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
              <div className="space-y-1.5">
                <label htmlFor="support-card-title" className="text-xs font-bold text-slate-700 block">
                  Judul Kartu Dukungan
                </label>
                <input
                  id="support-card-title"
                  type="text"
                  value={supportContent.cardTitle}
                  onChange={(e) =>
                    setSupportContent({ ...supportContent, cardTitle: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="support-button-text" className="text-xs font-bold text-slate-700 block">
                  Label Tombol Aksi
                </label>
                <input
                  id="support-button-text"
                  type="text"
                  value={supportContent.buttonText}
                  onChange={(e) =>
                    setSupportContent({ ...supportContent, buttonText: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="support-card-desc" className="text-xs font-bold text-slate-700 block">
                Deskripsi Ajakan Dukungan
              </label>
              <textarea
                id="support-card-desc"
                rows={2}
                value={supportContent.cardDescription}
                onChange={(e) =>
                  setSupportContent({ ...supportContent, cardDescription: e.target.value })
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none leading-relaxed"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="support-disclaimer" className="text-xs font-bold text-slate-700 block">
                Keterangan Kesukarelaan
              </label>
              <textarea
                id="support-disclaimer"
                rows={2}
                value={supportContent.disclaimer}
                onChange={(e) =>
                  setSupportContent({ ...supportContent, disclaimer: e.target.value })
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-700 focus:outline-none leading-relaxed"
              />
            </div>
          </div>
        )}

        {/* 8. PRIVASI */}
        {activeTab === "privasi" && (
          <PrivacyCmsEditor
            value={privacyContent}
            status={privacyStatus}
            saving={savingKey === "privacy.header"}
            onChange={setPrivacyContent}
            onStatusChange={setPrivacyStatus}
            onSave={() =>
              saveContent(
                "privacy.header",
                "privasi",
                "header",
                "Kebijakan Privasi KRONABEL",
                privacyContent as unknown as Record<string, unknown>,
                privacyStatus
              )
            }
          />
        )}

        {/* 9. FOOTER */}
        {activeTab === "footer" && (
          <FooterCmsEditor
            value={footerContent}
            status={footerStatus}
            saving={savingKey === "footer.general"}
            onChange={setFooterContent}
            onStatusChange={setFooterStatus}
            onSave={() =>
              saveContent(
                "footer.general",
                "footer",
                "general",
                "Footer Website",
                footerContent as unknown as Record<string, unknown>,
                footerStatus
              )
            }
          />
        )}
      </div>
    </div>
  );
}
