"use client";

import { useState, useEffect, useCallback } from "react";
import { SITE_CONFIG } from "@/config/site";
import { adminFetch } from "@/lib/auth/admin-fetch";

interface GeneralSettings {
  brandName: string;
  brandSubtitle: string;
  tagline: string;
  description: string;
  siteUrl: string;
  targetOS: string;
  author: string;
}

interface DonationSettings {
  platform: string;
  url: string;
  status: "active" | "inactive";
  label: string;
  description: string;
}

interface ReleaseSettings {
  latestVersion: string;
  releaseDate: string;
  framework: string;
  architecture: string;
  githubReleaseUrl: string;
  repositoryUrl: string;
  installer: {
    filename: string;
    size: string;
    sha256: string;
    downloadUrl: string;
  };
}

interface StructuredSiteSettings {
  general: GeneralSettings;
  donation: DonationSettings;
  release: ReleaseSettings;
}

const DEFAULT_SETTINGS: StructuredSiteSettings = {
  general: {
    brandName: SITE_CONFIG.brandName,
    brandSubtitle: SITE_CONFIG.brandSubtitle,
    tagline: SITE_CONFIG.tagline,
    description: SITE_CONFIG.description,
    siteUrl: SITE_CONFIG.siteUrl,
    targetOS: SITE_CONFIG.targetOS,
    author: SITE_CONFIG.author,
  },
  donation: {
    platform: SITE_CONFIG.donation.platform,
    url: SITE_CONFIG.donation.url,
    status: SITE_CONFIG.donation.status,
    label: "Dukung Pengembang",
    description: SITE_CONFIG.donation.description,
  },
  release: {
    latestVersion: SITE_CONFIG.release.latestVersion,
    releaseDate: SITE_CONFIG.release.releaseDate,
    framework: SITE_CONFIG.release.framework,
    architecture: SITE_CONFIG.release.architecture,
    githubReleaseUrl: SITE_CONFIG.release.githubReleaseUrl,
    repositoryUrl: SITE_CONFIG.release.repositoryUrl,
    installer: {
      filename: SITE_CONFIG.release.installer.filename,
      size: SITE_CONFIG.release.installer.size,
      sha256: SITE_CONFIG.release.installer.sha256,
      downloadUrl: SITE_CONFIG.release.installer.downloadUrl,
    },
  },
};

function mergeStructuredSettings(rawSettings: Record<string, unknown>): StructuredSiteSettings {
  const rawGeneral = (rawSettings.general as Partial<GeneralSettings>) || {};
  const rawDonation = (rawSettings.donation as Partial<DonationSettings>) || {};
  const rawRelease = (rawSettings.release as Partial<ReleaseSettings>) || {};

  // Dukungan kompatibilitas mundur bila DB pernah menyimpan kunci datar legacy
  const legacySiteName = typeof rawSettings.siteName === "string" ? rawSettings.siteName : undefined;
  const legacyTagline = typeof rawSettings.tagline === "string" ? rawSettings.tagline : undefined;
  const legacyDescription = typeof rawSettings.description === "string" ? rawSettings.description : undefined;
  const legacySiteUrl = typeof rawSettings.productionUrl === "string" ? rawSettings.productionUrl : undefined;
  const legacySaweriaUrl = typeof rawSettings.saweriaUrl === "string" ? rawSettings.saweriaUrl : undefined;
  const legacyVersion = typeof rawSettings.latestVersion === "string" ? rawSettings.latestVersion.replace(/^v/i, "") : undefined;
  const legacyReleaseDate = typeof rawSettings.releaseDate === "string" ? rawSettings.releaseDate : undefined;
  const legacyInstallerUrl = typeof rawSettings.installerDownloadUrl === "string" ? rawSettings.installerDownloadUrl : undefined;

  return {
    general: {
      ...DEFAULT_SETTINGS.general,
      ...rawGeneral,
      brandName: rawGeneral.brandName ?? legacySiteName ?? DEFAULT_SETTINGS.general.brandName,
      tagline: rawGeneral.tagline ?? legacyTagline ?? DEFAULT_SETTINGS.general.tagline,
      description: rawGeneral.description ?? legacyDescription ?? DEFAULT_SETTINGS.general.description,
      siteUrl: rawGeneral.siteUrl ?? legacySiteUrl ?? DEFAULT_SETTINGS.general.siteUrl,
    },
    donation: {
      ...DEFAULT_SETTINGS.donation,
      ...rawDonation,
      url: rawDonation.url ?? legacySaweriaUrl ?? DEFAULT_SETTINGS.donation.url,
    },
    release: {
      ...DEFAULT_SETTINGS.release,
      ...rawRelease,
      latestVersion: rawRelease.latestVersion ?? legacyVersion ?? DEFAULT_SETTINGS.release.latestVersion,
      releaseDate: rawRelease.releaseDate ?? legacyReleaseDate ?? DEFAULT_SETTINGS.release.releaseDate,
      installer: {
        ...DEFAULT_SETTINGS.release.installer,
        ...(rawRelease.installer || {}),
        downloadUrl:
          rawRelease.installer?.downloadUrl ??
          legacyInstallerUrl ??
          DEFAULT_SETTINGS.release.installer.downloadUrl,
      },
    },
  };
}

export default function AdminSettingsPage() {
  const [settings, setSettings] = useState<StructuredSiteSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toastMessage, setToastMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);

  const showToast = useCallback((text: string, type: "success" | "error" = "success") => {
    setToastMessage({ text, type });
    setTimeout(() => setToastMessage(null), 3500);
  }, []);

  const fetchSettings = useCallback(async () => {
    try {
      setLoading(true);
      const res = await adminFetch("/api/admin/settings");
      const data = await res.json();
      if (res.ok && data.settings) {
        setSettings(mergeStructuredSettings(data.settings));
      }
    } catch {
      showToast("Gagal memuat pengaturan tersimpan dari database.", "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSaving(true);
      const entries: Array<{
        key: "general" | "donation" | "release";
        value: GeneralSettings | DonationSettings | ReleaseSettings;
        description: string;
      }> = [
        {
          key: "general",
          value: settings.general,
          description: "Pengaturan umum identitas website",
        },
        {
          key: "donation",
          value: settings.donation,
          description: "Konfigurasi donasi sukarela Saweria",
        },
        {
          key: "release",
          value: settings.release,
          description: "Konfigurasi rilis dan link download aplikasi",
        },
      ];

      for (const entry of entries) {
        const res = await adminFetch("/api/admin/settings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            key: entry.key,
            value: entry.value,
            description: entry.description,
            is_public: true,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || `Gagal menyimpan kunci ${entry.key}.`);
        }
      }
      showToast("Pengaturan JSONB (general, donation, release) berhasil disimpan ke Supabase!");
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Terjadi kesalahan saat menyimpan pengaturan.", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Toast */}
      {toastMessage && (
        <div
          className={`fixed bottom-6 right-6 z-50 px-4 py-3 rounded-xl shadow-lg text-sm font-medium flex items-center gap-2 ${
            toastMessage.type === "success"
              ? "bg-emerald-900 text-emerald-100 border border-emerald-700"
              : "bg-rose-900 text-rose-100 border border-rose-700"
          }`}
        >
          {toastMessage.text}
        </div>
      )}

      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Pengaturan Umum Website</h1>
        <p className="text-sm text-slate-500 mt-1">
          Konfigurasi JSONB terstruktur (<code className="font-mono text-xs bg-slate-100 px-1 rounded">general</code>,{" "}
          <code className="font-mono text-xs bg-slate-100 px-1 rounded">donation</code>, dan{" "}
          <code className="font-mono text-xs bg-slate-100 px-1 rounded">release</code>) dengan perlindungan flag <code className="font-mono text-xs bg-slate-100 px-1 rounded">is_public</code>.
        </p>
      </div>

      {loading ? (
        <div className="py-20 text-center">
          <div className="inline-block w-8 h-8 border-3 border-emerald-600 border-t-transparent rounded-full animate-spin"></div>
          <p className="mt-3 text-sm text-slate-500">Memuat konfigurasi situs...</p>
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-6">
          {/* 1. Identitas Website (general) */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-2xs space-y-4">
            <h2 className="text-base font-bold text-slate-900">1. Identitas Website & Metadata (general)</h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Merek / Produk</label>
                <input
                  type="text"
                  value={settings.general.brandName}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      general: { ...settings.general, brandName: e.target.value },
                    })
                  }
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Tagline Resmi</label>
                <input
                  type="text"
                  value={settings.general.tagline}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      general: { ...settings.general, tagline: e.target.value },
                    })
                  }
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Deskripsi Global (SEO)</label>
              <textarea
                rows={2}
                value={settings.general.description}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    general: { ...settings.general, description: e.target.value },
                  })
                }
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                required
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Domain Produksi Resmi</label>
                <input
                  type="url"
                  value={settings.general.siteUrl}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      general: { ...settings.general, siteUrl: e.target.value },
                    })
                  }
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 font-mono text-slate-800"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Subjudul Aplikasi</label>
                <input
                  type="text"
                  value={settings.general.brandSubtitle}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      general: { ...settings.general, brandSubtitle: e.target.value },
                    })
                  }
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                  required
                />
              </div>
            </div>
          </div>

          {/* 2. Integrasi Saweria (donation) */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-2xs space-y-4">
            <h2 className="text-base font-bold text-slate-900">2. Kanal Dukungan Pengembang (donation)</h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">URL Profil Saweria</label>
                <input
                  type="url"
                  value={settings.donation.url}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      donation: { ...settings.donation, url: e.target.value },
                    })
                  }
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 font-mono text-slate-800"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Status Dukungan</label>
                <select
                  value={settings.donation.status}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      donation: {
                        ...settings.donation,
                        status: e.target.value === "inactive" ? "inactive" : "active",
                      },
                    })
                  }
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                >
                  <option value="active">Aktif</option>
                  <option value="inactive">Nonaktif</option>
                </select>
              </div>
            </div>
          </div>

          {/* 3. Parameter Rilis Resmi (release - Installer EXE only) */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-2xs space-y-4">
            <h2 className="text-base font-bold text-slate-900">3. Versi Rilis & Installer Resmi (release)</h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor Versi Terkini</label>
                <input
                  type="text"
                  value={settings.release.latestVersion}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      release: { ...settings.release, latestVersion: e.target.value },
                    })
                  }
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 font-mono"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal Rilis Publik</label>
                <input
                  type="text"
                  value={settings.release.releaseDate}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      release: { ...settings.release, releaseDate: e.target.value },
                    })
                  }
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nama File Installer (.exe)</label>
                <input
                  type="text"
                  value={settings.release.installer.filename}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      release: {
                        ...settings.release,
                        installer: { ...settings.release.installer, filename: e.target.value },
                      },
                    })
                  }
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 font-mono"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Ukuran File Installer</label>
                <input
                  type="text"
                  value={settings.release.installer.size}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      release: {
                        ...settings.release,
                        installer: { ...settings.release.installer, size: e.target.value },
                      },
                    })
                  }
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 font-mono"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">URL Unduhan Installer (.exe)</label>
              <input
                type="url"
                value={settings.release.installer.downloadUrl}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    release: {
                      ...settings.release,
                      installer: { ...settings.release.installer, downloadUrl: e.target.value },
                    },
                  })
                }
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 font-mono text-slate-800"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">SHA-256 Installer</label>
              <input
                type="text"
                value={settings.release.installer.sha256}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    release: {
                      ...settings.release,
                      installer: { ...settings.release.installer, sha256: e.target.value },
                    },
                  })
                }
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 font-mono text-slate-800"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">URL GitHub Release</label>
              <input
                type="url"
                value={settings.release.githubReleaseUrl}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    release: { ...settings.release, githubReleaseUrl: e.target.value },
                  })
                }
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 font-mono text-slate-800"
                required
              />
            </div>

            <p className="text-xs text-slate-500">
              Mulai KRONABEL v1.2.5, distribusi resmi hanya tersedia dalam format Windows Setup Installer (.exe).
            </p>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 disabled:opacity-50 transition shadow-sm"
            >
              {saving ? "Menyimpan Perubahan..." : "Simpan Semua Pengaturan"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
