import { useId, type Dispatch, type SetStateAction } from "react";
import { CUOTAS, MAX_CUOTA, REPORTES, type CuotasDraft } from "./planCuotas";

interface Props {
  value: CuotasDraft;
  setValue: Dispatch<SetStateAction<CuotasDraft>>;
  errores: Record<string, string>;
}

const inputClass = "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 disabled:bg-slate-100";

export function PlanCuotasFields({ value, setValue, errores }: Props) {
  const id = useId();

  return (
    <fieldset className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
      <legend className="px-1 text-sm font-bold text-[#0B2239]">Cuotas y límites del plan</legend>
      {CUOTAS.map(({ key, label, minimum }) => {
        const inputId = `${id}-${key}`;
        return (
          <div key={key} className="grid grid-cols-[1fr_auto] items-end gap-x-3">
            <label htmlFor={inputId} className="text-xs font-semibold text-slate-700">{label}</label>
            <div className="col-span-2 flex items-center gap-3">
              <input
                id={inputId}
                type="number"
                min={minimum}
                max={MAX_CUOTA}
                step={1}
                value={value[key] ?? ""}
                disabled={value[key] === null}
                aria-invalid={Boolean(errores[key])}
                aria-describedby={errores[key] ? `${inputId}-error` : undefined}
                onChange={(event) => setValue({ ...value, [key]: event.target.value })}
                className={inputClass}
              />
              <label className="flex min-h-11 items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={value[key] === null}
                  aria-label={`${label} sin límite`}
                  onChange={(event) => setValue({ ...value, [key]: event.target.checked ? null : String(minimum) })}
                  className="h-4 w-4 accent-[#124696]"
                />
                Ilimitado
              </label>
            </div>
            {errores[key] && <p id={`${inputId}-error`} className="col-span-2 text-xs text-red-700">{errores[key]}</p>}
          </div>
        );
      })}
      <label className="block space-y-1 text-xs font-semibold text-slate-700">
        Nivel de reportes
        <select
          value={value.nivel_reportes}
          onChange={(event) => setValue({ ...value, nivel_reportes: event.target.value as CuotasDraft["nivel_reportes"] })}
          className={inputClass}
        >
          {Object.entries(REPORTES).map(([key, { label, dias }]) => (
            <option key={key} value={key}>{label} ({dias}d)</option>
          ))}
        </select>
      </label>
      {errores.nivel_reportes && <p className="text-xs text-red-700">{errores.nivel_reportes}</p>}
      <label className="flex min-h-11 items-center gap-2 text-sm font-medium text-slate-700">
        <input
          type="checkbox"
          role="switch"
          checked={value.permite_exportar_reportes}
          onChange={(event) => setValue({ ...value, permite_exportar_reportes: event.target.checked })}
          className="h-4 w-4 accent-[#124696]"
        />
        Permitir exportación CSV
      </label>
      <label className="block space-y-1 text-xs font-semibold text-slate-700">
        Orden de visualización
        <input
          type="number"
          min={0}
          max={MAX_CUOTA}
          step={1}
          value={value.orden}
          aria-invalid={Boolean(errores.orden)}
          aria-describedby={errores.orden ? `${id}-orden-error` : undefined}
          onChange={(event) => setValue({ ...value, orden: event.target.value })}
          className={inputClass}
        />
      </label>
      {errores.orden && <p id={`${id}-orden-error`} className="text-xs text-red-700">{errores.orden}</p>}
    </fieldset>
  );
}
