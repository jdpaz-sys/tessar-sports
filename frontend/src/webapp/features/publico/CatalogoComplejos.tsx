"use client";

import { ArrowDown, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { listarComplejosPublicos } from "@/webapp/api/publico";
import type {
  FiltrosComplejosPublicos,
  ListaComplejosPublicos,
} from "@/webapp/types/publico";
import { CanchaSvg } from "./CanchaSvg";
import { ComplejoCard, ComplejoSkeleton } from "./ComplejoCard";
import { etiquetaOrden } from "./FiltrosExplorar";

const POR_PAGINA = 8;
const primeraFila = "grid items-start gap-5 md:gap-6 lg:grid-cols-12";
const columnaEditorial = "hidden lg:col-span-4 lg:block xl:col-span-3";
const restGrid = "grid grid-cols-1 gap-5 md:grid-cols-2 md:gap-6 lg:grid-cols-3";
const accentDot = "size-2 shrink-0 rounded-full bg-[#16A34A]";
const actionClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-slate-200/80 bg-white px-5 text-sm font-bold text-[#0B2239] hover:bg-[#F8FAFC] focus-visible:outline-2 focus-visible:outline-[#124696] disabled:opacity-60";

function EntradaEditorial({ children }: { children?: React.ReactNode }) {
  return (
    <div className={`${columnaEditorial} pt-7 pr-2 xl:pr-4`}>
      <p className="flex items-center gap-2.5 text-sm font-semibold text-slate-700">
        <span aria-hidden="true" className={accentDot} /> Reserva deportiva
      </p>
      <h1 className="mt-3 text-[clamp(2.5rem,3.35vw,3.5rem)] font-bold tracking-[-0.048em]! leading-[1.05]! text-[#0B2239]">
        Encuentra tu cancha ideal en minutos<span className="text-[#16A34A]">.</span>
      </h1>
      <p className="mt-4 max-w-[30ch] text-base leading-relaxed font-medium text-slate-700">
        Fútbol, vóley, pádel, básquet y más. Revisa horarios reales y reserva directo con el complejo.
      </p>
      {children}
    </div>
  );
}

function Arquitectura() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 hidden overflow-hidden lg:block">
      <CanchaSvg className="absolute top-[235px] -left-24 w-[420px] opacity-[0.06] xl:top-[265px]" />
    </div>
  );
}

export function CatalogoSkeleton() {
  return (
    <div aria-busy="true" aria-label="Cargando complejos" role="status">
      <Arquitectura />
      <div aria-hidden="true" className="mb-3 h-10 w-56 rounded-full bg-slate-200/80 lg:hidden" />
      <div className={primeraFila}>
        <EntradaEditorial><div aria-hidden="true" className="mt-6 h-[58px] max-w-64 rounded-2xl bg-slate-200/80" /></EntradaEditorial>
        <div className="grid gap-5 md:grid-cols-2 md:gap-6 lg:col-span-8 xl:col-span-9">
          <ComplejoSkeleton destacado />
          <ComplejoSkeleton destacado />
        </div>
      </div>
      <div className={`${restGrid} mt-5 md:mt-6`}>
        {Array.from({ length: 3 }, (_, index) => <ComplejoSkeleton key={index} destacado={false} />)}
      </div>
    </div>
  );
}

interface EstadoCatalogo {
  paginas: ListaComplejosPublicos[];
  error: boolean;
  cargando: boolean;
}

export function CatalogoComplejos({
  filtros,
  hayFiltros,
  onReset,
}: {
  filtros: FiltrosComplejosPublicos;
  hayFiltros: boolean;
  onReset: () => void;
}) {
  const [consulta, setConsulta] = useState({ filtros, offset: 0 });
  const [estado, setEstado] = useState<EstadoCatalogo>({ paginas: [], error: false, cargando: true });

  useEffect(() => {
    const controller = new AbortController();

    void listarComplejosPublicos({
      ...consulta.filtros,
      limit: POR_PAGINA,
      offset: consulta.offset,
    }, controller.signal).then(
      (pagina) => {
        if (controller.signal.aborted) return;
        setEstado((actual) => ({
          paginas: [...actual.paginas, pagina],
          error: false,
          cargando: false,
        }));
      },
      () => {
        if (controller.signal.aborted) return;
        setEstado((actual) => ({ ...actual, error: true, cargando: false }));
      }
    );
    return () => controller.abort();
  }, [consulta]);

  function cargar(offset: number) {
    setEstado((actual) => ({ ...actual, error: false, cargando: true }));
    setConsulta({ filtros, offset });
  }

  const ultimaPagina = estado.paginas.at(-1);
  if (!ultimaPagina && estado.cargando) return <CatalogoSkeleton />;

  const complejos = Array.from(new Map(
    estado.paginas.flatMap(({ items }) => items).map((complejo) => [complejo.id, complejo])
  ).values());
  const total = ultimaPagina?.total;
  const siguienteOffset = ultimaPagina ? ultimaPagina.offset + ultimaPagina.items.length : 0;
  const hayMas = ultimaPagina && ultimaPagina.items.length > 0 && siguienteOffset < ultimaPagina.total;
  const resumen = total === undefined ? "" : `${total.toLocaleString("es-PE")} ${total === 1 ? "complejo" : "complejos"}`;
  const orden = etiquetaOrden(filtros);
  const limpiar = hayFiltros && (
    <button
      type="button"
      className="min-h-11 rounded-lg px-2 text-sm font-semibold text-[#124696] hover:underline focus-visible:outline-2 focus-visible:outline-[#124696] lg:-ml-2"
      onClick={onReset}
    >
      Limpiar
    </button>
  );

  return (
    <>
      <Arquitectura />
      <h1 className="sr-only lg:hidden">Explorar complejos deportivos</h1>
      {total !== undefined && (
        <div className="mb-2 flex min-h-11 items-center justify-between gap-1 lg:hidden">
          <p role="status" className="flex min-w-0 items-center gap-2 text-[13px] font-medium text-slate-700">
            <span aria-hidden="true" className={accentDot} />
            <span>{resumen} · {orden}</span>
          </p>
          {limpiar}
        </div>
      )}

      <div className={primeraFila}>
        <EntradaEditorial>
          {total !== undefined && (
            <div className="mt-5 w-fit rounded-2xl border border-slate-200/80 bg-white/90 px-4 py-2.5 shadow-sm" role="status">
              <p className="text-sm font-bold tabular-nums">{resumen}</p>
              <p className="mt-0.5 text-xs text-slate-700">
                {filtros.orden === "mejor_calificados" ? "Ordenados por reseñas verificadas" : orden}
              </p>
            </div>
          )}
          {limpiar}
        </EntradaEditorial>

        {complejos.length > 0 ? (
          <div className={`grid gap-5 md:gap-6 lg:col-span-8 xl:col-span-9 ${complejos.length > 1 ? "md:grid-cols-2" : "md:max-w-[590px]"}`}>
            {complejos.slice(0, 2).map((complejo, index) => (
              <ComplejoCard key={complejo.id} complejo={complejo} destacado primero={index === 0} />
            ))}
          </div>
        ) : (
          <div className="grid min-h-[270px] place-items-center rounded-[24px] border border-slate-200/80 bg-white p-6 text-center lg:col-span-8 xl:col-span-9">
            <div>
              <Search aria-hidden="true" className="mx-auto mb-4 size-7 text-[#124696]" />
              <h2 role={estado.error ? "alert" : undefined} className={`text-xl font-bold ${estado.error ? "text-red-600" : ""}`}>
                {estado.error ? "No pudimos cargar los complejos" : "No encontramos complejos"}
              </h2>
              <p className="mt-2 mb-4 text-sm text-slate-700">
                {estado.error ? "Vuelve a intentar la búsqueda." : hayFiltros ? "Prueba con otro deporte o ubicación." : "Aún no hay complejos disponibles en el catálogo."}
              </p>
              {estado.error ? (
                <button type="button" className={actionClass} onClick={() => cargar(0)}>Reintentar</button>
              ) : (
                <button type="button" className={actionClass} onClick={hayFiltros ? onReset : () => cargar(0)}>Ver todos los complejos</button>
              )}
            </div>
          </div>
        )}
      </div>

      {complejos.length > 2 && (
        <div className={`${restGrid} mt-5 md:mt-6`}>
          {complejos.slice(2).map((complejo) => <ComplejoCard key={complejo.id} complejo={complejo} destacado={false} />)}
        </div>
      )}

      {hayMas && (
        <div className="mt-6 flex flex-col items-center gap-2">
          {estado.error && <p role="alert" className="text-sm text-red-600">No pudimos cargar más complejos.</p>}
          <button type="button" className={actionClass} disabled={estado.cargando} onClick={() => cargar(siguienteOffset)}>
            {estado.cargando ? "Cargando complejos…" : estado.error ? "Reintentar" : "Cargar más complejos"}
            <ArrowDown aria-hidden="true" className="size-4" />
          </button>
        </div>
      )}
    </>
  );
}
