import { useId, useState } from "react";
import type { Plan } from "@/webapp/types/admin";
import { esRegaloValido, MAX_DIAS_REGALO } from "./regaloSuscripcion";

interface Props {
  plan: Plan;
  error?: string;
  renovacion?: boolean;
}

export function DiasRegaloField({ plan, error, renovacion = false }: Props) {
  const id = useId();
  const [value, setValue] = useState("");
  const dias = Number(value);
  const resumenVisible = esRegaloValido(dias);
  const cantidad = plan.cantidad_duracion;
  const meses = plan.unidad_duracion === "MESES";
  const unidad = meses ? (cantidad === 1 ? "mes" : "meses") : (cantidad === 1 ? "día" : "días");

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs font-semibold text-slate-700">
        {renovacion
          ? "Días de regalo de primera compra (0 a 60)"
          : "Días de regalo por primera vez (0 a 60 días)"}
      </label>
      <input
        id={id}
        name="dias_regalo"
        type="number"
        min={0}
        max={MAX_DIAS_REGALO}
        step={1}
        inputMode="numeric"
        placeholder="0"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : `${id}-resumen`}
        className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900"
      />
      {!!error && <p id={`${id}-error`} className="text-xs font-medium text-red-700">{error}</p>}
      <p id={`${id}-resumen`} aria-live="polite" className="text-xs leading-relaxed text-slate-600">
        Los días de regalo se suman al periodo pagado.
        {resumenVisible && (
          <>
            {" "}Vigencia del plan de {cantidad} {unidad}
            {dias > 0 && (
              <> + {dias} {dias === 1 ? "día" : "días"} de regalo{!meses && <> = {cantidad + dias} días</>}</>
            )}.
          </>
        )}
      </p>
    </div>
  );
}
