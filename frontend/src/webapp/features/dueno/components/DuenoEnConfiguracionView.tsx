"use client";

import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronRight,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Rocket,
  ShieldAlert,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { publishDuenoComplejo } from "@/webapp/api/dueno";
import { ChecklistRn03List } from "@/webapp/features/dueno/components/ChecklistRn03List";
import { DuenoSuscripcionCard } from "@/webapp/features/dueno/components/DuenoSuscripcionCard";
import {
  buildRn03Checklist,
  deriveSuscripcionInfo,
  formatComplejoHeading,
} from "@/webapp/features/dueno/lib/duenoInicioHelpers";
import { useSedeActiva } from "@/webapp/features/dueno/sedes/SedeActivaContext";
import { useSubmitLock } from "@/webapp/hooks/useSubmitLock";
import {
  ApiClientError,
  isAbortError,
  type RequisitoPublicacion,
} from "@/webapp/types/api";
import type { DuenoComplejoPerfil } from "@/webapp/types/dueno";

interface DuenoEnConfiguracionViewProps {
  complejo: DuenoComplejoPerfil;
  fotosCount: number;
  fotosLoaded: boolean;
  fotosErrorMessage: string | null;
  isRefreshing: boolean;
  onRefreshAll: () => void;
  onPublishedSuccess: () => void;
}

export function DuenoEnConfiguracionView({
  complejo,
  fotosCount,
  fotosLoaded,
  fotosErrorMessage,
  isRefreshing,
  onRefreshAll,
  onPublishedSuccess,
}: DuenoEnConfiguracionViewProps) {
  const { actualizarResumen } = useSedeActiva();
  const heading = formatComplejoHeading(complejo);
  const checklist = buildRn03Checklist(complejo);
  const suscripcion = deriveSuscripcionInfo(complejo);
  const suscripcionRequiresAttention =
    suscripcion.tone === "amber" || suscripcion.tone === "danger";

  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [missingRequirements, setMissingRequirements] = useState<
    RequisitoPublicacion[]
  >([]);

  const acquirePublish = useSubmitLock();
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handlePublish = async () => {
    if (!checklist.canPublish) {
      return;
    }

    const release = acquirePublish();
    if (!release) {
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setPublishing(true);
    setPublishError(null);
    setMissingRequirements([]);

    try {
      await publishDuenoComplejo();
      void actualizarResumen();
      onPublishedSuccess();
    } catch (err: unknown) {
      if (controller.signal.aborted || isAbortError(err)) {
        return;
      }
      if (err instanceof ApiClientError) {
        if (err.requisitosFaltantes.length > 0) {
          setMissingRequirements(err.requisitosFaltantes);
        }
        setPublishError(err.message);
      } else {
        setPublishError(
          "No se pudo publicar el complejo. Verifica tu conexión e inténtalo de nuevo."
        );
      }
    } finally {
      release();
      if (!controller.signal.aborted) {
        setPublishing(false);
      }
    }
  };

  const pendingStepsCount = checklist.totalCount - checklist.completedCount;
  const nextPendingStep = checklist.steps.find((step) => !step.ready) ?? null;

  const helperButtonMessage =
    pendingStepsCount > 0
      ? `Completa ${
          pendingStepsCount === 1
            ? "el paso pendiente"
            : `los ${pendingStepsCount} pasos pendientes`
        } para habilitar la publicación.`
      : checklist.canPublish
        ? "Todo listo. Al publicar, tu complejo aparecerá en el buscador de jugadores."
        : "Actualiza el checklist para verificar el estado de publicación.";

  const publishButton = (
    <div>
      <button
        type="button"
        onClick={() => {
          void handlePublish();
        }}
        disabled={!checklist.canPublish || publishing}
        className={`flex min-h-12 w-full touch-manipulation items-center justify-center gap-2 rounded-xl px-5 py-3 text-base font-bold transition-[background-color,transform] duration-150 ease-out select-none motion-reduce:transform-none ${
          checklist.canPublish
            ? "bg-[#16A34A] text-white shadow-xs hover:bg-[#15803D] active:scale-[0.97] disabled:opacity-70"
            : "cursor-not-allowed bg-[#E5E7EB] text-[#6B7280]"
        }`}
      >
        {publishing ? (
          <Loader2 className="h-5 w-5 animate-spin" />
        ) : (
          <Rocket className="h-5 w-5" />
        )}
        <span>{publishing ? "Publicando complejo..." : "Publicar complejo"}</span>
      </button>
      <p className="mt-2 text-center text-xs leading-relaxed text-[#6B7280]">
        {helperButtonMessage}
      </p>
    </div>
  );

  return (
    <div>
      {/* =====================================================================
          EXPERIENCIA MÓVIL GUIADA POR PRIORIDAD (< lg / 390px)
          ===================================================================== */}
      <div className="space-y-4 lg:hidden">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="truncate text-xl font-extrabold tracking-tight text-[#0B2239]">
              Activa tu sede
            </h1>
            <p className="truncate text-xs font-medium text-slate-500">
              Completa los pasos para recibir reservas
            </p>
          </div>

          <button
            type="button"
            onClick={onRefreshAll}
            disabled={isRefreshing}
            aria-label="Actualizar estado de configuración"
            className="inline-flex min-h-11 min-w-11 shrink-0 touch-manipulation items-center justify-center rounded-xl border border-slate-200/80 bg-white text-slate-600 transition-[background-color,transform] duration-150 ease-out select-none hover:bg-slate-50 active:scale-[0.97] disabled:opacity-60 motion-reduce:transform-none"
          >
            <RefreshCw
              className={`h-4 w-4 ${
                isRefreshing ? "animate-spin text-[#124696]" : ""
              }`}
            />
          </button>
        </div>

        {suscripcionRequiresAttention && (
          <Link
            href="/dueno/plan"
            className={`flex min-h-11 touch-manipulation items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold select-none active:scale-[0.98] ${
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
            <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
        )}

        {fotosErrorMessage && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 rounded-xl border border-[#F59E0B] bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-950"
          >
            <span>No pudimos verificar tus fotos ({fotosErrorMessage}).</span>
            <button
              type="button"
              onClick={onRefreshAll}
              className="min-h-10 shrink-0 rounded-lg bg-white px-3 text-xs font-bold text-[#0B2239] ring-1 ring-[#F59E0B]/40"
            >
              Reintentar
            </button>
          </div>
        )}

        {publishError && (
          <div
            role="alert"
            className="rounded-2xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-700"
          >
            <div className="flex items-start gap-2 font-bold">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{publishError}</span>
            </div>
            {missingRequirements.length > 0 && (
              <ul className="mt-1.5 list-disc space-y-0.5 pl-6 text-red-800">
                {missingRequirements.map((req) => (
                  <li key={req.codigo}>{req.mensaje}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Barra de progreso nítida */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="tabular-nums font-bold text-[#0B2239]">
              {checklist.completedCount} de {checklist.totalCount} pasos listos
            </span>
            <span className="tabular-nums text-xs font-extrabold text-[#16A34A]">
              {checklist.progressPercent}%
            </span>
          </div>
          <div
            role="progressbar"
            aria-valuenow={checklist.completedCount}
            aria-valuemin={0}
            aria-valuemax={checklist.totalCount}
            aria-label="Progreso de configuración del complejo"
            className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100"
          >
            <div
              className="h-full rounded-full bg-[#16A34A] transition-all duration-300 motion-reduce:transition-none"
              style={{ width: `${checklist.progressPercent}%` }}
            />
          </div>
        </div>

        {/* 1 sola tarjeta protagonista con el siguiente paso exacto o botón Publicar */}
        {checklist.canPublish ? (
          <section className="rounded-2xl border border-[#16A34A]/35 bg-[#DCFCE7]/55 p-4">
            <p className="text-xs font-extrabold tracking-wide text-[#16A34A] uppercase">
              Todo obligatorio listo
            </p>
            <p className="mt-1 text-base font-extrabold text-[#0B2239]">
              Tu complejo ya puede salir en línea
            </p>
            <div className="mt-3">{publishButton}</div>
          </section>
        ) : nextPendingStep ? (
          <section
            aria-label="Siguiente paso recomendado"
            className="rounded-2xl bg-[#0B2239] p-4 text-white shadow-[0_8px_22px_rgba(11,34,57,0.16)]"
          >
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-[#F59E0B] uppercase">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-[#F59E0B]"
              />
              <span>Siguiente paso ({nextPendingStep.stepNumber}/{checklist.totalCount})</span>
            </span>
            <h2 className="mt-1.5 text-lg leading-snug font-extrabold text-white">
              {nextPendingStep.title}
            </h2>
            <p className="mt-1 text-xs text-slate-300">
              {nextPendingStep.helperText}
            </p>
            <Link
              href={nextPendingStep.href}
              className="mt-3.5 flex min-h-11 w-full touch-manipulation items-center justify-center gap-1.5 rounded-xl bg-[#16A34A] px-4 py-2.5 text-sm font-bold text-white transition-[background-color,transform] duration-150 ease-out select-none hover:bg-[#15803D] active:scale-[0.97] motion-reduce:transform-none"
            >
              <span>Completar ahora</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </section>
        ) : null}

        {/* Lista compacta estilo iOS (inset grouped) con todos los pasos + fotos */}
        <section aria-label="Pasos de configuración">
          <p className="mb-2 px-1 text-xs font-bold tracking-wide text-slate-500 uppercase">
            Checklist de publicación
          </p>
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
            {checklist.steps.map((step) => (
              <li key={step.id}>
                <Link
                  href={step.href}
                  className="flex min-h-13 touch-manipulation items-center justify-between gap-3 px-4 py-2.5 transition-colors select-none hover:bg-slate-50 active:bg-slate-100/70"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      aria-hidden="true"
                      className={`tabular-nums flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                        step.ready
                          ? "bg-[#16A34A] text-white"
                          : "border border-slate-300 bg-[#F8FAFC] text-slate-600"
                      }`}
                    >
                      {step.ready ? (
                        <Check className="h-3.5 w-3.5 stroke-[2.8]" />
                      ) : (
                        step.stepNumber
                      )}
                    </span>
                    <span className="truncate text-sm font-semibold text-[#0B2239]">
                      {step.title}
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        step.ready
                          ? "bg-[#DCFCE7] text-[#16A34A]"
                          : "bg-amber-50 text-amber-900"
                      }`}
                    >
                      {step.ready ? "Listo" : "Falta"}
                    </span>
                    <ChevronRight
                      className="h-4 w-4 text-slate-400"
                      aria-hidden="true"
                    />
                  </div>
                </Link>
              </li>
            ))}

            <li>
              <Link
                href="/dueno/config?tab=fotos"
                className="flex min-h-13 touch-manipulation items-center justify-between gap-3 px-4 py-2.5 transition-colors select-none hover:bg-slate-50 active:bg-slate-100/70"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    aria-hidden="true"
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                      fotosLoaded && fotosCount > 0
                        ? "bg-[#16A34A] text-white"
                        : "bg-slate-100 text-[#124696]"
                    }`}
                  >
                    {fotosLoaded && fotosCount > 0 ? (
                      <Check className="h-3.5 w-3.5 stroke-[2.8]" />
                    ) : (
                      <ImageIcon className="h-3.5 w-3.5" />
                    )}
                  </span>
                  <span className="truncate text-sm font-semibold text-[#0B2239]">
                    Fotos del complejo
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="tabular-nums text-xs font-semibold text-slate-500">
                    {fotosLoaded && fotosCount > 0
                      ? `${fotosCount} ${fotosCount === 1 ? "foto" : "fotos"}`
                      : "Recomendado"}
                  </span>
                  <ChevronRight
                    className="h-4 w-4 text-slate-400"
                    aria-hidden="true"
                  />
                </div>
              </Link>
            </li>
          </ul>
        </section>

        {!checklist.canPublish && publishButton}
      </div>

      {/* =====================================================================
          EXPERIENCIA DE ESCRITORIO INTACTA (lg: / 1440px)
          ===================================================================== */}
      <div className="hidden space-y-5 lg:block lg:space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-[#111827] sm:text-3xl">
                {heading.fullTitle}
              </h1>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full bg-slate-500"
                />
                <span>En configuración</span>
              </span>
            </div>
            <p className="mt-1 text-sm text-[#6B7280]">
              Tu sede aún no aparece en el catálogo público de jugadores.
            </p>
          </div>

          <button
            type="button"
            onClick={onRefreshAll}
            disabled={isRefreshing}
            aria-label="Actualizar estado de configuración"
            title="Actualizar estado"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-[#E5E7EB] bg-white px-3 text-xs font-semibold text-[#6B7280] shadow-2xs transition-colors hover:bg-[#F8FAFC] hover:text-[#111827] disabled:opacity-60"
          >
            <RefreshCw
              className={`h-4 w-4 ${
                isRefreshing ? "animate-spin text-[#124696]" : ""
              }`}
            />
            <span className="ml-2 hidden sm:inline">Actualizar</span>
          </button>
        </header>

        {fotosErrorMessage && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#F59E0B] bg-[#FEF3C7] px-4 py-3 text-xs font-medium text-[#92400E]"
          >
            <span>
              No pudimos verificar la galería de fotos ({fotosErrorMessage}).
            </span>
            <button
              type="button"
              onClick={onRefreshAll}
              className="min-h-11 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-[#111827] ring-1 ring-[#F59E0B]/50 hover:bg-slate-50"
            >
              Reintentar
            </button>
          </div>
        )}

        {publishError && (
          <div
            role="alert"
            className="rounded-2xl border border-[#FECDD3] bg-[#FFF1F2] p-4 text-sm text-[#DC2626]"
          >
            <div className="flex items-start gap-2.5 font-semibold">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{publishError}</span>
            </div>
            {missingRequirements.length > 0 && (
              <ul className="mt-2 list-disc space-y-1 pl-7 text-xs text-[#991B1B]">
                {missingRequirements.map((req) => (
                  <li key={req.codigo}>{req.mensaje}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        <section
          aria-labelledby="rn03-heading"
          className="rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-[0_1px_3px_rgba(11,34,57,0.04)] sm:p-6 lg:p-7"
        >
          <div className="lg:grid lg:grid-cols-12 lg:items-start lg:gap-8">
            <div className="flex flex-col justify-between lg:col-span-5">
              <div>
                <h2
                  id="rn03-heading"
                  className="text-lg leading-snug font-bold text-[#111827] sm:text-xl"
                >
                  Completa tu configuración para empezar a recibir reservas
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-[#6B7280]">
                  Revisa cada paso obligatorio antes de poner tus canchas en
                  línea.
                </p>

                <div className="mt-5 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-4">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="tabular-nums font-bold text-[#111827]">
                      {checklist.completedCount} de {checklist.totalCount} pasos
                      completados
                    </span>
                    <span className="tabular-nums text-xs font-bold text-[#16A34A]">
                      {checklist.progressPercent}%
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-valuenow={checklist.completedCount}
                    aria-valuemin={0}
                    aria-valuemax={checklist.totalCount}
                    aria-label="Progreso de configuración del complejo"
                    className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-[#E5E7EB]"
                  >
                    <div
                      className="h-full rounded-full bg-[#16A34A] transition-all duration-300"
                      style={{ width: `${checklist.progressPercent}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="mt-6 space-y-4">
                {publishButton}
                <DuenoSuscripcionCard complejo={complejo} />
              </div>
            </div>

            <div className="mt-5 lg:col-span-7 lg:mt-0">
              <ChecklistRn03List
                steps={checklist.steps}
                showOptionalCobrosNote={checklist.showOptionalCobrosNote}
              />
              <Link
                href="/dueno/config?tab=fotos"
                className="mt-3 flex min-h-11 items-center justify-between gap-2 rounded-xl border border-[#6B7280]/25 bg-white px-3.5 py-2.5 text-sm font-semibold text-[#124696]"
              >
                Fotos del complejo
                <span className="text-xs text-[#6B7280]">
                  {fotosLoaded && fotosCount > 0
                    ? `${fotosCount} ${
                        fotosCount === 1 ? "foto cargada" : "fotos cargadas"
                      }`
                    : "Recomendado"}
                </span>
              </Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
