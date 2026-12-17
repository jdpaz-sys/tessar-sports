"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef, useState } from "react";
import { formatSoles } from "@/webapp/lib/peruFormat";
import type { DashboardSerieCobros, SerieCobroPunto } from "@/webapp/types/dueno";

const PUNTOS_POR_VISTA = 12;
const formatEje = new Intl.NumberFormat("es-PE", { notation: "compact", maximumFractionDigits: 2 });

function Distribucion({ punto, unico }: { punto: SerieCobroPunto; unico?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-semibold text-[#124696]">{punto.etiqueta}</p>
      <p className="mt-0.5 break-words text-2xl leading-tight font-extrabold tracking-tight text-[#0B2239] tabular-nums">{formatSoles(punto.total)}</p>
      {unico && (
        <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
          <div className="bg-[#124696]" style={{ flex: punto.adelantos }} />
          <div className="bg-[#168365]" style={{ flex: punto.saldos }} />
        </div>
      )}
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-700">
        <span className="inline-flex items-center gap-1.5"><span className="size-2 shrink-0 rounded-sm bg-[#124696]" aria-hidden="true" /> Adelantos recibidos <strong>{formatSoles(punto.adelantos)}</strong></span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 shrink-0 rounded-sm bg-[#168365]" aria-hidden="true" /> Cobros en cancha <strong>{formatSoles(punto.saldos)}</strong></span>
      </div>
    </div>
  );
}

export function DashboardSerieCobrosChart({ serie }: { serie: DashboardSerieCobros }) {
  const { puntos } = serie;
  const [seleccion, setSeleccion] = useState<string>();
  const plot = useRef<HTMLDivElement>(null);
  const conCobros = puntos.filter((punto) => punto.total > 0);
  const unidad = serie.agrupacion === "MES" ? "mes" : "día";
  const inicioSeleccionado = conCobros.at(-1)?.clave;
  const selectedIndex = Math.max(0, puntos.findIndex((punto) => punto.clave === (seleccion ?? inicioSeleccionado)));
  const punto = puntos[selectedIndex];

  if (!conCobros.length) {
    return <p className="border-l-2 border-slate-200 pl-3 text-sm text-slate-600">Sin cobros registrados en este período.</p>;
  }
  if (conCobros.length === 1) {
    return (
      <div className="max-w-lg rounded-xl bg-slate-50 px-4 py-3.5">
        <p className="mb-1 text-sm font-semibold text-[#0B2239]">Un solo {unidad} con cobros</p>
        <Distribucion punto={conCobros[0]} unico />
      </div>
    );
  }

  const max = puntos.reduce((highest, value) => Math.max(highest, value.total), 0);
  const start = Math.floor(selectedIndex / PUNTOS_POR_VISTA) * PUNTOS_POR_VISTA;
  const visibles = puntos.slice(start, start + PUNTOS_POR_VISTA);
  const anterior = puntos[selectedIndex - 1];
  const siguiente = puntos[selectedIndex + 1];

  function mover(indice: number, conFoco = false) {
    const next = puntos[Math.max(0, Math.min(indice, puntos.length - 1))];
    setSeleccion(next.clave);
    if (conFoco) {
      requestAnimationFrame(() => plot.current?.querySelector<HTMLButtonElement>('[tabindex="0"]')?.focus());
    }
  }

  return (
    <div className="min-w-0 text-[#0B2239]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div aria-live="polite" aria-atomic="true"><Distribucion punto={punto} /></div>
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <button type="button" className="grid size-11 place-items-center rounded-lg border border-slate-200 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-[#124696] disabled:opacity-35"
            aria-label={`Cobros del ${unidad} anterior`} disabled={!anterior} onClick={() => mover(selectedIndex - 1)}><ChevronLeft className="size-4" aria-hidden="true" /></button>
          <select aria-label={`Inspeccionar cobros por ${unidad}`} value={punto.clave} onChange={(event) => setSeleccion(event.target.value)}
            className="min-h-11 max-w-full rounded-lg border border-slate-200 bg-white px-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[#124696]">
            {puntos.map((item) => <option key={item.clave} value={item.clave}>{item.etiqueta}</option>)}
          </select>
          <button type="button" className="grid size-11 place-items-center rounded-lg border border-slate-200 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-[#124696] disabled:opacity-35"
            aria-label={`Cobros del ${unidad} siguiente`} disabled={!siguiente} onClick={() => mover(selectedIndex + 1)}><ChevronRight className="size-4" aria-hidden="true" /></button>
        </div>
      </div>
      <div className="mt-5 flex min-w-0 gap-2.5 sm:gap-4">
        <div className="flex h-32 shrink-0 flex-col justify-between pr-0.5 text-right text-[10px] font-medium text-slate-600 tabular-nums sm:text-xs" aria-hidden="true">
          <span>S/ {formatEje.format(max)}</span>
          <span>{formatEje.format(max / 2)}</span>
          <span>0</span>
        </div>
        <div className="min-w-0 flex-1">
          <div ref={plot} aria-label={`Cobros por ${unidad} en soles`} role="group"
            className="relative grid h-32 items-stretch gap-px border-y border-slate-200 sm:gap-1" style={{ gridTemplateColumns: `repeat(${visibles.length}, minmax(0, 1fr))` }}>
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-slate-200" />
            {visibles.map((item, index) => {
              const position = start + index;
              const active = position === selectedIndex;
              return (
                <button key={item.clave} type="button" tabIndex={active ? 0 : -1} aria-pressed={active}
                  aria-label={`${item.etiqueta}, ${formatSoles(item.total)} recibidos. Adelantos recibidos: ${formatSoles(item.adelantos)}. Cobros en cancha: ${formatSoles(item.saldos)}.`}
                  title={`${item.etiqueta} · ${formatSoles(item.total)}`}
                  onClick={() => mover(position)}
                  onKeyDown={(event) => {
                    const indices: Record<string, number> = { ArrowLeft: position - 1, ArrowRight: position + 1, Home: 0, End: puntos.length - 1 };
                    if (event.key in indices) { event.preventDefault(); mover(indices[event.key], true); }
                  }}
                  className={`relative flex min-w-0 touch-manipulation items-end justify-center rounded-t-md px-px hover:bg-blue-50 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-[#124696] sm:px-1 ${active ? "bg-blue-50" : ""}`}>
                  <span aria-hidden="true" style={{ height: `${(item.total / max) * 100}%` }}
                    className="flex w-full max-w-10 flex-col-reverse overflow-hidden rounded-t-[3px]">
                    <span className="w-full bg-[#124696]" style={{ flex: item.adelantos }} />
                    <span className="w-full bg-[#168365]" style={{ flex: item.saldos }} />
                  </span>
                </button>
              );
            })}
          </div>
          <div className="mt-1.5 flex justify-between gap-2 text-[11px] text-slate-600">
            <span>{visibles[0].etiqueta}</span>
            {visibles.length > 1 && <span className="text-right">{visibles.at(-1)?.etiqueta}</span>}
          </div>
        </div>
      </div>
      {puntos.length > visibles.length && (
        <p className="mt-1.5 text-xs text-slate-600 tabular-nums">{start + 1}–{start + visibles.length} de {puntos.length} {unidad === "mes" ? "meses" : "días"}</p>
      )}
    </div>
  );
}
