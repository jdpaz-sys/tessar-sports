import type { RequisitoPublicacion } from "@/webapp/types/api";

export type ModalidadPagoComplejo = "SIN_ADELANTO" | "CON_ADELANTO";
export type TipoAdelantoComplejo = "PORCENTAJE" | "MONTO_FIJO";
export type EstadoSuscripcionDueno =
  | "PRUEBA"
  | "ACTIVA"
  | "VENCIDA"
  | "SUSPENDIDA";

export type EstadoReservaDueno =
  | "PENDIENTE_PAGO"
  | "POR_VALIDAR"
  | "CONFIRMADA"
  | "COMPLETADA"
  | "EXPIRADA"
  | "RECHAZADA"
  | "CANCELADA"
  | "NO_SHOW";

export type OrigenReservaDueno =
  | "APP"
  | "EXTERNA"
  | "BLOQUEO_MANTENIMIENTO";

export interface ChecklistPublicacion {
  listo_para_publicar: boolean;
  canchas_activas: number;
  horarios_abiertos: number;
  tarifas_activas: number;
  metodos_pago_activos: number;
  requisitos_faltantes: RequisitoPublicacion[];
}

export interface DuenoComplejoPerfil {
  id: string;
  dueno_id: string;
  plan_actual_id: string | null;
  slug: string;
  nombre: string;
  descripcion: string | null;
  telefono_contacto: string | null;
  servicios: string[];
  departamento: string;
  provincia: string;
  distrito: string;
  lat: number | null;
  lng: number | null;
  direccion_escrita: string | null;
  referencias: string | null;
  publicado: boolean;
  unidad_reserva_min: number;
  hold_duracion_min: number;
  modalidad_pago: ModalidadPagoComplejo;
  margen_anticipacion_min: number;
  exigir_adelanto_si_4_faltas: boolean;
  tipo_adelanto: TipoAdelantoComplejo;
  valor_adelanto: number;
  horas_min_cancelacion: number;
  terminos_reserva: string | null;
  estado_suscripcion: EstadoSuscripcionDueno;
  suscripcion_vence_at: string | null;
  checklist_publicacion: ChecklistPublicacion;
  created_at: string;
  updated_at: string;
}

export interface ComplejoFotoItem {
  id: string;
  complejo_id: string;
  url: string;
  storage_key?: string;
  descripcion: string | null;
  orden: number;
  es_portada: boolean;
  created_at: string;
}

export interface DuenoComprobanteInfo {
  id: string;
  reserva_id: string;
  metodo_pago_id: string;
  metodo_pago_tipo: string;
  es_automatico: boolean;
  estado_revision: string;
  monto_declarado: number;
  monto_conciliado?: number;
  codigo_operacion?: string;
  evidencia_endpoint?: string;
  evidencia_url?: string;
  validado_at?: string;
  motivo_rechazo?: string;
  imagen_purgada_at?: string;
  created_at: string;
}

export interface DuenoReservaItem {
  id: string;
  complejo_id: string;
  cancha_id: string;
  cancha_nombre: string;
  cancha_modalidad: string;
  origen: OrigenReservaDueno;
  estado: EstadoReservaDueno;
  inicio: string;
  fin: string;
  duracion_min: number;
  jugador_id?: string;
  jugador_nombre?: string;
  jugador_telefono?: string;
  cliente_externo_nombre?: string;
  cliente_externo_telefono?: string;
  motivo_bloqueo?: string;
  notas_internas?: string;
  precio_base: number;
  monto_descuento: number;
  monto_total: number;
  monto_adelanto: number;
  saldo_pendiente: number;
  metodo_pago_saldo?: string;
  saldo_pagado_at?: string;
  hold_expira_at?: string;
  por_validar_desde?: string;
  alerta_demora: boolean;
  minutos_espera_validacion?: number;
  ultimo_comprobante_pendiente?: DuenoComprobanteInfo;
  codigo_qr?: string;
  checkin_at?: string;
  cancelado_at?: string;
  motivo_cancelacion?: string;
  reembolso_pendiente: boolean;
  reembolso_resuelto_at?: string;
  reprogramaciones_count: number;
  faltas_complejo: number;
  alerta_faltas: boolean;
  created_at: string;
  updated_at: string;
}

export interface DuenoReservasListResponse {
  items: DuenoReservaItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface DuenoFinanzasResumen {
  ingresos_confirmados_total: number;
  adelantos_cobrados: number;
  saldos_cobrados: number;
  saldos_pendientes_por_cobrar: number;
  reembolsos_pendientes_count: number;
}

export interface DuenoConteosResumen {
  total: number;
  por_estado: Record<string, number>;
  por_origen: Record<string, number>;
}

export interface DuenoOcupacionCancha {
  cancha_id: string;
  cancha_nombre: string;
  modalidad: string;
  activa: boolean;
  reservas_efectivas: number;
  horas_disponibles: number;
  horas_ocupadas: number;
  horas_bloqueadas: number;
  tasa_ocupacion_porcentaje: number;
}

export interface DuenoReporteResumenResponse {
  complejo_id: string;
  desde: string;
  hasta: string;
  zona_horaria: string;
  finanzas: DuenoFinanzasResumen;
  conteos: DuenoConteosResumen;
  ocupacion_por_cancha: DuenoOcupacionCancha[];
}

export interface DuenoOperativoHoyBundle {
  fecha: string;
  agendaHoy: DuenoReservasListResponse | null;
  resumenHoy: DuenoReporteResumenResponse | null;
  agendaErrorMessage: string | null;
  resumenErrorMessage: string | null;
}
