import type { DuenoFinanzasResumen, DuenoOcupacionCancha } from "./dueno";

export type NivelReportes = "BASICO" | "ESTANDAR" | "COMPLETO";

export type EstadoReporte = "PENDIENTE_PAGO" | "POR_VALIDAR" | "CONFIRMADA" |
  "COMPLETADA" | "EXPIRADA" | "RECHAZADA" | "CANCELADA" | "NO_SHOW";

export type OrigenReporte = "APP" | "EXTERNA" | "BLOQUEO_MANTENIMIENTO";

export interface RangoReportes {
  desde: string;
  hasta: string;
}

export interface ResumenReportes extends RangoReportes {
  nivel_reportes: NivelReportes;
  permite_exportar_reportes: boolean;
  max_dias_rango: number;
  complejo_id: string;
  zona_horaria: "America/Lima";
  finanzas: DuenoFinanzasResumen;
  conteos: {
    total: number;
    por_estado: Record<EstadoReporte, number>;
    por_origen: Record<OrigenReporte, number>;
  };
  ocupacion_por_cancha: DuenoOcupacionCancha[];
}
