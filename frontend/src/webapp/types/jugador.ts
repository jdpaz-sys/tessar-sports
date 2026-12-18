import type { ModalidadCancha, SuperficieCancha } from "@/webapp/types/dueno";

export type EstadoReservaJugador =
  | "PENDIENTE_PAGO"
  | "POR_VALIDAR"
  | "CONFIRMADA"
  | "COMPLETADA"
  | "EXPIRADA"
  | "RECHAZADA"
  | "CANCELADA"
  | "NO_SHOW";

export type ModalidadPagoReserva = "CON_ADELANTO" | "SIN_ADELANTO";
export type TipoAdelantoReserva = "PORCENTAJE" | "MONTO_FIJO";
export type TipoDescuentoCupon = "PORCENTAJE" | "MONTO_FIJO";
export type EstadoRevisionComprobante = "PENDIENTE" | "APROBADO" | "RECHAZADO";
export type TipoMetodoPagoManual = "YAPE" | "PLIN" | "TRANSFERENCIA";

export interface CotizacionTramoJugador {
  tarifa_id: string;
  inicio: string;
  fin: string;
  hora_inicio: string;
  hora_fin: string;
  duracion_min: number;
  precio_hora: number;
  subtotal: number;
  es_hora_muerta: boolean;
  es_tarifa_cancha: boolean;
  etiqueta?: string;
}

export interface CuponAplicadoJugador {
  id: string;
  codigo: string;
  descripcion?: string;
  tipo_descuento: TipoDescuentoCupon;
  valor_descuento: number;
  acumulable_hora_muerta: boolean;
}

export interface CotizarJugadorPayload {
  cancha_id: string;
  inicio: string;
  fin: string;
  codigo_cupon?: string;
}

export interface CotizacionJugadorResponse {
  modalidad_pago: ModalidadPagoReserva;
  complejo_id: string;
  cancha_id: string;
  inicio: string;
  fin: string;
  duracion_min: number;
  disponible: boolean;
  precio_base: number;
  monto_descuento: number;
  monto_total: number;
  tipo_adelanto: TipoAdelantoReserva;
  valor_adelanto: number;
  monto_adelanto: number;
  saldo_pendiente: number;
  hold_duracion_min: number;
  horas_min_cancelacion: number;
  incluye_hora_muerta: boolean;
  cupon_aplicado?: CuponAplicadoJugador;
  desglose: CotizacionTramoJugador[];
  terminos_reserva: string;
}

export interface CrearReservaJugadorPayload {
  complejo_id: string;
  cancha_id: string;
  inicio: string;
  fin: string;
  codigo_cupon?: string;
  acepta_terminos: boolean;
  importes_esperados?: Pick<CotizacionJugadorResponse, "monto_total" | "monto_adelanto">;
}

export interface MetodoPagoPublicoComplejo {
  id: string;
  tipo: TipoMetodoPagoManual | string;
  etiqueta?: string;
  titular?: string;
  entidad_financiera?: string;
  numero_destino?: string;
  cci?: string;
  qr_url?: string;
  llave_publica?: string;
  instrucciones?: string;
}

export interface ReservaResumenJugador {
  modalidad_pago: ModalidadPagoReserva;
  id: string;
  complejo_id: string;
  complejo_nombre: string;
  cancha_id: string;
  cancha_nombre: string;
  jugador_id: string;
  origen: string;
  estado: EstadoReservaJugador;
  inicio: string;
  fin: string;
  duracion_min: number;
  cupon_id?: string;
  precio_base: number;
  monto_descuento: number;
  monto_total: number;
  monto_adelanto: number;
  saldo_pendiente: number;
  terminos_aceptados_at: string;
  terminos_globales_version?: string;
  hold_expira_at?: string;
  created_at: string;
}

export interface CrearReservaJugadorResponse {
  reserva: ReservaResumenJugador;
  hold_segundos_restantes: number;
  cupon_aplicado?: CuponAplicadoJugador;
  desglose: CotizacionTramoJugador[];
  metodos_pago: MetodoPagoPublicoComplejo[];
}

export interface ComprobanteJugadorInfo {
  id: string;
  reserva_id: string;
  metodo_pago_id: string;
  metodo_pago_tipo: string;
  es_automatico: boolean;
  estado_revision: EstadoRevisionComprobante;
  monto_declarado: number;
  monto_conciliado?: number;
  codigo_operacion?: string;
  evidencia_endpoint?: string;
  evidencia_url?: string;
  imagen_purgada_at?: string;
  validado_at?: string;
  motivo_rechazo?: string;
  created_at: string;
}

export interface SubirComprobanteJugadorInput {
  reservaId: string;
  metodoPagoId: string;
  codigoOperacion: string;
  montoDeclarado: number;
  archivo: File;
}

export interface SubirComprobanteJugadorResponse {
  reserva_id: string;
  estado_reserva: EstadoReservaJugador;
  por_validar_desde: string;
  comprobante: ComprobanteJugadorInfo;
}

export interface FiltroMisReservas {
  estado?: EstadoReservaJugador;
  /** true = solo la papelera del jugador; por defecto se excluye. */
  papelera?: boolean;
  limit?: number;
  offset?: number;
}

export interface JugadorReservaItem {
  id: string;
  complejo_id: string;
  complejo_slug: string;
  complejo_nombre: string;
  complejo_direccion?: string;
  cancha_id: string;
  cancha_nombre: string;
  cancha_modalidad: ModalidadCancha;
  estado: EstadoReservaJugador;
  origen: string;
  inicio: string;
  fin: string;
  duracion_min: number;
  monto_total: number;
  monto_adelanto: number;
  saldo_pendiente: number;
  hold_expira_at?: string;
  hold_segundos_restantes?: number;
  por_validar_desde?: string;
  codigo_qr?: string;
  created_at: string;
  papelera_at?: string;
  /** Solo reservas abandonadas: fecha en que se eliminarán definitivamente. */
  papelera_elimina_at?: string;
}

export interface JugadorReservasListResponse {
  items: JugadorReservaItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface ComplejoRutaJugador {
  id: string;
  slug: string;
  nombre: string;
  direccion_escrita?: string;
  referencias?: string;
  distrito: string;
  provincia: string;
  departamento: string;
  telefono_contacto?: string;
  lat: number | null;
  lng: number | null;
  horas_min_cancelacion: number;
}

export interface CanchaReservaJugador {
  id: string;
  nombre: string;
  modalidad: ModalidadCancha;
  superficie: SuperficieCancha;
  techada: boolean;
  iluminacion: boolean;
}

export interface ResenaResumenJugador {
  id: string;
  estrellas: number;
  comentario: string | null;
  created_at: string;
}

export interface JugadorReservaDetail {
  id: string;
  jugador_id: string;
  estado: EstadoReservaJugador;
  origen: string;
  inicio: string;
  fin: string;
  duracion_min: number;
  precio_base: number;
  monto_descuento: number;
  monto_total: number;
  monto_adelanto: number;
  saldo_pendiente: number;
  metodo_pago_saldo?: string;
  saldo_pagado_at?: string;
  terminos_aceptados_at?: string;
  terminos_globales_version?: string;
  hold_expira_at?: string;
  hold_segundos_restantes?: number;
  por_validar_desde?: string;
  codigo_qr?: string;
  checkin_at?: string;
  cancelado_at?: string;
  motivo_cancelacion?: string;
  motivo_rechazo?: string;
  reembolso_pendiente: boolean;
  reembolso_resuelto_at?: string;
  reprogramaciones_count: number;
  cotizacion_reprogramacion?: CotizacionReprogramacion;
  puede_calificar: boolean;
  resena: ResenaResumenJugador | null;
  complejo: ComplejoRutaJugador;
  cancha: CanchaReservaJugador;
  comprobantes: ComprobanteJugadorInfo[];
  metodos_pago?: MetodoPagoPublicoComplejo[];
  created_at: string;
  updated_at: string;
}

export interface CotizacionReprogramacion {
  inicio: string;
  fin: string;
  monto_total: number;
  monto_adelanto: number;
  saldo_pendiente: number;
}

export interface ReprogramarReservaPayload {
  cancha_id: string;
  nuevo_inicio: string;
  nuevo_fin: string;
  reprogramaciones_esperadas: number;
  importes_esperados?: Pick<CotizacionReprogramacion, "monto_total" | "monto_adelanto">;
}

export interface CrearResenaJugadorPayload {
  estrellas: number;
  comentario?: string;
}

export interface ResenaCreadaJugador {
  id: string;
  reserva_id: string;
  complejo_id: string;
  cancha_id: string;
  jugador_id: string;
  estrellas: number;
  comentario: string | null;
  created_at: string;
}
