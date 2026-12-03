import type { Plan } from "@/webapp/types/admin";
import { CUOTAS, REPORTES } from "./planCuotas";

export function PlanCuotasResumen({ plan }: { plan: Plan }) {
  return (
    <div className="mt-3 space-y-2 border-t border-slate-900/10 pt-3 text-xs text-slate-700">
      <ul aria-label="Cuotas del plan" className="grid grid-cols-2 gap-x-3 gap-y-1.5">
        {CUOTAS.map(({ key, label, singular, plural }) => {
          const max = plan[key];
          let cuota = `${max} ${max === 1 ? singular : plural}`;
          if (max === null) {
            cuota = `${label} ${key === "max_canchas" || key === "max_fotos" ? "ilimitadas" : "ilimitados"}`;
          }
          return <li key={key}>{cuota}</li>;
        })}
      </ul>
      <p className="flex flex-wrap items-center gap-2">
        <span>Reportes · {REPORTES[plan.nivel_reportes].label}</span>
        {plan.permite_exportar_reportes && (
          <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-900">
            Exportación CSV
          </span>
        )}
      </p>
    </div>
  );
}
