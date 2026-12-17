import type { DuenoComprobanteInfo, DuenoReservaItem, DuenoReservasListResponse } from "./dueno";

type CamposAdministrativos = "notas_internas" | "precio_base" | "monto_descuento";

export type ReservaOperativaItem = Omit<DuenoReservaItem, CamposAdministrativos>
  & Partial<Pick<DuenoReservaItem, CamposAdministrativos>>;

export type ReservasOperativasList = Omit<DuenoReservasListResponse, "items"> & {
  items: ReservaOperativaItem[];
};

type AuditoriaInasistencia = {
  motivo?: string;
  registrada_at: string;
  responsable?: string;
  automatica: boolean;
};

export type ReservaOperativaDetalle = Omit<
  ReservaOperativaItem,
  "cancha_id" | "cancha_nombre" | "cancha_modalidad" | "minutos_espera_validacion"
    | "ultimo_comprobante_pendiente" | "faltas_complejo" | "alerta_faltas"
> & {
  cancha: {
    id: string;
    nombre: string;
    modalidad: string;
    superficie: string;
    techada: boolean;
    iluminacion: boolean;
  };
  cupon_id?: string;
  adelanto_recibido: number;
  saldo_cobrado: number;
  saldo_por_cobrar: number;
  responsable_llegada?: string;
  responsable_cobro?: string;
  inasistencia?: AuditoriaInasistencia;
  correccion_inasistencia?: AuditoriaInasistencia;
  comprobantes: DuenoComprobanteInfo[];
  faltas_complejo?: number;
  alerta_faltas?: boolean;
};

export const METODOS_PAGO_SALDO = ["EFECTIVO", "YAPE", "PLIN", "TRANSFERENCIA", "TARJETA", "OTRO"] as const;
export type MetodoPagoSaldo = (typeof METODOS_PAGO_SALDO)[number];

export type CanchaAgenda = { id: string; nombre: string; activa: boolean };

export type DiaCalendarioAgenda = {
  fecha: string;
  activas: number;
  historial: number;
  atencion: number;
  bloqueos: number;
};

export type ResumenCalendarioAgenda = {
  dias: DiaCalendarioAgenda[];
  siguiente_fecha: string | null;
  proximo_turno: { fecha: string; inicio: string; cancha: string } | null;
};

export type RangoAgenda = { cancha_id: string; inicio: string; fin: string };

export type CrearReservaExterna = RangoAgenda & {
  cliente_externo_nombre: string;
  cliente_externo_telefono?: string;
  monto_total?: number;
  monto_adelanto?: number;
  notas?: string;
};

export type CrearBloqueo = RangoAgenda & { motivo_bloqueo: string };
