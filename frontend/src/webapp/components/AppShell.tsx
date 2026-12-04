"use client";

import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect } from "react";
import { AGENDA_ROUTE, BottomNav, resolveNavItems } from "@/webapp/components/BottomNav";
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
      <Sidebar items={navItems} pathname={pathname} />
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
