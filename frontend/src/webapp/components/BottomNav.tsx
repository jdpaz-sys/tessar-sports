"use client";

import {
  Building2,
  CalendarCheck2,
  CalendarDays,
  CheckCircle2,
  Compass,
  House,
  LayoutGrid,
  Receipt,
  ScanLine,
  type LucideIcon,
  Settings,
  Tag,
  User,
  UserCog,
} from "lucide-react";
import Link from "next/link";
import { ESCANEAR_ROUTE, VALIDAR_ROUTE } from "@/webapp/features/auth/loginRedirect";
import type { UserRole } from "@/webapp/types/auth";

export const AGENDA_ROUTE = "/dueno/agenda";

export interface NavItemConfig {
  label: string;
  href: string;
  icon: LucideIcon;
  exact?: boolean;
  badge?: number;
}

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

  const operacion = [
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

export function isNavItemActive(
  pathname: string,
  item: NavItemConfig
): boolean {
  if (item.exact) {
    return pathname === item.href;
  }
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

interface BottomNavProps {
  items: readonly NavItemConfig[];
  pathname: string;
}

export function BottomNav({ items, pathname }: BottomNavProps) {
  return (
    <nav
      aria-label="Navegación principal móvil"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 bg-white/96 backdrop-blur-md lg:hidden"
      style={{
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
      }}
    >
      <ul
        className="mx-auto grid h-16 max-w-lg items-stretch px-2"
        style={{
          gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))`,
        }}
      >
        {items.map((item) => {
          const active = isNavItemActive(pathname, item);
          const Icon = item.icon;
          const badgeCount =
            typeof item.badge === "number" && item.badge > 0 ? item.badge : 0;

          return (
            <li key={item.href} className="flex">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`relative flex min-h-11 w-full flex-col items-center justify-center gap-1 rounded-xl px-1 text-[11px] font-semibold transition-[color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-[#124696]/30 focus-visible:outline-none motion-reduce:transform-none motion-reduce:transition-none ${
                  active
                    ? "text-[#124696]"
                    : "text-slate-600 hover:text-[#0B2239]"
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 h-0.5 w-8 rounded-b-full bg-[#124696]"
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
                      className="tabular-nums absolute -top-1.5 -right-3 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#F59E0B] px-1 text-[10px] leading-none font-bold text-[#111827] ring-2 ring-white"
                    >
                      {badgeCount > 99 ? "99+" : badgeCount}
                    </span>
                  )}
                </span>
                <span className="truncate leading-none">{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
