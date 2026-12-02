"use client";

import { AlertCircle, Loader2, RefreshCw, Rocket } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { publishDuenoComplejo } from "@/webapp/api/dueno";
import { ChecklistRn03List } from "@/webapp/features/dueno/components/ChecklistRn03List";
import { DuenoSuscripcionCard } from "@/webapp/features/dueno/components/DuenoSuscripcionCard";
import {
  buildRn03Checklist,
  formatComplejoHeading,
} from "@/webapp/features/dueno/lib/duenoInicioHelpers";
import { useSubmitLock } from "@/webapp/hooks/useSubmitLock";
import {
  ApiClientError,
  isAbortError,
  type RequisitoPublicacion,
} from "@/webapp/types/api";
import type { DuenoComplejoPerfil } from "@/webapp/types/dueno";

interface DuenoBorradorViewProps {
  complejo: DuenoComplejoPerfil;
  fotosCount: number;
  fotosLoaded: boolean;
  fotosErrorMessage: string | null;
  isRefreshing: boolean;
  onRefreshAll: () => void;
  onPublishedSuccess: () => void;
}

export function DuenoBorradorView({
  complejo,
  fotosCount,
  fotosLoaded,
  fotosErrorMessage,
  isRefreshing,
  onRefreshAll,
  onPublishedSuccess,
}: DuenoBorradorViewProps) {
  const heading = formatComplejoHeading(complejo);
  const checklist = buildRn03Checklist(complejo, fotosCount, fotosLoaded);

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
      await publishDuenoComplejo(controller.signal);
      if (controller.signal.aborted) {
        return;
      }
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
  const helperButtonMessage =
    complejo.estado_suscripcion !== "ACTIVA" &&
    complejo.estado_suscripcion !== "PRUEBA"
      ? "Necesitas una suscripción activa o en prueba para publicar tu complejo."
      : pendingStepsCount > 0
        ? `Completa ${pendingStepsCount === 1 ? "el paso pendiente" : `los ${pendingStepsCount} pasos pendientes`} para habilitar la publicación.`
        : "Todo listo. Al publicar, tu complejo aparecerá en el buscador de jugadores.";

  const publishButton = (
    <div>
      <button
        type="button"
        onClick={() => {
          void handlePublish();
        }}
        disabled={!checklist.canPublish || publishing}
        className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-base font-bold transition-colors ${
          checklist.canPublish
            ? "bg-[#10B981] text-white shadow-xs hover:bg-[#059669] active:scale-[0.99] disabled:opacity-70"
            : "cursor-not-allowed bg-[#E2E8F0] text-[#64748B]"
        }`}
      >
        {publishing ? (
          <Loader2 className="h-5 w-5 animate-spin" />
        ) : (
          <Rocket className="h-5 w-5" />
        )}
        <span>{publishing ? "Publicando complejo..." : "Publicar complejo"}</span>
      </button>
      <p className="mt-2 text-center text-xs leading-relaxed text-[#64748B]">
        {helperButtonMessage}
      </p>
    </div>
  );

  return (
    <div className="space-y-5 lg:space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
              {heading.fullTitle}
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D97706]/45 bg-[#FFFBEB] px-3 py-1 text-xs font-bold text-[#B45309]">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-[#D97706]"
              />
              <span>Borrador · No visible</span>
            </span>
          </div>
          <p className="mt-1 text-sm text-[#475569]">
            Tu sede aún no aparece en el catálogo público de jugadores.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefreshAll}
          disabled={isRefreshing}
          aria-label="Actualizar estado de configuración"
          title="Actualizar estado"
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-[#E2E8F0] bg-white px-3 text-xs font-semibold text-[#475569] shadow-2xs transition-colors hover:bg-[#F8FAFC] hover:text-[#0F172A] disabled:opacity-60"
        >
          <RefreshCw
            className={`h-4 w-4 ${isRefreshing ? "animate-spin text-[#1E40AF]" : ""}`}
          />
          <span className="ml-2 hidden sm:inline">Actualizar</span>
        </button>
      </header>

      {fotosErrorMessage && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#D97706] bg-[#FFFBEB] px-4 py-3 text-xs font-medium text-[#92400E]"
        >
          <span>
            No pudimos verificar la galería de fotos ({fotosErrorMessage}).
          </span>
          <button
            type="button"
            onClick={onRefreshAll}
            className="min-h-11 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] ring-1 ring-[#D97706]/40 hover:bg-slate-50"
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
        className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] sm:p-6 lg:p-7"
      >
        <div className="lg:grid lg:grid-cols-12 lg:items-start lg:gap-8">
          <div className="flex flex-col justify-between lg:col-span-5">
            <div>
              <h2
                id="rn03-heading"
                className="text-lg leading-snug font-bold text-[#0F172A] sm:text-xl"
              >
                Completa tu configuración para empezar a recibir reservas
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">
                Revisa cada paso obligatorio antes de poner tus canchas en línea.
              </p>

              <div className="mt-5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="tabular-nums font-bold text-[#0F172A]">
                    {checklist.completedCount} de {checklist.totalCount} pasos
                    completados
                  </span>
                  <span className="tabular-nums text-xs font-bold text-[#059669]">
                    {checklist.progressPercent}%
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-valuenow={checklist.completedCount}
                  aria-valuemin={0}
                  aria-valuemax={checklist.totalCount}
                  aria-label="Progreso de configuración del complejo"
                  className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]"
                >
                  <div
                    className="h-full rounded-full bg-[#10B981] transition-all duration-300"
                    style={{ width: `${checklist.progressPercent}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="mt-6 hidden space-y-4 lg:block">
              {publishButton}
              <DuenoSuscripcionCard complejo={complejo} />
            </div>
          </div>

          <div className="mt-5 lg:col-span-7 lg:mt-0">
            <ChecklistRn03List
              steps={checklist.steps}
              showOptionalCobrosNote={checklist.showOptionalCobrosNote}
            />
            <div className="mt-5 lg:hidden">{publishButton}</div>
          </div>
        </div>
      </section>

      <div className="lg:hidden">
        <DuenoSuscripcionCard complejo={complejo} />
      </div>
    </div>
  );
}
