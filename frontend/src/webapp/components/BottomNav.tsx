"use client";

import {
  Building2,
  CalendarCheck2,
  CalendarDays,
  CheckCircle2,
  Compass,
  Ellipsis,
  House,
  LayoutGrid,
  QrCode,
  Receipt,
  ScanLine,
  Settings,
  Tag,
  User,
  UserCog,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import {
  ESCANEAR_ROUTE,
  VALIDAR_ROUTE,
} from "@/webapp/features/auth/loginRedirect";
import type { UserRole } from "@/webapp/types/auth";

export const AGENDA_ROUTE = "/dueno/agenda";

export interface NavItemConfig {
  id?: string;
  label: string;
  href?: string;
  onSelect?: () => void;
  icon: LucideIcon;
  exact?: boolean;
  badge?: number;
  /** Botón táctil protagonista encapsulado en `#0B2239` (ej. Escanear QR en puerta). */
  prominent?: boolean;
  /** Permite marcar activo el tab `Más` cuando el usuario navega en subrutas agrupadas o abre el sheet. */
  activeOverride?: boolean;
  expanded?: boolean;
}

/**
 * Ítems de navegación para Sidebar de escritorio (`lg:` / `1440px`),
 * preservando intacta la estructura aprobada en PC.
 */
export function resolveNavItems(
  rol: UserRole | null,
  isAuthenticated: boolean
): NavItemConfig[] {
  if (rol === "SUPER_ADMIN") {
    return [
      { label: "Resumen", href: "/admin", icon: LayoutGrid, exact: true },
      { label: "Complejos", href: "/admin/complejos", icon: Building2 },
      { label: "Planes", href: "/admin/planes", icon: Tag },
      { label: "Pagos SaaS", href: "/admin/pagos-saas", icon: Receipt },
      { label: "Cuenta", href: "/cuenta", icon: UserCog },
    ];
  }

  const operacion: NavItemConfig[] = [
    { label: "Agenda", href: AGENDA_ROUTE, icon: CalendarDays },
    { label: "Validar", href: VALIDAR_ROUTE, icon: CheckCircle2 },
    { label: "Escáner QR", href: ESCANEAR_ROUTE, icon: ScanLine },
  ];

  if (rol === "DUENO") {
    return [
      { label: "Inicio", href: "/dueno", icon: House, exact: true },
      ...operacion,
      { label: "Config", href: "/dueno/config", icon: Settings },
      { label: "Mi Plan", href: "/dueno/plan", icon: Receipt },
    ];
  }

  if (rol === "RECEPCIONISTA") {
    return [...operacion, { label: "Cuenta", href: "/cuenta", icon: UserCog }];
  }

  return [
    { label: "Explorar", href: "/explorar", icon: Compass },
    { label: "Reservas", href: "/mis-reservas", icon: CalendarCheck2 },
    {
      label: "Cuenta",
      href: isAuthenticated ? "/cuenta" : "/login",
      icon: User,
    },
  ];
}

/**
 * Ítems de la Bottom Tab Bar única móvil (`390px`), estrictamente aislados por rol (CIA):
 * - `DUENO` (5 posiciones): Inicio, Agenda, Escanear (central elevado), Validar (con badge), Más (sheet).
 * - `RECEPCIONISTA` (4 posiciones): Validar, Escanear (destacado limpio), Agenda, Cuenta. Cero rutas de Dueño.
 * - `SUPER_ADMIN` (5 posiciones): Resumen, Complejos, Pagos, Planes, Cuenta.
 */
export function resolveMobileNavItems({
  rol,
  isAuthenticated,
  pendientesValidar = 0,
  onOpenMore,
  moreActive = false,
  moreExpanded = false,
}: {
  rol: UserRole | null;
  isAuthenticated: boolean;
  pendientesValidar?: number;
  onOpenMore?: () => void;
  moreActive?: boolean;
  moreExpanded?: boolean;
}): NavItemConfig[] {
  if (rol === "SUPER_ADMIN") {
    return [
      { label: "Resumen", href: "/admin", icon: LayoutGrid, exact: true },
      { label: "Complejos", href: "/admin/complejos", icon: Building2 },
      { label: "Pagos", href: "/admin/pagos-saas", icon: Receipt },
      { label: "Planes", href: "/admin/planes", icon: Tag },
      { label: "Cuenta", href: "/cuenta", icon: UserCog },
    ];
  }

  if (rol === "DUENO") {
    return [
      { label: "Inicio", href: "/dueno", icon: House, exact: true },
      { label: "Agenda", href: AGENDA_ROUTE, icon: CalendarDays },
      {
        label: "Escanear",
        href: ESCANEAR_ROUTE,
        icon: QrCode,
        prominent: true,
      },
      {
        label: "Validar",
        href: VALIDAR_ROUTE,
        icon: CheckCircle2,
        badge: pendientesValidar,
      },
      {
        id: "dueno-mas",
        label: "Más",
        onSelect: onOpenMore,
        icon: Ellipsis,
        activeOverride: moreActive,
        expanded: moreExpanded,
      },
    ];
  }

  if (rol === "RECEPCIONISTA") {
    return [
      {
        label: "Validar",
        href: VALIDAR_ROUTE,
        icon: CheckCircle2,
        badge: pendientesValidar,
      },
      {
        label: "Escanear",
        href: ESCANEAR_ROUTE,
        icon: QrCode,
        prominent: true,
      },
      { label: "Agenda", href: AGENDA_ROUTE, icon: CalendarDays },
      { label: "Cuenta", href: "/cuenta", icon: UserCog },
    ];
  }

  return resolveNavItems(rol, isAuthenticated);
}

export function isNavItemActive(
  pathname: string,
  item: NavItemConfig
): boolean {
  if (typeof item.activeOverride === "boolean") {
    return item.activeOverride;
  }
  if (!item.href) {
    return false;
  }
  if (item.exact) {
    return pathname === item.href;
  }
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

interface BottomNavProps {
  items: readonly NavItemConfig[];
  pathname: string;
  publicExplore?: boolean;
}

const interactiveBase =
  "relative flex min-h-11 w-full touch-manipulation flex-col items-center justify-center gap-1 rounded-xl px-1 text-[11px] font-semibold transition-transform duration-150 ease-out select-none active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-[#124696]/30 focus-visible:outline-none motion-reduce:transform-none";

export function BottomNav({ items, pathname, publicExplore = false }: BottomNavProps) {
  return (
    <nav
      aria-label="Navegación principal móvil"
      className={`fixed inset-x-0 bottom-0 z-40 border-slate-200/80 bg-white/95 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-md ${
        publicExplore
          ? "rounded-t-[26px] border shadow-[0_-4px_24px_#0b223910] md:hidden"
          : "border-t lg:hidden"
      }`}
    >
      <ul
        className={`mx-auto grid max-w-lg items-stretch px-1.5 ${publicExplore ? "h-[58px]" : "h-16"}`}
        style={{
          gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))`,
        }}
      >
        {items.map((item) => {
          const active = isNavItemActive(pathname, item);
          const Icon = item.icon;
          const badgeCount =
            typeof item.badge === "number" && item.badge > 0 ? item.badge : 0;
          const key = item.id ?? item.href ?? item.label;

          if (item.prominent && item.href) {
            return (
              <li key={key} className="flex items-center justify-center">
                <Link
                  href={item.href}
                  prefetch={publicExplore ? false : undefined}
                  aria-current={active ? "page" : undefined}
                  className={`${interactiveBase} pt-0.5 ${
                    active ? "text-[#124696]" : "text-[#0B2239]"
                  }`}
                >
                  <span
                    className={`-mt-2 inline-flex h-10 w-12 items-center justify-center rounded-2xl text-white shadow-[0_6px_16px_rgba(11,34,57,0.22)] ring-2 ring-white transition-colors ${
                      active ? "bg-[#124696]" : "bg-[#0B2239]"
                    }`}
                  >
                    <Icon className="h-5 w-5 shrink-0" strokeWidth={2.2} />
                  </span>
                  <span className="truncate leading-none font-bold">
                    {item.label}
                  </span>
                </Link>
              </li>
            );
          }

          const content = (
            <>
              {active && (
                <span
                  aria-hidden="true"
                  className={`absolute h-0.5 ${
                    publicExplore
                      ? "bottom-0 w-12 rounded-full bg-[#0B2239]"
                      : "top-0 w-7 rounded-b-full bg-[#124696]"
                  }`}
                />
              )}
              <span className="relative inline-flex items-center justify-center">
                <Icon
                  className="h-5 w-5 shrink-0"
                  strokeWidth={active ? 2.4 : 1.9}
                />
                {badgeCount > 0 && (
                  <span
                    aria-label={`${badgeCount} pendientes`}
                    className="tabular-nums absolute -top-1.5 -right-3 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#F59E0B] px-1 text-[10px] leading-none font-bold text-[#0B2239] ring-2 ring-white"
                  >
                    {badgeCount > 99 ? "99+" : badgeCount}
                  </span>
                )}
              </span>
              <span className="max-w-full truncate leading-none">
                {item.label}
              </span>
            </>
          );

          const toneClass = active
            ? publicExplore ? "text-[#0B2239]" : "text-[#124696]"
            : "text-slate-600 hover:text-[#0B2239]";

          return (
            <li key={key} className="flex">
              {item.href ? (
                <Link
                  href={item.href}
                  prefetch={publicExplore ? false : undefined}
                  aria-current={active ? "page" : undefined}
                  className={`${interactiveBase} ${toneClass}`}
                >
                  {content}
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={item.onSelect}
                  aria-expanded={item.expanded}
                  className={`${interactiveBase} ${toneClass}`}
                >
                  {content}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
