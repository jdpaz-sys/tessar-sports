"use client";

import {
  AlarmClock,
  AlertCircle,
  ArrowRight,
  Banknote,
  Building2,
  CalendarCheck2,
  ChevronRight,
  FlaskConical,
  Plus,
  Receipt,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";
import { useCallback } from "react";
import { ADMIN_CACHE_KEYS, getAdminMetricas } from "@/webapp/api/admin";
import { listSolicitudesPagoSaas } from "@/webapp/api/adminPagosSaas";
import { useSwrResource } from "@/webapp/api/useSwrResource";
import { useAuth } from "@/webapp/features/auth/AuthContext";

function formatSoles(amount: number, moneda: string): string {
  const prefix = moneda === "PEN" || !moneda ? "S/" : moneda;
  return `${prefix} ${amount.toLocaleString("es-PE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatUpdatedTime(iso: string | undefined): string {
  if (!iso) {
    return "";
  }
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return "";
  }
  return parsed.toLocaleTimeString("es-PE", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function ResumenSkeleton() {
  return (
    <div className="space-y-4 lg:space-y-6" aria-busy="true">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-5">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="h-[104px] animate-pulse rounded-2xl border border-slate-200/80 bg-white p-4 sm:h-[126px] sm:p-5"
          >
            <div className="flex items-center justify-between">
              <div className="h-7 w-14 rounded-lg bg-slate-200/80" />
              <div className="h-9 w-9 rounded-xl bg-slate-100" />
            </div>
            <div className="mt-4 h-3.5 w-20 rounded-md bg-slate-200/70" />
          </div>
        ))}
      </div>

      <div className="h-[88px] animate-pulse rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5" />
    </div>
  );
}

const ADMIN_PAGOS_POR_VALIDAR_KEY = "admin:resumen:pagos-por-validar";

export function AdminResumenView() {
  const { user } = useAuth();
  const isSuperAdmin = user?.rol === "SUPER_ADMIN";

  const {
    data: metricas,
    error,
    isLoading,
    isValidating,
    revalidate,
  } = useSwrResource(ADMIN_CACHE_KEYS.metricas, getAdminMetricas, {
    enabled: isSuperAdmin,
  });

  const fetchPorValidar = useCallback(
    (signal: AbortSignal) => listSolicitudesPagoSaas("POR_VALIDAR", 1, signal),
    []
  );

  const pagosPendientesSwr = useSwrResource(
    ADMIN_PAGOS_POR_VALIDAR_KEY,
    fetchPorValidar,
    { enabled: isSuperAdmin }
  );

  const handleRefreshAll = () => {
    void revalidate();
    void pagosPendientesSwr.revalidate();
  };

  const refreshing = isValidating || pagosPendientesSwr.isValidating;
  const updatedTime = formatUpdatedTime(metricas?.generado_at);
  const pagosPorValidar = pagosPendientesSwr.data?.total ?? 0;
  const complejosPorVencer = metricas?.complejos.por_vencer_7_dias ?? 0;

  return (
    <div className="space-y-4 lg:space-y-6">
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-extrabold tracking-tight text-[#0B2239] sm:text-3xl">
            Resumen
          </h1>
          {updatedTime && (
            <p className="mt-0.5 text-xs text-slate-500">
              Sincronizado{" "}
              <span className="tabular-nums font-semibold text-slate-700">
                {updatedTime}
              </span>
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5">
          <div className="hidden items-center gap-2.5 lg:flex">
            <Link
              href="/admin/complejos?nuevo=1"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#16A34A] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#15803D]"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
              <span>Nuevo complejo</span>
            </Link>
            <Link
              href="/admin/planes?nuevo=1"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#124696] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#0B2239]"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
              <span>Nuevo plan</span>
            </Link>
          </div>

          <button
            type="button"
            onClick={handleRefreshAll}
            disabled={refreshing}
            aria-label="Actualizar métricas"
            title="Actualizar métricas"
            className="inline-flex h-11 w-11 touch-manipulation items-center justify-center rounded-xl border border-slate-200/80 bg-white text-slate-600 shadow-2xs transition-[border-color,color,transform] duration-150 ease-out select-none hover:border-slate-300 hover:text-[#0B2239] active:scale-[0.97] disabled:opacity-60 motion-reduce:transform-none"
          >
            <RefreshCw
              className={`h-4 w-4 ${
                refreshing ? "animate-spin text-[#124696]" : ""
              }`}
            />
          </button>
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span className="font-medium">{error.message}</span>
          </div>
          <button
            type="button"
            onClick={handleRefreshAll}
            className="min-h-11 touch-manipulation rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-[#0B2239] ring-1 ring-red-200 select-none active:scale-[0.97]"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* PRIORIDAD 1 MÓVIL (< lg): Tarjeta accionable directa si hay Pagos SaaS o Complejos por vencer */}
      {(pagosPorValidar > 0 || complejosPorVencer > 0) && (
        <section
          aria-label="Atención prioritaria SaaS"
          className="overflow-hidden rounded-2xl border-2 border-[#F59E0B] bg-white shadow-[0_6px_18px_rgba(245,158,11,0.12)] lg:hidden"
        >
          {pagosPorValidar > 0 ? (
            <div className="p-4">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-950 ring-1 ring-[#F59E0B]/40">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full bg-[#F59E0B]"
                />
                <span>Por validar</span>
              </span>
              <p className="tabular-nums mt-2 text-lg leading-snug font-extrabold text-[#0B2239]">
                {pagosPorValidar}{" "}
                {pagosPorValidar === 1
                  ? "solicitud SaaS esperando revisión"
                  : "solicitudes SaaS esperando revisión"}
              </p>
              <Link
                href="/admin/pagos-saas?tab=solicitudes"
                className="mt-3 flex min-h-11 w-full touch-manipulation items-center justify-center gap-1.5 rounded-xl bg-[#0B2239] px-4 py-2.5 text-sm font-bold text-white transition-[background-color,transform] duration-150 ease-out select-none hover:bg-[#124696] active:scale-[0.97] motion-reduce:transform-none"
              >
                <span>Validar pagos SaaS</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          ) : (
            <Link
              href="/admin/complejos"
              className="flex min-h-14 touch-manipulation items-center justify-between gap-3 p-4 transition-colors select-none hover:bg-amber-50/40 active:bg-amber-50"
            >
              <div className="min-w-0">
                <span className="text-[11px] font-extrabold tracking-wide text-amber-900 uppercase">
                  Vigencias próximas
                </span>
                <p className="tabular-nums mt-0.5 text-base font-extrabold text-[#0B2239]">
                  {complejosPorVencer}{" "}
                  {complejosPorVencer === 1
                    ? "complejo vence en 7 días"
                    : "complejos vencen en 7 días"}
                </p>
              </div>
              <ChevronRight
                className="h-5 w-5 shrink-0 text-[#0B2239]"
                aria-hidden="true"
              />
            </Link>
          )}

          {pagosPorValidar > 0 && complejosPorVencer > 0 && (
            <Link
              href="/admin/complejos"
              className="flex min-h-11 touch-manipulation items-center justify-between gap-2 border-t border-slate-100 bg-[#F8FAFC] px-4 py-2 text-xs font-bold text-[#0B2239] select-none hover:bg-slate-100"
            >
              <span className="tabular-nums truncate">
                {complejosPorVencer}{" "}
                {complejosPorVencer === 1
                  ? "complejo por vencer (7 días)"
                  : "complejos por vencer (7 días)"}
              </span>
              <span className="inline-flex shrink-0 items-center gap-0.5 text-[#124696]">
                <span>Ver</span>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </Link>
          )}
        </section>
      )}

      {/* PRIORIDAD 2 MÓVIL (< lg): 2 accesos directos táctiles lado a lado */}
      <section
        aria-label="Accesos rápidos móviles"
        className="grid grid-cols-2 gap-3 lg:hidden"
      >
        <Link
          href="/admin/complejos?nuevo=1"
          className="inline-flex min-h-12 touch-manipulation items-center justify-center gap-1.5 rounded-xl bg-[#16A34A] px-3 py-2.5 text-sm font-bold text-white shadow-2xs transition-[background-color,transform] duration-150 ease-out select-none hover:bg-[#15803D] active:scale-[0.97] motion-reduce:transform-none"
        >
          <Plus className="h-4 w-4 shrink-0 stroke-[2.5]" aria-hidden="true" />
          <span className="truncate">Nuevo complejo</span>
        </Link>

        <Link
          href="/admin/pagos-saas"
          className="inline-flex min-h-12 touch-manipulation items-center justify-center gap-1.5 rounded-xl bg-[#124696] px-3 py-2.5 text-sm font-bold text-white shadow-2xs transition-[background-color,transform] duration-150 ease-out select-none hover:bg-[#0B2239] active:scale-[0.97] motion-reduce:transform-none"
        >
          <Receipt className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">Pagos SaaS</span>
          {pagosPorValidar > 0 && (
            <span className="tabular-nums rounded-full bg-[#F59E0B] px-1.5 py-0.5 text-[10px] leading-none font-extrabold text-[#0B2239]">
              {pagosPorValidar}
            </span>
          )}
        </Link>
      </section>

      {isLoading ? (
        <ResumenSkeleton />
      ) : metricas ? (
        <div className="space-y-4 lg:space-y-5">
          {/* Grid KPI: 2x2 compacto en móvil, 4 en fila en PC */}
          <section
            aria-label="Indicadores principales"
            className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-5"
          >
            <article className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] sm:p-5">
              <div className="flex items-start justify-between gap-2">
                <span className="tabular-nums text-2xl font-extrabold tracking-tight text-[#0B2239] sm:text-[34px]">
                  {metricas.complejos.activa}
                </span>
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#DCFCE7] text-[#16A34A] sm:h-11 sm:w-11 sm:rounded-2xl">
                  <Building2 className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
                </div>
              </div>
              <p className="mt-2 text-xs font-semibold text-slate-600 sm:mt-3 sm:text-sm">
                Complejos activos
              </p>
            </article>

            <article className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] sm:p-5">
              <div className="flex items-start justify-between gap-2">
                <span className="tabular-nums text-2xl font-extrabold tracking-tight text-[#0B2239] sm:text-[34px]">
                  {metricas.complejos.prueba}
                </span>
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#124696] sm:h-11 sm:w-11 sm:rounded-2xl">
                  <FlaskConical className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
                </div>
              </div>
              <p className="mt-2 text-xs font-semibold text-slate-600 sm:mt-3 sm:text-sm">
                En prueba
              </p>
            </article>

            <article className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] sm:p-5">
              <div className="flex items-start justify-between gap-2">
                <span className="tabular-nums text-2xl font-extrabold tracking-tight text-[#0B2239] sm:text-[34px]">
                  {metricas.complejos.por_vencer_7_dias}
                </span>
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-[#F59E0B] sm:h-11 sm:w-11 sm:rounded-2xl">
                  <AlarmClock className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
                </div>
              </div>
              <p className="mt-2 text-xs font-semibold text-slate-600 sm:mt-3 sm:text-sm">
                Por vencer (7 d)
              </p>
            </article>

            <article className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] sm:p-5">
              <div className="flex items-start justify-between gap-2">
                <span className="tabular-nums text-2xl font-extrabold tracking-tight text-[#0B2239] sm:text-[34px]">
                  {metricas.reservas.total}
                </span>
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[#124696] sm:h-11 sm:w-11 sm:rounded-2xl">
                  <CalendarCheck2 className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
                </div>
              </div>
              <p className="mt-2 text-xs font-semibold text-slate-600 sm:mt-3 sm:text-sm">
                Reservas totales
              </p>
            </article>
          </section>

          {/* Tarjeta de Ingresos por suscripciones SaaS */}
          {metricas.ingresos_suscripciones && (
            <section
              aria-label="Ingresos por suscripciones"
              className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] sm:p-5"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#DCFCE7] text-[#16A34A] sm:h-11 sm:w-11 sm:rounded-2xl">
                    <Banknote className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold tracking-wide text-slate-500 uppercase">
                      Ingresos SaaS este mes
                    </p>
                    <p className="tabular-nums mt-0.5 text-xl font-extrabold text-[#0B2239] sm:text-2xl">
                      {formatSoles(
                        metricas.ingresos_suscripciones.mes_actual,
                        metricas.ingresos_suscripciones.moneda
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-2.5 text-xs sm:justify-end sm:border-t-0 sm:pt-0">
                  <div>
                    <span className="text-slate-500">Histórico: </span>
                    <strong className="tabular-nums font-bold text-[#0B2239]">
                      {formatSoles(
                        metricas.ingresos_suscripciones.total,
                        metricas.ingresos_suscripciones.moneda
                      )}
                    </strong>
                  </div>

                  <div className="flex items-center gap-2 text-slate-600">
                    <span className="rounded-lg bg-[#F8FAFC] px-2.5 py-1 ring-1 ring-slate-200/80">
                      Sedes:{" "}
                      <strong className="tabular-nums text-[#0B2239]">
                        {metricas.complejos.total}
                      </strong>
                    </span>
                    {(metricas.complejos.vencida > 0 ||
                      metricas.complejos.suspendida > 0) && (
                      <span className="rounded-lg bg-amber-50 px-2.5 py-1 font-semibold text-amber-900 ring-1 ring-[#F59E0B]/40">
                        Venc./Susp.:{" "}
                        <strong className="tabular-nums">
                          {metricas.complejos.vencida +
                            metricas.complejos.suspendida}
                        </strong>
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </section>
          )}
        </div>
      ) : null}
    </div>
  );
}
