"use client";

import {
  BarChart3,
  Building2,
  ChevronDown,
  ChevronRight,
  LogOut,
  Receipt,
  Settings,
  UserCog,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import {
  DUENO_CACHE_KEYS,
  getDuenoComplejo,
  getDuenoSolicitudesPorValidar,
} from "@/webapp/api/dueno";
import {
  obtenerResumenPorValidarRecepcion,
  recepcionPorValidarCacheKey,
} from "@/webapp/api/reservasOperacion";
import { getSessionScope } from "@/webapp/api/storage";
import { useSwrResource } from "@/webapp/api/useSwrResource";
import {
  AGENDA_ROUTE,
  BottomNav,
  resolveMobileNavItems,
  resolveNavItems,
} from "@/webapp/components/BottomNav";
import {
  CommandSystemOverlays,
  MobileCommandTrigger,
  useCommandSystem,
} from "@/webapp/components/CommandPalette";
import { MobileSheet } from "@/webapp/components/MobileSheet";
import { NotificacionesBell } from "@/webapp/components/NotificacionesBell";
import { Sidebar } from "@/webapp/components/Sidebar";
import { useAuth } from "@/webapp/features/auth/AuthContext";
import {
  ESCANEAR_ROUTE,
  isRecepcionistaRoute,
  VALIDAR_ROUTE,
} from "@/webapp/features/auth/loginRedirect";
import type { DuenoComplejoPerfil } from "@/webapp/types/dueno";
import type { SedeDueno } from "@/webapp/types/duenoPlan";
import { SedeActivaProvider, useSedeActiva } from "../sedes/SedeActivaContext";
import { SedeBottomSheet, SedeSelector } from "../sedes/SedeSelector";

interface DuenoShellProps {
  children: React.ReactNode;
}

const DUENO_MORE_PATHS = ["/dueno/reportes", "/dueno/plan", "/dueno/config", "/cuenta"];

function isDuenoMoreRoute(pathname: string): boolean {
  return DUENO_MORE_PATHS.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function resolveRecepcionScreenTitle(pathname: string): string {
  if (pathname === VALIDAR_ROUTE) return "Validar pagos";
  if (pathname === ESCANEAR_ROUTE) return "Recepción QR";
  if (pathname === AGENDA_ROUTE) return "Agenda diaria";
  if (pathname === "/cuenta") return "Mi cuenta";
  return "Recepción";
}

function DuenoMoreSheet({
  open,
  onClose,
  pathname,
  onOpenSedes,
}: {
  open: boolean;
  onClose: () => void;
  pathname: string;
  onOpenSedes: () => void;
}) {
  const { signOut } = useAuth();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  const handleLogout = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
      onClose();
      router.replace("/login");
    } finally {
      setSigningOut(false);
    }
  };

  const links = [
    {
      href: "/dueno/reportes",
      icon: BarChart3,
      title: "Reportes",
      subtitle: "Ingresos y ocupación",
    },
    {
      href: "/dueno/plan",
      icon: Receipt,
      title: "Mi Plan",
      subtitle: "Vigencia y pagos",
    },
    {
      href: "/dueno/config",
      icon: Settings,
      title: "Configuración del complejo",
      subtitle: "Canchas, tarifas, cobros",
    },
  ] as const;

  return (
    <MobileSheet
      open={open}
      onClose={onClose}
      busy={signingOut}
      title="Más opciones"
      variant="bottom-only"
      desktopMaxWidthClass="md:max-w-sm"
    >
      <div className="space-y-3 p-4">
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200/80 bg-[#F8FAFC]/70">
          {links.map((item) => {
            const Icon = item.icon;
            const current =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={onClose}
                  aria-current={current ? "page" : undefined}
                  className={`flex min-h-12 touch-manipulation items-center justify-between gap-3 px-4 py-2.5 transition-[background-color,transform] duration-150 ease-out select-none active:scale-[0.99] motion-reduce:transform-none ${
                    current ? "bg-[#EFF6FF]/70" : "bg-white hover:bg-slate-50"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                        current
                          ? "bg-[#124696] text-white"
                          : "bg-slate-100 text-[#0B2239]"
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold text-[#0B2239]">
                        {item.title}
                      </span>
                      <span className="block truncate text-xs text-slate-500">
                        {item.subtitle}
                      </span>
                    </span>
                  </span>
                  <ChevronRight
                    className="h-4 w-4 shrink-0 text-slate-400"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            );
          })}

          <li>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSedes();
              }}
              className="flex min-h-12 w-full touch-manipulation items-center justify-between gap-3 bg-white px-4 py-2.5 text-left transition-[background-color,transform] duration-150 ease-out select-none hover:bg-slate-50 active:scale-[0.99] motion-reduce:transform-none"
            >
              <span className="flex min-w-0 items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[#124696]">
                  <Building2 className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold text-[#0B2239]">
                    Cambiar / Crear sede
                  </span>
                  <span className="block truncate text-xs text-slate-500">
                    Tus sedes activas
                  </span>
                </span>
              </span>
              <ChevronRight
                className="h-4 w-4 shrink-0 text-slate-400"
                aria-hidden="true"
              />
            </button>
          </li>
        </ul>

        <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
          <Link
            href="/cuenta"
            onClick={onClose}
            aria-current={pathname === "/cuenta" ? "page" : undefined}
            className={`flex min-h-12 touch-manipulation items-center justify-between gap-3 px-4 py-2.5 transition-[background-color,transform] duration-150 ease-out select-none active:scale-[0.99] motion-reduce:transform-none ${
              pathname === "/cuenta" ? "bg-[#EFF6FF]/70" : "hover:bg-slate-50"
            }`}
          >
            <span className="flex min-w-0 items-center gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[#0B2239]">
                <UserCog className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-bold text-[#0B2239]">
                  Mi Cuenta
                </span>
                <span className="block truncate text-xs text-slate-500">
                  Perfil y seguridad
                </span>
              </span>
            </span>
            <ChevronRight
              className="h-4 w-4 shrink-0 text-slate-400"
              aria-hidden="true"
            />
          </Link>

          <button
            type="button"
            disabled={signingOut}
            onClick={() => {
              void handleLogout();
            }}
            className="flex min-h-12 w-full touch-manipulation items-center justify-between gap-3 px-4 py-2.5 text-left text-red-600 transition-[background-color,transform] duration-150 ease-out select-none hover:bg-red-50/70 active:scale-[0.99] disabled:opacity-60 motion-reduce:transform-none"
          >
            <span className="flex min-w-0 items-center gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600">
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-bold">
                  {signingOut ? "Cerrando sesión…" : "Cerrar sesión"}
                </span>
                <span className="block truncate text-xs text-slate-500">
                  Salir de este equipo
                </span>
              </span>
            </span>
          </button>
        </div>
      </div>
    </MobileSheet>
  );
}

function DuenoShellInner({ children }: DuenoShellProps) {
  const { sedeActiva, resumen, cargando, error, seleccionarSede } =
    useSedeActiva();
  const { data: complejo } = useSwrResource(
    DUENO_CACHE_KEYS.complejo,
    getDuenoComplejo,
    { enabled: Boolean(sedeActiva) }
  );
  const { data: porValidarData } = useSwrResource(
    DUENO_CACHE_KEYS.porValidar,
    getDuenoSolicitudesPorValidar,
    { enabled: Boolean(sedeActiva) }
  );

  const activePublicado =
    complejo?.id === sedeActiva?.id && complejo
      ? complejo.publicado
      : sedeActiva?.publicado;

  return (
    <PanelShell
      complejo={complejo}
      subtitle={complejo?.nombre?.trim() || sedeActiva?.nombre || "Panel Dueño"}
      sedePublicado={activePublicado}
      pendientes={porValidarData?.total ?? 0}
      sedes={resumen?.complejos}
      sedeActivaId={sedeActiva?.id}
      onSelectSede={(id) => {
        void seleccionarSede(id);
      }}
    >
      {sedeActiva ? (
        <div key={sedeActiva.id}>{children}</div>
      ) : cargando ? (
        <p role="status" className="text-sm text-slate-600">
          Cargando sedes…
        </p>
      ) : (
        !error && (
          <p className="text-sm text-slate-600">
            Tu cuenta aún no tiene una sede asignada.
          </p>
        )
      )}
    </PanelShell>
  );
}

function PanelShell({
  children,
  complejo,
  subtitle,
  sedePublicado,
  pendientes = 0,
  sedes,
  sedeActivaId,
  onSelectSede,
}: DuenoShellProps & {
  complejo?: DuenoComplejoPerfil;
  subtitle: string;
  sedePublicado?: boolean;
  pendientes?: number;
  sedes?: readonly SedeDueno[];
  sedeActivaId?: string;
  onSelectSede?: (id: string) => void;
}) {
  const pathname = usePathname();
  const { user, isAuthenticated } = useAuth();
  const owner = user?.rol === "DUENO";

  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [sedeSheetOpen, setSedeSheetOpen] = useState(false);

  const cmd = useCommandSystem({
    enabled: Boolean(user?.rol === "DUENO" || user?.rol === "RECEPCIONISTA"),
    rol: user?.rol ?? null,
    pendientesValidar: pendientes,
    sedes: owner ? sedes : undefined,
    sedeActivaId: owner ? sedeActivaId : undefined,
    onSelectSede: owner ? onSelectSede : undefined,
  });

  const desktopBaseItems = useMemo(
    () =>
      resolveNavItems(user?.rol ?? null, isAuthenticated).map((item) =>
        item.href === VALIDAR_ROUTE ? { ...item, badge: pendientes } : item
      ),
    [user?.rol, isAuthenticated, pendientes]
  );

  const desktopNavItems = owner
    ? [
        ...desktopBaseItems,
        { label: "Reportes", href: "/dueno/reportes", icon: BarChart3 },
        { label: "Cuenta", href: "/cuenta", icon: UserCog },
      ]
    : desktopBaseItems;

  const mobileNavItems = useMemo(
    () =>
      resolveMobileNavItems({
        rol: user?.rol ?? null,
        isAuthenticated,
        pendientesValidar: pendientes,
        onOpenMore: owner ? () => setMoreSheetOpen(true) : undefined,
        moreActive: owner && (moreSheetOpen || isDuenoMoreRoute(pathname)),
        moreExpanded: moreSheetOpen,
      }),
    [user?.rol, isAuthenticated, owner, pendientes, moreSheetOpen, pathname]
  );

  return (
    <div className="min-h-dvh bg-[#F8FAFC] text-[#111827]">
      {/* Top App Bar Móvil ultra-minimalista (56px, 1 sola fila limpia) */}
      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/92 backdrop-blur-md lg:hidden">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2.5 px-4">
          {owner ? (
            <button
              type="button"
              onClick={() => setSedeSheetOpen(true)}
              aria-label={`Sede activa: ${subtitle}. Toca para cambiar o crear sede`}
              className="inline-flex min-h-11 max-w-[calc(100%-6.5rem)] min-w-0 touch-manipulation items-center gap-2 rounded-full border border-slate-200/85 bg-[#F8FAFC] px-3 py-1.5 text-left transition-[background-color,border-color,transform] duration-150 ease-out select-none hover:border-[#124696]/35 hover:bg-white active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-[#124696]/30 focus-visible:outline-none motion-reduce:transform-none"
            >
              <span
                aria-hidden="true"
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                  sedePublicado === true
                    ? "bg-[#16A34A]"
                    : sedePublicado === false
                      ? "bg-[#F59E0B]"
                      : "bg-slate-400"
                }`}
              />
              <span className="truncate text-sm font-bold tracking-tight text-[#0B2239]">
                {subtitle}
              </span>
              {typeof sedePublicado === "boolean" && (
                <span className="hidden shrink-0 text-[11px] font-semibold text-slate-500 min-[375px]:inline">
                  · {sedePublicado ? "Publicado" : "En configuración"}
                </span>
              )}
              <ChevronDown
                className="h-4 w-4 shrink-0 text-slate-500"
                aria-hidden="true"
              />
            </button>
          ) : (
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11px] font-semibold text-slate-500">
                {subtitle}
              </p>
              <p className="truncate text-sm leading-tight font-bold tracking-tight text-[#0B2239]">
                {resolveRecepcionScreenTitle(pathname)}
              </p>
            </div>
          )}

          <div className="flex shrink-0 items-center gap-1.5">
            <NotificacionesBell
              onlyRoles={["DUENO", "RECEPCIONISTA"]}
              activeComplejoId={owner ? sedeActivaId : undefined}
              sedeNombre={owner ? subtitle : undefined}
            />
            <MobileCommandTrigger onClick={cmd.openPalette} />
          </div>
        </div>
      </header>

      {/* Sidebar oscuro fijo en PC (>= 1024px, 240px = w-60) */}
      <Sidebar
        variant="dark"
        items={desktopNavItems}
        pathname={pathname}
        subtitle={subtitle}
        showLandingLink={false}
        onOpenCommandPalette={cmd.openPalette}
        onOpenShortcuts={cmd.openShortcuts}
        activeComplejoId={owner ? sedeActivaId : undefined}
      />

      {/* Contenedor principal con safe area inferior nativa */}
      <div className="min-h-dvh pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0 lg:pl-60">
        <main className="mx-auto w-full max-w-7xl px-4 py-4 sm:px-6 lg:px-8 lg:py-8">
          {/* Selector de sede en bloque exclusivo en escritorio (>= 1024px) */}
          {owner && (
            <div className="mb-5 hidden rounded-2xl border border-slate-200/85 bg-white p-3 shadow-[0_1px_2px_rgba(11,34,57,0.04)] sm:mb-7 sm:px-5 lg:block">
              <SedeSelector perfil={complejo} />
            </div>
          )}
          {children}
        </main>
      </div>

      {/* Bottom Tab Bar Única y Nativa */}
      <BottomNav items={mobileNavItems} pathname={pathname} />

      {/* Sheets exclusivos de Dueño (jamás montados para RECEPCIONISTA) */}
      {owner && (
        <>
          <DuenoMoreSheet
            open={moreSheetOpen}
            onClose={() => setMoreSheetOpen(false)}
            pathname={pathname}
            onOpenSedes={() => setSedeSheetOpen(true)}
          />
          <SedeBottomSheet
            open={sedeSheetOpen}
            onClose={() => setSedeSheetOpen(false)}
            perfil={complejo}
          />
        </>
      )}

      <CommandSystemOverlays
        commands={cmd.commands}
        paletteOpen={cmd.paletteOpen}
        setPaletteOpen={cmd.setPaletteOpen}
        shortcutsOpen={cmd.shortcutsOpen}
        setShortcutsOpen={cmd.setShortcutsOpen}
        chordPending={cmd.chordPending}
        executeItem={cmd.executeItem}
      />
    </div>
  );
}

function RecepcionShellInner({
  subtitle,
  children,
}: {
  subtitle: string;
  children: React.ReactNode;
}) {
  const { data: porValidarData } = useSwrResource(
    recepcionPorValidarCacheKey(),
    obtenerResumenPorValidarRecepcion
  );
  return (
    <PanelShell subtitle={subtitle} pendientes={porValidarData?.total ?? 0}>
      {children}
    </PanelShell>
  );
}

export function DuenoShell({ children }: DuenoShellProps) {
  const pathname = usePathname();
  const { user } = useAuth();
  const scope = getSessionScope();
  if (user?.rol === "RECEPCIONISTA") {
    if (pathname !== AGENDA_ROUTE && !isRecepcionistaRoute(pathname)) {
      return null;
    }
    return (
      <RecepcionShellInner
        key={`${user.id}:${scope}:${user.complejo_id ?? ""}`}
        subtitle={user.complejo_nombre || "Recepción"}
      >
        {children}
      </RecepcionShellInner>
    );
  }
  if (user?.rol !== "DUENO") return null;

  return (
    <Suspense
      fallback={
        <p role="status" className="p-5 text-sm text-slate-600">
          Cargando panel…
        </p>
      }
    >
      <SedeActivaProvider
        key={`${user.id}:${scope}`}
        userId={user.id}
        scope={scope}
      >
        <DuenoShellInner>{children}</DuenoShellInner>
      </SedeActivaProvider>
    </Suspense>
  );
}
