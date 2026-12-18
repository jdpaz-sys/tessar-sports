"use client";

import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { getHomeRouteForRole, useAuth } from "@/webapp/features/auth/AuthContext";
import { MICRO_CLICK } from "./CelebracionDeportiva";
import { playerAccessRoleLabels } from "./JugadorAccessDialog";
import { PublicShell, usePublicAuthGate } from "./PublicShell";

const pages = {
  mis_reservas: "Mis reservas",
  cuenta: "Mi cuenta",
};

type ProtectedPage = keyof typeof pages;

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696]";

function ProtectedContent({
  page,
  children,
}: {
  page: ProtectedPage;
  children: ReactNode;
}) {
  const { user, status } = useAuth();
  const { requireJugador } = usePublicAuthGate();
  const isPlayer = user?.rol === "JUGADOR" && user.activo;
  const staffRole = user && user.rol !== "JUGADOR" ? user.rol : null;
  const containerClass =
    page === "mis_reservas"
      ? "mx-auto w-full max-w-[1640px] px-4 py-5 sm:px-6 md:py-7 lg:px-10"
      : "mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 md:py-8";

  return (
    <main className={containerClass}>
      {isPlayer ? (
        <Fragment key={user.id}>{children}</Fragment>
      ) : (
        <section className="max-w-2xl rounded-[24px] border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
          <h1 className="text-2xl font-extrabold tracking-tight text-[#0B2239] sm:text-3xl">
            {pages[page]}
          </h1>
          {status === "loading" ? (
            <p role="status" className="mt-2 text-sm text-slate-600">
              Verificando sesión…
            </p>
          ) : (
            <>
              <p className="mt-2 text-sm leading-relaxed text-slate-700">
                {staffRole ? (
                  <>
                    Tienes una sesión activa con el rol{" "}
                    <strong className="text-[#0B2239]">
                      {playerAccessRoleLabels[staffRole]}
                    </strong>
                    . Por seguridad, las reservas y tickets QR son exclusivos de
                    cada cuenta de jugador.
                  </>
                ) : page === "mis_reservas" ? (
                  "Ingresa o crea tu cuenta de jugador para consultar tus reservas, subir comprobantes y abrir tu Ticket QR de ingreso."
                ) : (
                  "Ingresa con una cuenta de jugador para gestionar tu perfil."
                )}
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => requireJugador(page)}
                  className={`inline-flex min-h-11 items-center rounded-full bg-[#0B2239] px-5 text-sm font-bold text-white hover:bg-[#124696] ${focus} ${MICRO_CLICK}`}
                >
                  {user ? "Cambiar a cuenta de jugador" : "Iniciar sesión"}
                </button>
                {staffRole && (
                  <Link
                    href={getHomeRouteForRole(staffRole)}
                    prefetch={false}
                    className={`inline-flex min-h-11 items-center rounded-full border border-slate-300 bg-white px-4 text-sm font-bold text-[#0B2239] hover:bg-slate-50 ${focus} ${MICRO_CLICK}`}
                  >
                    Ir a mi panel
                  </Link>
                )}
                <Link
                  href="/explorar"
                  prefetch={false}
                  className={`inline-flex min-h-11 items-center rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 ${focus} ${MICRO_CLICK}`}
                >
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

export function JugadorAuthGate({
  page,
  children,
}: {
  page: ProtectedPage;
  children: ReactNode;
}) {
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
