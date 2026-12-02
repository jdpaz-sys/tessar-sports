"use client";

import { ArrowUpRight, LogIn, LogOut } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SITE_CONFIG } from "@/shared/site-config";
import {
  isNavItemActive,
  type NavItemConfig,
} from "@/webapp/components/BottomNav";
import { useAuth } from "@/webapp/features/auth/AuthContext";

interface SidebarProps {
  items: readonly NavItemConfig[];
  pathname: string;
  variant?: "light" | "dark";
  subtitle?: string;
  showLandingLink?: boolean;
}

function getRoleBadgeLabel(rol: string | undefined): string {
  if (rol === "SUPER_ADMIN") {
    return "Super Admin";
  }
  if (rol === "DUENO") {
    return "Panel Dueño";
  }
  if (rol === "RECEPCIONISTA") {
    return "Recepcionista";
  }
  if (rol === "JUGADOR") {
    return "Jugador";
  }
  return "Acceso Invitado";
}

export function getInitials(name: string | undefined): string {
  if (!name) {
    return "FD";
  }
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "FD";
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function Sidebar({
  items,
  pathname,
  variant = "light",
  subtitle,
  showLandingLink = true,
}: SidebarProps) {
  const { user, isAuthenticated, signOut } = useAuth();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const isDark = variant === "dark";

  const handleLogout = async () => {
    if (signingOut) {
      return;
    }
    setSigningOut(true);
    const wasAdmin = user?.rol === "SUPER_ADMIN";
    try {
      await signOut();
      router.replace(wasAdmin ? "/admin/acceso" : "/login");
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <aside
      aria-label="Navegación lateral escritorio"
      className={`fixed inset-y-0 left-0 z-30 hidden flex-col lg:flex ${
        isDark
          ? "w-60 border-r border-white/10 bg-[#0F172A] text-white"
          : "w-64 border-r border-slate-200 bg-white text-[#0F172A]"
      }`}
    >
      <div
        className={`flex items-center gap-3 px-4 py-5 ${
          isDark ? "border-b border-white/10" : "border-b border-slate-200 px-5"
        }`}
      >
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
            isDark
              ? "border-white/15 bg-white/10"
              : "border-slate-200 bg-[#F8FAFC]"
          }`}
        >
          <Image
            src={SITE_CONFIG.media.logo}
            alt={SITE_CONFIG.shortName}
            width={28}
            height={28}
            className="h-7 w-7 object-contain"
          />
        </div>
        <div className="min-w-0 flex-1">
          <p
            className={`truncate text-sm font-bold ${
              isDark ? "text-white" : "text-[#0F172A]"
            }`}
          >
            {SITE_CONFIG.name}
          </p>
          {subtitle ? (
            <p
              className={`mt-0.5 truncate text-xs font-medium ${
                isDark ? "text-slate-300" : "text-[#64748B]"
              }`}
            >
              {subtitle}
            </p>
          ) : (
            <span
              className={`mt-0.5 inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                isDark
                  ? "bg-[#1E40AF]/40 text-blue-200 ring-1 ring-[#1E40AF]/60"
                  : "bg-[#EFF6FF] text-[#1E40AF]"
              }`}
            >
              {getRoleBadgeLabel(user?.rol)}
            </span>
          )}
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {items.map((item) => {
          const active = isNavItemActive(pathname, item);
          const Icon = item.icon;
          const badgeCount =
            typeof item.badge === "number" && item.badge > 0 ? item.badge : 0;

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-11 items-center justify-between gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                active
                  ? "bg-[#1E40AF] text-white shadow-xs"
                  : isDark
                    ? "text-slate-300 hover:bg-white/[0.07] hover:text-white"
                    : "text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
              }`}
            >
              <span className="flex min-w-0 items-center gap-3">
                <Icon
                  className={`h-5 w-5 shrink-0 ${
                    active
                      ? "text-white"
                      : isDark
                        ? "text-slate-400"
                        : "text-[#64748B]"
                  }`}
                  strokeWidth={active ? 2.2 : 1.9}
                />
                <span className="truncate">{item.label}</span>
              </span>

              {badgeCount > 0 && (
                <span
                  aria-label={`${badgeCount} solicitudes pendientes`}
                  className={`tabular-nums inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] font-bold ${
                    active
                      ? "bg-white text-[#1E40AF]"
                      : "bg-[#D97706] text-white"
                  }`}
                >
                  {badgeCount > 99 ? "99+" : badgeCount}
                </span>
              )}
            </Link>
          );
        })}

        {showLandingLink && (
          <div className="pt-3">
            <Link
              href="/"
              className={`flex min-h-11 items-center justify-between rounded-xl px-3.5 py-2 text-xs font-medium transition-colors ${
                isDark
                  ? "text-slate-400 hover:bg-white/[0.06] hover:text-white"
                  : "text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
              }`}
            >
              <span>Sitio principal</span>
              <ArrowUpRight className="h-4 w-4 shrink-0" />
            </Link>
          </div>
        )}
      </nav>

      <div
        className={`p-3.5 ${
          isDark ? "border-t border-white/10" : "border-t border-slate-200"
        }`}
      >
        {isAuthenticated && user ? (
          <div className="space-y-2.5">
            <Link
              href="/cuenta"
              className={`flex min-h-12 items-center gap-3 rounded-xl p-2 transition-colors ${
                isDark ? "hover:bg-white/[0.06]" : "hover:bg-[#F8FAFC]"
              }`}
            >
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  isDark
                    ? "bg-[#10B981]/20 text-[#6EE7B7] ring-1 ring-[#10B981]/40"
                    : "bg-[#ECFDF5] text-[#059669] ring-1 ring-[#A7F3D0]"
                }`}
              >
                {getInitials(user.nombre_completo)}
              </div>
              <div className="min-w-0 flex-1">
                <p
                  className={`truncate text-sm font-semibold ${
                    isDark ? "text-white" : "text-[#0F172A]"
                  }`}
                >
                  {user.nombre_completo}
                </p>
                <p
                  className={`truncate text-xs ${
                    isDark ? "text-slate-400" : "text-[#64748B]"
                  }`}
                >
                  {user.email}
                </p>
              </div>
            </Link>

            <button
              type="button"
              onClick={handleLogout}
              disabled={signingOut}
              className={`flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors disabled:opacity-60 ${
                isDark
                  ? "border-white/15 bg-white/[0.05] text-slate-200 hover:border-[#DC2626]/50 hover:bg-[#DC2626]/15 hover:text-red-200"
                  : "border-slate-200 bg-white text-[#475569] hover:border-[#FECDD3] hover:bg-[#FFF1F2] hover:text-[#DC2626]"
              }`}
            >
              <LogOut className="h-4 w-4" />
              <span>{signingOut ? "Cerrando sesión..." : "Cerrar sesión"}</span>
            </button>
          </div>
        ) : (
          <Link
            href="/login"
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#1E40AF] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
          >
            <LogIn className="h-4 w-4" />
            <span>Iniciar sesión</span>
          </Link>
        )}
      </div>
    </aside>
  );
}
