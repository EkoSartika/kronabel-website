"use client";

import React, { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, AlertCircle, ShieldCheck, LogOut } from "lucide-react";
import { ACCESS_LOGOUT_PATH } from "@/lib/auth/admin-fetch";
import { sanitizeAdminNextPath } from "@/lib/security/redirect";

function AccessPortalContent() {
  const searchParams = useSearchParams();
  const nextUrl = sanitizeAdminNextPath(searchParams.get("next"), "/admin");
  const errorParam = searchParams.get("error");

  let alertTitle = "";
  let alertBody = "";
  if (errorParam === "unauthorized") {
    alertTitle = "Akses Ditolak (403)";
    alertBody =
      "Akun Cloudflare Access Anda tidak terdaftar atau telah dinonaktifkan pada database pengelola KRONABEL CMS. Jika Anda menggunakan akun email yang salah, silakan keluar dari sesi Access lalu masuk kembali dengan email yang terdaftar.";
  } else if (errorParam === "session_expired") {
    alertTitle = "Sesi Autentikasi Berakhir (401)";
    alertBody =
      "Token sesi Cloudflare Access belum ditemukan atau sudah kedaluwarsa. Klik tombol di bawah untuk mengautentikasi ulang melalui Cloudflare Access.";
  } else if (errorParam === "unavailable") {
    alertTitle = "Layanan Autentikasi Tidak Tersedia (503)";
    alertBody =
      "Konfigurasi Cloudflare Access, JWKS, atau database D1 sedang tidak tersedia pada server saat ini.";
  }

  return (
    <div className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-slate-200 overflow-hidden">
      {/* Top Header */}
      <div className="bg-gradient-to-r from-emerald-900 to-emerald-800 p-8 text-white text-center">
        <div className="w-14 h-14 rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 flex items-center justify-center mx-auto mb-4 text-gold-300">
          <ShieldCheck className="w-8 h-8" />
        </div>
        <h1 className="text-2xl font-black tracking-tight">KRONABEL CMS</h1>
        <p className="text-xs text-emerald-100/80 mt-1">
          Autentikasi Terproteksi Cloudflare Zero Trust Access
        </p>
      </div>

      {/* Content */}
      <div className="p-8 space-y-5">
        {alertBody && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs space-y-1">
            <div className="flex items-center gap-2 font-bold">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{alertTitle}</span>
            </div>
            <p className="leading-relaxed">{alertBody}</p>
          </div>
        )}

        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 leading-relaxed">
          Login berbasis kata sandi internal telah dinonaktifkan. Seluruh pengelola masuk menggunakan{" "}
          <strong>Cloudflare Access (One-Time PIN)</strong> dan diverifikasi terhadap peran RBAC di{" "}
          <strong>Cloudflare D1</strong>.
        </div>

        <div className="space-y-3">
          <a
            href={nextUrl}
            className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-bold text-sm text-white bg-emerald-800 hover:bg-emerald-900 transition-colors shadow-md"
          >
            <span>Masuk ke Dashboard via Cloudflare Access</span>
            <ArrowRight className="w-4 h-4" />
          </a>

          <a
            href={ACCESS_LOGOUT_PATH}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl font-semibold text-xs text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar Sesi Cloudflare Access (/cdn-cgi/access/logout)</span>
          </a>
        </div>

        <div className="pt-4 border-t border-slate-100 text-center space-y-2">
          <p className="text-[11px] text-slate-500">
            Sistem baru dan belum memiliki superadmin?{" "}
            <Link href="/admin/setup" className="font-bold text-emerald-800 hover:underline">
              Inisialisasi Awal
            </Link>
          </p>
          <Link
            href="/"
            className="text-[11px] font-semibold text-slate-400 hover:text-slate-600 block"
          >
            &larr; Kembali ke Website Publik
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
      <Suspense
        fallback={
          <div className="w-full max-w-md bg-white rounded-3xl shadow-xl p-12 text-center">
            <div className="inline-block w-8 h-8 border-3 border-emerald-700 border-t-transparent rounded-full animate-spin"></div>
            <p className="mt-4 text-sm text-slate-500">Memuat portal autentikasi...</p>
          </div>
        }
      >
        <AccessPortalContent />
      </Suspense>
    </div>
  );
}
