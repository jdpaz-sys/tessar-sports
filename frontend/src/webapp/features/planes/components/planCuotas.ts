import type { ConfiguracionPlan, CreatePlanRequest } from "@/webapp/types/admin";

export const CUOTAS = [
  { key: "max_complejos", label: "Sedes / complejos", singular: "complejo", plural: "complejos", minimum: 1 },
  { key: "max_canchas", label: "Canchas por sede", singular: "cancha", plural: "canchas", minimum: 1 },
  { key: "max_recepcionistas", label: "Recepcionistas", singular: "recepcionista", plural: "recepcionistas", minimum: 0 },
  { key: "max_cupones", label: "Cupones activos", singular: "cupón activo", plural: "cupones activos", minimum: 0 },
  { key: "max_fotos", label: "Fotos de galería", singular: "foto", plural: "fotos", minimum: 1 },
] as const;

export const REPORTES = {
  BASICO: { label: "Básico", dias: 31 },
  ESTANDAR: { label: "Estándar", dias: 90 },
  COMPLETO: { label: "Completo", dias: 366 },
} as const;

export const MAX_CUOTA = 32767;
type CuotaKey = (typeof CUOTAS)[number]["key"];
type IntegerKey = CuotaKey | "orden";
export type CuotasDraft = Record<CuotaKey, string | null> &
  Pick<ConfiguracionPlan, "nivel_reportes" | "permite_exportar_reportes"> & { orden: string };

export const CUOTAS_INICIALES: ConfiguracionPlan = {
  max_complejos: null,
  max_canchas: null,
  max_recepcionistas: null,
  max_cupones: null,
  max_fotos: null,
  nivel_reportes: "COMPLETO",
  permite_exportar_reportes: false,
  orden: 0,
};

export function cuotasDraft(plan: ConfiguracionPlan): CuotasDraft {
  const draft: CuotasDraft = {
    max_complejos: null,
    max_canchas: null,
    max_recepcionistas: null,
    max_cupones: null,
    max_fotos: null,
    orden: String(plan.orden),
    nivel_reportes: plan.nivel_reportes,
    permite_exportar_reportes: plan.permite_exportar_reportes,
  };
  for (const { key } of CUOTAS) {
    draft[key] = plan[key] === null ? null : String(plan[key]);
  }
  return draft;
}

export function parseCuotas(draft: CuotasDraft, errores: Record<string, string>): ConfiguracionPlan {
  function parseEntero(key: IntegerKey, minimum: number, value: string) {
    const numero = Number(value);
    if (!value.trim() || !Number.isInteger(numero) || numero < minimum || numero > MAX_CUOTA) {
      errores[key] = `Ingresa un número entero entre ${minimum} y ${MAX_CUOTA}.`;
    }
    return numero;
  }

  const config = {
    ...CUOTAS_INICIALES,
    orden: parseEntero("orden", 0, draft.orden),
    nivel_reportes: draft.nivel_reportes,
    permite_exportar_reportes: draft.permite_exportar_reportes,
  };

  for (const { key, minimum } of CUOTAS) {
    const value = draft[key];
    config[key] = value === null ? null : parseEntero(key, minimum, value);
  }
  return config;
}

function cuotasSugeridas(
  orden: number,
  [max_complejos, max_canchas, max_recepcionistas, max_cupones, max_fotos]:
    [number | null, number | null, number | null, number | null, number | null],
  nivel_reportes: ConfiguracionPlan["nivel_reportes"],
  permite_exportar_reportes = false
): ConfiguracionPlan {
  return {
    orden, max_complejos, max_canchas, max_recepcionistas, max_cupones, max_fotos,
    nivel_reportes, permite_exportar_reportes,
  };
}

type Plantilla = Pick<CreatePlanRequest, "nombre" | "periodicidad" | "cantidad_duracion"> &
  { etiqueta: string; cuotas: ConfiguracionPlan };

export const PLANTILLAS_PLAN: readonly Plantilla[] = [
  { etiqueta: "Prueba 15d", nombre: "Prueba Gratuita", periodicidad: "PRUEBA", cantidad_duracion: 15, cuotas: cuotasSugeridas(0, [1, 1, 0, 0, 3], "BASICO") },
  { etiqueta: "Cobre", nombre: "Cobre", periodicidad: "MENSUAL", cantidad_duracion: 30, cuotas: cuotasSugeridas(1, [1, 2, 1, 2, 5], "BASICO") },
  { etiqueta: "Plata", nombre: "Plata", periodicidad: "MENSUAL", cantidad_duracion: 30, cuotas: cuotasSugeridas(2, [1, 4, 2, 5, 10], "ESTANDAR") },
  { etiqueta: "Oro", nombre: "Oro", periodicidad: "MENSUAL", cantidad_duracion: 30, cuotas: cuotasSugeridas(3, [2, 8, 4, 10, 20], "COMPLETO", true) },
  { etiqueta: "Diamante", nombre: "Diamante", periodicidad: "MENSUAL", cantidad_duracion: 30, cuotas: cuotasSugeridas(4, [null, null, null, null, null], "COMPLETO", true) },
];
