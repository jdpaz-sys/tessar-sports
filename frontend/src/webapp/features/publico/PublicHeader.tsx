"use client";

import { UserRound } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { SITE_CONFIG } from "@/shared/site-config";
import { NotificacionesBell } from "@/webapp/components/NotificacionesBell";
import { useAuth } from "@/webapp/features/auth/AuthContext";
import { MICRO_CLICK } from "./CelebracionDeportiva";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696]";

export function PublicHeader({
  search,
  onAccess,
  ficha,
  onReservations,
}: {
  search?: ReactNode;
  onAccess?: () => void;
  ficha?: boolean;
  onReservations?: () => void;
}) {
  const { user, status } = useAuth();

  return (
    <header
      className={`w-full border-b border-slate-200/70 bg-white/95 backdrop-blur-md md:sticky md:top-0 md:z-30 ${ficha ? "hidden lg:block" : ""}`}
    >
      <div
        className={`mx-auto grid min-h-16 w-full max-w-[1720px] grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 gap-y-1 px-4 py-2 sm:px-8 md:gap-x-4 lg:px-12 xl:px-16 ${ficha ? "lg:min-h-16 lg:px-10 xl:px-10" : search ? "lg:min-h-24 lg:grid-cols-[auto_minmax(0,1fr)_auto]" : "md:min-h-20"}`}
      >
        <Link
          href="/explorar"
          prefetch={false}
          aria-label={`${SITE_CONFIG.name} · Explorar`}
          className={`col-start-1 row-start-1 flex min-h-11 w-fit items-center gap-2 rounded-md md:gap-3 ${focus} ${MICRO_CLICK}`}
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl md:h-11 md:w-11">
            <Image
              src={SITE_CONFIG.media.logo}
              alt=""
              width={1536}
              height={1024}
              sizes="64px"
              priority
              className="h-auto w-13 max-w-none shrink-0 object-contain md:w-16"
            />
          </span>
          <span
            aria-hidden="true"
            className="border-l border-slate-200 pl-2 text-sm leading-[1.08] font-extrabold tracking-tight text-[#0B2239] md:pl-3 md:text-lg"
          >
            Tessar
            <br />
            <span className="text-[#16A34A]">Sports</span>
          </span>
        </Link>

        {!ficha && (
          <div
            className={`col-start-2 row-start-1 flex items-center justify-end gap-2 text-xs sm:gap-3 ${search ? "lg:col-start-3" : ""}`}
          >
            <Link
              href="/"
              prefetch={false}
              aria-label="Sitio principal"
              className={`inline-flex min-h-11 items-center rounded-lg px-2 font-semibold text-slate-600 hover:text-[#0B2239] md:hidden ${focus}`}
            >
              Web
            </Link>
            <NotificacionesBell onlyRoles={["JUGADOR"]} />
            {onAccess && (
              <button
                type="button"
                onClick={onAccess}
                disabled={status === "loading"}
                aria-label={user ? "Abrir opciones de sesión" : "Ingresar"}
                className={`inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full px-3.5 font-bold md:hidden ${focus} ${MICRO_CLICK} ${user ? "border border-slate-300 text-[#0B2239] hover:bg-slate-50" : "bg-[#0B2239] text-white hover:bg-[#124696]"}`}
              >
                {user ? <UserRound aria-hidden="true" className="size-4" /> : "Ingresar"}
              </button>
            )}
          </div>
        )}

        {ficha && (
          <div className="col-start-2 row-start-1 flex items-center justify-end gap-3.5 xl:gap-5">
            <nav aria-label="Navegación de jugador" className="flex items-center gap-5 text-sm font-semibold text-slate-600">
              <Link href="/explorar" prefetch={false} className={`rounded-md py-2 hover:text-[#0B2239] ${focus}`}>
                Explorar complejos
              </Link>
              <button
                type="button"
                onClick={onReservations}
                className={`border-l border-slate-200 py-2 pl-5 hover:text-[#0B2239] ${focus}`}
              >
                Mis reservas
              </button>
            </nav>
            <NotificacionesBell onlyRoles={["JUGADOR"]} />
            <button
              type="button"
              onClick={onAccess}
              disabled={status === "loading"}
              className={`inline-flex min-h-10 items-center gap-2 rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-[#0B2239] hover:border-[#124696] hover:bg-[#F8FAFC] disabled:opacity-60 ${focus} ${MICRO_CLICK}`}
            >
              <UserRound aria-hidden="true" className="size-4 text-[#124696]" /> {user ? "Mi sesión" : "Ingresar"}
            </button>
          </div>
        )}

        {search && (
          <div className="col-span-2 row-start-2 w-full min-w-0 max-w-[660px] justify-self-center lg:col-span-1 lg:col-start-2 lg:row-start-1">
            {search}
          </div>
        )}
      </div>
    </header>
  );
}
