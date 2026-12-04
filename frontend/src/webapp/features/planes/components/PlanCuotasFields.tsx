import { useId, type Dispatch, type SetStateAction } from "react";
import { CUOTAS, MAX_CUOTA, REPORTES, type CuotasDraft } from "./planCuotas";

interface Props {
  value: CuotasDraft;
  setValue: Dispatch<SetStateAction<CuotasDraft>>;
  errores: Record<string, string>;
}

const inputClass =
  "min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-[#0B2239] tabular-nums focus:border-[#124696] focus:outline-none disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-500";

export function PlanCuotasFields({ value, setValue, errores }: Props) {
  const id = useId();

  return (
    <fieldset className="space-y-3.5 rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 sm:p-4">
      <legend className="px-1 text-sm font-bold text-[#0B2239]">
        Cuotas y límites del plan
      </legend>

      <div className="space-y-3">
        {CUOTAS.map(({ key, label, minimum }) => {
          const inputId = `${id}-${key}`;
          const isUnlimited = value[key] === null;
          return (
            <div key={key} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor={inputId}
                  className="text-xs font-semibold text-slate-700"
                >
                  {label}
                </label>
                <span className="text-[11px] text-slate-500">
                  {minimum === 0 ? "0 desactiva módulo" : `Mín. ${minimum}`}
                </span>
              </div>

              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                <input
                  id={inputId}
                  type="number"
                  inputMode="numeric"
                  min={minimum}
                  max={MAX_CUOTA}
                  step={1}
                  placeholder={isUnlimited ? "Sin límite" : undefined}
                  value={value[key] ?? ""}
                  disabled={isUnlimited}
                  aria-invalid={Boolean(errores[key])}
                  aria-describedby={errores[key] ? `${inputId}-error` : undefined}
                  onChange={(event) =>
                    setValue({ ...value, [key]: event.target.value })
                  }
                  className={inputClass}
                />

                <label
                  className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition-colors select-none focus-within:outline-2 focus-within:outline-[#124696] ${
                    isUnlimited
                      ? "border-[#124696] bg-[#124696]/10 text-[#124696]"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <input
                    type="checkbox"
                    role="switch"
                    checked={isUnlimited}
                    aria-label={`${label} sin límite`}
                    onChange={(event) =>
                      setValue({
                        ...value,
                        [key]: event.target.checked ? null : String(minimum),
                      })
                    }
                    className="size-4 accent-[#124696]"
                  />
                  <span>Ilimitado</span>
                </label>
              </div>

              {errores[key] && (
                <p id={`${inputId}-error`} className="text-xs font-medium text-red-700">
                  {errores[key]}
                </p>
              )}
            </div>
          );
        })}
      </div>

      <div className="space-y-3 border-t border-slate-200/90 pt-3.5">
        <label className="block space-y-1.5 text-xs font-semibold text-slate-700">
          <span>Nivel de reportes</span>
          <select
            value={value.nivel_reportes}
            onChange={(event) =>
              setValue({
                ...value,
                nivel_reportes: event.target.value as CuotasDraft["nivel_reportes"],
              })
            }
            className={inputClass}
          >
            {Object.entries(REPORTES).map(([key, { label, dias }]) => (
              <option key={key} value={key}>
                {label} (ventana {dias} días)
              </option>
            ))}
          </select>
        </label>
        {errores.nivel_reportes && (
          <p className="text-xs font-medium text-red-700">
            {errores.nivel_reportes}
          </p>
        )}

        <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0B2239]">
          <span>Permitir exportación CSV</span>
          <input
            type="checkbox"
            role="switch"
            checked={value.permite_exportar_reportes}
            onChange={(event) =>
              setValue({
                ...value,
                permite_exportar_reportes: event.target.checked,
              })
            }
            className="size-5 shrink-0 accent-[#16A34A]"
          />
        </label>

        <label className="block space-y-1.5 text-xs font-semibold text-slate-700">
          <span>Orden en el catálogo</span>
          <input
            type="number"
            inputMode="numeric"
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
        {errores.orden && (
          <p id={`${id}-orden-error`} className="text-xs font-medium text-red-700">
            {errores.orden}
          </p>
        )}
      </div>
    </fieldset>
  );
}
