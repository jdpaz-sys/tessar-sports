"use client";

import { AlertCircle, CheckCircle2, Coins, Info, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { DUENO_CACHE_KEYS } from "@/webapp/api/dueno";
import { getDuenoCanchas } from "@/webapp/api/duenoConfig";
import { deleteDuenoTarifa, getAllDuenoTarifas, updateDuenoTarifa } from "@/webapp/api/duenoHorariosTarifas";
import { useSedeActiva } from "@/webapp/features/dueno/sedes/SedeActivaContext";
import { useSwrResource } from "@/webapp/api/useSwrResource";
import { DuenoErrorState } from "@/webapp/features/dueno/components/DuenoInicioSkeleton";
import {
  formatFranjaHoraria,
  getDiaLabel,
  getTarifaBadgeMeta,
  sortTarifasVisual,
  type TarifaBadgeTone,
} from "@/webapp/features/dueno/config/horariosTarifasHelpers";
import { TarifaFormDrawer } from "@/webapp/features/dueno/config/TarifaFormDrawer";
import { useTransientBanner } from "@/webapp/hooks/useTransientBanner";
import { formatSoles } from "@/webapp/lib/peruFormat";
import { ApiClientError, isAbortError } from "@/webapp/types/api";
import type { DuenoCanchaItem, DuenoTarifaFranjaItem } from "@/webapp/types/dueno";

const BADGE_STYLES: Record<TarifaBadgeTone, string> = {
  green: "border-[#16A34A]/25 bg-[#DCFCE7] text-[#16A34A]",
  blue: "border-[#124696]/20 bg-[#EFF6FF] text-[#124696]",
  amber: "border-slate-200 bg-slate-100 text-slate-700",
};

function formatApiError(err: unknown, fallback: string): string {
  if (err instanceof ApiClientError) {
    const detail = err.requisitosFaltantes[0]?.mensaje;
    return detail ? `${err.message}: ${detail}` : err.message;
  }
  return fallback;
}

export function ConfigTarifasTab() {
  const { actualizarResumen } = useSedeActiva();
  const tarifasSwr = useSwrResource(DUENO_CACHE_KEYS.tarifas, getAllDuenoTarifas);
  const canchasSwr = useSwrResource(DUENO_CACHE_KEYS.canchas, getDuenoCanchas);

  const tarifas = useMemo(() => tarifasSwr.data ?? [], [tarifasSwr.data]);
  const canchas = useMemo(() => canchasSwr.data ?? [], [canchasSwr.data]);

  const { feedbackBanner, showTransientBanner } = useTransientBanner(5_000);
  const busyIdsRef = useRef(new Set<string>());

  const [scopeFilter, setScopeFilter] = useState<string>("ALL");
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(new Set());
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingTarifa, setEditingTarifa] = useState<DuenoTarifaFranjaItem | null>(null);

  const canchasById = useMemo(() => {
    const map = new Map<string, DuenoCanchaItem>();
    for (const c of canchas) map.set(c.id, c);
    return map;
  }, [canchas]);

  const hasGeneralTarifas = useMemo(() => tarifas.some((item) => item.cancha_id === null), [tarifas]);

  const effectiveScope =
    scopeFilter === "GENERAL" && !hasGeneralTarifas
      ? "ALL"
      : scopeFilter !== "ALL" && scopeFilter !== "GENERAL" && !canchasById.has(scopeFilter)
        ? "ALL"
        : scopeFilter;

  const visibleTarifas = useMemo(() => {
    const filtered = tarifas.filter((item) => {
      if (effectiveScope === "ALL") return true;
      if (effectiveScope === "GENERAL") return item.cancha_id === null;
      return item.cancha_id === effectiveScope;
    });
    return sortTarifasVisual(filtered);
  }, [effectiveScope, tarifas]);

  const markBusy = (id: string, active: boolean) => {
    if (active) busyIdsRef.current.add(id);
    else busyIdsRef.current.delete(id);
    setBusyIds(new Set(busyIdsRef.current));
  };

  const handleOpenCreate = () => {
    setActionError(null);
    setEditingTarifa(null);
    setDrawerOpen(true);
  };

  const handleOpenEdit = (tarifa: DuenoTarifaFranjaItem) => {
    if (busyIdsRef.current.has(tarifa.id)) return;
    setActionError(null);
    setConfirmDeleteId(null);
    setEditingTarifa(tarifa);
    setDrawerOpen(true);
  };

  const handleToggleActiva = async (tarifa: DuenoTarifaFranjaItem) => {
    if (busyIdsRef.current.has(tarifa.id)) return;
    setActionError(null);
    markBusy(tarifa.id, true);
    const nextActiva = !tarifa.activa;
    try {
      await updateDuenoTarifa(tarifa.id, { activa: nextActiva });
      void actualizarResumen();
      showTransientBanner(nextActiva ? "Tarifa activada." : "Tarifa marcada como inactiva.");
    } catch (err: unknown) {
      if (!isAbortError(err)) setActionError(formatApiError(err, "No se pudo actualizar el estado de la tarifa."));
    } finally {
      markBusy(tarifa.id, false);
    }
  };

  const handleConfirmDelete = async (tarifa: DuenoTarifaFranjaItem) => {
    if (busyIdsRef.current.has(tarifa.id)) return;
    setActionError(null);
    markBusy(tarifa.id, true);
    try {
      await deleteDuenoTarifa(tarifa.id);
      void actualizarResumen();
      setConfirmDeleteId(null);
      showTransientBanner("Tarifa eliminada correctamente.");
    } catch (err: unknown) {
      if (!isAbortError(err)) setActionError(formatApiError(err, "No se pudo eliminar la tarifa. Inténtalo de nuevo."));
    } finally {
      markBusy(tarifa.id, false);
    }
  };

  if (tarifasSwr.isLoading) {
    return (
      <div aria-busy="true" className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="h-7 w-64 animate-pulse rounded-lg bg-[#E5E7EB]" />
          <div className="h-11 w-36 animate-pulse rounded-xl bg-[#DCFCE7]" />
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="h-52 animate-pulse rounded-2xl border border-[#E5E7EB] bg-white" />
          ))}
        </div>
      </div>
    );
  }

  if (!tarifasSwr.data && tarifasSwr.error) {
    return (
      <DuenoErrorState
        message={tarifasSwr.error.message}
        onRetry={() => void tarifasSwr.revalidate()}
        retrying={tarifasSwr.isValidating}
      />
    );
  }

  const defaultCreateCanchaId =
    effectiveScope !== "ALL" && effectiveScope !== "GENERAL" ? effectiveScope : null;

  const filterChips = [
    { id: "ALL", label: "Todas" },
    ...(hasGeneralTarifas ? [{ id: "GENERAL", label: "General (todas las canchas)" }] : []),
    ...canchas.map((c) => ({ id: c.id, label: c.activa ? c.nombre : `${c.nombre} (Inactiva)` })),
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#111827] sm:text-xl">Tarifas por cancha y horario</h2>
          <p className="mt-0.5 text-xs text-[#6B7280] sm:text-sm">
            Configura el precio por hora de tus turnos diurnos, nocturnos o promocionales.
          </p>
        </div>
        <button type="button" onClick={handleOpenCreate} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[#16A34A] px-4 py-2.5 text-sm font-bold text-white shadow-2xs transition-colors hover:bg-[#15803D]">
          <Plus className="h-4 w-4 stroke-[2.5]" />
          <span>Nueva tarifa</span>
        </button>
      </div>

      <div className="space-y-2.5">
        <span className="block text-xs font-semibold text-[#6B7280]">Filtro por cancha</span>
        <div className="flex flex-wrap items-center gap-2">
          {filterChips.map((chip) => {
            const active = effectiveScope === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={active}
                onClick={() => setScopeFilter(chip.id)}
                className={`min-h-11 rounded-full border px-4 py-2 text-xs font-bold transition-colors sm:text-sm ${
                  active ? "border-[#124696] bg-[#124696] text-white shadow-2xs" : "border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#F8FAFC]"
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-start gap-2.5 rounded-xl border border-[#E5E7EB] bg-white px-4 py-3 text-xs text-[#6B7280] sm:text-sm">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#124696]" />
        <span>Los precios se muestran en Soles (S/) por hora. El sistema evita cruces de horario en la misma cancha y día.</span>
      </div>

      {feedbackBanner && (
        <output className="flex items-center gap-2.5 rounded-xl border border-[#16A34A]/30 bg-[#DCFCE7] px-4 py-3 text-sm font-semibold text-[#16A34A]">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>{feedbackBanner}</span>
        </output>
      )}

      {(actionError || tarifasSwr.error) && (
        <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] p-3.5 text-xs font-medium text-[#DC2626] sm:text-sm">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{actionError ?? tarifasSwr.error?.message}</span>
        </div>
      )}

      {tarifas.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-[#CBD5E1] bg-white px-5 py-12 text-center shadow-[0_1px_3px_rgba(11,34,57,0.03)]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#DCFCE7] text-[#16A34A]">
            <Coins className="h-6 w-6" />
          </div>
          <h3 className="mt-3 text-base font-bold text-[#111827]">Aún no has creado tarifas para tu complejo</h3>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[#6B7280] sm:text-sm">
            Registra al menos 1 tarifa activa por franja horaria para calcular precios de reserva y habilitar la publicación.
          </p>
          <button type="button" onClick={handleOpenCreate} className="mt-5 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[#16A34A] px-5 py-2.5 text-sm font-bold text-white shadow-2xs transition-colors hover:bg-[#15803D]">
            <Plus className="h-4 w-4 stroke-[2.5]" />
            <span>Crear primera tarifa</span>
          </button>
        </section>
      ) : visibleTarifas.length === 0 ? (
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-8 text-center">
          <p className="text-sm font-semibold text-[#111827]">No hay tarifas registradas para este filtro.</p>
          <button type="button" onClick={handleOpenCreate} className="mt-3 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[#16A34A] px-4 py-2 text-xs font-bold text-white hover:bg-[#15803D]">
            <Plus className="h-4 w-4" />
            <span>Nueva tarifa aquí</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visibleTarifas.map((tarifa) => {
            const badge = getTarifaBadgeMeta(tarifa);
            const scopeName = tarifa.cancha_id
              ? (canchasById.get(tarifa.cancha_id)?.nombre ?? "Cancha del complejo")
              : "General (todas las canchas)";
            const isBusy = busyIds.has(tarifa.id);
            const isConfirming = confirmDeleteId === tarifa.id;
            const showPromoChip = tarifa.es_hora_muerta && badge.label.toLowerCase() !== "hora muerta";

            return (
              <article
                key={tarifa.id}
                className={`flex min-w-0 flex-col justify-between rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-[0_1px_3px_rgba(11,34,57,0.04)] transition-opacity sm:p-5 ${tarifa.activa ? "" : "opacity-80"}`}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${BADGE_STYLES[badge.tone]}`}>
                        {badge.label}
                      </span>
                      {showPromoChip && (
                        <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                          Hora muerta
                        </span>
                      )}
                    </div>

                    <button type="button" role="switch" aria-checked={tarifa.activa} disabled={isBusy} onClick={() => void handleToggleActiva(tarifa)} className="inline-flex min-h-11 items-center gap-2 rounded-xl pl-2 text-xs font-bold disabled:opacity-60">
                      <span className={tarifa.activa ? "text-[#16A34A]" : "text-[#6B7280]"}>
                        {isBusy && !isConfirming ? <Loader2 className="inline h-3.5 w-3.5 animate-spin" /> : tarifa.activa ? "Activa" : "Inactiva"}
                      </span>
                      <span className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${tarifa.activa ? "bg-[#16A34A]" : "bg-[#CBD5E1]"}`}>
                        <span className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${tarifa.activa ? "translate-x-4" : "translate-x-0.5"}`} />
                      </span>
                    </button>
                  </div>

                  <p className="tabular-nums mt-2 text-sm font-bold text-[#111827]">
                    {getDiaLabel(tarifa.dia_semana)} · {formatFranjaHoraria(tarifa.minuto_inicio, tarifa.minuto_fin)}
                  </p>
                  <p className="mt-0.5 truncate text-xs font-medium text-[#6B7280]">{scopeName}</p>
                  <p className="tabular-nums mt-3.5 text-2xl font-extrabold tracking-tight text-[#111827]">
                    {formatSoles(tarifa.precio_hora)}
                    <span className="ml-1 text-sm font-semibold text-[#6B7280]">/ h</span>
                  </p>
                </div>

                {isConfirming ? (
                  <div className="mt-4 space-y-2 rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] p-3">
                    <p className="text-xs font-semibold text-[#DC2626]">¿Eliminar esta tarifa de {getDiaLabel(tarifa.dia_semana)}?</p>
                    <div className="flex items-center gap-2">
                      <button type="button" disabled={isBusy} onClick={() => setConfirmDeleteId(null)} className="min-h-11 flex-1 rounded-xl border border-[#E5E7EB] bg-white px-3 text-xs font-bold text-[#111827] hover:bg-[#F8FAFC]">Cancelar</button>
                      <button type="button" disabled={isBusy} onClick={() => void handleConfirmDelete(tarifa)} className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#DC2626] px-3 text-xs font-bold text-white hover:bg-[#B91C1C] disabled:opacity-60">
                        {isBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        <span>Sí, eliminar</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-4 flex items-center gap-2.5 border-t border-[#E5E7EB] pt-3.5">
                    <button type="button" disabled={isBusy} onClick={() => handleOpenEdit(tarifa)} className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#124696] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#0E3A7D] disabled:opacity-60">
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Editar</span>
                    </button>
                    <button type="button" disabled={isBusy} onClick={() => setConfirmDeleteId(tarifa.id)} className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#DC2626]/25 bg-[#FEF2F2] px-3.5 py-2 text-xs font-bold text-[#DC2626] transition-colors hover:bg-[#FEE2E2] disabled:opacity-60">
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Eliminar</span>
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {drawerOpen && (
        <TarifaFormDrawer
          key={editingTarifa?.id ?? `new-${defaultCreateCanchaId ?? "general"}`}
          open={drawerOpen}
          tarifa={editingTarifa}
          canchas={canchas}
          existingTarifas={tarifas}
          defaultCanchaId={defaultCreateCanchaId}
          onClose={() => setDrawerOpen(false)}
          onSaved={(message) => {
            void actualizarResumen();
            showTransientBanner(message);
          }}
        />
      )}
    </div>
  );
}
