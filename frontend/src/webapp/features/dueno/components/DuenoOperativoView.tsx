"use client";

import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Plus,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useAuth } from "@/webapp/features/auth/AuthContext";
import { DuenoPartidosHoySection } from "@/webapp/features/dueno/components/DuenoPartidosHoySection";
import { DuenoSuscripcionCard } from "@/webapp/features/dueno/components/DuenoSuscripcionCard";
import {
  deriveSuscripcionInfo,
  formatComplejoHeading,
  formatModalidadCobroPill,
} from "@/webapp/features/dueno/lib/duenoInicioHelpers";
import {
  computeOperativoKpis,
  evaluateSlaSolicitudes,
  resolveReservaPlayerName,
  selectProximosPartidosHoy,
} from "@/webapp/features/dueno/lib/duenoOperativoHelpers";
import { formatSoles, formatTimeLima, toCentimos } from "@/webapp/lib/peruFormat";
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

function buildLimaGreeting(nowMs: number, fullName?: string): {
  greeting: string;
  shortDate: string;
} {
  const date = new Date(nowMs);
  const hourStr = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Lima",
    hour: "2-digit",
    hour12: false,
  }).format(date);
  const hour = Number.parseInt(hourStr, 10);
  const salutation =
    hour < 12 ? "Buenos días" : hour < 19 ? "Buenas tardes" : "Buenas noches";
  const firstName = fullName?.trim().split(/\s+/)[0] ?? "";
  const shortDate = new Intl.DateTimeFormat("es-PE", {
    timeZone: "America/Lima",
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(date);

  return {
    greeting: firstName ? `${salutation}, ${firstName}` : salutation,
    shortDate,
  };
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
  const { user } = useAuth();
  const heading = formatComplejoHeading(complejo);
  const cobroPill = formatModalidadCobroPill(complejo);
  const sla = evaluateSlaSolicitudes(porValidarData, nowMs);
  const kpis = computeOperativoKpis(sla.total, operativoHoy);
  const partidosHoy = selectProximosPartidosHoy(
    operativoHoy?.agendaHoy?.items,
    nowMs
  );
  const suscripcion = deriveSuscripcionInfo(complejo, new Date(nowMs));
  const suscripcionRequiresAttention =
    suscripcion.tone === "amber" || suscripcion.tone === "danger";
  const { greeting, shortDate } = buildLimaGreeting(
    nowMs,
    user?.nombre_completo
  );

  const partialWarning =
    porValidarErrorMessage ||
    operativoErrorMessage ||
    operativoHoy?.agendaErrorMessage ||
    operativoHoy?.resumenErrorMessage;

  const proximoPartido = partidosHoy[0] ?? null;
  const mobilePartidos = partidosHoy.slice(0, 4);
  const hasPorCobrar =
    kpis.porCobrarPuerta !== null && toCentimos(kpis.porCobrarPuerta) > 0;

  return (
    <div>
      {/* =====================================================================
          VISTA MÓVIL NATIVA POR PRIORIDAD (< md / 390px)
          ===================================================================== */}
      <div className="space-y-4 md:hidden">
        {/* Saludo contextual en 1 sola línea + sincronización compacta */}
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="truncate text-xl font-extrabold tracking-tight text-[#0B2239]">
              {greeting}
            </h1>
            <p className="truncate text-xs font-medium text-slate-500 capitalize">
              {shortDate} · {cobroPill}
            </p>
          </div>

          <button
            type="button"
            onClick={onRefreshAll}
            disabled={isRefreshing}
            aria-label="Actualizar panel operativo"
            className="inline-flex min-h-11 min-w-11 shrink-0 touch-manipulation items-center justify-center rounded-xl border border-slate-200/80 bg-white text-slate-600 transition-[background-color,transform] duration-150 ease-out select-none hover:bg-slate-50 active:scale-[0.97] disabled:opacity-60 motion-reduce:transform-none"
          >
            <RefreshCw
              className={`h-4 w-4 ${
                isRefreshing ? "animate-spin text-[#124696]" : ""
              }`}
            />
          </button>
        </div>

        {/* Alerta de suscripción en 1 línea SOLO cuando está por vencer o vencida */}
        {suscripcionRequiresAttention && (
          <Link
            href="/dueno/plan"
            className={`flex min-h-11 touch-manipulation items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition-transform duration-150 ease-out select-none active:scale-[0.98] motion-reduce:transform-none ${
              suscripcion.tone === "danger"
                ? "border-red-200 bg-red-50 text-red-700"
                : "border-[#F59E0B] bg-amber-50 text-amber-950"
            }`}
          >
            <span className="flex min-w-0 items-center gap-2 truncate">
              <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">
                Suscripción {suscripcion.badgeLabel.toLowerCase()} ·{" "}
                {suscripcion.daysLabel}
              </span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-0.5 font-extrabold text-[#124696]">
              <span>Ver plan</span>
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </Link>
        )}

        {partialWarning && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
          >
            <span className="min-w-0 flex-1">{partialWarning}</span>
            <button
              type="button"
              onClick={onRefreshAll}
              className="min-h-11 shrink-0 touch-manipulation rounded-lg bg-white px-3 text-xs font-bold text-[#0B2239] ring-1 ring-red-200 select-none active:scale-[0.97]"
            >
              Reintentar
            </button>
          </div>
        )}

        {/* PRIORIDAD 1: Tarjeta Hero "Qué requiere tu atención ahora" */}
        {sla.total > 0 ? (
          <section
            aria-label="Atención prioritaria"
            className="rounded-2xl border-2 border-[#F59E0B] bg-white p-4 shadow-[0_6px_18px_rgba(245,158,11,0.12)]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-950 ring-1 ring-[#F59E0B]/40">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full bg-[#F59E0B]"
                />
                <span>Por validar</span>
              </span>
              {sla.hasSlaBreach && (
                <span className="tabular-nums text-[11px] font-bold text-amber-900">
                  {sla.demoradasCount} con &gt; 30 min
                </span>
              )}
            </div>

            <p className="tabular-nums mt-2.5 text-lg leading-snug font-extrabold text-[#0B2239]">
              {sla.total}{" "}
              {sla.total === 1
                ? "pago esperando tu confirmación"
                : "pagos esperando tu confirmación"}
            </p>
            <p className="mt-0.5 text-xs text-slate-600">
              Confirma el abono para emitir el pase QR al jugador.
            </p>

            <Link
              href="/dueno/validar"
              className="mt-3.5 flex min-h-11 w-full touch-manipulation items-center justify-center gap-1.5 rounded-xl bg-[#0B2239] px-4 py-2.5 text-sm font-bold text-white transition-[background-color,transform] duration-150 ease-out select-none hover:bg-[#124696] active:scale-[0.97] motion-reduce:transform-none"
            >
              <span>Revisar ahora</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </section>
        ) : (
          <section
            aria-label="Estado operativo actual"
            className="rounded-2xl bg-[#0B2239] p-4 text-white shadow-[0_8px_22px_rgba(11,34,57,0.16)]"
          >
            {proximoPartido ? (
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-slate-300 uppercase">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-full bg-[#16A34A]"
                    />
                    <span>Próximo partido hoy</span>
                  </span>
                  {toCentimos(proximoPartido.saldo_pendiente) > 0 ? (
                    <span className="tabular-nums rounded-full bg-[#F59E0B] px-2.5 py-0.5 text-[11px] font-extrabold text-[#0B2239]">
                      Cobrar {formatSoles(proximoPartido.saldo_pendiente, 0)}
                    </span>
                  ) : (
                    <span className="rounded-full bg-[#16A34A]/25 px-2.5 py-0.5 text-[11px] font-bold text-[#DCFCE7]">
                      Pagado 100%
                    </span>
                  )}
                </div>

                <p className="tabular-nums mt-2 text-lg leading-snug font-extrabold text-white">
                  {formatTimeLima(proximoPartido.inicio)}
                  {proximoPartido.fin
                    ? `–${formatTimeLima(proximoPartido.fin)}`
                    : ""}{" "}
                  · {proximoPartido.cancha_nombre}
                </p>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <p className="truncate text-xs font-medium text-slate-300">
                    {resolveReservaPlayerName(proximoPartido)}
                  </p>
                  <Link
                    href="/dueno/agenda"
                    className="inline-flex min-h-9 shrink-0 touch-manipulation items-center gap-1 text-xs font-bold text-white underline-offset-2 select-none hover:underline active:scale-[0.97]"
                  >
                    <span>Abrir agenda</span>
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#16A34A]/20 text-[#16A34A]">
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-base font-extrabold text-white">
                    Todo al día hoy
                  </p>
                  <p className="text-xs text-slate-300">
                    Agenda libre de pagos pendientes por validar.
                  </p>
                </div>
              </div>
            )}
          </section>
        )}

        {/* PRIORIDAD 2: Dos acciones táctiles principales lado a lado */}
        <section
          aria-label="Acciones rápidas en cancha"
          className="grid grid-cols-2 gap-3"
        >
          <Link
            href="/dueno/agenda?nueva=externa"
            className="inline-flex min-h-12 touch-manipulation items-center justify-center gap-1.5 rounded-xl bg-[#124696] px-3 py-2.5 text-sm font-bold text-white shadow-2xs transition-[background-color,transform] duration-150 ease-out select-none hover:bg-[#0E3A7D] active:scale-[0.97] motion-reduce:transform-none"
          >
            <Plus className="h-4 w-4 shrink-0 stroke-[2.5]" aria-hidden="true" />
            <span className="truncate">Reserva externa</span>
          </Link>

          <Link
            href="/dueno/escanear"
            className="inline-flex min-h-12 touch-manipulation items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-3 py-2.5 text-sm font-bold text-white shadow-2xs transition-[background-color,transform] duration-150 ease-out select-none hover:bg-[#15803D] active:scale-[0.97] motion-reduce:transform-none"
          >
            <QrCode className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">Escanear QR</span>
          </Link>
        </section>

        {/* PRIORIDAD 3: Resumen Compacto del Día (máximo 2 KPIs en 1 fila) */}
        <section aria-label="Resumen compacto del día" className="space-y-2">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <h2 className="text-xs font-bold tracking-wide text-slate-500 uppercase">
              Resumen de hoy
            </h2>
            <Link
              href="/dueno/reportes"
              className="inline-flex min-h-9 touch-manipulation items-center gap-0.5 text-xs font-bold text-[#124696] select-none active:scale-[0.97]"
            >
              <span>Ver reportes completos</span>
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5">
              <p className="text-xs font-semibold text-slate-500">
                Turnos de hoy
              </p>
              <p className="tabular-nums mt-1 text-2xl font-extrabold tracking-tight text-[#0B2239]">
                {kpis.partidosHoy ?? "—"}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5">
              <p className="text-xs font-semibold text-slate-500">
                {hasPorCobrar ? "Por cobrar en puerta" : "Ingresos de los turnos de hoy"}
              </p>
              <p
                className={`tabular-nums mt-1 truncate text-2xl font-extrabold tracking-tight ${
                  hasPorCobrar ? "text-[#0B2239]" : "text-[#16A34A]"
                }`}
              >
                {hasPorCobrar
                  ? formatSoles(kpis.porCobrarPuerta ?? 0, 0)
                  : kpis.ingresosTurnosHoy === null
                    ? "—"
                    : formatSoles(kpis.ingresosTurnosHoy, 0)}
              </p>
              {!hasPorCobrar && (
                <p className="mt-1 text-xs text-slate-500">Según la fecha del turno.</p>
              )}
            </div>
          </div>
        </section>

        {/* PRIORIDAD 4: Próximos turnos de hoy en contenedor blanco unificado */}
        <section
          aria-labelledby="mobile-proximos-turnos"
          className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
            <h2
              id="mobile-proximos-turnos"
              className="text-sm font-bold text-[#0B2239]"
            >
              Próximos turnos
            </h2>
            <Link
              href="/dueno/agenda"
              className="inline-flex min-h-9 touch-manipulation items-center gap-0.5 text-xs font-bold text-[#124696] select-none active:scale-[0.97]"
            >
              <span>Ver toda la agenda</span>
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {isLoadingOperativo && !operativoHoy ? (
            <div className="space-y-2.5 p-4" aria-busy="true">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="h-12 animate-pulse rounded-xl bg-slate-100"
                />
              ))}
            </div>
          ) : mobilePartidos.length === 0 ? (
            <div className="px-4 py-6 text-center">
              <p className="text-sm font-semibold text-[#0B2239]">
                Sin turnos próximos registrados hoy
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                Las reservas nuevas aparecerán aquí al instante.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {mobilePartidos.map((item) => {
                const horaInicio = formatTimeLima(item.inicio);
                const horaFin = formatTimeLima(item.fin);
                const playerName = resolveReservaPlayerName(item);
                const isPorValidar = item.estado === "POR_VALIDAR";
                const saldo = toCentimos(item.saldo_pendiente);

                return (
                  <li key={item.id}>
                    <Link
                      href={isPorValidar ? "/dueno/validar" : "/dueno/agenda"}
                      className="flex min-h-14 touch-manipulation items-center justify-between gap-3 px-4 py-3 transition-colors select-none hover:bg-slate-50 active:bg-slate-100/70"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="tabular-nums truncate text-sm font-bold text-[#0B2239]">
                          {horaInicio}
                          {horaFin ? `–${horaFin}` : ""} · {item.cancha_nombre}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-slate-500">
                          {playerName}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {isPorValidar ? (
                          <span className="rounded-full border border-[#F59E0B]/40 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                            Por validar
                          </span>
                        ) : saldo > 0 ? (
                          <span className="tabular-nums rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-950 ring-1 ring-[#F59E0B]/30">
                            {formatSoles(item.saldo_pendiente, 0)}
                          </span>
                        ) : (
                          <span className="rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-[11px] font-bold text-[#16A34A]">
                            Pagado
                          </span>
                        )}
                        <ChevronRight
                          className="h-4 w-4 text-slate-400"
                          aria-hidden="true"
                        />
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* =====================================================================
          VISTA DE ESCRITORIO INTACTA (md: / lg: / 1440px)
          ===================================================================== */}
      <div className="hidden space-y-5 md:block lg:space-y-6">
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
              className={`h-4 w-4 ${
                isRefreshing ? "animate-spin text-[#124696]" : ""
              }`}
            />
            <span className="ml-2 hidden sm:inline">Sincronizar</span>
          </button>
        </header>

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
                    ? `${
                        sla.demoradasCount === 1
                          ? "1 comprobante supera"
                          : `${sla.demoradasCount} comprobantes superan`
                      } los 30 minutos de espera (SLA). Revísalos para confirmar el turno.`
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
            <p className="text-xs font-semibold text-[#6B7280]">Ingresos de los turnos de hoy</p>
            <p className="tabular-nums mt-2 text-xl font-bold tracking-tight text-[#16A34A] sm:text-2xl xl:text-3xl">
              {kpis.ingresosTurnosHoy === null ? "—" : formatSoles(kpis.ingresosTurnosHoy)}
            </p>
            <p className="mt-1 text-xs text-[#6B7280]">Según la fecha del turno.</p>
          </article>

          <article className="rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-[0_1px_3px_rgba(11,34,57,0.03)] sm:p-5">
            <p className="text-xs font-semibold text-[#6B7280]">
              Por cobrar en puerta
            </p>
            <p className="tabular-nums mt-2 text-xl font-bold tracking-tight text-[#111827] sm:text-2xl xl:text-3xl">
              {kpis.porCobrarPuerta === null
                ? "—"
                : formatSoles(kpis.porCobrarPuerta)}
            </p>
          </article>
        </section>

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
    </div>
  );
}
