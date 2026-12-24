"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { adminFetch } from "@/lib/auth/admin-fetch";

interface MediaItem {
  name: string;
  id?: string;
  created_at?: string;
  metadata?: {
    size?: number;
    mimetype?: string;
  };
  publicUrl: string;
  inUse?: boolean;
  usedIn?: string[];
}

type AdminRole = "superadmin" | "admin" | "editor";

async function safeParseJson(res: Response): Promise<Record<string, unknown> | null> {
  try {
    const data = await res.json();
    return data && typeof data === "object" ? (data as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export default function AdminMediaPage() {
  const [mediaList, setMediaList] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [toastMessage, setToastMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [userRole, setUserRole] = useState<AdminRole | null>(null);
  const [storageUnavailable, setStorageUnavailable] = useState<string | null>(null);
  const [apiErrorBanner, setApiErrorBanner] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const canDeleteMedia =
    !storageUnavailable && (userRole === "superadmin" || userRole === "admin");

  const showToast = useCallback((text: string, type: "success" | "error" = "success") => {
    setToastMessage({ text, type });
    setTimeout(() => setToastMessage(null), 4000);
  }, []);

  const fetchMediaAndRole = useCallback(async () => {
    try {
      setLoading(true);
      setApiErrorBanner(null);

      const [meRes, mediaRes] = await Promise.all([
        adminFetch("/api/auth/me").catch(() => null),
        adminFetch("/api/admin/media"),
      ]);

      if (meRes && meRes.ok) {
        const meData = await safeParseJson(meRes);
        const role = (meData?.user as { role?: AdminRole } | undefined)?.role;
        if (role === "superadmin" || role === "admin" || role === "editor") {
          setUserRole(role);
        }
      }

      const data = await safeParseJson(mediaRes);
      if (mediaRes.ok) {
        setStorageUnavailable(null);
        setMediaList(Array.isArray(data?.media) ? (data.media as MediaItem[]) : []);
      } else if (mediaRes.status === 503 && data?.code === "STORAGE_UNAVAILABLE") {
        const msg =
          typeof data?.error === "string" && data.error
            ? data.error
            : "Penyimpanan media Cloudflare R2 belum tersedia pada lingkungan ini.";
        setStorageUnavailable(msg);
        setMediaList([]);
      } else {
        const msg =
          typeof data?.error === "string" && data.error
            ? data.error
            : `Gagal memuat daftar media (HTTP ${mediaRes.status}).`;
        setApiErrorBanner(msg);
        showToast(msg, "error");
      }
    } catch {
      const msg = "Koneksi gagal saat memuat daftar media dari server.";
      setApiErrorBanner(msg);
      showToast(msg, "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchMediaAndRole();
  }, [fetchMediaAndRole]);

  const handleFileUpload = async (files: FileList | null) => {
    if (storageUnavailable || !files || files.length === 0) return;
    const file = files[0];

    // Validasi ukuran awal di klien: max 5MB
    if (file.size <= 0) {
      showToast("Berkas gambar kosong atau rusak.", "error");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast("Ukuran berkas melebihi batas maksimal 5 MB.", "error");
      return;
    }

    const allowedTypes = ["image/png", "image/jpeg", "image/webp"];
    if (!allowedTypes.includes(file.type)) {
      showToast("Format berkas harus gambar (PNG, JPG, atau WebP).", "error");
      return;
    }

    setUploading(true);
    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await adminFetch("/api/admin/media", {
        method: "POST",
        body: formData,
      });
      const data = await safeParseJson(res);

      if (res.ok && data?.success === true) {
        showToast("Berkas media berhasil diunggah ke Cloudflare R2.");
        await fetchMediaAndRole();
        if (fileInputRef.current) fileInputRef.current.value = "";
      } else if (res.status === 503 && data?.code === "STORAGE_UNAVAILABLE") {
        const msg =
          typeof data?.error === "string" && data.error
            ? data.error
            : "Penyimpanan media Cloudflare R2 belum tersedia pada lingkungan ini.";
        setStorageUnavailable(msg);
        showToast(msg, "error");
      } else {
        const msg =
          typeof data?.error === "string" && data.error
            ? data.error
            : `Gagal mengunggah media (HTTP ${res.status}).`;
        showToast(msg, "error");
      }
    } catch {
      showToast("Terjadi kesalahan jaringan saat mengunggah berkas.", "error");
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (filename: string) => {
    if (!canDeleteMedia) {
      setDeleteTarget(null);
      showToast("Penghapusan media tidak tersedia atau peran Anda tidak diizinkan.", "error");
      return;
    }

    setIsDeleting(true);
    try {
      const res = await adminFetch(`/api/admin/media?name=${encodeURIComponent(filename)}`, {
        method: "DELETE",
      });
      const data = await safeParseJson(res);

      if (res.ok && data?.success === true) {
        showToast("Berkas media berhasil dihapus dari Cloudflare R2.");
        setMediaList((prev) => prev.filter((item) => item.name !== filename));
        setDeleteTarget(null);
      } else if (res.status === 503 && data?.code === "STORAGE_UNAVAILABLE") {
        const msg =
          typeof data?.error === "string" && data.error
            ? data.error
            : "Penyimpanan media Cloudflare R2 belum tersedia pada lingkungan ini.";
        setStorageUnavailable(msg);
        setDeleteTarget(null);
        showToast(msg, "error");
      } else {
        const msg =
          typeof data?.error === "string" && data.error
            ? data.error
            : `Gagal menghapus media (HTTP ${res.status}).`;
        showToast(msg, "error");
        if (res.status === 409) {
          setDeleteTarget(null);
        }
      }
    } catch {
      showToast("Terjadi kesalahan jaringan saat menghapus berkas.", "error");
    } finally {
      setIsDeleting(false);
    }
  };

  const copyToClipboard = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      showToast("URL media berhasil disalin ke clipboard!");
    } catch {
      showToast("Gagal menyalin URL secara otomatis.", "error");
    }
  };

  const formatFileSize = (bytes?: number) => {
    if (!bytes) return "0 KB";
    const k = 1024;
    const sizes = ["B", "KB", "MB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
  };

  const filteredMedia = mediaList.filter((item) =>
    item.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-6">
        {/* Toast Notification */}
        {toastMessage && (
          <div
            className={`fixed bottom-6 right-6 z-50 px-4 py-3 rounded-xl shadow-lg text-sm font-medium flex items-center gap-2 animate-bounce-short ${
              toastMessage.type === "success"
                ? "bg-emerald-900 text-emerald-100 border border-emerald-700"
                : "bg-rose-900 text-rose-100 border border-rose-700"
            }`}
          >
            {toastMessage.type === "success" ? (
              <svg className="w-5 h-5 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            ) : (
              <svg className="w-5 h-5 text-rose-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            )}
            {toastMessage.text}
          </div>
        )}

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Pustaka Media & Aset</h1>
            <p className="text-sm text-slate-500 mt-1">
              Kelola gambar, logo, screenshot, dan aset visual KRONABEL di Cloudflare R2 Storage (bucket <code className="text-emerald-700 font-mono bg-emerald-50 px-1.5 py-0.5 rounded">MEDIA_BUCKET</code>).
            </p>
          </div>

          <div className="flex items-center gap-3">
            <input
              type="file"
              ref={fileInputRef}
              accept="image/png,image/jpeg,image/webp"
              disabled={uploading || Boolean(storageUnavailable)}
              className="hidden"
              onChange={(e) => handleFileUpload(e.target.files)}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading || Boolean(storageUnavailable)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 disabled:opacity-50 disabled:cursor-not-allowed transition shadow-sm"
            >
              {uploading ? (
                <>
                  <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path>
                  </svg>
                  Mengunggah...
                </>
              ) : (
                <>
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                  </svg>
                  Unggah Media Baru
                </>
              )}
            </button>
          </div>
        </div>

        {/* Persistent 503 Storage Unavailable Banner */}
        {storageUnavailable && (
          <div
            role="alert"
            className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950 flex items-start gap-3"
          >
            <svg className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <div className="text-xs sm:text-sm space-y-1">
              <div className="font-bold">Penyimpanan Cloudflare R2 Tidak Tersedia (503 STORAGE_UNAVAILABLE)</div>
              <p>{storageUnavailable}</p>
              <p className="text-amber-800">
                Operasi unggah dan hapus dinonaktifkan. Aset gambar bawaan di halaman publik tetap dilayani oleh Cloudflare Workers Static Assets (<code className="font-mono">/images/screenshot_real_compact.png</code>).
              </p>
            </div>
          </div>
        )}

        {/* Persistent API/Network Error Banner */}
        {apiErrorBanner && !storageUnavailable && (
          <div
            role="alert"
            className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-rose-900 flex items-center justify-between gap-3 text-xs sm:text-sm"
          >
            <span>{apiErrorBanner}</span>
            <button
              type="button"
              onClick={fetchMediaAndRole}
              className="px-3 py-1.5 rounded-lg bg-rose-700 text-white text-xs font-semibold hover:bg-rose-800 transition shrink-0"
            >
              Muat Ulang
            </button>
          </div>
        )}

        {/* Upload Dropzone Box */}
        <button
          type="button"
          disabled={uploading || Boolean(storageUnavailable)}
          onClick={() => fileInputRef.current?.click()}
          className={`w-full border-2 border-dashed rounded-2xl p-6 sm:p-8 transition text-center group ${
            storageUnavailable
              ? "border-slate-200 bg-slate-100/70 opacity-60 cursor-not-allowed"
              : "border-slate-300 hover:border-emerald-600 bg-slate-50/50 hover:bg-emerald-50/30 cursor-pointer"
          }`}
        >
          <div className="mx-auto w-12 h-12 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-700 group-hover:scale-110 transition">
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
            </svg>
          </div>
          <p className="mt-3 text-sm font-semibold text-slate-800">
            {storageUnavailable
              ? "Unggah media dinonaktifkan sementara (R2 belum aktif)"
              : "Klik gambar atau area ini untuk mengunggah ke Cloudflare R2"}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Format yang didukung: PNG, JPG, WebP (Maksimal 5 MB per berkas).
          </p>
        </button>

        {/* Search & Counter Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200">
          <div className="relative flex-1 max-w-md">
            <svg className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              type="text"
              placeholder="Cari nama berkas media..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs sm:text-sm rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
            />
          </div>
          <div className="text-xs text-slate-500">
            Total Media: <span className="font-semibold text-slate-800">{filteredMedia.length} berkas</span>
          </div>
        </div>

        {/* Media Grid */}
        {loading ? (
          <div className="py-20 text-center">
            <div className="inline-block w-8 h-8 border-3 border-emerald-600 border-t-transparent rounded-full animate-spin"></div>
            <p className="mt-3 text-sm text-slate-500">Memuat berkas media dari Cloudflare R2...</p>
          </div>
        ) : filteredMedia.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
            <svg className="mx-auto w-12 h-12 text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
            <h3 className="mt-3 text-base font-semibold text-slate-800">
              {storageUnavailable
                ? "Penyimpanan media R2 belum aktif pada lingkungan ini"
                : searchQuery
                ? "Tidak ada media yang cocok dengan pencarian"
                : "Belum ada berkas media"}
            </h3>
            <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
              {storageUnavailable
                ? "Aktifkan binding MEDIA_BUCKET pada environment Cloudflare Worker apabila pustaka media dinamis dibutuhkan."
                : searchQuery
                ? "Coba kata kunci pencarian yang lain."
                : "Unggah screenshot aplikasi, logo, atau ilustrasi panduan untuk digunakan di CMS website."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {filteredMedia.map((item) => (
              <div
                key={item.name}
                className="group bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs hover:shadow-md transition flex flex-col"
              >
                {/* Thumbnail */}
                <div className="aspect-square bg-slate-100 relative overflow-hidden flex items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.publicUrl}
                    alt={item.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                    loading="lazy"
                  />
                  {item.inUse && (
                    <span
                      title={`Direferensikan oleh: ${(item.usedIn || []).join(", ")}`}
                      className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-900/90 text-emerald-100 shadow-xs"
                    >
                      Digunakan
                    </span>
                  )}
                  <div className="absolute inset-0 bg-slate-900/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2 p-2">
                    <button
                      onClick={() => copyToClipboard(item.publicUrl)}
                      title="Salin URL Publik"
                      className="p-2 rounded-lg bg-white/90 text-slate-700 hover:bg-white hover:text-emerald-700 transition"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" />
                      </svg>
                    </button>
                    <a
                      href={item.publicUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Buka Gambar Asli"
                      className="p-2 rounded-lg bg-white/90 text-slate-700 hover:bg-white hover:text-emerald-700 transition"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                      </svg>
                    </a>
                    {canDeleteMedia && (
                      <button
                        onClick={() => setDeleteTarget(item.name)}
                        title={
                          item.inUse
                            ? "Sedang digunakan oleh CMS (hapus ditolak jika masih tertaut)"
                            : "Hapus Berkas"
                        }
                        className="p-2 rounded-lg bg-white/90 text-rose-600 hover:bg-rose-50 transition"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </button>
                    )}
                  </div>
                </div>

                {/* Details */}
                <div className="p-3 flex-1 flex flex-col justify-between">
                  <div className="font-medium text-slate-800 text-xs truncate" title={item.name}>
                    {item.name}
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                    <span>{formatFileSize(item.metadata?.size)}</span>
                    <button
                      onClick={() => copyToClipboard(item.publicUrl)}
                      className="text-emerald-700 hover:underline hover:text-emerald-800"
                    >
                      Salin URL
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Delete Confirmation Modal */}
        {deleteTarget && canDeleteMedia && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-xl space-y-4">
              <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </div>
              <div className="text-center">
                <h3 className="text-base font-bold text-slate-900">Hapus Berkas Media?</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Berkas <span className="font-mono font-semibold text-slate-700">{deleteTarget}</span> akan dihapus permanen dari Cloudflare R2 Storage. Tindakan ini tidak dapat dibatalkan.
                </p>
              </div>
              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  disabled={isDeleting}
                  className="flex-1 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(deleteTarget)}
                  disabled={isDeleting}
                  className="flex-1 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-50 transition"
                >
                  {isDeleting ? "Menghapus..." : "Ya, Hapus"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
  );
}

