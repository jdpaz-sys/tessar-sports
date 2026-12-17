"use client";

import { ArrowUpRight, CalendarDays, ChevronDown, ChevronRight, CircleCheck, Clock3, Plus, ReceiptText, Wallet } from "lucide-react";
import Link from "next/link";
import { useState, type RefObject } from "react";
import { formatDateLima, formatSoles, formatTimeLima } from "@/webapp/lib/peruFormat";
import type { CategoriaPorCobrar, DuenoDashboardResponse, ProximaReservaDashboardItem } from "@/webapp/types/dueno";

const accion = "inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-md text-left text-sm font-bold text-[#124696] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696]";
const categorias: Record<CategoriaPorCobrar, string> = {
  CON_LLEGADA: "Llegada registrada",
  TURNO_ANTERIOR: "Turno anterior",
  TURNO_HOY: "Turno de hoy",
  FUTURA: "Reserva futura",
};

function agendaFecha(fecha?: string) {
  return fecha ? `/dueno/agenda?fecha=${encodeURIComponent(fecha)}#agenda-turnos` : "/dueno/agenda";
}

function fechaCorta(fecha: string) {
  return formatDateLima(`${fecha}T00:00:00-05:00`).split(" ").slice(0, 2).join(" ");
}

function horaTurno(item: { inicio: string; fin: string }) {
  return `${formatTimeLima(item.inicio)} – ${formatTimeLima(item.fin)}`;
}

function TurnoProximo({ item, onOpenReservaDetalle }: {
  item: ProximaReservaDashboardItem;
  onOpenReservaDetalle: (id: string) => void;
}) {
  const porValidar = item.estado === "POR_VALIDAR";
  const alerta = item.alerta_demora || item.alerta_faltas;

  return (
    <li>
      <button type="button" onClick={() => onOpenReservaDetalle(item.id)}
        className="group grid min-h-[4.25rem] w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-md py-2.5 text-left hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#124696] sm:gap-4">
        <span className="w-12 border-r border-slate-200 pr-2 text-xs font-semibold text-slate-700 sm:w-16 sm:pr-3">
          <span className="block text-sm font-bold text-[#0B2239] tabular-nums">{formatTimeLima(item.inicio)}</span>
          <span className="mt-0.5 block">{item.es_hoy ? "Hoy" : fechaCorta(item.fecha)}</span>
        </span>
        <span className="min-w-0">
          <span className="block break-words text-sm font-bold text-[#0B2239]">{item.cancha_nombre} <span className="font-normal text-slate-600">· {item.cancha_modalidad}</span></span>
          <span className="mt-0.5 block break-words text-xs text-slate-600">{item.cliente_nombre} · Hasta {formatTimeLima(item.fin)}</span>
          <span className={`mt-0.5 block text-xs font-semibold ${porValidar ? "text-amber-800" : "text-[#126448]"}`}>
            {porValidar ? "Por validar" : item.en_curso ? "En horario" : "Confirmada"}
            {alerta && ` · ${[item.alerta_demora && "Validación demorada", item.alerta_faltas && `${item.faltas_complejo} inasistencias`].filter(Boolean).join(" · ")}`}
          </span>
        </span>
        <ChevronRight className="mr-1 size-4 shrink-0 text-slate-500 group-hover:text-[#124696]" aria-hidden="true" />
      </button>
    </li>
  );
}

export function DashboardOperacionSection({ data, pendientesRef, onOpenReservaDetalle }: {
  data: DuenoDashboardResponse;
  pendientesRef: RefObject<HTMLDetailsElement | null>;
  onOpenReservaDetalle: (id: string) => void;
}) {
  const { atencion, actividad, proximas_reservas: proximas } = data.operacion;
  const pendientes = data.por_cobrar;
  const conLlegada = pendientes.items.find((item) => item.categoria === "CON_LLEGADA");
  const [verTodas, setVerTodas] = useState(false);
  const validar = atencion.por_validar_count;
  const cobrar = atencion.cobros_tras_llegada_count;
  const cerrar = atencion.turnos_por_cerrar_count;
  const hayTareas = validar > 0 || cobrar > 0 || cerrar > 0;
  const tareaClass = "grid min-h-[4.15rem] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5 py-2";
  const icono = "grid size-8 shrink-0 place-items-center rounded-lg bg-[#F1F5F9] text-[#496780]";

  return (
    <div className="rounded-[1.25rem] border border-slate-200/85 bg-white">
      <div className="grid divide-y divide-slate-200/75 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] md:divide-x md:divide-y-0">
        <section aria-labelledby="dashboard-atencion" className="min-w-0 px-4 pt-3.5 pb-3 sm:px-6 sm:pt-4">
          <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-2">
            <h2 id="dashboard-atencion" className="text-lg font-extrabold tracking-[-0.025em] text-[#0B2239] sm:text-xl">Por resolver</h2>
            <Link href="/dueno/agenda?nueva=externa" className={`${accion} lg:hidden`}><Plus className="size-4 shrink-0" aria-hidden="true" /> Reserva externa</Link>
          </div>
          {hayTareas ? (
            <ul className="divide-y divide-slate-100">
              {validar > 0 && (
                <li className={tareaClass}>
                  <span className="grid size-8 place-items-center rounded-lg bg-amber-50 text-amber-800"><ReceiptText className="size-4" aria-hidden="true" /></span>
                  <div className="min-w-0">
                    <p className="text-sm leading-snug font-bold text-[#0B2239]">{validar} {validar === 1 ? "solicitud por validar" : "solicitudes por validar"}</p>
                    <p className="mt-0.5 text-xs leading-snug text-slate-600">
                      {atencion.por_validar_demoradas_count > 0
                        ? `${atencion.por_validar_demoradas_count} con más de 30 min`
                        : atencion.por_validar_monto_declarado > 0 ? `${formatSoles(atencion.por_validar_monto_declarado)} declarados` : "Revisión de la reserva"}
                    </p>
                  </div>
                  <Link href="/dueno/validar" className={accion}>Validar <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" /></Link>
                </li>
              )}
              {cobrar > 0 && (
                <li className={tareaClass}>
                  <span className={icono}><Wallet className="size-4" aria-hidden="true" /></span>
                  <div className="min-w-0">
                    <p className="text-sm leading-snug font-bold text-[#0B2239]">{cobrar} {cobrar === 1 ? "cobro pendiente tras la llegada" : "cobros pendientes tras la llegada"}</p>
                    <p className="mt-0.5 text-xs leading-snug text-slate-600">{formatSoles(atencion.cobros_tras_llegada_monto)} por cobrar</p>
                  </div>
                  {cobrar === 1 && conLlegada ? (
                    <button type="button" className={accion} onClick={() => onOpenReservaDetalle(conLlegada.id)}>Cobrar <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" /></button>
                  ) : (
                    <button type="button" className={accion} onClick={() => {
                      const panel = pendientesRef.current;
                      if (!panel) return;
                      panel.open = true;
                      panel.querySelector("summary")?.focus();
                    }}>Ver pendientes <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" /></button>
                  )}
                </li>
              )}
              {cerrar > 0 && (
                <li className={tareaClass}>
                  <span className={icono}><Clock3 className="size-4" aria-hidden="true" /></span>
                  <div className="min-w-0">
                    <p className="text-sm leading-snug font-bold text-[#0B2239]">{cerrar} {cerrar === 1 ? "turno por cerrar" : "turnos por cerrar"}</p>
                    <p className="mt-0.5 text-xs leading-snug text-slate-600">Asistencia de turnos finalizados</p>
                  </div>
                  <Link href={agendaFecha(atencion.proxima_fecha_por_cerrar)} className={accion}>Revisar <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" /></Link>
                </li>
              )}
            </ul>
          ) : (
            <p className="flex min-h-12 items-center gap-2 text-sm text-slate-600">
              <CircleCheck className="size-4 shrink-0 text-[#127354]" aria-hidden="true" /> Sin tareas pendientes.
            </p>
          )}
        </section>

        <section aria-labelledby="dashboard-agenda" className="min-w-0 px-4 pt-3.5 pb-3 sm:px-6 sm:pt-4">
          <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-4">
            <h2 id="dashboard-agenda" className="text-lg font-extrabold tracking-[-0.025em] text-[#0B2239] sm:text-xl">Próximos turnos</h2>
            <Link href="/dueno/agenda" className={accion}>Agenda <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" /></Link>
          </div>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 pb-2.5 text-xs leading-relaxed text-slate-600">
            <CalendarDays className="size-3.5 shrink-0 text-[#496780]" aria-hidden="true" />
            <span><strong className="text-[#0B2239]">{actividad.turnos_hoy_total} {actividad.turnos_hoy_total === 1 ? "turno hoy" : "turnos hoy"}</strong>
              {actividad.turnos_hoy_total > 0 && ` · ${actividad.turnos_hoy_completados} completados · ${actividad.turnos_hoy_confirmados} confirmados`}
              {actividad.turnos_hoy_por_validar > 0 && ` · ${actividad.turnos_hoy_por_validar} por validar`}
              {actividad.bloqueos_hoy > 0 && ` · ${actividad.bloqueos_hoy} de mantenimiento`}</span>
          </p>
          {proximas.length > 0 ? (
            <>
              <ul className="divide-y divide-slate-100 border-t border-slate-100">
                {proximas.slice(0, verTodas ? proximas.length : 3).map((item) => <TurnoProximo key={item.id} item={item} onOpenReservaDetalle={onOpenReservaDetalle} />)}
              </ul>
              {proximas.length > 3 && <button type="button" className={accion} aria-expanded={verTodas} onClick={() => setVerTodas(!verTodas)}>
                {verTodas ? "Mostrar menos" : `Ver ${proximas.length - 3} turnos más`}
              </button>}
              {(verTodas || actividad.reservas_confirmadas_vigentes > proximas.length) && (
                <p className="text-xs text-slate-600">{actividad.reservas_confirmadas_vigentes} reservas confirmadas vigentes en la sede.</p>
              )}
            </>
          ) : <p className="border-t border-slate-100 py-3 text-sm text-slate-600">No hay turnos próximos programados.</p>}
        </section>
      </div>

      {pendientes.total_reservas > 0 && (
        <details ref={pendientesRef} className="group border-t border-slate-200/75">
          <summary className="flex min-h-12 cursor-pointer list-none flex-wrap items-center justify-between gap-2 rounded-b-[1.25rem] px-4 py-2.5 text-sm font-bold text-[#0B2239] hover:bg-slate-50/80 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#124696] sm:px-6 [&::-webkit-details-marker]:hidden">
            <span>Reservas pendientes de cobro <span className="ml-1 font-medium text-slate-600">({pendientes.total_reservas})</span></span>
            <ChevronDown className="size-4 shrink-0 text-slate-600 group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="px-4 pb-4 sm:px-6">
            <dl className="flex flex-wrap gap-x-5 gap-y-1 border-y border-slate-100 py-2.5 text-xs">
              {([
                ["Llegadas registradas", pendientes.con_llegada],
                ["Turnos de hoy", pendientes.turnos_hoy],
                ["Turnos anteriores", pendientes.turnos_anteriores],
                ["Reservas futuras", pendientes.reservas_futuras],
              ] as const).filter(([, tramo]) => tramo.reservas_count > 0).map(([label, tramo]) => (
                <div className="flex gap-1.5" key={label}><dt className="text-slate-600">{label}</dt><dd className="font-semibold text-[#0B2239]">{formatSoles(tramo.monto)}</dd></div>
              ))}
            </dl>
            <ul className="divide-y divide-slate-100">
              {pendientes.items.map((item) => (
                <li key={item.id}>
                  <button type="button" className="flex min-h-14 w-full items-center justify-between gap-3 rounded-md py-2.5 text-left hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#124696]"
                    onClick={() => onOpenReservaDetalle(item.id)}>
                    <span className="min-w-0">
                      <span className="block break-words text-sm font-bold text-[#0B2239]">{item.cliente_nombre} · {item.cancha_nombre}</span>
                      <span className="mt-0.5 block text-xs text-slate-600">{categorias[item.categoria]} · {fechaCorta(item.fecha)}, {horaTurno(item)}</span>
                    </span>
                    <span className="inline-flex min-w-0 items-center gap-1 break-words text-sm font-bold text-[#124696] tabular-nums">
                      {formatSoles(item.saldo_por_cobrar)} <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {pendientes.total_reservas > pendientes.items.length && (
              <div className="flex flex-wrap items-center gap-x-4 border-t border-slate-100">
                <p className="text-xs text-slate-600">{pendientes.items.length} de {pendientes.total_reservas} reservas, en orden de prioridad.</p>
                <Link href="/dueno/agenda" className={accion}>Consultar Agenda</Link>
              </div>
            )}
          </div>
        </details>
      )}
    </div>
  );
}
