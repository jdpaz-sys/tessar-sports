"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useAuth } from "@/webapp/features/auth/AuthContext";
import { PublicShell, usePublicAuthGate } from "./PublicShell";

const pages = {
  mis_reservas: "Mis reservas",
  cuenta: "Mi cuenta",
};

type ProtectedPage = keyof typeof pages;

function ProtectedContent({ page, children }: { page: ProtectedPage; children: ReactNode }) {
  const { user, status } = useAuth();
  const { requireJugador } = usePublicAuthGate();
  const isPlayer = user?.rol === "JUGADOR" && user.activo;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 md:py-8">
      {isPlayer ? children : (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <h1 className="text-3xl font-bold tracking-tight">{pages[page]}</h1>
          {status === "loading" ? (
            <p role="status" className="mt-2 text-sm text-slate-600">Verificando sesión…</p>
          ) : (
            <>
              <p className="mt-2 text-sm text-slate-700">
                {page === "mis_reservas"
                  ? "Ingresa con una cuenta de jugador para consultar tus reservas."
                  : "Ingresa con una cuenta de jugador para gestionar tu perfil."}
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button type="button" onClick={() => requireJugador(page)}
                  className="inline-flex min-h-11 items-center rounded-full bg-[#0B2239] px-4 text-sm font-semibold text-white hover:bg-[#124696]">
                  {user ? "Cambiar de cuenta" : "Iniciar sesión"}
                </button>
                <Link href="/explorar" prefetch={false}
                  className="inline-flex min-h-11 items-center rounded-full border border-slate-300 px-4 text-sm font-semibold hover:bg-slate-50">
                  Explorar canchas
                </Link>
              </div>
            </>
          )}
        </section>
      )}
    </main>
  );
}

export function JugadorAuthGate({ page, children }: { page: ProtectedPage; children: ReactNode }) {
  return (
    <PublicShell>
      <ProtectedContent page={page}>{children}</ProtectedContent>
    </PublicShell>
  );
}

export function CuentaAccess({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (user && user.rol !== "JUGADOR") return children;
  return <JugadorAuthGate page="cuenta">{children}</JugadorAuthGate>;
}
