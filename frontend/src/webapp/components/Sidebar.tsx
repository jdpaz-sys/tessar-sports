"use client";

import { ArrowUpRight, Keyboard, LogIn, LogOut, Search } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SITE_CONFIG } from "@/shared/site-config";
import {
  isNavItemActive,
  type NavItemConfig,
} from "@/webapp/components/BottomNav";
import { NotificacionesBell } from "@/webapp/components/NotificacionesBell";
import { useAuth } from "@/webapp/features/auth/AuthContext";

interface SidebarProps {
  items: readonly NavItemConfig[];
  pathname: string;
  variant?: "light" | "dark";
  subtitle?: string;
  showLandingLink?: boolean;
  onOpenCommandPalette?: () => void;
  onOpenShortcuts?: () => void;
  activeComplejoId?: string;
  onSelectComplejo?: (complejoId: string) => void;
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
    return "TS";
  }
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "TS";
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
  onOpenCommandPalette,
  onOpenShortcuts,
  activeComplejoId,
  onSelectComplejo,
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
          ? "w-60 border-r border-white/10 bg-[#0B2239] text-white"
          : "w-64 border-r border-[#E5E7EB] bg-white text-[#111827]"
      }`}
    >
      <div
        className={`flex items-center gap-3 px-4 py-5 ${
          isDark ? "border-b border-white/10" : "border-b border-[#E5E7EB] px-5"
        }`}
      >
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border ${
            isDark
              ? "border-white/20 bg-white shadow-xs"
              : "border-[#E5E7EB] bg-white"
          }`}
        >
          <Image
            src={SITE_CONFIG.media.logo}
            alt={SITE_CONFIG.shortName}
            width={1536}
            height={1024}
            sizes="56px"
            className="h-auto w-12 max-w-none shrink-0 object-contain"
          />
        </div>
        <div className="min-w-0 flex-1">
          <p
            className={`truncate text-sm font-bold ${
              isDark ? "text-white" : "text-[#111827]"
            }`}
          >
            {SITE_CONFIG.name}
          </p>
          {subtitle ? (
            <p
              className={`mt-0.5 truncate text-xs font-medium ${
                isDark ? "text-slate-300" : "text-[#6B7280]"
              }`}
            >
              {subtitle}
            </p>
          ) : (
            <span
              className={`mt-0.5 inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                isDark
                  ? "bg-[#124696]/45 text-blue-100 ring-1 ring-[#124696]/70"
                  : "bg-[#EFF6FF] text-[#124696]"
              }`}
            >
              {getRoleBadgeLabel(user?.rol)}
            </span>
          )}
        </div>
        <NotificacionesBell
          variant={isDark ? "dark" : "light"}
          onlyRoles={["SUPER_ADMIN", "DUENO", "RECEPCIONISTA"]}
          activeComplejoId={activeComplejoId}
          onSelectComplejo={onSelectComplejo}
        />
      </div>

      {onOpenCommandPalette && (
        <div
          className={`flex items-center gap-1.5 px-3 pt-3 ${
            isDark ? "" : "px-3.5"
          }`}
        >
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className={`flex min-h-10 min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition-[background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.985] focus-visible:ring-2 focus-visible:ring-[#124696]/40 focus-visible:outline-none motion-reduce:transform-none motion-reduce:transition-none ${
              isDark
                ? "border-white/12 bg-white/[0.06] text-slate-300 hover:border-white/25 hover:bg-white/[0.11] hover:text-white"
                : "border-slate-200/90 bg-[#F8FAFC] text-slate-600 hover:border-[#124696]/35 hover:bg-white hover:text-[#0B2239]"
            }`}
          >
            <span className="flex min-w-0 items-center gap-2">
              <Search
                className={`h-3.5 w-3.5 shrink-0 ${
                  isDark ? "text-slate-400" : "text-[#124696]"
                }`}
                aria-hidden="true"
              />
              <span className="truncate">Ir a o buscar…</span>
            </span>
            <kbd
              className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                isDark
                  ? "bg-white/12 text-slate-200"
                  : "border border-slate-200 bg-white text-slate-600"
              }`}
            >
              ⌘K
            </kbd>
          </button>

          {onOpenShortcuts && (
            <button
              type="button"
              onClick={onOpenShortcuts}
              aria-label="Ver atajos de teclado"
              title="Atajos de teclado (?)"
              className={`flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-xl border transition-colors focus-visible:ring-2 focus-visible:ring-[#124696]/40 focus-visible:outline-none ${
                isDark
                  ? "border-white/12 bg-white/[0.05] text-slate-300 hover:border-white/25 hover:bg-white/[0.11] hover:text-white"
                  : "border-slate-200/90 bg-[#F8FAFC] text-slate-600 hover:border-[#124696]/35 hover:bg-white hover:text-[#0B2239]"
              }`}
            >
              <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {items.map((item) => {
          if (!item.href) return null;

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
                  ? "bg-[#124696] text-white shadow-xs"
                  : isDark
                    ? "text-slate-300 hover:bg-white/[0.08] hover:text-white"
                    : "text-[#6B7280] hover:bg-[#F8FAFC] hover:text-[#111827]"
              }`}
            >
              <span className="flex min-w-0 items-center gap-3">
                <Icon
                  className={`h-5 w-5 shrink-0 ${
                    active
                      ? "text-white"
                      : isDark
                        ? "text-slate-400"
                        : "text-[#6B7280]"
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
                      ? "bg-white text-[#124696]"
                      : "bg-[#F59E0B] text-[#111827]"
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
                  : "text-[#6B7280] hover:bg-[#F8FAFC] hover:text-[#111827]"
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
          isDark ? "border-t border-white/10" : "border-t border-[#E5E7EB]"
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
                    ? "bg-[#16A34A]/25 text-[#DCFCE7] ring-1 ring-[#16A34A]/50"
                    : "bg-[#DCFCE7] text-[#16A34A] ring-1 ring-[#16A34A]/30"
                }`}
              >
                {getInitials(user.nombre_completo)}
              </div>
              <div className="min-w-0 flex-1">
                <p
                  className={`truncate text-sm font-semibold ${
                    isDark ? "text-white" : "text-[#111827]"
                  }`}
                >
                  {user.nombre_completo}
                </p>
                <p
                  className={`truncate text-xs ${
                    isDark ? "text-slate-400" : "text-[#6B7280]"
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
                  ? "border-white/15 bg-white/[0.05] text-slate-200 hover:border-[#DC2626]/60 hover:bg-[#DC2626]/15 hover:text-red-200"
                  : "border-[#E5E7EB] bg-white text-[#6B7280] hover:border-[#FECDD3] hover:bg-[#FFF1F2] hover:text-[#DC2626]"
              }`}
            >
              <LogOut className="h-4 w-4" />
              <span>{signingOut ? "Cerrando sesión..." : "Cerrar sesión"}</span>
            </button>
          </div>
        ) : (
          <Link
            href="/login"
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#124696] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0E3A7D]"
          >
            <LogIn className="h-4 w-4" />
            <span>Iniciar sesión</span>
          </Link>
        )}
      </div>
    </aside>
  );
}
