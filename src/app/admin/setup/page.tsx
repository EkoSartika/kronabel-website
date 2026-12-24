"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ShieldCheck,
  Mail,
  User,
  KeyRound,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  RefreshCw,
} from "lucide-react";
import { adminFetch } from "@/lib/auth/admin-fetch";

interface SetupStatus {
  configured: boolean;
  connected?: boolean;
  isSetupLocked?: boolean;
  authenticatedEmail?: string;
  message?: string;
  error?: string;
}

export default function AdminSetupPage() {
  const router = useRouter();
  const [username, setUsername] = useState("superadmin");
  const [setupSecret, setSetupSecret] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [status, setStatus] = useState<SetupStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);

  const checkStatus = async () => {
    setStatusLoading(true);
    try {
      const res = await adminFetch("/api/admin/setup");
      const data = (await res.json()) as SetupStatus;
      setStatus(data);
    } catch {
      setStatus({
        configured: false,
        error: "Gagal menghubungi server aplikasi.",
      });
    } finally {
      setStatusLoading(false);
    }
  };

  useEffect(() => {
    checkStatus();
  }, []);

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage("");
    setSuccessMessage("");
    setLoading(true);

    try {
      const res = await adminFetch("/api/admin/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, setupSecret }),
      });

      const data = (await res.json()) as { error?: string; message?: string };

      if (!res.ok) {
        setErrorMessage(data.error || "Gagal melakukan inisialisasi akun superadmin.");
        setLoading(false);
        return;
      }

      setSuccessMessage(data.message || "Akun superadmin berhasil didaftarkan!");
      setTimeout(() => {
        router.push("/admin");
      }, 1800);
    } catch {
      setErrorMessage("Terjadi kesalahan koneksi saat menghubungi server.");
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 sm:p-6 bg-gradient-to-br from-ivory-100 via-ivory-50 to-emerald-50">
      <div className="w-full max-w-lg bg-white rounded-3xl shadow-xl border border-slate-200/80 p-8 sm:p-10 space-y-6">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center mx-auto shadow-sm">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight">
            Inisialisasi Superadmin Cloudflare D1
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Daftarkan akun superadmin pertama menggunakan identitas email Cloudflare Access yang terverifikasi.
          </p>
        </div>

        {statusLoading ? (
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-slate-500 text-xs flex items-center gap-2">
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            <span>Memeriksa status koneksi D1 & Cloudflare Access...</span>
          </div>
        ) : status && status.connected ? (
          <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200/80 text-emerald-900 text-xs space-y-1">
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>Cloudflare D1 Terhubung</span>
            </div>
            <p className="text-[11px] text-emerald-800">
              {status.isSetupLocked
                ? "Sistem sudah memiliki administrator aktif. Formulir inisialisasi dinonaktifkan."
                : "Database D1 siap untuk mendaftarkan superadmin pertama dengan ADMIN_SETUP_SECRET."}
            </p>
          </div>
        ) : status && !status.connected ? (
          <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-900 text-xs space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-bold text-red-800">
                <AlertCircle className="w-4 h-4 text-red-600" />
                <span>Koneksi atau Sesi Terkendala</span>
              </div>
              <button
                type="button"
                onClick={checkStatus}
                className="inline-flex items-center gap-1 text-[11px] text-red-700 hover:text-red-900 font-semibold"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Cek Ulang</span>
              </button>
            </div>
            <p className="leading-relaxed text-[11px] text-red-800 font-medium bg-white/70 p-2 rounded-xl border border-red-100">
              {status.message || status.error || "Pastikan sesi Cloudflare Access dan binding D1 tersedia."}
            </p>
          </div>
        ) : null}

        <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200 text-xs text-amber-950 space-y-1">
          <p className="font-bold">Akun Non-Login (Cloudflare Access Only):</p>
          <p className="leading-relaxed text-amber-900">
            Tidak ada kata sandi aplikasi yang disimpan. Identitas email diambil langsung dari token{" "}
            <strong>Cloudflare Access (RS256)</strong> yang aktif dan hanya dapat dijalankan satu kali saat tabel{" "}
            <code>admin_users</code> kosong.
          </p>
        </div>

        {errorMessage && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <p className="leading-relaxed">{errorMessage}</p>
          </div>
        )}

        {successMessage && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <p className="leading-relaxed">{successMessage} Mengalihkan ke Dashboard Admin...</p>
          </div>
        )}

        <form onSubmit={handleSetup} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 block">
              Email Cloudflare Access Terverifikasi
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                readOnly
                value={status?.authenticatedEmail || "(Menunggu sesi Cloudflare Access)"}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-700 font-mono"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 block">
              Username Tampilan
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="superadmin"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-transparent transition-all font-mono"
              />
            </div>
          </div>

          <div className="space-y-1.5 pt-1">
            <label className="text-xs font-bold text-slate-700 block">
              Setup Secret Token (Wajib — ADMIN_SETUP_SECRET)
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                value={setupSecret}
                onChange={(e) => setSetupSecret(e.target.value)}
                placeholder="Masukkan token ADMIN_SETUP_SECRET"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-transparent transition-all font-mono"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || Boolean(status?.isSetupLocked) || !status?.authenticatedEmail}
            className="w-full inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white font-bold text-sm shadow-md transition-all disabled:opacity-50"
          >
            <span>{loading ? "Memproses Inisialisasi..." : "Daftarkan Superadmin Pertama"}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="pt-4 border-t border-slate-100 text-center space-y-1.5">
          <Link
            href="/admin"
            className="text-xs font-bold text-slate-600 hover:text-emerald-800 block"
          >
            Buka Dashboard Admin &rarr;
          </Link>
          <Link
            href="/"
            className="text-[11px] font-semibold text-slate-400 hover:text-slate-600 block"
          >
            Kembali ke Beranda
          </Link>
        </div>
      </div>
    </div>
  );
}
