import type { Plan } from "@/webapp/types/admin";
import type { ApiClientError } from "@/webapp/types/api";

const ERRORES_422: Record<string, string> = {
  LIMITE_PLAN_COMPLEJOS: "El dueño alcanzó el límite de sedes de su plan. Asigna un plan con más cupos antes de agregar la sede.",
  SUSCRIPCION_NO_VIGENTE: "El dueño no tiene una suscripción vigente. Renueva la suscripción de una de sus sedes y vuelve a intentarlo.",
  DIAS_REGALO_NO_APLICA_PRUEBA: "La prueba gratuita no admite días de regalo. Selecciona un plan mensual o anual para otorgarlos.",
  DIAS_REGALO_SOLO_PRIMERA_COMPRA: "El dueño ya realizó su primera compra. Vuelve a confirmar con 0 días de regalo.",
};

export const MAX_DIAS_REGALO = 60;

export function subscriptionErrorMessage(error: ApiClientError): string {
  return (error.status === 422 ? ERRORES_422[error.code] : undefined) ?? error.message;
}

export function esPlanPagado(plan: Plan | null): plan is Plan {
  return plan?.periodicidad === "MENSUAL" || plan?.periodicidad === "ANUAL";
}

export function esRegaloValido(dias: number): boolean {
  return Number.isInteger(dias) && dias >= 0 && dias <= MAX_DIAS_REGALO;
}

export function leerDiasRegalo(form: HTMLFormElement, errores: Record<string, string>): number {
  const dias = Number(new FormData(form).get("dias_regalo"));
  if (!esRegaloValido(dias)) {
    errores.dias_regalo = "Ingresa un número entero entre 0 y 60.";
  }
  return dias;
}
