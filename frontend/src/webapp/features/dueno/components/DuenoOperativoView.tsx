"use client";

import { ArrowUpRight, Plus, QrCode, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { ContextualHelp } from "@/webapp/components/planes/ContextualHelp";
import { DuenoDashboardDataSkeleton, DuenoErrorState } from "@/webapp/features/dueno/components/DuenoInicioSkeleton";
import { DashboardBalance, DashboardEconomiaSection } from "@/webapp/features/dueno/components/dashboard/DashboardEconomiaSection";
import { DashboardOperacionSection } from "@/webapp/features/dueno/components/dashboard/DashboardOperacionSection";
import { GUIA_GENERAL_DASHBOARD_ITEMS } from "@/webapp/features/dueno/components/dashboard/dashboardHelpContent";
import { deriveSuscripcionInfo, formatComplejoHeading, formatModalidadCobroPill } from "@/webapp/features/dueno/lib/duenoInicioHelpers";
import { DetalleAgenda } from "@/webapp/features/dueno/operacion/DetalleAgenda";
import type { DuenoComplejoPerfil, DuenoDashboardQuery, DuenoDashboardResponse } from "@/webapp/types/dueno";

interface DuenoOperativoViewProps {
  complejo: DuenoComplejoPerfil;
  nowMs: number;
  query: DuenoDashboardQuery;
  onChangeQuery: (next: DuenoDashboardQuery) => void;
  dashboardData: DuenoDashboardResponse | undefined;
  isLoadingDashboard: boolean;
  isValidatingDashboard: boolean;
  dashboardErrorMessage: string | null;
  isRefreshing: boolean;
  onRefreshAll: () => void;
  onRefreshDashboard: () => void;
  onOperationSuccess: (message: string) => void;
}

const fechaCabecera = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima", weekday: "long", day: "numeric", month: "long",
});

export function DuenoOperativoView({
  complejo,
  nowMs,
  query,
  onChangeQuery,
  dashboardData,
  isLoadingDashboard,
  isValidatingDashboard,
  dashboardErrorMessage,
  isRefreshing,
  onRefreshAll,
  onRefreshDashboard,
  onOperationSuccess,
}: DuenoOperativoViewProps) {
  const [reservaDetalleId, setReservaDetalleId] = useState<string | null>(null);
  const [operacionAnterior, setOperacionAnterior] = useState<DuenoDashboardResponse>();
  const pendientesRef = useRef<HTMLDetailsElement>(null);

  const { nombre, ubicacion } = formatComplejoHeading(complejo);
  const suscripcion = deriveSuscripcionInfo(complejo, new Date(nowMs));
  const revisarPlan = suscripcion.tone === "amber" || suscripcion.tone === "danger";
  const operacion = dashboardData ?? operacionAnterior;

  function cambiarPeriodo(next: DuenoDashboardQuery) {
    if (dashboardData) setOperacionAnterior(dashboardData);
    onChangeQuery(next);
  }

  function mostrarPendientes() {
    const panel = pendientesRef.current;
    if (!panel) return;
    panel.open = true;
    panel.querySelector("summary")?.focus({ preventScroll: true });
    panel.scrollIntoView({ block: "nearest" });
  }

  return (
    <div className="space-y-3.5 sm:space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-x-5 gap-y-2">
        <div className="min-w-0 flex-1 self-start">
          <p className="mb-1 text-xs font-semibold text-[#496780] first-letter:uppercase sm:text-sm">{fechaCabecera.format(nowMs)} · Lima</p>
          <h1 className="break-words text-2xl leading-tight font-extrabold tracking-[-0.045em] text-[#0B2239] sm:text-4xl">{nombre}</h1>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">
            {ubicacion && `${ubicacion} · `}{formatModalidadCobroPill(complejo)}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 self-start">
          <ContextualHelp label="Cómo leer los indicadores del dashboard" heading="Cómo leer tu dashboard" items={GUIA_GENERAL_DASHBOARD_ITEMS} />
          <button type="button" onClick={onRefreshAll} disabled={isRefreshing} aria-label="Sincronizar dashboard" title="Sincronizar dashboard"
            className="grid size-11 shrink-0 place-items-center rounded-full border border-slate-200 bg-white text-[#124696] hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-70">
            <RefreshCw className={`size-4 ${isRefreshing ? "motion-safe:animate-spin" : ""}`} aria-hidden="true" />
          </button>
        </div>
      </header>

      {revisarPlan && (
        <Link href="/dueno/plan" className="flex min-h-11 flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-950 hover:bg-amber-100 focus-visible:outline-2 focus-visible:outline-[#124696]">
          <span>Suscripción {suscripcion.badgeLabel.toLowerCase()} · {suscripcion.daysLabel}</span><ArrowUpRight className="size-4" aria-hidden="true" />
        </Link>
      )}

      <DashboardBalance data={dashboardData} query={query} onChangeQuery={cambiarPeriodo}
        pending={isLoadingDashboard || isValidatingDashboard} onShowPendientes={mostrarPendientes} />

      {dashboardErrorMessage && (
        <DuenoErrorState title="No se pudo actualizar el balance"
          message={dashboardData ? "Se muestran los últimos datos disponibles de este período." : dashboardErrorMessage}
          onRetry={onRefreshDashboard} retrying={isValidatingDashboard} />
      )}

      <nav aria-label="Acciones de la sede" className={`${operacion ? "hidden lg:flex" : "flex"} flex-wrap items-center gap-2.5`}>
        <Link href="/dueno/escanear" className="hidden min-h-11 items-center gap-2 rounded-lg bg-[#124696] px-3.5 text-sm font-bold text-white hover:bg-[#0B2239] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696] lg:inline-flex">
          <QrCode className="size-4 shrink-0" aria-hidden="true" /> Registrar llegada
        </Link>
        <Link href="/dueno/agenda?nueva=externa" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 text-sm font-bold text-[#124696] hover:border-[#124696]/45 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696]">
          <Plus className="size-4 shrink-0" aria-hidden="true" /> Reserva externa
        </Link>
        {!operacion && <>
          <Link href="/dueno/validar" className="inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-bold text-[#124696] hover:underline focus-visible:outline-2">Validar</Link>
          <Link href="/dueno/agenda" className="inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-bold text-[#124696] hover:underline focus-visible:outline-2">Agenda</Link>
        </>}
      </nav>

      {operacion ? (
        <DashboardOperacionSection data={operacion} pendientesRef={pendientesRef} onOpenReservaDetalle={setReservaDetalleId} />
      ) : isLoadingDashboard ? <DuenoDashboardDataSkeleton /> : null}

      {operacion && <DashboardEconomiaSection data={dashboardData} pending={isLoadingDashboard || isValidatingDashboard} />}

      {reservaDetalleId && (
        <DetalleAgenda key={reservaDetalleId} id={reservaDetalleId} dueno={true} liberar={false}
          cerrar={() => setReservaDetalleId(null)} actualizar={onRefreshDashboard}
          completar={(aviso) => { setReservaDetalleId(null); onOperationSuccess(aviso); }} />
      )}
    </div>
  );
}
