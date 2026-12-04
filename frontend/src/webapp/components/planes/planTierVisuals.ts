export type PlanVisualTier =
  | "PRUEBA"
  | "COBRE"
  | "PLATA"
  | "ORO"
  | "DIAMANTE"
  | "PERSONALIZADO";

export interface PlanTierData {
  id: string;
  codigo: string;
  nombre: string;
  periodicidad: "PRUEBA" | "MENSUAL" | "ANUAL" | string;
  unidad_duracion: "DIAS" | "MESES";
  cantidad_duracion: number;
  precio: number;
  descripcion: string | null;
  activo?: boolean;
  max_complejos: number | null;
  max_canchas: number | null;
  max_recepcionistas: number | null;
  max_cupones: number | null;
  max_fotos: number | null;
  nivel_reportes: "BASICO" | "ESTANDAR" | "COMPLETO" | string;
  permite_exportar_reportes: boolean;
}

const TIER_EMBLEMS: Partial<Record<PlanVisualTier, string>> = {
  COBRE: "/images/planes/cobre.webp",
  PLATA: "/images/planes/plata.webp",
  ORO: "/images/planes/oro.webp",
  DIAMANTE: "/images/planes/diamante.webp",
};

export function detectPlanVisualTier(
  plan: Pick<PlanTierData, "periodicidad" | "codigo" | "nombre">
): PlanVisualTier {
  const identity = `${plan.codigo} ${plan.nombre}`
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ");

  if (plan.periodicidad === "PRUEBA" || /prueba|trial/.test(identity)) return "PRUEBA";
  if (identity.includes("diamante")) return "DIAMANTE";
  if (/(?:^| )(?:oro|gold)(?: |$)/.test(identity)) return "ORO";
  if (/plata|silver/.test(identity)) return "PLATA";
  if (/cobre|bronce/.test(identity)) return "COBRE";
  return "PERSONALIZADO";
}

export function getTierEmblemPath(tier: PlanVisualTier): string | null {
  return TIER_EMBLEMS[tier] ?? null;
}

export function getTierKicker(tier: PlanVisualTier): string {
  switch (tier) {
    case "PRUEBA":
      return "Acceso inicial";
    case "COBRE":
      return "Nivel Cobre";
    case "PLATA":
      return "Nivel Plata";
    case "ORO":
      return "Nivel Oro";
    case "DIAMANTE":
      return "Nivel Diamante";
    case "PERSONALIZADO":
      return "Plan comercial";
  }
}

export function formatCompactDuration(
  cantidad: number,
  unidad: "DIAS" | "MESES"
): string {
  if (unidad === "MESES") {
    return `/ ${cantidad} ${cantidad === 1 ? "mes" : "meses"}`;
  }
  return `/ ${cantidad} ${cantidad === 1 ? "día" : "días"}`;
}

export function formatPeriodicidadLabel(periodicidad: string): string {
  if (periodicidad === "PRUEBA") return "PRUEBA GRATUITA";
  if (periodicidad === "MENSUAL") return "MENSUAL";
  if (periodicidad === "ANUAL") return "ANUAL";
  return periodicidad.toUpperCase();
}

export function formatComplejosSpec(max: number | null): string {
  if (max === null) return "Complejos ilimitados";
  return `${max} ${max === 1 ? "complejo" : "complejos"}`;
}

export function formatCanchasSpec(max: number | null): string {
  if (max === null) return "Canchas ilimitadas";
  return `${max} ${max === 1 ? "cancha" : "canchas"}`;
}

export function formatRecepcionistasSpec(max: number | null): {
  text: string;
  disabled: boolean;
} {
  if (max === null) return { text: "Ilimitados", disabled: false };
  if (max === 0) return { text: "Sin recepcionistas", disabled: true };
  return {
    text: `${max} ${max === 1 ? "recepcionista" : "recepcionistas"}`,
    disabled: false,
  };
}

export function formatCuponesSpec(max: number | null): {
  text: string;
  disabled: boolean;
} {
  if (max === null) return { text: "Ilimitados", disabled: false };
  if (max === 0) return { text: "Sin cupones", disabled: true };
  return {
    text: `${max} ${max === 1 ? "cupón activo" : "cupones activos"}`,
    disabled: false,
  };
}

export function formatFotosSpec(max: number | null): string {
  if (max === null) return "Fotos ilimitadas";
  return `${max} ${max === 1 ? "foto" : "fotos"}`;
}

const REPORTES_LABELS: Record<string, string> = {
  BASICO: "Básico",
  ESTANDAR: "Estándar",
  COMPLETO: "Completo",
};

export function formatReportesSpec(nivel: string): string {
  return `Reportes · ${REPORTES_LABELS[nivel] ?? nivel}`;
}
