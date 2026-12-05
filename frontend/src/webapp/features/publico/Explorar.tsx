"use client";

import { CalendarDays, House, Search, SlidersHorizontal, UserRound } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import {
  BottomNav,
  type NavItemConfig,
} from "@/webapp/components/BottomNav";
import { useAuth } from "@/webapp/features/auth/AuthContext";
import type { FiltrosComplejosPublicos } from "@/webapp/types/publico";
import { CatalogoComplejos, CatalogoSkeleton } from "./CatalogoComplejos";
import { FondoExplorar } from "./FondoExplorar";
import { PublicHeader } from "./PublicHeader";
import { contarFiltros, Deportes, FiltrosExplorar, leerFiltros, OpcionesDeporte, ORDEN_INICIAL, OrdenExplorar } from "./FiltrosExplorar";

const container = "mx-auto w-full max-w-[1720px] px-5 sm:px-8 lg:px-12 xl:px-16";
const canvas =
  "relative isolate min-h-dvh bg-[#F8FAFC] text-[#0B2239]";
const searchClass =
  "flex min-h-[48px] min-w-0 items-center gap-2.5 rounded-full border border-slate-200/80 bg-white/90 px-3 shadow-[0_10px_30px_-12px_rgba(11,34,57,0.22)] focus-within:border-[#124696] md:min-h-[54px] md:gap-3 md:p-1 md:pl-4";

export function ExplorarSkeleton() {
  return (
    <div className={canvas}>
      <FondoExplorar />
      <PublicHeader />
      <main className={`${container} pt-5 md:pt-8 xl:pt-10`}>
        <div aria-hidden="true" className="mb-6 h-11 max-w-2xl rounded-full bg-slate-200/80" />
        <CatalogoSkeleton />
      </main>
    </div>
  );
}

function urlFiltros(filtros: FiltrosComplejosPublicos) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filtros)) {
    if (value !== undefined && value !== "" && !(key === "orden" && value === ORDEN_INICIAL)) {
      params.set(key, String(value));
    }
  }
  return params.toString();
}

export function Explorar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const filtros = leerFiltros(searchParams);
  const texto = filtros.q ?? "";
  const { user } = useAuth();
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<number>(undefined);
  const cantidadFiltros = contarFiltros(filtros);
  const hayFiltros = cantidadFiltros > 0 || Boolean(filtros.q);
  const cuenta = user ? "/cuenta" : "/login";
  const items: NavItemConfig[] = [
    { label: "Explorar", href: "/explorar", icon: House },
    { label: "Mis reservas", href: "/mis-reservas", icon: CalendarDays },
    { label: "Cuenta", href: cuenta, icon: UserRound },
  ];

  useEffect(() => {
    if (input.current) input.current.value = texto;
  }, [texto]);

  useEffect(() => {
    function restaurar() {
      window.clearTimeout(timer.current);
      if (input.current) input.current.value = new URLSearchParams(window.location.search).get("q")?.trim() ?? "";
    }

    window.addEventListener("popstate", restaurar);
    return () => {
      window.removeEventListener("popstate", restaurar);
      window.clearTimeout(timer.current);
    };
  }, []);

  function actualizar(cambios: FiltrosComplejosPublicos, limpiar = false) {
    const actuales = leerFiltros(new URLSearchParams(window.location.search));
    const query = limpiar ? "" : urlFiltros({ ...actuales, ...cambios });
    if (query !== window.location.search.slice(1)) {
      window.history.pushState(null, "", query ? `?${query}` : window.location.pathname);
    }
  }

  function buscar(value: string) {
    window.clearTimeout(timer.current);
    const q = value.trim();
    actualizar({ q });
    if (input.current) input.current.value = q;
  }

  function limpiar() {
    window.clearTimeout(timer.current);
    if (input.current) input.current.value = "";
    actualizar({}, true);
  }

  function abrirFiltros(event: MouseEvent<HTMLButtonElement>) {
    event.currentTarget.focus({ preventScroll: true });
    setFiltrosAbiertos(true);
  }

  const botonFiltros = (
    <>
      <SlidersHorizontal aria-hidden="true" className="size-4" />
      Filtros
      {cantidadFiltros > 0 && (
        <span aria-label={`${cantidadFiltros} filtros activos`} className="rounded-full bg-[#0B2239] px-1.5 py-0.5 text-[10px] leading-none text-white">
          {cantidadFiltros}
        </span>
      )}
    </>
  );

  return (
    <div className={`${canvas} pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-8`}>
      <FondoExplorar />
      <PublicHeader search={
        <form
          role="search"
          className={`${searchClass} w-full`}
          onSubmit={(event) => {
            event.preventDefault();
            buscar(input.current?.value ?? "");
          }}
        >
          <button aria-label="Buscar complejos" type="submit" className="grid min-h-11 min-w-8 shrink-0 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-[#124696] md:hidden">
            <Search aria-hidden="true" className="size-5" />
          </button>
          <input
            ref={input}
            type="search"
            aria-label="Buscar distrito o complejo"
            placeholder="Buscar distrito o complejo…"
            defaultValue={texto}
            maxLength={100}
            onChange={(event) => {
              window.clearTimeout(timer.current);
              const value = event.target.value;
              timer.current = window.setTimeout(() => buscar(value), 350);
            }}
            className="min-h-11 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-slate-600 md:min-h-9"
          />
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={abrirFiltros}
            className="flex min-h-11 shrink-0 items-center gap-1.5 border-l border-slate-200/80 pl-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[#124696] md:hidden"
          >
            {botonFiltros}
          </button>
          <select
            aria-label="Deporte"
            value={filtros.modalidad ?? ""}
            onChange={(event) => actualizar({
              modalidad: leerFiltros(new URLSearchParams({ modalidad: event.target.value })).modalidad,
            })}
            className="hidden h-9 w-[9.75rem] shrink-0 rounded-none border-l border-slate-200/80 bg-white px-3 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-[#124696] xl:block"
          >
            <OpcionesDeporte />
          </select>
          <button
            type="submit"
            className="hidden min-h-11 shrink-0 items-center gap-2 rounded-full bg-[#16A34A] px-5 text-sm font-bold text-[#0B2239] hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B2239] md:inline-flex"
          >
            <Search aria-hidden="true" className="size-4" /> Buscar
          </button>
        </form>
      } />

      <div className="w-full md:border-b md:border-slate-200/70">
        <div className={`${container} flex min-w-0 items-center gap-4 pt-2 max-md:px-0 md:justify-between md:py-3`}>
          <Deportes value={filtros.modalidad} onChange={(modalidad) => actualizar({ modalidad })} />
          <div className="hidden shrink-0 items-center gap-2 md:flex">
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={abrirFiltros}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-slate-200/80 bg-white px-4 text-xs font-semibold hover:bg-[#F8FAFC] focus-visible:outline-2 focus-visible:outline-[#124696]"
            >
              {botonFiltros}
            </button>
            <OrdenExplorar filtros={filtros} onChange={(orden) => actualizar({ orden })} />
          </div>
        </div>
      </div>

      <main className={`${container} pt-2 pb-8 md:pt-8 xl:pt-10`}>
        <CatalogoComplejos key={urlFiltros(filtros)} filtros={filtros} hayFiltros={hayFiltros} onReset={limpiar} />
      </main>

      <BottomNav items={items} pathname={pathname} publicExplore />
      {filtrosAbiertos && (
        <FiltrosExplorar
          filtros={filtros}
          onClose={() => setFiltrosAbiertos(false)}
          onApply={(siguientes) => {
            const q = input.current?.value.trim() ?? siguientes.q;
            window.clearTimeout(timer.current);
            actualizar({ ...siguientes, q });
            setFiltrosAbiertos(false);
          }}
        />
      )}
    </div>
  );
}
