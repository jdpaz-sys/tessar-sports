"use client";

import {
  BarChart3,
  CalendarDays,
  CheckCircle2,
  House,
  Settings,
  UserCog,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useMemo } from "react";
import { SITE_CONFIG } from "@/shared/site-config";
import {
  DUENO_CACHE_KEYS,
  getDuenoComplejo,
  getDuenoSolicitudesPorValidar,
} from "@/webapp/api/dueno";
import { useSwrResource } from "@/webapp/api/useSwrResource";
import { BottomNav, type NavItemConfig } from "@/webapp/components/BottomNav";
import { getInitials, Sidebar } from "@/webapp/components/Sidebar";
import { useAuth } from "@/webapp/features/auth/AuthContext";

interface DuenoShellProps {
  children: React.ReactNode;
}

function DuenoShellInner({ children }: DuenoShellProps) {
  const pathname = usePathname();
  const { user, isAuthenticated } = useAuth();

  const { data: complejo } = useSwrResource(
    DUENO_CACHE_KEYS.complejo,
    getDuenoComplejo,
    { enabled: isAuthenticated && user?.rol === "DUENO" }
  );

  const { data: porValidarData } = useSwrResource(
    DUENO_CACHE_KEYS.porValidar,
    getDuenoSolicitudesPorValidar,
    { enabled: isAuthenticated && user?.rol === "DUENO" }
  );

  const pendingValidarCount = porValidarData?.total ?? 0;

  const mobileNavItems: readonly NavItemConfig[] = useMemo(
    () => [
      { label: "Inicio", href: "/dueno", icon: House, exact: true },
      { label: "Agenda", href: "/dueno/agenda", icon: CalendarDays },
      {
        label: "Validar",
        href: "/dueno/validar",
        icon: CheckCircle2,
        badge: pendingValidarCount,
      },
      { label: "Config", href: "/dueno/config", icon: Settings },
    ],
    [pendingValidarCount]
  );

  const desktopNavItems: readonly NavItemConfig[] = useMemo(
    () => [
      ...mobileNavItems,
      { label: "Reportes", href: "/dueno/reportes", icon: BarChart3 },
      { label: "Cuenta", href: "/cuenta", icon: UserCog },
    ],
    [mobileNavItems]
  );

  const complejoSubtitle =
    complejo?.nombre?.trim() ||
    user?.complejo_nombre?.trim() ||
    "Panel Dueño";

  const isCuentaActive = pathname === "/cuenta";

  return (
    <div className="min-h-screen min-h-[100dvh] bg-[#F8FAFC] text-[#0F172A]">
      {/* Header compacto superior exclusivo en móvil (< 1024px) */}
      <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-sm lg:hidden">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4">
          <Link
            href="/dueno"
            className="flex min-h-11 min-w-0 items-center gap-2.5"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#0F172A]">
              <Image
                src={SITE_CONFIG.media.logo}
                alt={SITE_CONFIG.shortName}
                width={20}
                height={20}
                className="h-5 w-5 object-contain"
              />
            </span>
            <span className="truncate text-sm font-bold tracking-tight text-[#0F172A]">
              {complejoSubtitle}
            </span>
          </Link>

          <Link
            href="/cuenta"
            aria-label="Ir a mi cuenta"
            aria-current={isCuentaActive ? "page" : undefined}
            className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
              isCuentaActive
                ? "border-[#1E40AF] bg-[#EFF6FF] text-[#1E40AF]"
                : "border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] hover:bg-slate-100"
            }`}
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#10B981]/15 text-[11px] font-bold text-[#059669]">
              {getInitials(user?.nombre_completo)}
            </span>
            <span>Cuenta</span>
          </Link>
        </div>
      </header>

      {/* Sidebar oscuro fijo en PC (>= 1024px, 240px = w-60) */}
      <Sidebar
        variant="dark"
        items={desktopNavItems}
        pathname={pathname}
        subtitle={complejoSubtitle}
        showLandingLink={false}
      />

      {/* Contenedor principal con safe area inferior para no tapar el último partido */}
      <div className="min-h-screen min-h-[100dvh] pb-[calc(4.75rem+env(safe-area-inset-bottom))] lg:pb-0 lg:pl-60">
        <main className="mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>

      {/* Barra inferior fija en móvil (< 1024px) */}
      <BottomNav items={mobileNavItems} pathname={pathname} />
    </div>
  );
}

export function DuenoShell({ children }: DuenoShellProps) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen min-h-[100dvh] bg-[#F8FAFC] text-[#0F172A]">
          <main className="mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 lg:px-8 lg:py-8">
            {children}
          </main>
        </div>
      }
    >
      <DuenoShellInner>{children}</DuenoShellInner>
    </Suspense>
  );
}
