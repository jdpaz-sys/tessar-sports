"use client";

import { CalendarDays, UserRound } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { SITE_CONFIG } from "@/shared/site-config";
import { getHomeRouteForRole, useAuth } from "@/webapp/features/auth/AuthContext";

export interface PublicHeaderProps {
  search?: ReactNode;
}

const link = "inline-flex min-h-11 items-center whitespace-nowrap rounded-lg px-1.5 font-semibold text-[#0B2239] hover:text-[#124696] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696] md:px-2";

export function PublicHeader({ search }: PublicHeaderProps) {
  const { user } = useAuth();
  const staff = user && user.rol !== "JUGADOR";
  const accountHref = staff ? getHomeRouteForRole(user.rol) : user ? "/cuenta" : "/login";
  const accountLabel = staff ? "Mi panel" : user ? "Cuenta" : "Ingresar";

  return (
    <header className="w-full border-b border-slate-200/70 bg-white/90 backdrop-blur-md md:sticky md:top-0 md:z-30">
      <div className={`mx-auto grid min-h-16 w-full max-w-[1720px] grid-cols-[auto_minmax(0,1fr)] items-center gap-x-1.5 gap-y-1 px-4 py-2 sm:px-8 md:gap-x-4 lg:px-12 xl:px-16 ${search ? "lg:min-h-24 lg:grid-cols-[auto_minmax(0,1fr)_auto]" : "md:min-h-20"}`}>
        <Link
          href="/explorar"
          prefetch={false}
          aria-label={`${SITE_CONFIG.name} · Explorar`}
          className="col-start-1 row-start-1 flex min-h-11 w-fit items-center gap-2 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696] md:gap-3"
        >
          <Image
            src={SITE_CONFIG.media.logo}
            alt=""
            width={512}
            height={336}
            unoptimized
            className="h-auto w-10 shrink-0 object-contain md:w-14"
          />
          <span aria-hidden="true" className="hidden border-l border-slate-200 pl-2 text-sm leading-none font-extrabold tracking-tight min-[410px]:block md:pl-3 md:text-lg">
            Digibyte<br />Sports <span className="text-[#16A34A]">Perú</span>
          </span>
        </Link>
        <nav aria-label="Navegación pública" className={`col-start-2 row-start-1 flex flex-wrap items-center justify-end gap-x-1 text-xs min-[410px]:gap-x-2 md:gap-x-3 md:text-sm ${search ? "lg:col-start-3" : ""}`}>
          <Link href="/" prefetch={false} aria-label="Sitio principal" className={link}>
            <span className="md:hidden">Sitio</span>
            <span className="hidden md:inline">Sitio principal</span>
          </Link>
          <Link href="/mis-reservas" prefetch={false} className={link + " gap-1.5"}>
            <CalendarDays aria-hidden="true" className="hidden size-4 xl:block" /> Mis reservas
          </Link>
          <Link href={accountHref} prefetch={false}
            className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3 font-bold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696] md:px-4 ${staff || user ? "border border-slate-300 text-[#0B2239] hover:bg-slate-50" : "bg-[#0B2239] text-white hover:bg-[#124696]"}`}>
            <UserRound aria-hidden="true" className="hidden size-4 xl:block" /> {accountLabel}
          </Link>
        </nav>
        {search && (
          <div className="col-span-2 row-start-2 w-full max-w-[660px] justify-self-center lg:col-span-1 lg:col-start-2 lg:row-start-1">
            {search}
          </div>
        )}
      </div>
    </header>
  );
}
