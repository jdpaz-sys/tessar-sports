"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect } from "react";
import { SITE_CONFIG } from "@/shared/site-config";
import {
  BottomNav,
  resolveMobileNavItems,
  resolveNavItems,
} from "@/webapp/components/BottomNav";
import {
  CommandSystemOverlays,
  MobileCommandTrigger,
  useCommandSystem,
} from "@/webapp/components/CommandPalette";
import { NotificacionesBell } from "@/webapp/components/NotificacionesBell";
import { Sidebar } from "@/webapp/components/Sidebar";
import { useAuth } from "@/webapp/features/auth/AuthContext";
import {
  isRecepcionistaRoute,
  VALIDAR_ROUTE,
} from "@/webapp/features/auth/loginRedirect";
import { DuenoShell } from "@/webapp/features/dueno/components/DuenoShell";
import { DuenoSiteContent } from "@/webapp/features/dueno/components/DuenoPageAccess";
import { PublicAppIntro } from "@/webapp/features/publico/PublicAppIntro";

const CHROMELESS_PATHS = new Set(["/admin/acceso", "/login", "/registro"]);

function isChromelessRoute(pathname: string): boolean {
  return CHROMELESS_PATHS.has(pathname);
}

function isDuenoRoute(pathname: string): boolean {
  return pathname === "/dueno" || pathname.startsWith("/dueno/");
}

function resolveSuperAdminTitle(pathname: string): string {
  if (pathname === "/admin") return "Resumen";
  if (pathname.startsWith("/admin/complejos")) return "Complejos";
  if (pathname.startsWith("/admin/pagos-saas")) return "Pagos SaaS";
  if (pathname.startsWith("/admin/planes")) return "Planes";
  if (pathname === "/cuenta") return "Mi cuenta";
  return "Super Admin";
}

function AppShellInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, status, isAuthenticated } = useAuth();
  const router = useRouter();
  const isExplore = pathname === "/explorar" || pathname.startsWith("/explorar/");
  const isPlayerReservations =
    pathname === "/mis-reservas" || pathname.startsWith("/mis-reservas/");
  const isLegalPage = pathname === "/terminos" || pathname === "/privacidad";
  const isPlayerAccount = pathname === "/cuenta" && (!user || user.rol === "JUGADOR");
  const usesPublicShell =
    isExplore || isPlayerReservations || isLegalPage || isPlayerAccount;
  const shouldMountPublicIntro =
    isExplore ||
    isPlayerReservations ||
    (isPlayerAccount && status !== "loading");
  const recepcionista = user?.rol === "RECEPCIONISTA";
  const ownerPanel = isDuenoRoute(pathname);
  const isSuperAdmin =
    status === "authenticated" &&
    user?.rol === "SUPER_ADMIN" &&
    !usesPublicShell &&
    !isChromelessRoute(pathname) &&
    !ownerPanel;

  const cmd = useCommandSystem({
    enabled: isSuperAdmin,
    rol: isSuperAdmin ? "SUPER_ADMIN" : null,
  });

  const accesoRestringido =
    recepcionista &&
    !usesPublicShell &&
    !ownerPanel &&
    pathname !== "/login" &&
    !isRecepcionistaRoute(pathname);

  useEffect(() => {
    if (accesoRestringido) router.replace(VALIDAR_ROUTE);
  }, [accesoRestringido, router]);

  if (accesoRestringido) {
    return (
      <p role="status" className="p-5 text-sm text-slate-700">
        Abriendo la bandeja de validación…
      </p>
    );
  }

  if (usesPublicShell) {
    return (
      <>
        {children}
        {shouldMountPublicIntro && <PublicAppIntro />}
      </>
    );
  }

  if (isChromelessRoute(pathname) || ownerPanel) {
    return (
      <div className="min-h-dvh bg-[#F7FAFC] text-[#0B2239]">{children}</div>
    );
  }

  // Mantiene la navegación operativa al abrir la cuenta del personal.
  if (
    pathname === "/cuenta" &&
    status === "authenticated" &&
    (user?.rol === "DUENO" || recepcionista)
  ) {
    return (
      <DuenoShell>
        <DuenoSiteContent>{children}</DuenoSiteContent>
      </DuenoShell>
    );
  }

  // En rutas /admin/* ocultamos navegación de invitado mientras hidrata o redirige RoleGuard
  const isAdminPathWithoutAdminSession =
    pathname.startsWith("/admin") &&
    (status !== "authenticated" || user?.rol !== "SUPER_ADMIN");

  if (isAdminPathWithoutAdminSession) {
    return (
      <div className="min-h-dvh bg-[#F7FAFC] text-[#0B2239]">{children}</div>
    );
  }

  const desktopNavItems = resolveNavItems(user?.rol ?? null, isAuthenticated);
  const mobileNavItems = resolveMobileNavItems({
    rol: user?.rol ?? null,
    isAuthenticated,
  });

  return (
    <div className="min-h-dvh bg-[#F7FAFC] text-[#0B2239]">
      {isSuperAdmin && (
        <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/92 backdrop-blur-md lg:hidden">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4">
            <Link
              href="/admin"
              className="flex min-h-11 min-w-0 touch-manipulation items-center gap-2.5 select-none active:scale-[0.97] transition-transform duration-150 ease-out motion-reduce:transform-none"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200/90 bg-white shadow-2xs">
                <Image
                  src={SITE_CONFIG.media.logo}
                  alt={SITE_CONFIG.shortName}
                  width={1536}
                  height={1024}
                  sizes="48px"
                  className="h-auto w-10 max-w-none shrink-0 object-contain"
                />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                  Super Admin
                </span>
                <span className="block truncate text-sm leading-tight font-bold tracking-tight text-[#0B2239]">
                  {resolveSuperAdminTitle(pathname)}
                </span>
              </span>
            </Link>

            <div className="flex shrink-0 items-center gap-1.5">
              <NotificacionesBell onlyRoles={["SUPER_ADMIN"]} />
              <MobileCommandTrigger onClick={cmd.openPalette} />
            </div>
          </div>
        </header>
      )}

      <Sidebar
        items={desktopNavItems}
        pathname={pathname}
        onOpenCommandPalette={isSuperAdmin ? cmd.openPalette : undefined}
        onOpenShortcuts={isSuperAdmin ? cmd.openShortcuts : undefined}
      />
      <div className="min-h-dvh pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0 lg:pl-64">
        <main className="mx-auto w-full max-w-6xl px-4 pt-4 pb-4 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
      <BottomNav items={mobileNavItems} pathname={pathname} />

      {isSuperAdmin && (
        <CommandSystemOverlays
          commands={cmd.commands}
          paletteOpen={cmd.paletteOpen}
          setPaletteOpen={cmd.setPaletteOpen}
          shortcutsOpen={cmd.shortcutsOpen}
          setShortcutsOpen={cmd.setShortcutsOpen}
          chordPending={cmd.chordPending}
          executeItem={cmd.executeItem}
        />
      )}
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-[#F7FAFC] text-[#0B2239]">{children}</div>
      }
    >
      <AppShellInner>{children}</AppShellInner>
    </Suspense>
  );
}
