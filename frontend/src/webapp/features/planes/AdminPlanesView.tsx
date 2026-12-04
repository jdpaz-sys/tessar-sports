"use client";

import { AlertCircle, Check, ChevronRight, Plus, RefreshCw } from "lucide-react";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { ADMIN_CACHE_KEYS, listAdminPlanes } from "@/webapp/api/admin";
import { useSwrResource } from "@/webapp/api/useSwrResource";
import { PlanesContextualHelp } from "@/webapp/components/planes/ContextualHelp";
import {
  clearPlanTheme,
  getServerPlanThemesSnapshot,
  type PlanPastelThemeId,
  readStoredPlanThemes,
  savePlanTheme,
  subscribePlanThemes,
} from "@/webapp/features/planes/planThemeStorage";
import { useTransientBanner } from "@/webapp/hooks/useTransientBanner";
import { NuevoQueryTrigger } from "../admin/NuevoQueryTrigger";
import { PlanArchivarModal } from "./components/PlanArchivarModal";
import { PlanCrearDrawer } from "./components/PlanCrearDrawer";
import { PlanEditarDrawer } from "./components/PlanEditarDrawer";
import type { FilterTab } from "./components/planHelpers";
import { PlanesListado } from "./components/PlanesListado";
import { usePlanCrear } from "./components/usePlanCrear";
import { usePlanEditar } from "./components/usePlanEditar";
import { usePlanEstado } from "./components/usePlanEstado";

export function AdminPlanesView() {
  const fetchAllPlanes = useCallback(
    (signal: AbortSignal) => listAdminPlanes(undefined, signal),
    []
  );

  const {
    data: planes,
    error,
    isLoading,
    isValidating,
    revalidate,
  } = useSwrResource(ADMIN_CACHE_KEYS.planesAll, fetchAllPlanes);

  const [activeTab, setActiveTab] = useState<FilterTab>("activos");
  const themeOverrides = useSyncExternalStore(
    subscribePlanThemes,
    readStoredPlanThemes,
    getServerPlanThemesSnapshot
  );
  const [openColorPlanId, setOpenColorPlanId] = useState<string | null>(null);
  const { feedbackBanner, showTransientBanner } = useTransientBanner(3500);

  const mutationAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const abortMutation = () => mutationAbortRef.current?.abort();
    return abortMutation;
  }, []);

  useEffect(() => {
    if (!openColorPlanId) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenColorPlanId(null);
      }
    };
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("[data-color-popover-root]")) {
        return;
      }
      setOpenColorPlanId(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("mousedown", handlePointerDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("mousedown", handlePointerDown);
    };
  }, [openColorPlanId]);

  const allPlanes = useMemo(() => planes ?? [], [planes]);

  const counts = useMemo(() => {
    let activos = 0;
    let archivados = 0;
    for (const plan of allPlanes) {
      if (plan.activo) {
        activos += 1;
      } else {
        archivados += 1;
      }
    }
    return {
      activos,
      archivados,
      todos: allPlanes.length,
    };
  }, [allPlanes]);

  const filteredPlanes = useMemo(() => {
    if (activeTab === "activos") {
      return allPlanes.filter((p) => p.activo);
    }
    if (activeTab === "archivados") {
      return allPlanes.filter((p) => !p.activo);
    }
    return allPlanes;
  }, [allPlanes, activeTab]);

  const { createOpen, openCreateDrawer, crearPlan } = usePlanCrear({
    mutationAbortRef,
    setActiveTab,
    showTransientBanner,
    revalidate,
  });

  const { editingPlan, openEditDrawer, editarPlan } = usePlanEditar({
    themeOverrides,
    showTransientBanner,
    mutationAbortRef,
    revalidate,
  });

  const {
    archivingPlan,
    setArchivingPlan,
    togglingPlanId,
    toggleError,
    setToggleError,
    executeToggleActivo,
  } = usePlanEstado({
    mutationAbortRef,
    showTransientBanner,
    revalidate,
  });

  const handleQuickColorSelect = (
    planId: string,
    themeId: PlanPastelThemeId
  ) => {
    savePlanTheme(planId, themeId);
    setOpenColorPlanId(null);
  };

  const handleResetColorSelect = (planId: string) => {
    clearPlanTheme(planId);
    setOpenColorPlanId(null);
  };

  return (
    <div className="space-y-5 lg:space-y-6">
      <Suspense fallback={null}>
        <NuevoQueryTrigger path="/admin/planes" onOpenCreate={openCreateDrawer} />
      </Suspense>

      {/* Cabecera con título, ayuda contextual `?` no invasiva y acción principal */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h1 className="text-[28px] font-extrabold tracking-tight text-[#0B2239] sm:text-3xl">
            Planes
          </h1>
          <PlanesContextualHelp />
          <button
            type="button"
            onClick={() => {
              void revalidate();
            }}
            disabled={isValidating}
            aria-label="Refrescar planes"
            className="flex size-11 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 transition-colors hover:border-[#124696]/40 hover:text-[#124696] disabled:opacity-60"
          >
            <RefreshCw
              className={`size-4 ${isValidating ? "animate-spin text-[#124696]" : ""}`}
              aria-hidden="true"
            />
          </button>
        </div>

        <button
          type="button"
          onClick={openCreateDrawer}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#16A34A] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#15803D] active:scale-[0.98]"
        >
          <Plus className="size-4 stroke-[2.5]" aria-hidden="true" />
          <span>Nuevo plan</span>
          <ChevronRight className="size-4 opacity-90" aria-hidden="true" />
        </button>
      </header>

      {/* Filtros por estado en paleta corporativa */}
      <div
        role="tablist"
        aria-label="Filtrar planes por estado"
        className="flex flex-wrap items-center gap-2"
      >
        {(
          [
            { id: "activos", label: "Activos", count: counts.activos },
            { id: "archivados", label: "Archivados", count: counts.archivados },
            { id: "todos", label: "Todos", count: counts.todos },
          ] as const
        ).map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex min-h-11 items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                selected
                  ? "bg-[#0B2239] text-white shadow-xs"
                  : "border border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:text-[#0B2239]"
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                  selected
                    ? "bg-white/20 text-white"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {feedbackBanner && (
        <output className="flex items-center gap-2.5 rounded-2xl border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-900">
          <Check className="size-4 shrink-0 text-[#16A34A]" aria-hidden="true" />
          <span>{feedbackBanner}</span>
        </output>
      )}

      {(error || toggleError) && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
            <span>{toggleError ?? error?.message}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setToggleError(null);
              void revalidate();
            }}
            className="min-h-11 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-[#0B2239] ring-1 ring-red-200"
          >
            Reintentar
          </button>
        </div>
      )}

      <PlanesListado
        isLoading={isLoading}
        filteredPlanes={filteredPlanes}
        activeTab={activeTab}
        openCreateDrawer={openCreateDrawer}
        themeOverrides={themeOverrides}
        openColorPlanId={openColorPlanId}
        togglingPlanId={togglingPlanId}
        setOpenColorPlanId={setOpenColorPlanId}
        handleQuickColorSelect={handleQuickColorSelect}
        handleResetColorSelect={handleResetColorSelect}
        openEditDrawer={openEditDrawer}
        setArchivingPlan={setArchivingPlan}
        executeToggleActivo={executeToggleActivo}
      />

      {createOpen && <PlanCrearDrawer {...crearPlan} />}

      {editingPlan && (
        <PlanEditarDrawer {...editarPlan} editingPlan={editingPlan} />
      )}

      {archivingPlan && (
        <PlanArchivarModal
          archivingPlan={archivingPlan}
          setArchivingPlan={setArchivingPlan}
          togglingPlanId={togglingPlanId}
          executeToggleActivo={executeToggleActivo}
        />
      )}
    </div>
  );
}
