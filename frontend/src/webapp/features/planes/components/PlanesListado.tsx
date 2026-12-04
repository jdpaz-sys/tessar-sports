import { Archive, Pencil, Plus, RotateCcw } from "lucide-react";
import type { Dispatch, SetStateAction } from "react";
import { PlanTierCard } from "@/webapp/components/planes/PlanTierCard";
import type { Plan } from "@/webapp/types/admin";
import type { FilterTab } from "./planHelpers";
import { PlanesSkeleton } from "./PlanesSkeleton";

interface PlanesListadoProps {
  isLoading: boolean;
  filteredPlanes: Plan[];
  activeTab: FilterTab;
  openCreateDrawer: () => void;
  togglingPlanId: string | null;
  openEditDrawer: (plan: Plan) => void;
  setArchivingPlan: Dispatch<SetStateAction<Plan | null>>;
  executeToggleActivo: (plan: Plan, nextActivo: boolean) => Promise<void>;
}

export function PlanesListado({
  isLoading,
  filteredPlanes,
  activeTab,
  openCreateDrawer,
  togglingPlanId,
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
        const isToggling = togglingPlanId === plan.id;

        return (
          <PlanTierCard
            key={plan.id}
            plan={plan}
            renderHeaderActions={({ isDark, tier }) => (
              <button
                type="button"
                onClick={() => openEditDrawer(plan)}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2.5 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 sm:text-sm ${
                  isDark
                    ? "border border-sky-300/40 bg-[#071A30]/65 text-white hover:bg-[#071A30] focus-visible:outline-sky-300"
                    : tier === "ORO"
                      ? "bg-[#0B2239] text-[#F6E29D] hover:bg-[#04101E] focus-visible:outline-[#0B2239]"
                      : "text-[#124696] hover:bg-[#124696]/8 focus-visible:outline-[#124696]"
                }`}
              >
                <Pencil className="size-3.5" aria-hidden="true" />
                <span>Editar</span>
              </button>
            )}
            renderFooter={({ isDark, tier }) => (
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`truncate font-mono text-[11px] font-semibold tabular-nums ${
                    isDark ? "text-sky-100" : tier === "ORO" ? "text-[#0B2239]" : "text-slate-600"
                  }`}
                >
                  {plan.codigo}
                </span>

                {plan.activo ? (
                  <button
                    type="button"
                    onClick={() => setArchivingPlan(plan)}
                    disabled={isToggling}
                    className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold transition-colors focus-visible:outline-2 disabled:opacity-60 ${
                      isDark
                        ? "text-white hover:bg-[#071A30] hover:text-red-200 focus-visible:outline-sky-300"
                        : tier === "ORO"
                          ? "text-[#0B2239] hover:bg-[#FFFDF7] hover:text-red-900 focus-visible:outline-[#0B2239]"
                          : "text-slate-600 hover:bg-red-50 hover:text-red-700 focus-visible:outline-[#124696]"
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
                    className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors disabled:opacity-60 ${
                      isDark
                        ? "bg-[#BAE6FD] text-[#04101E] hover:bg-white"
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
