"use client";

import { useCallback, useEffect, useState } from "react";
import { Shield, UserPlus, CheckCircle2, AlertCircle, Lock, ShieldCheck } from "lucide-react";
import { adminFetch } from "@/lib/auth/admin-fetch";

type AdminRole = "superadmin" | "admin" | "editor";

interface AdminUserItem {
  id: string;
  email: string;
  username: string;
  role: AdminRole;
  is_active: boolean;
  must_reset_password: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

const ROLE_LABELS: Record<AdminRole, string> = {
  superadmin: "Superadmin",
  admin: "Admin",
  editor: "Editor",
};

const ROLE_BADGE_CLASSES: Record<AdminRole, string> = {
  superadmin: "bg-amber-100 text-amber-900 border-amber-200",
  admin: "bg-emerald-100 text-emerald-900 border-emerald-200",
  editor: "bg-sky-100 text-sky-900 border-sky-200",
};

export default function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [currentRole, setCurrentRole] = useState<AdminRole | null>(null);
  const [loading, setLoading] = useState(true);
  const [forbiddenMessage, setForbiddenMessage] = useState<string | null>(null);

  const [emailInput, setEmailInput] = useState("");
  const [usernameInput, setUsernameInput] = useState("");
  const [roleInput, setRoleInput] = useState<AdminRole>("editor");
  const [submitting, setSubmitting] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; type: "success" | "error" } | null>(null);

  const showToast = (text: string, type: "success" | "error" = "success") => {
    setToast({ text, type });
    setTimeout(() => setToast(null), 4000);
  };

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setForbiddenMessage(null);

      const [meRes, usersRes] = await Promise.all([
        adminFetch("/api/auth/me"),
        adminFetch("/api/admin/users"),
      ]);

      if (meRes.ok) {
        const meJson = (await meRes.json()) as {
          user?: { id: string; role: AdminRole };
        };
        if (meJson?.user) {
          setCurrentUserId(meJson.user.id);
          setCurrentRole(meJson.user.role);
        }
      }

      if (usersRes.status === 403) {
        const errJson = (await usersRes.json().catch(() => ({}))) as { error?: string };
        setForbiddenMessage(
          errJson.error || "Hanya Superadmin yang memiliki otorisasi mengelola akun pengelola CMS."
        );
        setUsers([]);
        return;
      }

      const usersJson = (await usersRes.json()) as {
        users?: AdminUserItem[];
        error?: string;
      };

      if (!usersRes.ok) {
        showToast(usersJson.error || "Gagal memuat daftar akun pengelola.", "error");
        return;
      }

      setUsers(usersJson.users || []);
    } catch {
      showToast("Terjadi kendala koneksi saat memuat data pengguna.", "error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      const res = await adminFetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: emailInput.trim().toLowerCase(),
          username: usernameInput.trim(),
          role: roleInput,
        }),
      });
      const data = (await res.json()) as { error?: string; user?: AdminUserItem };
      if (!res.ok) {
        showToast(data.error || "Gagal menambahkan pengelola.", "error");
        return;
      }

      setEmailInput("");
      setUsernameInput("");
      setRoleInput("editor");
      showToast("Akun pengelola berhasil didaftarkan di Cloudflare D1.");
      await loadData();
    } catch {
      showToast("Terjadi kesalahan jaringan saat menambahkan pengelola.", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateUser = async (
    target: AdminUserItem,
    patch: { role?: AdminRole; is_active?: boolean }
  ) => {
    try {
      setUpdatingId(target.id);
      const res = await adminFetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: target.id, ...patch }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        showToast(data.error || "Gagal memperbarui akun pengelola.", "error");
        return;
      }
      showToast(`Akun ${target.username} berhasil diperbarui.`);
      await loadData();
    } catch {
      showToast("Terjadi kesalahan jaringan saat memperbarui akun.", "error");
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl">
      {toast && (
        <div
          className={`fixed bottom-6 right-6 z-50 px-4 py-3 rounded-xl shadow-lg text-sm font-medium flex items-center gap-2 ${
            toast.type === "success"
              ? "bg-emerald-900 text-emerald-100 border border-emerald-700"
              : "bg-rose-900 text-rose-100 border border-rose-700"
          }`}
        >
          {toast.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-300 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Pengguna & Hak Akses</h1>
        <p className="text-sm text-slate-500 mt-1">
          Kelola daftar administrator CMS di Cloudflare D1 yang terintegrasi dengan Cloudflare Access (RS256).
        </p>
      </div>

      <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200/70 text-emerald-950 text-xs sm:text-sm flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-semibold">Autentikasi Terpusat via Cloudflare Access Zero Trust</p>
          <p className="text-emerald-900/90 leading-relaxed">
            Tidak ada kata sandi lokal yang disimpan. Selain terdaftar aktif di daftar ini, alamat email pengelola juga harus diizinkan pada policy <strong>Cloudflare Access</strong> agar dapat menerima One-Time PIN (OTP) saat login.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-sm text-slate-500">
          Memuat daftar akun pengelola...
        </div>
      ) : forbiddenMessage ? (
        <div className="bg-white rounded-2xl border border-amber-200 p-8 flex items-start gap-4">
          <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Akses Terbatas Khusus Superadmin</h2>
            <p className="text-sm text-slate-600 mt-1">{forbiddenMessage}</p>
            {currentRole && (
              <p className="text-xs text-slate-500 mt-2">
                Peran sesi aktif Anda saat ini: <span className="font-semibold uppercase">{currentRole}</span>.
              </p>
            )}
          </div>
        </div>
      ) : (
        <>
          <form
            onSubmit={handleCreateUser}
            className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
          >
            <div className="flex items-center gap-2 text-slate-900 font-bold text-base">
              <UserPlus className="w-4 h-4 text-emerald-700" />
              <span>Tambah Akun Pengelola Baru</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Email Cloudflare Access
                </label>
                <input
                  type="email"
                  required
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="admin@kronabel.my.id"
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Username Tampilan
                </label>
                <input
                  type="text"
                  required
                  maxLength={64}
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  placeholder="operator_konten"
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Peran RBAC
                </label>
                <select
                  value={roleInput}
                  onChange={(e) => setRoleInput(e.target.value as AdminRole)}
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                >
                  <option value="editor">Editor (Konten & Upload Media)</option>
                  <option value="admin">Admin (+ Pengaturan, Hapus Media/Masukan)</option>
                  <option value="superadmin">Superadmin (Kontrol Penuh + Pengguna)</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold disabled:opacity-50 transition"
              >
                <UserPlus className="w-4 h-4" />
                <span>{submitting ? "Menyimpan..." : "Daftarkan Pengelola"}</span>
              </button>
            </div>
          </form>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                Daftar Akun Terdaftar ({users.length})
              </h2>
              <span className="text-xs text-slate-500">
                Akun superadmin aktif terakhir & diri sendiri dilindungi dari penonaktifan sepihak
              </span>
            </div>

            <div className="divide-y divide-slate-100">
              {users.map((user) => {
                const isSelf = currentUserId === user.id;
                const isBusy = updatingId === user.id;
                return (
                  <div
                    key={user.id}
                    className="px-4 sm:px-6 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Shield className="w-4 h-4 text-emerald-700" />
                        <span className="font-bold text-sm text-slate-900">{user.username}</span>
                        {isSelf && (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                            Anda
                          </span>
                        )}
                        <span
                          className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                            ROLE_BADGE_CLASSES[user.role]
                          }`}
                        >
                          {ROLE_LABELS[user.role]}
                        </span>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                            user.is_active
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-rose-50 text-rose-700 border border-rose-200"
                          }`}
                        >
                          {user.is_active ? "Aktif" : "Nonaktif"}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 font-mono break-all">{user.email}</p>
                      <p className="text-[11px] text-slate-400">
                        Dibuat: {new Date(user.created_at).toLocaleString("id-ID")}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <select
                        aria-label={`Ubah peran ${user.username}`}
                        disabled={isSelf || isBusy}
                        value={user.role}
                        onChange={(e) =>
                          handleUpdateUser(user, { role: e.target.value as AdminRole })
                        }
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white disabled:opacity-50"
                      >
                        <option value="editor">Editor</option>
                        <option value="admin">Admin</option>
                        <option value="superadmin">Superadmin</option>
                      </select>

                      <button
                        type="button"
                        disabled={isSelf || isBusy}
                        onClick={() => handleUpdateUser(user, { is_active: !user.is_active })}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg border disabled:opacity-50 transition ${
                          user.is_active
                            ? "border-rose-200 text-rose-700 hover:bg-rose-50"
                            : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                        }`}
                      >
                        {user.is_active ? "Nonaktifkan" : "Aktifkan"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
