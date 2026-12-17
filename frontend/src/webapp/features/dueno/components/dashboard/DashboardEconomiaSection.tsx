"use client";

import { ArrowDownRight, ArrowUpRight, ChevronDown, Wallet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { formatSoles } from "@/webapp/lib/peruFormat";
import type { DuenoDashboardQuery, DuenoDashboardResponse } from "@/webapp/types/dueno";
import { DashboardPeriodoBar, describirRangoActivo } from "./DashboardPeriodoBar";
import { DashboardSerieCobrosChart } from "./DashboardSerieCobrosChart";

export function DashboardBalance({ data, query, onChangeQuery, pending, onShowPendientes }: {
  data: DuenoDashboardResponse | undefined;
  query: DuenoDashboardQuery;
  onChangeQuery: (query: DuenoDashboardQuery) => void;
  pending: boolean;
  onShowPendientes: () => void;
}) {
  const mismoDia = data?.periodo.clave === "hoy";
  const historico = data?.periodo.es_historico;
  const mismoTotal = data && !historico && data.cobros_historico.ingresos_recibidos_total === data.cobros_periodo.ingresos_recibidos_total;
  const baseValue = "block break-words text-[clamp(1.125rem,4.2vw,1.5rem)] leading-tight font-bold tracking-tight tabular-nums";

  return (
    <section aria-labelledby="dashboard-balance" className="overflow-hidden rounded-[1.25rem] border border-slate-200/85 bg-white text-[#0B2239]">
      <div className="grid gap-x-6 gap-y-2.5 bg-linear-to-br from-[#EFF5FC] via-[#F7FAFD] to-white px-4 py-4 sm:px-6 sm:py-5 md:grid-cols-[minmax(0,1fr)_auto]">
        <div className="flex min-w-0 items-center gap-2 self-start">
          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-[#E3EDF9] text-[#124696]"><Wallet className="size-4" aria-hidden="true" /></span>
          <h2 id="dashboard-balance" className="text-sm font-semibold text-[#173C67]">Dinero recibido durante el período</h2>
        </div>
        <div className="row-start-3 md:col-start-2 md:row-span-2 md:row-start-1">
          <DashboardPeriodoBar query={query} periodo={data?.periodo} onChange={onChangeQuery} />
        </div>
        <div className="min-w-0 md:row-start-2" aria-busy={pending}>
          <p className="min-h-[1.08em] break-words text-[clamp(2.125rem,8.5vw,3.25rem)] leading-[1.08] font-extrabold tracking-[-0.05em] tabular-nums">
            {data ? formatSoles(data.cobros_periodo.ingresos_recibidos_total) : <span className="text-slate-500">—</span>}
          </p>
          <p className="mt-1 text-xs font-medium leading-relaxed text-slate-600 sm:text-sm">
            {data ? `${describirRangoActivo(data.periodo, query)} · Ingresos brutos por fecha de cobro` : pending ? "Consultando el período…" : "Importe no disponible"}
          </p>
        </div>
      </div>

      <dl className="grid grid-cols-2 border-t border-slate-200/85 sm:grid-cols-3">
        <div className="min-w-0 px-4 py-3 sm:px-6">
          <dt className="text-xs leading-snug font-medium text-slate-600 sm:text-sm">{mismoDia ? "Cobros en cancha de hoy" : "Cobrado hoy"}</dt>
          <dd className={`mt-1 ${baseValue}`}>{data ? formatSoles(mismoDia ? data.cobros_hoy.saldos_cobrados : data.cobros_hoy.ingresos_recibidos_total) : "—"}</dd>
        </div>
        <div className="group relative min-w-0 border-l border-slate-200/85 px-4 py-3 sm:px-6">
          <dt className="text-xs leading-snug font-medium text-slate-600 sm:text-sm">Por cobrar en cancha</dt>
          <dd className="mt-1">
            {data && data.por_cobrar.total_reservas > 0 ? (
              <>
                <span className="flex max-w-full items-center gap-1.5 text-[#124696] group-hover:text-[#0B2239]">
                  <span className={baseValue}>{formatSoles(data.por_cobrar.total_monto)}</span><ArrowDownRight className="size-3.5 shrink-0" aria-hidden="true" />
                </span>
                <button type="button" onClick={onShowPendientes} aria-label={`${formatSoles(data.por_cobrar.total_monto)} por cobrar. Ver reservas pendientes de cobro`}
                  className="absolute inset-0 hover:bg-[#124696]/4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#124696]" />
              </>
            ) : <span className={baseValue}>{data ? formatSoles(data.por_cobrar.total_monto) : "—"}</span>}
          </dd>
        </div>
        <div className="col-span-2 min-w-0 border-t border-slate-200/85 px-4 py-2.5 sm:col-span-1 sm:border-t-0 sm:border-l sm:px-6 sm:py-3">
          <dt className="inline text-xs leading-snug font-medium text-slate-600 sm:block sm:text-sm">{historico ? "Adelantos recibidos" : "Acumulado histórico"}</dt>
          <dd className={`ml-2 inline break-words text-sm font-bold tabular-nums sm:mt-1 sm:ml-0 sm:block ${mismoTotal ? "text-slate-600" : "sm:text-2xl sm:leading-tight sm:tracking-tight"}`}>
            {mismoTotal ? "Coincide con el período" : data ? formatSoles(historico ? data.cobros_historico.adelantos_validados : data.cobros_historico.ingresos_recibidos_total) : "—"}
          </dd>
        </div>
      </dl>
    </section>
  );
}

function buildReportesHref({ desde, hasta, es_historico }: DuenoDashboardResponse["periodo"]) {
  if (es_historico || !desde || !hasta) return "/dueno/reportes";
  if ((Date.parse(hasta) - Date.parse(desde)) / 86_400_000 + 1 > 366) return "/dueno/reportes";
  return `/dueno/reportes?${new URLSearchParams({ desde, hasta })}`;
}

function DashboardDesglose({ data }: { data: DuenoDashboardResponse }) {
  const { cobros_periodo, cobros_hoy, turnos_periodo } = data;
  const metrics = [
    { title: "Por fecha de cobro", items: [
      ["Adelantos recibidos", cobros_periodo.adelantos_validados],
      ["Cobros en cancha", cobros_periodo.saldos_cobrados],
      ["Número de cobros confirmados", cobros_periodo.operaciones_count, true],
    ] },
    { title: "Cobros de hoy · Hora de Lima", items: [
      ["Adelantos recibidos hoy", cobros_hoy.adelantos_validados],
      ["Cobros en cancha de hoy", cobros_hoy.saldos_cobrados],
      ["Ingresos de los turnos de hoy", cobros_hoy.ingresos_turnos_hoy],
    ] },
    { title: "Por fecha del turno", items: [
      ["Ingresos asociados a los turnos del período", turnos_periodo.ingresos_confirmados_total],
      ["Adelantos recibidos", turnos_periodo.adelantos_validados],
      ["Cobrado y por cobrar en cancha", turnos_periodo.saldos_pactados],
      ["Cobros en cancha", turnos_periodo.saldos_cobrados],
      ["Pendiente de cobro", turnos_periodo.saldos_por_cobrar],
      ["Importe no cobrado de inasistencias", turnos_periodo.inasistencias_no_cobradas],
      ["Reservas efectivas", turnos_periodo.reservas_efectivas, true],
      ["Cancelaciones e inasistencias con adelanto", turnos_periodo.canceladas_con_adelanto, true],
    ] },
  ] as const;

  return (
    <div className="grid gap-5 px-4 pt-1 pb-5 sm:px-6 lg:grid-cols-3">
      {metrics.map(({ title, items }) => (
        <div key={title} className="min-w-0">
          <h3 className="text-sm font-bold text-[#0B2239]">{title}</h3>
          <dl className="mt-2 divide-y divide-slate-100 border-t border-slate-200">
            {items.map(([label, amount, count]) => (
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2 text-sm" key={label}>
                <dt className="text-slate-600">{label}</dt>
                <dd className="min-w-0 break-words font-semibold text-[#0B2239] tabular-nums">{count ? amount : formatSoles(amount)}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}

export function DashboardEconomiaSection({ data, pending }: { data?: DuenoDashboardResponse; pending: boolean }) {
  const [seeChart, setSeeChart] = useState(false);
  const periodo = data?.periodo;
  const status = pending ? "Consultando el período…" : "Datos del período no disponibles.";


  return (
    <section className="rounded-[1.25rem] border border-slate-200/85 bg-white" aria-labelledby="dashboard-analisis">
      <div className="flex flex-wrap items-center justify-between gap-x-4 px-4 py-2.5 sm:px-6">
        <h2 id="dashboard-analisis" className="text-lg font-extrabold tracking-[-0.025em] text-[#0B2239]">Análisis económico</h2>
        <Link href={periodo ? buildReportesHref(periodo) : "/dueno/reportes"} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg text-sm font-bold text-[#124696] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2">
          Reportes <ArrowUpRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
      <details className="group border-t border-slate-200/75" onToggle={(event) => setSeeChart(event.currentTarget.open)}>
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2.5 text-sm font-semibold text-[#0B2239] hover:bg-slate-50/80 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#124696] sm:px-6 [&::-webkit-details-marker]:hidden">
          Evolución de cobros <ChevronDown className="size-4 shrink-0 text-slate-600 group-open:rotate-180" aria-hidden="true" />
        </summary>
        {seeChart && (
          <div className="px-4 pt-1 pb-5 sm:px-6">
            {data && periodo ? <DashboardSerieCobrosChart key={`${periodo.clave}:${periodo.desde}:${periodo.hasta}`} serie={data.serie_cobros} /> : <p className="text-sm text-slate-600">{status}</p>}
          </div>
        )}
      </details>
      <details className="group border-t border-slate-200/75">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-b-[1.25rem] px-4 py-2.5 text-sm font-semibold text-[#0B2239] hover:bg-slate-50/80 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#124696] sm:px-6 [&::-webkit-details-marker]:hidden">
          Detalle de ingresos <ChevronDown className="size-4 shrink-0 text-slate-600 group-open:rotate-180" aria-hidden="true" />
        </summary>
        {data ? <DashboardDesglose data={data} /> : <p className="px-4 pb-4 text-sm text-slate-600 sm:px-6">{status}</p>}
      </details>
    </section>
  );
}
