import { Check } from "lucide-react";
import {
  getThemeById,
  PLAN_PASTEL_THEMES,
  type PlanPastelThemeId,
} from "@/webapp/features/planes/planThemeStorage";

export function PastelSwatchesField({
  value,
  onChange,
}: {
  value: PlanPastelThemeId;
  onChange: (next: PlanPastelThemeId) => void;
}) {
  const selectedTheme = getThemeById(value);

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#0B2239]">
          Fondo personalizado (opcional)
        </span>
        <span className="text-xs font-medium text-slate-600">
          {selectedTheme.name}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        {PLAN_PASTEL_THEMES.map((theme) => {
          const selected = theme.id === value;
          return (
            <button
              key={theme.id}
              type="button"
              onClick={() => onChange(theme.id)}
              title={theme.name}
              aria-label={`Color ${theme.name}`}
              aria-pressed={selected}
              className={`flex size-11 items-center justify-center rounded-full border-2 transition-transform active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696] ${
                selected ? "scale-105 ring-2 ring-[#124696] ring-offset-1" : ""
              }`}
              style={{
                backgroundColor: theme.bg,
                borderColor: selected ? "#124696" : theme.border,
              }}
            >
              {selected && <Check className="size-4 text-[#0B2239]" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
