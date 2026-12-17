"use client";

import { ArrowUpRight, CalendarDays, Compass, LogIn, LogOut, PanelLeftClose, PanelLeftOpen, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { SITE_CONFIG } from "@/shared/site-config";
import { logoutForAccountSwitch } from "@/webapp/api/auth";
import { getSession } from "@/webapp/api/storage";
import { BottomNav, isNavItemActive, type NavItemConfig } from "@/webapp/components/BottomNav";
import { getHomeRouteForRole, useAuth } from "@/webapp/features/auth/AuthContext";
import { CelebracionDeportiva, MICRO_CLICK } from "./CelebracionDeportiva";
import { JugadorAccessDialog, playerAccessRoleLabels, type PublicAuthReason } from "./JugadorAccessDialog";
import { PublicHeader } from "./PublicHeader";
import { PublicLegalLink } from "./PublicLegalLink";

type RequireJugador = (reason: PublicAuthReason, onAuthorized?: () => void) => void;
interface PendingAccess {
  reason: PublicAuthReason;
  onAuthorized?: () => void;
}

const PublicAuthGate = createContext<{ requireJugador: RequireJugador } | null>(null);

export function usePublicAuthGate() {
  const gate = useContext(PublicAuthGate);
  if (!gate) throw new Error("usePublicAuthGate debe utilizarse dentro de PublicShell.");
  return gate;
}

const shortRoleLabels = { SUPER_ADMIN: "Admin", DUENO: "Dueño", RECEPCIONISTA: "Recep.", JUGADOR: "Jugador" };

const sidebarFocus = "focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#124696]/50 focus-visible:outline-none";
const sidebarAction = `flex min-h-11 w-full min-w-0 items-center gap-3 rounded-xl px-3 text-sm font-semibold text-slate-700 hover:bg-slate-100 hover:text-[#0B2239] disabled:opacity-60 ${sidebarFocus} ${MICRO_CLICK}`;

export function PublicShell({ children, search, ficha = false }: { children: ReactNode; search?: ReactNode; ficha?: boolean }) {
  const { user, status, signOut } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [expanded, setExpanded] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState(false);
  const [access, setAccess] = useState<PendingAccess | null>(null);
  const [celebrarAcceso, setCelebrarAcceso] = useState(false);

  useEffect(() => {
    if (!celebrarAcceso) return;
    const timer = window.setTimeout(() => setCelebrarAcceso(false), 2600);
    return () => window.clearTimeout(timer);
  }, [celebrarAcceso]);

  const requireJugador: RequireJugador = (reason, onAuthorized) => {
    const current = getSession()?.user;
    if (status !== "loading" && current?.rol === "JUGADOR" && current.activo) {
      onAuthorized?.();
      return;
    }
    setAccess({ reason, onAuthorized });
  };

  function closeAccess() {
    setAccess(null);
  }

  function completeAccess() {
    const callback = access?.onAuthorized;
    const reason = access?.reason;
    closeAccess();
    if (reason === "acceso" && !callback) {
      setCelebrarAcceso(true);
    }
    callback?.();
  }

  const isPlayer = user?.rol === "JUGADOR" && user.activo;
  const staff = user && user.rol !== "JUGADOR" ? user : null;
  const items: NavItemConfig[] = [
    { label: "Explorar", href: "/explorar", icon: Compass },
    {
      label: "Mis reservas",
      icon: CalendarDays,
      activeOverride:
        pathname === "/mis-reservas" || pathname.startsWith("/mis-reservas/"),
      onSelect: () => requireJugador("mis_reservas", () => router.push("/mis-reservas")),
    },
    {
      label: "Cuenta",
      icon: UserRound,
      activeOverride: pathname === "/cuenta",
      onSelect: () => requireJugador("cuenta", () => router.push("/cuenta")),
    },
  ];
  const mainSiteLink = !ficha && (
    <Link
      href="/"
      prefetch={false}
      aria-label="Ir al sitio principal"
      title="Ir al sitio principal"
      className={sidebarAction}
    >
      <ArrowUpRight aria-hidden="true" className="size-5 shrink-0" />
      {expanded && <span className="whitespace-nowrap">Sitio principal</span>}
    </Link>
  );
  const initials = user?.nombre_completo
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((name) => Array.from(name)[0])
    .join("")
    .toLocaleUpperCase("es-PE");
  const toggleLabel = expanded ? "Colapsar menú" : "Desplegar menú";
  const ToggleIcon = expanded ? PanelLeftClose : PanelLeftOpen;

  async function leaveSession() {
    setSigningOut(true);
    setLogoutError(false);
    try {
      await (staff ? logoutForAccountSwitch() : signOut());
    } catch {
      setLogoutError(true);
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <PublicAuthGate.Provider value={{ requireJugador }}>
      <div className="min-h-dvh bg-[#F7FAFC] text-[#0B2239] md:pl-[68px]">
        <aside
          aria-label="Menú público"
          className={`fixed inset-y-0 left-0 z-40 hidden flex-col overflow-x-hidden overflow-y-auto border-r border-slate-200/80 bg-white px-3 py-3 transition-[width,box-shadow] duration-150 ease-out motion-reduce:transition-none md:flex ${expanded ? "w-[224px] shadow-xl" : "w-[68px]"}`}
        >
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={toggleLabel}
            title={toggleLabel}
            onClick={() => setExpanded(!expanded)}
            className={`${sidebarAction} mb-4 shrink-0`}
          >
            <ToggleIcon aria-hidden="true" className="size-5 shrink-0" />
            {expanded && <span>Colapsar menú</span>}
          </button>

          <nav aria-label="Navegación pública" className="grid gap-1">
            {items.map((item) => {
              const active = isNavItemActive(pathname, item);
              const Icon = item.icon;
              const props = {
                title: expanded ? undefined : item.label,
                "aria-label": expanded ? undefined : item.label,
                "aria-current": active ? ("page" as const) : undefined,
                className: `${sidebarAction} ${active ? "bg-[#124696]/10 text-[#124696]" : ""}`,
              };
              const content = (
                <>
                  <Icon aria-hidden="true" className="size-5 shrink-0" />
                  {expanded && <span className="whitespace-nowrap">{item.label}</span>}
                </>
              );
              return item.href ? (
                <Link key={item.label} href={item.href} prefetch={false} {...props}>
                  {content}
                </Link>
              ) : (
                <button key={item.label} type="button" onClick={item.onSelect} {...props}>
                  {content}
                </button>
              );
            })}
          </nav>

          <div className="mt-auto grid gap-1 border-t border-slate-200/80 pt-3">
            {status === "unauthenticated" && mainSiteLink}
            {status === "unauthenticated" && (
              <button
                type="button"
                className={sidebarAction}
                aria-label="Iniciar sesión"
                title="Iniciar sesión"
                onClick={() => requireJugador("acceso")}
              >
                <LogIn aria-hidden="true" className="size-5 shrink-0" />
                {expanded && <span className="whitespace-nowrap">Iniciar sesión</span>}
              </button>
            )}
            {user && (
              <>
                <div
                  className="flex min-h-11 min-w-0 items-center gap-2"
                  title={staff ? playerAccessRoleLabels[staff.rol] : user.nombre_completo}
                >
                  <span className="grid size-11 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-bold text-[#124696]">
                    {initials}
                  </span>
                  {expanded && (
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{user.nombre_completo}</p>
                      {staff && (
                        <span className="inline-block max-w-full truncate rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-700">
                          {playerAccessRoleLabels[staff.rol]}
                        </span>
                      )}
                    </div>
                  )}
                </div>
                {staff && !expanded && (
                  <span
                    title={playerAccessRoleLabels[staff.rol]}
                    aria-label={playerAccessRoleLabels[staff.rol]}
                    className="justify-self-center rounded-md bg-slate-100 px-1 py-0.5 text-[10px] font-semibold text-slate-700"
                  >
                    {shortRoleLabels[staff.rol]}
                  </span>
                )}
                {mainSiteLink}
                {staff && (
                  <Link
                    href={getHomeRouteForRole(staff.rol)}
                    prefetch={false}
                    className={sidebarAction}
                    aria-label="Ir a mi panel"
                    title="Ir a mi panel"
                  >
                    <ArrowUpRight aria-hidden="true" className="size-5 shrink-0" />
                    {expanded && <span className="whitespace-nowrap">Ir a mi panel</span>}
                  </Link>
                )}
                <button
                  type="button"
                  className={sidebarAction}
                  disabled={signingOut}
                  onClick={() => void leaveSession()}
                  aria-label="Cerrar sesión"
                  title="Cerrar sesión"
                >
                  <LogOut aria-hidden="true" className="size-5 shrink-0" />
                  {expanded && <span className="whitespace-nowrap">{signingOut ? "Cerrando sesión…" : "Cerrar sesión"}</span>}
                </button>
                {logoutError && (
                  <p role="alert" className="text-xs text-red-600">
                    {expanded ? "No pudimos confirmar el cierre de sesión." : "Error al salir"}
                  </p>
                )}
              </>
            )}
          </div>
        </aside>

        <div
          className={`relative isolate flex min-h-dvh flex-col ${ficha ? "pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-8" : "pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-8"}`}
        >
          <PublicHeader
            search={search}
            ficha={ficha}
            onReservations={() => requireJugador("mis_reservas", () => router.push("/mis-reservas"))}
            onAccess={() => {
              if (isPlayer) requireJugador("cuenta", () => router.push("/cuenta"));
              else requireJugador("acceso");
            }}
          />
          {celebrarAcceso && isPlayer && (
            <div role="status" className="pointer-events-none fixed top-4 right-4 z-50 md:top-20 md:right-8">
              <div className="rounded-full bg-white p-1 shadow-lg ring-1 ring-slate-200/80">
                <CelebracionDeportiva etiqueta="Sesión de jugador activa" />
              </div>
            </div>
          )}
          <div className="flex-1">{children}</div>
          <footer
            aria-label="Información legal y privacidad"
            className={`mt-8 border-t border-slate-200/70 px-4 pt-3.5 pb-2 text-xs text-slate-500 sm:px-8 ${ficha ? "lg:px-10" : "lg:px-12 xl:px-16"}`}
          >
            <div
              className={`mx-auto flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 ${ficha ? "max-w-[1640px]" : "max-w-[1720px]"}`}
            >
              <p className="font-medium text-slate-500">
                © 2026 {SITE_CONFIG.name} · Un producto de {SITE_CONFIG.organization}
              </p>
              <nav aria-label="Enlaces legales" className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <PublicLegalLink
                  href="/terminos"
                  prefetch={false}
                  aria-current={pathname === "/terminos" ? "page" : undefined}
                  className="inline-flex min-h-9 items-center font-semibold text-slate-600 underline-offset-4 hover:text-[#124696] hover:underline focus-visible:outline-2 focus-visible:outline-[#124696]"
                >
                  Términos y condiciones
                </PublicLegalLink>
                <PublicLegalLink
                  href="/privacidad"
                  prefetch={false}
                  aria-current={pathname === "/privacidad" ? "page" : undefined}
                  className="inline-flex min-h-9 items-center font-semibold text-slate-600 underline-offset-4 hover:text-[#124696] hover:underline focus-visible:outline-2 focus-visible:outline-[#124696]"
                >
                  Política de privacidad (Ley N.° 29733)
                </PublicLegalLink>
              </nav>
            </div>
          </footer>
        </div>
        {!ficha && <BottomNav items={items} pathname={pathname} publicExplore />}

        {access && <JugadorAccessDialog reason={access.reason} onClose={closeAccess} onSuccess={completeAccess} />}
      </div>
    </PublicAuthGate.Provider>
  );
}
