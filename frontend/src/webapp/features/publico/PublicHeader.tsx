"use client";

import { UserRound } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { SITE_CONFIG } from "@/shared/site-config";
import { useAuth } from "@/webapp/features/auth/AuthContext";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696]";

export function PublicHeader({ search, onAccess, ficha, onReservations }: {
  search?: ReactNode;
  onAccess?: () => void;
  ficha?: boolean;
  onReservations?: () => void;
}) {
  const { user, status } = useAuth();

  return (
    <header className={`w-full border-b border-slate-200/70 bg-white/95 backdrop-blur-md md:sticky md:top-0 md:z-30 ${ficha ? "hidden lg:block" : ""}`}>
      <div className={`mx-auto grid min-h-16 w-full max-w-[1720px] grid-cols-[auto_minmax(0,1fr)] items-center gap-x-1.5 gap-y-1 px-4 py-2 sm:px-8 md:gap-x-4 lg:px-12 xl:px-16 ${ficha ? "lg:min-h-16 lg:grid-cols-[1fr_auto_1fr] lg:px-10 xl:px-10" : search ? "lg:min-h-24" : "md:min-h-20"}`}>
        <Link
          href="/explorar"
          prefetch={false}
          aria-label={`${SITE_CONFIG.name} · Explorar`}
          className={`col-start-1 row-start-1 flex min-h-11 w-fit items-center gap-2 rounded-md md:gap-3 ${focus}`}
        >
          <Image
            src={SITE_CONFIG.media.logo}
            alt=""
            width={512}
            height={336}
            unoptimized
            className="h-auto w-10 shrink-0 object-contain md:w-14"
          />
          <span aria-hidden="true" className="border-l border-slate-200 pl-2 text-sm leading-none font-extrabold tracking-tight md:pl-3 md:text-lg">
            Digibyte<br />Sports <span className="text-[#16A34A]">Perú</span>
          </span>
        </Link>
        <div className="col-start-2 row-start-1 flex items-center justify-end gap-2 text-xs md:hidden">
          <Link href="/" prefetch={false} aria-label="Sitio principal"
            className={`inline-flex min-h-11 items-center rounded-lg px-2 font-semibold text-[#0B2239] ${focus}`}>
            Web
          </Link>
          {onAccess && (
            <button type="button" onClick={onAccess} disabled={status === "loading"}
              aria-label={user ? "Abrir opciones de sesión" : "Ingresar"}
              className={`inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full px-3 font-bold ${focus} ${user ? "border border-slate-300 text-[#0B2239] hover:bg-slate-50" : "bg-[#0B2239] text-white hover:bg-[#124696]"}`}>
              {user ? <UserRound aria-hidden="true" className="size-4" /> : "Ingresar"}
            </button>
          )}
        </div>
        {ficha && (
          <>
            <nav aria-label="Enlaces del encabezado" className="col-start-2 row-start-1 flex items-center gap-5 text-sm font-semibold">
              <Link href="/" className={`rounded-md py-2 ${focus}`}>Sitio principal</Link>
              <button type="button" onClick={onReservations} className={`border-l border-slate-300 py-2 pl-5 ${focus}`}>Mis reservas</button>
            </nav>
            <button type="button" onClick={onAccess} disabled={status === "loading"}
              className={`col-start-3 row-start-1 inline-flex min-h-11 items-center gap-2 justify-self-end rounded-full bg-[#0B2239] px-5 text-sm font-semibold text-white hover:bg-[#124696] ${focus}`}>
              <UserRound aria-hidden="true" className="size-4" /> {user ? "Mi sesión" : "Ingresar"}
            </button>
          </>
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
