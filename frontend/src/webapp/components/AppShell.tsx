"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect } from "react";
import { SITE_CONFIG } from "@/shared/site-config";
import { AGENDA_ROUTE, BottomNav, resolveNavItems } from "@/webapp/components/BottomNav";
import {
  CommandSystemOverlays,
  MobileCommandTrigger,
  useCommandSystem,
} from "@/webapp/components/CommandPalette";
import { Sidebar } from "@/webapp/components/Sidebar";
import { useAuth } from "@/webapp/features/auth/AuthContext";
import { isRecepcionistaRoute, VALIDAR_ROUTE } from "@/webapp/features/auth/loginRedirect";
import { DuenoShell } from "@/webapp/features/dueno/components/DuenoShell";

const CHROMELESS_PATHS = new Set(["/admin/acceso", "/login", "/registro"]);

function isChromelessRoute(pathname: string): boolean {
  return CHROMELESS_PATHS.has(pathname);
}

function isDuenoRoute(pathname: string): boolean {
  return pathname === "/dueno" || pathname.startsWith("/dueno/");
}

function AppShellInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, status, isAuthenticated } = useAuth();
  const router = useRouter();
  const recepcionista = user?.rol === "RECEPCIONISTA";
  const isSuperAdmin =
    status === "authenticated" &&
    user?.rol === "SUPER_ADMIN" &&
    !isChromelessRoute(pathname) &&
    !isDuenoRoute(pathname);

  const cmd = useCommandSystem({
    enabled: isSuperAdmin,
    rol: isSuperAdmin ? "SUPER_ADMIN" : null,
  });

  const accesoRestringido = recepcionista && pathname !== "/login" &&
    pathname !== AGENDA_ROUTE && !isRecepcionistaRoute(pathname);

  useEffect(() => {
    if (accesoRestringido) router.replace(VALIDAR_ROUTE);
  }, [accesoRestringido, router]);

  if (accesoRestringido) {
    return <p role="status" className="p-5 text-sm text-slate-700">Abriendo la bandeja de validación…</p>;
  }

  if (isChromelessRoute(pathname) || isDuenoRoute(pathname)) {
    return (
      <div className="min-h-screen min-h-[100dvh] bg-[#F8FAFC] text-[#0F172A]">
        {children}
      </div>
    );
  }

  // Mantiene la navegación operativa al abrir la cuenta del personal.
  if (
    pathname === "/cuenta" &&
    status === "authenticated" &&
    (user?.rol === "DUENO" || recepcionista)
  ) {
    return <DuenoShell>{children}</DuenoShell>;
  }

  // En rutas /admin/* ocultamos navegación de invitado mientras hidrata o redirige RoleGuard
  const isAdminPathWithoutAdminSession =
    pathname.startsWith("/admin") &&
    (status !== "authenticated" || user?.rol !== "SUPER_ADMIN");

  if (isAdminPathWithoutAdminSession) {
    return (
      <div className="min-h-screen min-h-[100dvh] bg-[#F8FAFC] text-[#0F172A]">
        {children}
      </div>
    );
  }

  const navItems = resolveNavItems(user?.rol ?? null, isAuthenticated);

  return (
    <div className="min-h-screen min-h-[100dvh] bg-[#F8FAFC] text-[#0F172A]">
      {isSuperAdmin && (
        <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md lg:hidden">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4">
            <Link
              href="/admin"
              className="flex min-h-11 min-w-0 items-center gap-2.5"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-[#0B2239]">
                <Image
                  src={SITE_CONFIG.media.logo}
                  alt={SITE_CONFIG.shortName}
                  width={20}
                  height={20}
                  className="h-5 w-5 object-contain"
                />
              </span>
              <span className="truncate text-sm font-bold tracking-tight text-[#0B2239]">
                Super Admin
              </span>
            </Link>

            <MobileCommandTrigger onClick={cmd.openPalette} />
          </div>
        </header>
      )}

      <Sidebar
        items={navItems}
        pathname={pathname}
        onOpenCommandPalette={isSuperAdmin ? cmd.openPalette : undefined}
        onOpenShortcuts={isSuperAdmin ? cmd.openShortcuts : undefined}
      />
      <div
        className="min-h-screen min-h-[100dvh] lg:pl-64"
        style={{
          paddingBottom: "calc(76px + env(safe-area-inset-bottom, 0px))",
        }}
      >
        <main className="mx-auto w-full max-w-6xl px-4 pt-5 pb-4 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
      <BottomNav items={navItems} pathname={pathname} />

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
        <div className="min-h-screen min-h-[100dvh] bg-[#F8FAFC] text-[#0F172A]">
          {children}
        </div>
      }
    >
      <AppShellInner>{children}</AppShellInner>
    </Suspense>
  );
}
