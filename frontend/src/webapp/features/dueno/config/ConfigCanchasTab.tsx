"use client";

import {
  AlertCircle,
  CheckCircle2,
  Home,
  LayoutGrid,
  Lightbulb,
  Loader2,
  Pencil,
  Plus,
} from "lucide-react";
import { useRef, useState } from "react";
import { DUENO_CACHE_KEYS } from "@/webapp/api/dueno";
import {
  getDuenoCanchas,
  resolvePublicMediaUrl,
  updateDuenoCancha,
} from "@/webapp/api/duenoConfig";
import type { ReactNode } from "react";
import { useSedeActiva } from "@/webapp/features/dueno/sedes/SedeActivaContext";
import { PlanQuotaBanner, planQuotaError, usePlanQuota } from "./PlanQuotaBanner";
import { useSwrResource } from "@/webapp/api/useSwrResource";
import { CanchaFormDrawer } from "@/webapp/features/dueno/config/CanchaFormDrawer";
import {
  formatModalidadLabel,
  formatSuperficieLabel,
} from "@/webapp/features/dueno/config/configTabs";
import { useTransientBanner } from "@/webapp/hooks/useTransientBanner";
import { ApiClientError, isAbortError } from "@/webapp/types/api";
import type { DuenoCanchaItem } from "@/webapp/types/dueno";

export function ConfigCanchasTab() {
  const { actualizarResumen } = useSedeActiva();
  const quota = usePlanQuota("LIMITE_PLAN_CANCHAS");
  const canchasSwr = useSwrResource(DUENO_CACHE_KEYS.canchas, getDuenoCanchas);
  const canchas = canchasSwr.data ?? [];
  const activasCount = canchas.filter((c) => c.activa).length;

  const { feedbackBanner, showTransientBanner } = useTransientBanner(5_000);
  const toggles = useRef(new Set<string>());

  const [togglingIds, setTogglingIds] = useState<ReadonlySet<string>>(new Set());
  const [toggleError, setToggleError] = useState<ReactNode>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingCancha, setEditingCancha] = useState<DuenoCanchaItem | null>(
    null
  );

  const handleOpenCreate = () => {
    setEditingCancha(null);
    setDrawerOpen(true);
  };

  const handleOpenEdit = (cancha: DuenoCanchaItem) => {
    if (toggles.current.has(cancha.id)) return;
    setEditingCancha(cancha);
    setDrawerOpen(true);
  };

  const handleToggleActiva = async (cancha: DuenoCanchaItem) => {
    if (toggles.current.has(cancha.id) || (drawerOpen && editingCancha?.id === cancha.id)) {
      return;
    }

    const nextActiva = !cancha.activa;
    setToggleError(null);
    toggles.current.add(cancha.id);
    setTogglingIds(new Set(toggles.current));

    try {
      await updateDuenoCancha(cancha.id, { activa: nextActiva });
      void actualizarResumen();
      showTransientBanner(
        nextActiva
          ? `"${cancha.nombre}" activada para recibir reservas.`
          : `"${cancha.nombre}" marcada como inactiva.`
      );
    } catch (err: unknown) {
      if (isAbortError(err)) {
        return;
      }
      if (err instanceof ApiClientError) {
        const missingDetail = err.requisitosFaltantes[0]?.mensaje;
        setToggleError(
          planQuotaError(err) ?? (missingDetail ? `${err.message}: ${missingDetail}` : err.message)
        );
      } else {
        setToggleError(
          "No se pudo cambiar el estado de la cancha. Inténtalo de nuevo."
        );
      }
    } finally {
      toggles.current.delete(cancha.id);
      setTogglingIds(new Set(toggles.current));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="tabular-nums text-lg font-bold text-[#111827] sm:text-xl">
            Tus canchas ({activasCount}{" "}
            {activasCount === 1 ? "activa" : "activas"})
          </h2>
          <p className="mt-0.5 text-xs text-[#6B7280] sm:text-sm">
            Registra cada cancha con su formato real para habilitar turnos y
            tarifas.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenCreate}
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[#16A34A] px-4 py-2.5 text-sm font-bold text-white shadow-2xs transition-colors hover:bg-[#15803D]"
        >
          <Plus className="h-4 w-4 stroke-[2.5]" />
          <span>Nueva cancha</span>
        </button>
      </div>

      <PlanQuotaBanner quota={quota} />

      {feedbackBanner && (
        <output className="flex items-center gap-2.5 rounded-2xl border border-[#16A34A]/30 bg-[#DCFCE7] px-4 py-3 text-sm font-semibold text-[#16A34A]">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>{feedbackBanner}</span>
        </output>
      )}

      {(toggleError || canchasSwr.error) && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-[#DC2626]/30 bg-[#FEF2F2] p-4 text-sm font-medium text-[#DC2626]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{toggleError ?? canchasSwr.error?.message}</span>
        </div>
      )}

      {canchasSwr.isLoading ? (
        <div
          aria-busy="true"
          className="grid grid-cols-1 gap-4 md:grid-cols-2"
        >
          {[0, 1].map((idx) => (
            <div
              key={idx}
              className="h-56 animate-pulse rounded-2xl border border-[#E5E7EB] bg-white"
            />
          ))}
        </div>
      ) : canchas.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-[#CBD5E1] bg-white px-5 py-12 text-center shadow-[0_1px_3px_rgba(11,34,57,0.03)]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#DCFCE7] text-[#16A34A]">
            <LayoutGrid className="h-6 w-6" />
          </div>
          <h3 className="mt-3 text-base font-bold text-[#111827]">
            Aún no has registrado ninguna cancha
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[#6B7280] sm:text-sm">
            Necesitas al menos una cancha activa
            para configurar tarifas y publicar tu complejo.
          </p>
          <button
            type="button"
            onClick={handleOpenCreate}
            className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-5 py-2.5 text-sm font-bold text-white shadow-2xs transition-colors hover:bg-[#15803D]"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            <span>Crear mi primera cancha</span>
          </button>
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {canchas.map((cancha) => {
            const photoSrc = resolvePublicMediaUrl(cancha.foto_url);
            const isToggling = togglingIds.has(cancha.id);

            return (
              <article
                key={cancha.id}
                className={`overflow-hidden rounded-2xl border bg-white shadow-[0_1px_3px_rgba(11,34,57,0.04)] transition-opacity ${
                  cancha.activa
                    ? "border-[#E5E7EB]"
                    : "border-[#E5E7EB] opacity-80"
                }`}
              >
                {photoSrc ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={photoSrc}
                    alt={cancha.nombre}
                    loading="lazy"
                    className="aspect-[16/9] w-full object-cover"
                  />
                ) : (
                  <div className="relative flex aspect-[16/9] w-full items-center justify-center overflow-hidden bg-gradient-to-br from-[#0B2239] via-[#124696] to-[#16A34A]/85 p-4 text-white">
                    <div
                      aria-hidden="true"
                      className="h-24 w-40 rounded-lg border-2 border-white/25"
                    />
                    <span className="absolute bottom-2.5 left-3 rounded-lg bg-[#0B2239]/70 px-2.5 py-1 text-[11px] font-bold tracking-wide text-white backdrop-blur-xs">
                      {formatModalidadLabel(cancha.modalidad)}
                    </span>
                  </div>
                )}

                <div className="p-4 sm:p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="truncate text-base font-bold text-[#111827]">
                        {cancha.nombre}
                      </h3>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-xs font-bold text-[#16A34A]">
                          {formatModalidadLabel(cancha.modalidad)}
                        </span>
                        <span className="inline-flex items-center rounded-full border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 py-0.5 text-xs font-semibold text-[#111827]">
                          {formatSuperficieLabel(cancha.superficie)}
                        </span>
                        {cancha.iluminacion && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                            <Lightbulb className="h-3 w-3 text-[#124696]" />
                            <span>LED</span>
                          </span>
                        )}
                        {cancha.techada && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#EFF6FF] px-2.5 py-0.5 text-xs font-semibold text-[#124696]">
                            <Home className="h-3 w-3" />
                            <span>Techada</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E7EB] pt-3.5">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={cancha.activa}
                      disabled={isToggling}
                      onClick={() => {
                        void handleToggleActiva(cancha);
                      }}
                      className="inline-flex min-h-11 items-center gap-2.5 rounded-xl pr-2 text-xs font-bold text-[#111827] disabled:opacity-60"
                    >
                      <span
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                          cancha.activa ? "bg-[#16A34A]" : "bg-[#CBD5E1]"
                        }`}
                      >
                        <span
                          className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                            cancha.activa ? "translate-x-5" : "translate-x-0.5"
                          }`}
                        />
                      </span>
                      <span
                        className={
                          cancha.activa ? "text-[#16A34A]" : "text-[#6B7280]"
                        }
                      >
                        {isToggling ? (
                          <Loader2 className="inline h-3.5 w-3.5 animate-spin" />
                        ) : cancha.activa ? (
                          "Activa"
                        ) : (
                          "Inactiva"
                        )}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleOpenEdit(cancha)}
                      disabled={isToggling}
                      className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2 text-xs font-bold text-[#124696] transition-colors hover:bg-[#F8FAFC]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Editar</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {drawerOpen && (
        <CanchaFormDrawer
          key={editingCancha?.id ?? "new"}
          open={drawerOpen}
          cancha={editingCancha}
          nextSuggestedOrder={Math.min(32767, canchas.reduce((max, item) => Math.max(max, item.orden), -1) + 1)}
          onClose={() => setDrawerOpen(false)}
          onSaved={showTransientBanner}
        />
      )}
    </div>
  );
}
