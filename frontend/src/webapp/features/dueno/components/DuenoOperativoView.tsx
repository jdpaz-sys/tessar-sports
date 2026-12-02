"use client";

import {
  AlertTriangle,
  CalendarDays,
  ChevronRight,
  QrCode,
  RefreshCw,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { DuenoPartidosHoySection } from "@/webapp/features/dueno/components/DuenoPartidosHoySection";
import { DuenoSuscripcionCard } from "@/webapp/features/dueno/components/DuenoSuscripcionCard";
import {
  formatComplejoHeading,
  formatModalidadCobroPill,
} from "@/webapp/features/dueno/lib/duenoInicioHelpers";
import {
  computeOperativoKpis,
  evaluateSlaSolicitudes,
  selectProximosPartidosHoy,
} from "@/webapp/features/dueno/lib/duenoOperativoHelpers";
import { formatSoles } from "@/webapp/lib/peruFormat";
import type {
  DuenoComplejoPerfil,
  DuenoOperativoHoyBundle,
  DuenoReservasListResponse,
} from "@/webapp/types/dueno";

interface DuenoOperativoViewProps {
  complejo: DuenoComplejoPerfil;
  nowMs: number;
  porValidarErrorMessage: string | null;
  porValidarData: DuenoReservasListResponse | undefined;
  operativoHoy: DuenoOperativoHoyBundle | undefined;
  isLoadingOperativo: boolean;
  operativoErrorMessage: string | null;
  isRefreshing: boolean;
  onRefreshAll: () => void;
}

export function DuenoOperativoView({
  complejo,
  nowMs,
  porValidarErrorMessage,
  porValidarData,
  operativoHoy,
  isLoadingOperativo,
  operativoErrorMessage,
  isRefreshing,
  onRefreshAll,
}: DuenoOperativoViewProps) {
  const heading = formatComplejoHeading(complejo);
  const cobroPill = formatModalidadCobroPill(complejo);
  const sla = evaluateSlaSolicitudes(porValidarData, nowMs);
  const kpis = computeOperativoKpis(sla.total, operativoHoy);
  const partidosHoy = selectProximosPartidosHoy(operativoHoy?.agendaHoy?.items, nowMs);

  const partialWarning =
    porValidarErrorMessage ||
    operativoErrorMessage ||
    operativoHoy?.agendaErrorMessage ||
    operativoHoy?.resumenErrorMessage;

  return (
    <div className="space-y-5 lg:space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-[#111827] sm:text-3xl">
              {heading.fullTitle}
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#16A34A]/30 bg-[#DCFCE7] px-3 py-1 text-xs font-bold text-[#16A34A]">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-[#16A34A]"
              />
              <span>Publicado</span>
            </span>
            <span className="tabular-nums inline-flex items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-white px-3 py-1 text-xs font-semibold text-[#6B7280]">
              <Wallet className="h-3.5 w-3.5 text-[#124696]" />
              <span>{cobroPill}</span>
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onRefreshAll}
          disabled={isRefreshing}
          aria-label="Actualizar panel operativo"
          title="Actualizar panel"
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-[#E5E7EB] bg-white px-3 text-xs font-semibold text-[#6B7280] shadow-2xs transition-colors hover:bg-[#F8FAFC] hover:text-[#111827] disabled:opacity-60"
        >
          <RefreshCw
            className={`h-4 w-4 ${isRefreshing ? "animate-spin text-[#124696]" : ""}`}
          />
          <span className="ml-2 hidden sm:inline">Sincronizar</span>
        </button>
      </header>

      {/* Banner de alerta prioritaria SLA RN-26 SOLO si existen solicitudes POR_VALIDAR */}
      {sla.total > 0 && (
        <section
          role="region"
          aria-label="Solicitudes pendientes de validación"
          className="flex flex-col gap-3 rounded-2xl border border-[#F59E0B] bg-[#FEF3C7] p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
        >
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F59E0B]/20 text-[#92400E]">
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div>
              <p className="tabular-nums text-sm font-bold text-[#111827] sm:text-base">
                {sla.hasSlaBreach ? (
                  <>
                    Tienes {sla.total}{" "}
                    {sla.total === 1
                      ? "solicitud esperando validación"
                      : "solicitudes esperando validación"}{" "}
                    <span className="text-[#92400E]">(&gt; 30 min)</span>
                  </>
                ) : (
                  <>
                    Tienes {sla.total}{" "}
                    {sla.total === 1
                      ? "solicitud pendiente de validación"
                      : "solicitudes pendientes de validación"}
                  </>
                )}
              </p>
              <p className="mt-0.5 text-xs text-[#92400E]">
                {sla.hasSlaBreach
                  ? `${sla.demoradasCount === 1 ? "1 comprobante supera" : `${sla.demoradasCount} comprobantes superan`} los 30 minutos de espera (SLA). Revísalos para confirmar el turno.`
                  : "Revisa el comprobante recibido para confirmar y emitir el pase QR al jugador."}
              </p>
            </div>
          </div>

          <Link
            href="/dueno/validar"
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#124696] px-4 py-2.5 text-sm font-bold text-white shadow-xs transition-colors hover:bg-[#0E3A7D]"
          >
            <span>Validar ahora</span>
            <ChevronRight className="h-4 w-4" />
          </Link>
        </section>
      )}

      {partialWarning && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#FECDD3] bg-[#FFF1F2] px-4 py-3 text-xs font-medium text-[#DC2626]"
        >
          <span>{partialWarning}</span>
          <button
            type="button"
            onClick={onRefreshAll}
            className="min-h-11 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-[#111827] ring-1 ring-[#FECDD3] hover:bg-slate-50"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* Grilla de 4 KPIs (2x2 móvil, 4 columnas PC) */}
      <section
        aria-label="Indicadores operativos de hoy"
        className="grid grid-cols-2 gap-3.5 lg:grid-cols-4 lg:gap-5"
      >
        <article className="rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-[0_1px_3px_rgba(11,34,57,0.03)] sm:p-5">
          <p className="text-xs font-semibold text-[#6B7280]">Por validar</p>
          <p className="tabular-nums mt-2 text-2xl font-bold tracking-tight text-[#F59E0B] sm:text-3xl">
            {kpis.porValidar}
          </p>
        </article>

        <article className="rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-[0_1px_3px_rgba(11,34,57,0.03)] sm:p-5">
          <p className="text-xs font-semibold text-[#6B7280]">Partidos hoy</p>
          <p className="tabular-nums mt-2 text-2xl font-bold tracking-tight text-[#124696] sm:text-3xl">
            {kpis.partidosHoy ?? "—"}
          </p>
        </article>

        <article className="rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-[0_1px_3px_rgba(11,34,57,0.03)] sm:p-5">
          <p className="text-xs font-semibold text-[#6B7280]">Cobrado hoy</p>
          <p className="tabular-nums mt-2 text-xl font-bold tracking-tight text-[#16A34A] sm:text-2xl xl:text-3xl">
            {kpis.cobradoHoy === null ? "—" : formatSoles(kpis.cobradoHoy)}
          </p>
        </article>

        <article className="rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-[0_1px_3px_rgba(11,34,57,0.03)] sm:p-5">
          <p className="text-xs font-semibold text-[#6B7280]">
            Por cobrar en puerta
          </p>
          <p className="tabular-nums mt-2 text-xl font-bold tracking-tight text-[#111827] sm:text-2xl xl:text-3xl">
            {kpis.porCobrarPuerta === null ? "—" : formatSoles(kpis.porCobrarPuerta)}
          </p>
        </article>
      </section>

      {/* Acciones rápidas táctiles (>= 44px) */}
      <section
        aria-label="Acciones rápidas"
        className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-center"
      >
        <Link
          href="/dueno/escanear"
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-4 py-2.5 text-sm font-bold text-white shadow-xs transition-colors hover:bg-[#15803D] active:scale-[0.99]"
        >
          <QrCode className="h-4 w-4 shrink-0" />
          <span>Escanear QR</span>
        </Link>

        <Link
          href="/dueno/agenda?nueva=externa"
          className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl bg-[#124696] px-4 py-2.5 text-sm font-bold text-white shadow-xs transition-colors hover:bg-[#0E3A7D] active:scale-[0.99]"
        >
          <span>+ Reserva externa</span>
        </Link>

        <Link
          href="/dueno/agenda"
          className="col-span-2 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#E5E7EB] bg-white px-4 py-2.5 text-sm font-semibold text-[#111827] transition-colors hover:bg-[#F8FAFC] sm:col-span-1 sm:ml-auto"
        >
          <CalendarDays className="h-4 w-4 text-[#124696]" />
          <span>Agenda de hoy</span>
          <ChevronRight className="h-4 w-4 text-[#6B7280]" />
        </Link>
      </section>

      <DuenoPartidosHoySection
        partidos={partidosHoy}
        isLoading={isLoadingOperativo && !operativoHoy}
      />

      <DuenoSuscripcionCard complejo={complejo} />
    </div>
  );
}
