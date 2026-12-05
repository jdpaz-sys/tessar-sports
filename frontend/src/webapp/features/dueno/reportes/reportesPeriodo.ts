import { getTodayIsoDateLima } from "@/webapp/lib/peruFormat";
import { ApiClientError } from "@/webapp/types/api";
import type { NivelReportes, RangoReportes } from "@/webapp/types/duenoReportes";

const DIA_MS = 86_400_000;

export const PRESETS = [
  { id: "hoy", label: "Hoy" },
  { id: "semana", label: "Últimos 7 días" },
  { id: "mes", label: "Este mes" },
  { id: "anterior", label: "Mes anterior" },
] as const;

export type Preset = typeof PRESETS[number]["id"];

export const NIVELES = {
  BASICO: { label: "Básico", maxDias: 31 },
  ESTANDAR: { label: "Estándar", maxDias: 90 },
  COMPLETO: { label: "Completo", maxDias: 366 },
} satisfies Record<NivelReportes, { label: string; maxDias: number }>;

export function esNivelReportes(value: string | undefined): value is NivelReportes {
  return value === "BASICO" || value === "ESTANDAR" || value === "COMPLETO";
}

function desplazarFecha(fecha: string, dias: number): string {
  // Tras obtener la fecha civil de Lima, UTC sirve solo para aritmética de calendario.
  return new Date(Date.parse(fecha) + dias * DIA_MS).toISOString().slice(0, 10);
}

export function rangoPreset(preset: Preset): RangoReportes {
  const hoy = getTodayIsoDateLima();
  const inicioMes = `${hoy.slice(0, 7)}-01`;

  switch (preset) {
    case "hoy":
      return { desde: hoy, hasta: hoy };
    case "semana":
      return { desde: desplazarFecha(hoy, -6), hasta: hoy };
    case "mes":
      return { desde: inicioMes, hasta: hoy };
    case "anterior": {
      const finAnterior = desplazarFecha(inicioMes, -1);
      return { desde: `${finAnterior.slice(0, 7)}-01`, hasta: finAnterior };
    }
  }
}

export function validarRango({ desde, hasta }: RangoReportes, maxFechas: number): string | undefined {
  for (const fecha of [desde, hasta]) {
    const tiempo = Date.parse(fecha);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !Number.isFinite(tiempo)
      || new Date(tiempo).toISOString().slice(0, 10) !== fecha) {
      return "Selecciona dos fechas válidas.";
    }
  }
  if (desde > hasta) return "Hasta debe ser igual o posterior a Desde.";
  const fechas = (Date.parse(hasta) - Date.parse(desde)) / DIA_MS + 1;
  if (fechas > maxFechas) return `El período puede incluir hasta ${maxFechas} fechas calendario.`;
}

export function describirErrorReportes(error: unknown, alternativa: string): string {
  if (!(error instanceof ApiClientError)) return alternativa;
  if (error.status === 401) return "Tu sesión venció. Ingresa de nuevo para consultar reportes.";
  switch (error.code) {
    case "VALIDATION_ERROR":
      return "Revisa las fechas. Usa un rango válido con Desde igual o anterior a Hasta.";
    case "LIMITE_PLAN_REPORTES":
      return "El período supera el límite del plan vigente. Elige un rango más corto.";
    case "PLAN_NO_PERMITE_EXPORTAR":
      return "El plan vigente de esta sede no permite exportar CSV.";
    case "TENANT_REQUIRED":
    case "INVALID_TENANT_ID":
    case "TENANT_MISMATCH":
    case "TENANT_FORBIDDEN":
      return "No se pudo validar la sede para este reporte. Revisa la sede seleccionada.";
    case "FORBIDDEN":
      return "Tu cuenta no tiene permiso para consultar este reporte.";
    case "REQUEST_TIMEOUT":
    case "NETWORK_ERROR":
    case "INSECURE_API_URL":
      return error.message;
    case "RATE_LIMIT_EXCEEDED":
      return "Hay demasiadas solicitudes. Espera unos segundos y vuelve a intentar.";
    default:
      return alternativa;
  }
}
