"use client";

import { ArrowDown, ArrowRight, CalendarClock, ChevronLeft, ChevronRight, History, Lock, TriangleAlert } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { obtenerCalendarioAgenda } from "@/webapp/api/reservasOperacion";
import { formatTimeLima } from "@/webapp/lib/peruFormat";
import { isAbortError } from "@/webapp/types/api";
import type { DiaCalendarioAgenda, ResumenCalendarioAgenda } from "@/webapp/types/reservasOperacion";
import {
  diaSemanaAgenda, desplazarDiaAgenda, desplazarMesAgenda, etiquetaFechaAgenda,
  nombresMesesAgenda, semanasAgenda,
} from "./agendaFechas";
import { errorOperacion, secundario } from "./reservasUI";

const SEMANA = [
  ["Lu", "Lunes"], ["Ma", "Martes"], ["Mi", "Miércoles"], ["Ju", "Jueves"],
  ["Vi", "Viernes"], ["Sá", "Sábado"], ["Do", "Domingo"],
];
const VIGENCIA_RESUMEN_MS = 45_000;
const MAX_RESUMENES = 6;
const botonDia = "relative flex min-h-12 w-full touch-manipulation flex-col items-center justify-center gap-0.5 rounded-lg border px-0.5 text-sm font-bold tabular-nums focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#124696] motion-safe:transition-colors sm:min-h-14";

type ResumenGuardado = { data: ResumenCalendarioAgenda; revision: number; consultado: number };
type CargaResumen = { key: string; revision: number; intento: number; data?: ResumenCalendarioAgenda; error?: string };

function useResumenCalendario(mes: string, cancha: string, revision: number) {
  // DuenoShell remonta la agenda por sesión y sede, así la caché nunca se comparte entre ellas.
  const cache = useRef(new Map<string, ResumenGuardado>());
  const [carga, setCarga] = useState<CargaResumen>();
  const [intento, setIntento] = useState(0);
  const key = `${mes}:${cancha}`;

  useEffect(() => {
    const controller = new AbortController();
    const identidad = { key, revision, intento };
    const previa = cache.current.get(key);
    const vigente = previa?.revision === revision && Date.now() - previa.consultado < VIGENCIA_RESUMEN_MS;
    const consulta = vigente ? Promise.resolve(previa.data) : obtenerCalendarioAgenda(mes, cancha, controller.signal);

    consulta.then((data) => {
      if (controller.signal.aborted) return;
      cache.current.delete(key);
      cache.current.set(key, vigente ? previa : { data, revision, consultado: Date.now() });
      const primero = cache.current.keys().next().value;
      if (cache.current.size > MAX_RESUMENES && primero !== undefined) cache.current.delete(primero);
      setCarga({ ...identidad, data });
    }).catch((err: unknown) => {
      if (!controller.signal.aborted && !isAbortError(err)) {
        setCarga({ ...identidad, error: errorOperacion(err, "No se pudo cargar el calendario.") });
      }
    });
    return () => controller.abort();
  }, [key, mes, cancha, revision, intento]);

  const actual = carga?.key === key && carga.revision === revision && carga.intento === intento ? carga : undefined;
  return { actual, reintentar: () => setIntento((valor) => valor + 1) };
}

function etiquetaDia(fecha: string, dia: DiaCalendarioAgenda | undefined, disponible: boolean) {
  const partes = [etiquetaFechaAgenda(fecha)];
  if (dia?.activas) partes.push(dia.activas === 1 ? "1 turno activo" : `${dia.activas} turnos activos`);
  if (dia?.historial) partes.push(`${dia.historial} en historial`);
  if (dia?.atencion) partes.push(`${dia.atencion} por atender`);
  if (dia?.bloqueos) partes.push(`${dia.bloqueos} con bloqueo activo`);
  if (disponible && !dia) partes.push("Sin actividad");
  return partes.join(", ");
}

export function CalendarioAgenda({ mes, hoy, fecha, cancha, revision, elegirFecha, elegirMes }: {
  mes: string;
  hoy: string;
  fecha: string;
  cancha: string;
  revision: number;
  elegirFecha: (dia: string) => void;
  elegirMes: (mes: string) => void;
}) {
  const { actual, reintentar } = useResumenCalendario(mes, cancha, revision);
  const resumen = actual?.data;
  const dias = new Map(resumen?.dias.map((dia) => [dia.fecha, dia]));
  const semanas = semanasAgenda(mes);
  const [foco, setFoco] = useState("");
  const grilla = useRef<HTMLDivElement>(null);
  const focoPendiente = useRef<string>(null);
  const [anio, numeroMes] = mes.split("-");
  const manana = desplazarDiaAgenda(hoy, 1);
  const umbral = fecha.startsWith(mes) && fecha > hoy ? fecha : hoy;
  const siguiente = resumen?.dias.find((dia) => dia.fecha > umbral && dia.activas > 0)?.fecha ?? resumen?.siguiente_fecha;
  const proximo = resumen?.proximo_turno;
  const tabulable = foco.startsWith(mes) ? foco
    : fecha.startsWith(mes) ? fecha
      : hoy.startsWith(mes) ? hoy : `${mes}-01`;

  useLayoutEffect(() => {
    const dia = focoPendiente.current;
    if (!dia?.startsWith(mes)) return;
    focoPendiente.current = null;
    grilla.current?.querySelector<HTMLButtonElement>(`[data-dia="${dia}"]`)?.focus({ preventScroll: true });
  }, [mes]);

  function moverFoco(event: KeyboardEvent<HTMLButtonElement>, dia: string) {
    let destino: string;
    switch (event.key) {
      case "ArrowLeft": destino = desplazarDiaAgenda(dia, -1); break;
      case "ArrowRight": destino = desplazarDiaAgenda(dia, 1); break;
      case "ArrowUp": destino = desplazarDiaAgenda(dia, -7); break;
      case "ArrowDown": destino = desplazarDiaAgenda(dia, 7); break;
      case "Home": destino = desplazarDiaAgenda(dia, -diaSemanaAgenda(dia)); break;
      case "End": destino = desplazarDiaAgenda(dia, 6 - diaSemanaAgenda(dia)); break;
      case "PageUp": destino = desplazarMesAgenda(dia, event.shiftKey ? -12 : -1); break;
      case "PageDown": destino = desplazarMesAgenda(dia, event.shiftKey ? 12 : 1); break;
      default: return;
    }
    event.preventDefault();
    if (destino.startsWith(mes)) {
      grilla.current?.querySelector<HTMLButtonElement>(`[data-dia="${destino}"]`)?.focus();
    } else {
      focoPendiente.current = destino;
      elegirMes(destino.slice(0, 7));
    }
  }

  return (
    <section aria-labelledby="agenda-calendario" className="min-w-0 self-start overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="space-y-3 p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <h2 id="agenda-calendario" className="text-lg font-extrabold tracking-tight">Calendario</h2>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => elegirFecha(hoy)} aria-pressed={fecha === hoy}
              className="min-h-11 rounded-lg px-3 text-sm font-bold text-[#124696] hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-[#124696] aria-pressed:bg-blue-50">Hoy</button>
            <button type="button" onClick={() => elegirFecha(manana)} aria-pressed={fecha === manana}
              className="min-h-11 rounded-lg px-3 text-sm font-bold text-[#124696] hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-[#124696] aria-pressed:bg-blue-50">Mañana</button>
          </div>
        </div>

        <div className="min-h-16 overflow-hidden rounded-xl border border-slate-200 bg-[#F7FAFC]">
          {proximo ? (
            <button type="button" onClick={() => elegirFecha(proximo.fecha)}
              className="flex min-h-16 w-full items-center gap-3 px-2.5 py-2 text-left hover:bg-blue-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#124696] sm:px-4">
              <CalendarClock aria-hidden="true" className="size-9 shrink-0 rounded-lg bg-white p-2 text-[#124696]" />
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-semibold text-slate-700">Próxima reserva confirmada</span>
                <span className="block break-words text-sm font-extrabold capitalize">
                  {etiquetaFechaAgenda(proximo.fecha, true)} · {formatTimeLima(proximo.inicio)} · {proximo.cancha}
                </span>
              </span>
              <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-[#124696]" />
            </button>
          ) : resumen && <p className="px-4 py-3 text-sm text-slate-700">Sin próximas reservas confirmadas.</p>}
        </div>

        <div className="flex items-center justify-between gap-1.5 rounded-xl border border-slate-200 bg-[#F7FAFC] p-1">
          <button type="button" aria-label="Mes anterior" disabled={mes === "0001-01"}
            onClick={() => elegirMes(desplazarMesAgenda(`${mes}-01`, -1).slice(0, 7))} className={`${secundario} w-11 shrink-0 px-0`}>
            <ChevronLeft className="size-5" aria-hidden="true" />
          </button>
          <div className="flex min-w-0 items-center justify-center gap-1">
            <select aria-label="Mes del calendario" value={numeroMes}
              className="min-h-11 w-auto min-w-0 rounded-lg bg-transparent pl-1 text-sm font-extrabold capitalize focus-visible:outline-2 focus-visible:outline-[#124696] sm:pl-2 sm:text-base"
              onChange={(event) => elegirMes(`${anio}-${event.target.value}`)}>
              {nombresMesesAgenda.map((nombre, index) => (
                <option key={nombre} value={String(index + 1).padStart(2, "0")}>{nombre}</option>
              ))}
            </select>
            <input key={anio} aria-label="Año del calendario" type="number" min={1} max={9999} defaultValue={Number(anio)}
              className="min-h-11 w-[4.25rem] shrink-0 rounded-lg bg-white px-2 text-base font-bold tabular-nums [appearance:textfield] focus-visible:outline-2 focus-visible:outline-[#124696] [&::-webkit-inner-spin-button]:appearance-none"
              onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
              onBlur={(event) => {
                const valor = event.currentTarget.valueAsNumber;
                if (Number.isInteger(valor) && valor >= 1 && valor <= 9999) {
                  elegirMes(`${String(valor).padStart(4, "0")}-${numeroMes}`);
                } else {
                  event.currentTarget.value = String(Number(anio));
                }
              }} />
          </div>
          <button type="button" aria-label="Mes siguiente" disabled={mes === "9999-12"}
            onClick={() => elegirMes(desplazarMesAgenda(`${mes}-01`, 1).slice(0, 7))} className={`${secundario} w-11 shrink-0 px-0`}>
            <ChevronRight className="size-5" aria-hidden="true" />
          </button>
        </div>

        <div ref={grilla} role="grid" aria-label={`Calendario de ${nombresMesesAgenda[Number(numeroMes) - 1]} de ${Number(anio)}`}
          className="space-y-1">
          <div role="row" className="grid grid-cols-7 gap-1">
            {SEMANA.map(([abreviatura, nombre]) => (
              <span key={nombre} role="columnheader" aria-label={nombre} className="py-1 text-center text-xs font-bold text-slate-600">{abreviatura}</span>
            ))}
          </div>
          {semanas.map((semana, index) => (
            <div key={index} role="row" className="grid grid-cols-7 gap-1">
              {semana.map((dia, columna) => {
                if (!dia) return <div key={columna} role="gridcell" />;
                const info = dias.get(dia);
                const seleccionado = dia === fecha;
                const actual = dia === hoy;
                const superficie = seleccionado ? "border-[#124696] bg-[#124696] text-white hover:bg-[#0B2239]"
                  : actual ? "border-[#124696] bg-white text-[#124696] hover:bg-blue-50"
                    : info?.atencion ? "border-amber-200 bg-amber-50 hover:bg-amber-100"
                      : info?.activas ? "border-blue-100 bg-blue-50 hover:bg-blue-100"
                        : "border-transparent bg-slate-50 hover:border-slate-300 hover:bg-slate-100";

                return (
                  <div key={dia} role="gridcell" aria-selected={seleccionado} className="min-w-0">
                    <button type="button" data-dia={dia} tabIndex={dia === tabulable ? 0 : -1} aria-current={actual ? "date" : undefined}
                      aria-label={etiquetaDia(dia, info, Boolean(resumen))} className={`${botonDia} ${superficie}`}
                      onFocus={() => setFoco(dia)} onKeyDown={(event) => moverFoco(event, dia)} onClick={() => elegirFecha(dia)}>
                      <span className={actual ? "underline decoration-2 underline-offset-2" : undefined}>{Number(dia.slice(-2))}</span>
                      <span aria-hidden="true" className={`flex h-4 max-w-full items-center justify-center gap-0.5 text-[11px] leading-none ${seleccionado ? "text-white" : "text-[#124696]"}`}>
                        {info?.activas ? <span>{info.activas}</span>
                          : info?.historial ? <History className="size-3 shrink-0" />
                            : info?.bloqueos ? <Lock className="size-3 shrink-0" /> : null}
                        {Boolean(info?.atencion) && <TriangleAlert className={`size-3 shrink-0 ${seleccionado ? "text-white" : "text-amber-900"}`} />}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        <ul aria-label="Indicadores del calendario" className="flex flex-wrap gap-x-3 gap-y-1.5 text-xs font-semibold text-slate-700">
          <li className="flex items-center gap-1"><span aria-hidden="true" className="grid size-4 place-items-center rounded bg-blue-50 text-[#124696]">2</span> Turnos activos</li>
          <li className="flex items-center gap-1"><TriangleAlert aria-hidden="true" className="size-3.5 text-amber-900" /> Por atender</li>
          <li className="flex items-center gap-1"><History aria-hidden="true" className="size-3.5" /> Historial</li>
          <li className="flex items-center gap-1"><Lock aria-hidden="true" className="size-3.5" /> Bloqueo</li>
        </ul>
        {!actual && <p role="status" className="text-sm font-medium text-slate-700">Cargando actividad del mes…</p>}
        {actual?.error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3">
            <p role="alert" className="mb-2 text-sm font-semibold text-red-800">{actual.error}</p>
            <button type="button" className={secundario} onClick={reintentar}>Reintentar calendario</button>
          </div>
        )}
        {resumen && (
          <div className="flex flex-wrap items-center justify-between gap-x-2">
            {siguiente ? (
              <button type="button" onClick={() => elegirFecha(siguiente)} aria-label={`Siguiente día con reservas, ${etiquetaFechaAgenda(siguiente)}`}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-bold text-[#124696] hover:underline focus-visible:outline-2 focus-visible:outline-[#124696]">
                Siguiente día con reservas <ArrowRight aria-hidden="true" className="size-4" />
              </button>
            ) : <p className="py-2 text-sm text-slate-700">Sin reservas activas en fechas posteriores.</p>}
            <a href="#agenda-turnos" className="inline-flex min-h-11 items-center gap-1 rounded-lg text-sm font-bold text-[#124696] hover:underline focus-visible:outline-2 focus-visible:outline-[#124696] md:hidden">
              Ver turnos <ArrowDown aria-hidden="true" className="size-4" />
            </a>
          </div>
        )}
      </div>


    </section>
  );
}
