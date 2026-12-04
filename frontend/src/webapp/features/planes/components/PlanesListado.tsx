import { Archive, Check, Palette, Pencil, Plus, RotateCcw } from "lucide-react";
import type { Dispatch, SetStateAction } from "react";
import { PlanTierCard } from "@/webapp/components/planes/PlanTierCard";
import {
  getThemeById,
  PLAN_PASTEL_THEMES,
  type PlanPastelThemeId,
  resolvePlanTheme,
} from "@/webapp/features/planes/planThemeStorage";
import type { Plan } from "@/webapp/types/admin";
import type { FilterTab } from "./planHelpers";
import { PlanesSkeleton } from "./PlanesSkeleton";

interface PlanesListadoProps {
  isLoading: boolean;
  filteredPlanes: Plan[];
  activeTab: FilterTab;
  openCreateDrawer: () => void;
  themeOverrides: Record<string, PlanPastelThemeId>;
  openColorPlanId: string | null;
  togglingPlanId: string | null;
  setOpenColorPlanId: Dispatch<SetStateAction<string | null>>;
  handleQuickColorSelect: (planId: string, themeId: PlanPastelThemeId) => void;
  handleResetColorSelect: (planId: string) => void;
  openEditDrawer: (plan: Plan) => void;
  setArchivingPlan: Dispatch<SetStateAction<Plan | null>>;
  executeToggleActivo: (plan: Plan, nextActivo: boolean) => Promise<void>;
}

export function PlanesListado({
  isLoading,
  filteredPlanes,
  activeTab,
  openCreateDrawer,
  themeOverrides,
  openColorPlanId,
  togglingPlanId,
  setOpenColorPlanId,
  handleQuickColorSelect,
  handleResetColorSelect,
  openEditDrawer,
  setArchivingPlan,
  executeToggleActivo,
}: PlanesListadoProps) {
  if (isLoading) {
    return <PlanesSkeleton />;
  }

  if (filteredPlanes.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <p className="text-base font-bold text-[#0B2239]">
          {activeTab === "archivados"
            ? "No hay planes archivados"
            : "Aún no hay planes registrados"}
        </p>
        <p className="mt-1 text-sm text-slate-600">
          {activeTab === "archivados"
            ? "Los planes que retires del catálogo activo aparecerán aquí sin afectar complejos históricos."
            : "Crea tus planes de prueba, mensuales o anuales para dar de alta complejos deportivos."}
        </p>
        {activeTab !== "archivados" && (
          <button
            type="button"
            onClick={openCreateDrawer}
            className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#124696] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0B2239]"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>Crear primer plan</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <section
      aria-label="Catálogo de planes"
      className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
    >
      {filteredPlanes.map((plan) => {
        const isTrial = plan.periodicidad === "PRUEBA";
        const overrideId = themeOverrides[plan.id];
        const hasOverride = Boolean(!isTrial && overrideId);
        const customTheme = hasOverride ? getThemeById(overrideId) : undefined;
        const effectiveTheme = resolvePlanTheme(plan, themeOverrides);
        const colorMenuOpen = openColorPlanId === plan.id;
        const isToggling = togglingPlanId === plan.id;

        return (
          <PlanTierCard
            key={plan.id}
            plan={plan}
            customSurface={
              customTheme
                ? { bg: customTheme.bg, border: customTheme.border }
                : undefined
            }
            renderHeaderActions={({ isDark }) => (
              <>
                {!isTrial && (
                  <div className="relative" data-color-popover-root>
                    <button
                      type="button"
                      onClick={() =>
                        setOpenColorPlanId(colorMenuOpen ? null : plan.id)
                      }
                      aria-label={`Personalizar color de tarjeta para ${plan.nombre}`}
                      aria-expanded={colorMenuOpen}
                      title="Personalizar fondo en Admin"
                      className={`flex min-h-11 min-w-11 items-center justify-center rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-[#124696] ${
                        isDark
                          ? "text-slate-200 hover:bg-white/15 hover:text-white"
                          : "text-slate-600 hover:bg-slate-900/6 hover:text-[#0B2239]"
                      }`}
                    >
                      <Palette className="size-4" aria-hidden="true" />
                    </button>

                    {colorMenuOpen && (
                      <div
                        role="dialog"
                        aria-label="Selector rápido de fondo de tarjeta"
                        className="absolute top-12 right-0 z-30 w-60 rounded-2xl border border-slate-200 bg-white p-3.5 text-[#0B2239] shadow-xl"
                      >
                        <div className="mb-2.5 flex items-center justify-between gap-2">
                          <p className="text-[11px] font-bold text-[#0B2239]">
                            Fondo en Admin
                          </p>
                          {hasOverride && (
                            <button
                              type="button"
                              onClick={() => handleResetColorSelect(plan.id)}
                              className="text-[11px] font-semibold text-[#124696] hover:underline"
                            >
                              Estilo del nivel
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-6 gap-2">
                          {PLAN_PASTEL_THEMES.map((item) => {
                            const selected =
                              hasOverride && item.id === effectiveTheme.id;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() =>
                                  handleQuickColorSelect(plan.id, item.id)
                                }
                                title={item.name}
                                aria-label={item.name}
                                className="flex size-8 items-center justify-center rounded-full border-2 transition-transform hover:scale-105"
                                style={{
                                  backgroundColor: item.bg,
                                  borderColor: selected
                                    ? "#124696"
                                    : item.border,
                                }}
                              >
                                {selected && (
                                  <Check className="size-3.5 text-[#0B2239]" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => openEditDrawer(plan)}
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2.5 text-xs font-bold transition-colors sm:text-sm focus-visible:outline-2 focus-visible:outline-[#124696] ${
                    isDark
                      ? "bg-white/12 text-white hover:bg-white/20"
                      : "text-[#124696] hover:bg-[#124696]/8"
                  }`}
                >
                  <Pencil className="size-3.5" aria-hidden="true" />
                  <span>Editar</span>
                </button>
              </>
            )}
            renderFooter={({ isDark }) => (
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`truncate font-mono text-[11px] font-semibold tabular-nums ${
                    isDark ? "text-slate-300" : "text-slate-600"
                  }`}
                >
                  {plan.codigo}
                </span>

                {plan.activo ? (
                  <button
                    type="button"
                    onClick={() => setArchivingPlan(plan)}
                    disabled={isToggling}
                    className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold transition-colors disabled:opacity-60 ${
                      isDark
                        ? "text-slate-200 hover:bg-white/12 hover:text-red-300"
                        : "text-slate-600 hover:bg-red-50 hover:text-red-700"
                    }`}
                  >
                    <Archive className="size-3.5" aria-hidden="true" />
                    <span>Archivar</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      void executeToggleActivo(plan, true);
                    }}
                    disabled={isToggling}
                    className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors disabled:opacity-60 ${
                      isDark
                        ? "bg-[#16A34A] text-white hover:bg-[#15803D]"
                        : "bg-green-50 text-[#15803D] ring-1 ring-green-200 hover:bg-green-100"
                    }`}
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    <span>{isToggling ? "Reactivando…" : "Reactivar"}</span>
                  </button>
                )}
              </div>
            )}
          />
        );
      })}
    </section>
  );
}
