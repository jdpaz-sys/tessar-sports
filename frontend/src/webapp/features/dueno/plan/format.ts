import type { MetodoPagoSaas } from "@/webapp/types/pagosSaas";

export const metodoLabels: Record<MetodoPagoSaas, string> = {
  YAPE: "Yape",
  PLIN: "Plin",
  TRANSFERENCIA: "Transferencia",
};

const fechas = new Intl.DateTimeFormat("es-PE", {
  dateStyle: "medium",
  timeZone: "America/Lima",
});

export function fecha(value: string | null): string {
  return value ? fechas.format(new Date(value)) : "Sin fecha";
}

export function soles(value: number): string {
  return `S/ ${value.toFixed(2)}`;
}

export function periodicidad(value: string): string {
  return { MENSUAL: "Mensual", ANUAL: "Anual", PRUEBA: "Prueba" }[value] ?? value;
}
