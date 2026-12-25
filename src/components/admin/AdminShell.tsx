"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  FileText,
  Layers,
  Image as ImageIcon,
  MessageSquare,
  Settings,
  LogOut,
  ExternalLink,
  Menu,
  X,
  Shield,
  Users,
} from "lucide-react";
import { ACCESS_LOGOUT_PATH, adminFetch } from "@/lib/auth/admin-fetch";

interface AdminShellProps {
  children: React.ReactNode;
  currentPath?: string;
}

interface ActiveAdminProfile {
  id: string;
  email: string;
  username: string;
  role: "superadmin" | "admin" | "editor";
}

export const AdminShell: React.FC<AdminShellProps> = ({ children }) => {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [adminUser, setAdminUser] = useState<ActiveAdminProfile | null>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const isAuthPage = pathname === "/admin/login" || pathname === "/admin/setup";

  useEffect(() => {
    if (isAuthPage) return;

    let cancelled = false;

    async function loadAdminSessionAndBadge() {
      try {
        const [meRes, feedbackRes] = await Promise.all([
          adminFetch("/api/auth/me"),
          adminFetch("/api/admin/feedback?limit=1"),
        ]);

        if (!cancelled && meRes.ok) {
          const meData = (await meRes.json()) as { user?: ActiveAdminProfile };
          if (meData?.user) {
            setAdminUser(meData.user);
          }
        }

        if (!cancelled && feedbackRes.ok) {
          const fbData = (await feedbackRes.json()) as { unreadCount?: number };
          setUnreadCount(fbData.unreadCount || 0);
        }
      } catch {
        // Kegagalan jaringan ringan diabaikan agar UI shell tetap tampil
      }
    }

    loadAdminSessionAndBadge();

    return () => {
      cancelled = true;
    };
  }, [isAuthPage, pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileMenuOpen]);

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    } finally {
      window.location.assign(ACCESS_LOGOUT_PATH);
    }
  };

  if (isAuthPage) {
    return <div className="min-h-screen bg-ivory-100">{children}</div>;
  }

  const navItems = [
    { name: "Dashboard", href: "/admin", icon: LayoutDashboard },
    { name: "Kelola Konten", href: "/admin/konten", icon: FileText },
    { name: "Halaman", href: "/admin/halaman", icon: Layers },
    { name: "Pustaka Media", href: "/admin/media", icon: ImageIcon },
    {
      name: "Saran & Masukan",
      href: "/admin/masukan",
      icon: MessageSquare,
      badge: unreadCount > 0 ? unreadCount : undefined,
    },
    { name: "Pengaturan", href: "/admin/pengaturan", icon: Settings },
    ...(adminUser?.role === "superadmin"
      ? [{ name: "Pengguna & Akses", href: "/admin/users", icon: Users }]
      : []),
  ];

  return (
    <div className="min-h-screen overflow-x-hidden bg-slate-50 flex flex-col lg:flex-row">
      {/* Mobile Top Header */}
      <header className="lg:hidden flex items-center justify-between bg-forest-950 text-white px-4 py-3 border-b border-forest-900 sticky top-0 z-[45]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-gold-500/20 text-gold-400 flex items-center justify-center font-black text-sm border border-gold-500/40 shrink-0">
            K
          </div>
          <div className="min-w-0">
            <span className="font-black tracking-wider text-sm block truncate">KRONABEL</span>
            <span className="text-[10px] text-gold-300 font-medium -mt-1 block truncate">Admin CMS</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg bg-forest-900 text-slate-200 hover:text-white shrink-0"
          aria-label="Toggle Menu"
          aria-expanded={mobileMenuOpen}
          aria-controls="admin-mobile-sidebar"
        >
          {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </header>

      {mobileMenuOpen && (
        <div
          aria-hidden="true"
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
        />
      )}

      {/* Sidebar Desktop & Mobile Drawer */}
      <aside
        id="admin-mobile-sidebar"
        className={`fixed lg:static inset-y-0 left-0 z-50 w-64 max-w-[85vw] bg-forest-950 text-slate-300 flex flex-col justify-between transition-transform duration-200 ease-in-out border-r border-forest-900 ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div>
          {/* Sidebar Brand Header */}
          <div className="p-6 border-b border-forest-900 hidden lg:flex items-center justify-between">
            <Link href="/admin" className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-gold-400 to-amber-600 text-forest-950 flex items-center justify-center font-black text-base shadow-md">
                K
              </div>
              <div>
                <span className="font-black tracking-wider text-base text-white block">KRONABEL</span>
                <span className="text-[11px] text-gold-400 font-semibold tracking-wide uppercase block">Content System</span>
              </div>
            </Link>
          </div>

          {/* Quick External Link to Live Site */}
          <div className="px-4 py-3 border-b border-forest-900/60">
            <a
              href="/"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between px-3 py-2 rounded-lg bg-forest-900/40 hover:bg-forest-900 text-xs font-semibold text-slate-300 hover:text-white transition-colors"
            >
              <span>Lihat Website Publik</span>
              <ExternalLink className="w-3.5 h-3.5 text-gold-400" />
            </a>
          </div>

          {/* Navigation Menu */}
          <nav className="p-4 space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.href === "/admin"
                  ? pathname === "/admin"
                  : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                    isActive
                      ? "bg-gold-500 text-forest-950 font-bold shadow-sm"
                      : "text-slate-300 hover:bg-forest-900 hover:text-white"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <Icon className={`w-4 h-4 ${isActive ? "text-forest-950" : "text-slate-400"}`} />
                    <span>{item.name}</span>
                  </div>
                  {item.badge !== undefined && (
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                        isActive
                          ? "bg-forest-950 text-gold-300"
                          : "bg-amber-400 text-forest-950"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Footer / User Profile & Logout */}
        <div className="p-4 border-t border-forest-900 space-y-2">
          <div className="flex items-center gap-3 px-3 py-2 rounded-lg bg-forest-900/40 text-xs">
            <div className="w-7 h-7 rounded-full bg-emerald-700 text-white flex items-center justify-center font-bold shrink-0">
              <Shield className="w-3.5 h-3.5" />
            </div>
            <div className="truncate">
              <span className="font-bold text-white block truncate">
                {adminUser ? `${adminUser.username} (${adminUser.role})` : "Cloudflare Access"}
              </span>
              <span className="text-[10px] text-slate-400 block truncate">
                {adminUser ? adminUser.email : "Memverifikasi sesi..."}
              </span>
            </div>
          </div>

          <button
            onClick={handleLogout}
            disabled={isLoggingOut}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-bold text-red-300 hover:text-white hover:bg-red-500/20 border border-red-500/30 transition-colors disabled:opacity-50"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{isLoggingOut ? "Mengakhiri Sesi..." : "Logout Access"}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Viewport */}
      <div className="flex-1 flex flex-col min-w-0">
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};

export default AdminShell;
