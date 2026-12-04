import type { DuenoComprobanteInfo, DuenoReservaItem, DuenoReservasListResponse } from "./dueno";

type CamposAdministrativos = "notas_internas" | "precio_base" | "monto_descuento";

export type ReservaOperativaItem = Omit<DuenoReservaItem, CamposAdministrativos>
  & Partial<Pick<DuenoReservaItem, CamposAdministrativos>>;

export type ReservasOperativasList = Omit<DuenoReservasListResponse, "items"> & {
  items: ReservaOperativaItem[];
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
  comprobantes: DuenoComprobanteInfo[];
  faltas_complejo?: number;
  alerta_faltas?: boolean;
};

export const METODOS_PAGO_SALDO = ["EFECTIVO", "YAPE", "PLIN", "TRANSFERENCIA", "TARJETA", "OTRO"] as const;
export type MetodoPagoSaldo = (typeof METODOS_PAGO_SALDO)[number];
