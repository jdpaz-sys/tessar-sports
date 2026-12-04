"use client";

import {
  BarChart3,
  CalendarDays,
  CheckCircle2,
  House,
  Receipt,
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
import { getSessionScope } from "@/webapp/api/storage";
import { SedeActivaProvider, useSedeActiva } from "../sedes/SedeActivaContext";
import { SedeSelector } from "../sedes/SedeSelector";
import { useAuth } from "@/webapp/features/auth/AuthContext";

interface DuenoShellProps {
  children: React.ReactNode;
}

function DuenoShellInner({ children }: DuenoShellProps) {
  const { sedeActiva, cargando, error } = useSedeActiva();
  const pathname = usePathname();
  const { user, isAuthenticated } = useAuth();

  const { data: complejo } = useSwrResource(
    DUENO_CACHE_KEYS.complejo,
    getDuenoComplejo,
    { enabled: isAuthenticated && user?.rol === "DUENO" && Boolean(sedeActiva) }
  );

  const { data: porValidarData } = useSwrResource(
    DUENO_CACHE_KEYS.porValidar,
    getDuenoSolicitudesPorValidar,
    { enabled: isAuthenticated && user?.rol === "DUENO" && Boolean(sedeActiva) }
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
      { label: "Mi Plan", href: "/dueno/plan", icon: Receipt },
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
    sedeActiva?.nombre ||
    "Panel Dueño";

  const isCuentaActive = pathname === "/cuenta";

  return (
    <div className="min-h-screen min-h-[100dvh] bg-[#F8FAFC] text-[#111827]">
      {/* Header compacto superior exclusivo en móvil (< 1024px) */}
      <header className="sticky top-0 z-30 border-b border-[#E5E7EB] bg-white/95 backdrop-blur-sm lg:hidden">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4">
          <Link
            href="/dueno"
            className="flex min-h-11 min-w-0 items-center gap-2.5"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#0B2239]">
              <Image
                src={SITE_CONFIG.media.logo}
                alt={SITE_CONFIG.shortName}
                width={20}
                height={20}
                className="h-5 w-5 object-contain"
              />
            </span>
            <span className="truncate text-sm font-bold tracking-tight text-[#111827]">
              {complejoSubtitle}
            </span>
          </Link>

          <Link
            href="/cuenta"
            aria-label="Ir a mi cuenta"
            aria-current={isCuentaActive ? "page" : undefined}
            className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
              isCuentaActive
                ? "border-[#124696] bg-[#EFF6FF] text-[#124696]"
                : "border-[#E5E7EB] bg-[#F8FAFC] text-[#111827] hover:bg-slate-100"
            }`}
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#DCFCE7] text-[11px] font-bold text-[#16A34A]">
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
          <div className="mb-5 rounded-2xl border border-slate-200 bg-white p-3 sm:mb-7 sm:px-5">
            <SedeSelector perfil={complejo} />
          </div>
          {sedeActiva
            ? <div key={sedeActiva.id}>{children}</div>
            : cargando
              ? <p role="status" className="text-sm text-slate-600">Cargando sedes…</p>
              : !error && <p className="text-sm text-slate-600">Tu cuenta aún no tiene una sede asignada.</p>}
        </main>
      </div>

      {/* Barra inferior fija en móvil (< 1024px) */}
      <BottomNav items={mobileNavItems} pathname={pathname} />
    </div>
  );
}

export function DuenoShell({ children }: DuenoShellProps) {
  const { user } = useAuth();
  if (user?.rol !== "DUENO") return null;
  const scope = getSessionScope();

  return (
    <Suspense fallback={<p role="status" className="p-5 text-sm text-slate-600">Cargando panel…</p>}>
      <SedeActivaProvider key={`${user.id}:${scope}`} userId={user.id} scope={scope}>
        <DuenoShellInner>{children}</DuenoShellInner>
      </SedeActivaProvider>
    </Suspense>
  );
}
