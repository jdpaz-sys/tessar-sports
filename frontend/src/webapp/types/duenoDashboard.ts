import type { EstadoReservaDueno, ModalidadCancha, OrigenReservaDueno } from "./dueno";

export type PeriodoDashboardClave =
  | "hoy"
  | "7d"
  | "mes"
  | "mes_anterior"
  | "historico"
  | "personalizado";

export type AgrupacionSerieCobros = "DIA" | "MES";

export type CategoriaPorCobrar =
  | "CON_LLEGADA"
  | "TURNO_ANTERIOR"
  | "TURNO_HOY"
  | "FUTURA";

export interface DuenoDashboardQuery {
  periodo: PeriodoDashboardClave;
  desde?: string;
  hasta?: string;
}

export interface DashboardPeriodoInfo {
  clave: PeriodoDashboardClave;
  etiqueta: string;
  es_historico: boolean;
  desde: string | null;
  hasta: string | null;
}

export interface CobrosRegistradosResumen {
  ingresos_recibidos_total: number;
  adelantos_validados: number;
  saldos_cobrados: number;
  operaciones_count: number;
}

export interface CobrosHoyResumen extends CobrosRegistradosResumen {
  fecha: string;
  ingresos_turnos_hoy: number;
}

export interface SerieCobroPunto {
  clave: string;
  etiqueta: string;
  total: number;
  adelantos: number;
  saldos: number;
}

export interface DashboardSerieCobros {
  agrupacion: AgrupacionSerieCobros;
  puntos: SerieCobroPunto[];
}

export interface TurnosFinanzasResumen {
  ingresos_confirmados_total: number;
  adelantos_validados: number;
  saldos_pactados: number;
  inasistencias_no_cobradas: number;
  saldos_cobrados: number;
  saldos_por_cobrar: number;
  reservas_efectivas: number;
  canceladas_con_adelanto: number;
}

export interface PorCobrarTramo {
  monto: number;
  reservas_count: number;
}

export interface ReservaPorCobrarItem {
  id: string;
  fecha: string;
  inicio: string;
  fin: string;
  cancha_id: string;
  cancha_nombre: string;
  cliente_nombre: string;
  origen: OrigenReservaDueno;
  estado: EstadoReservaDueno;
  checkin_at?: string;
  monto_total: number;
  adelanto_recibido: number;
  saldo_pactado: number;
  saldo_por_cobrar: number;
  categoria: CategoriaPorCobrar;
}

export interface PorCobrarSedeResumen {
  total_monto: number;
  total_reservas: number;
  con_llegada: PorCobrarTramo;
  turnos_hoy: PorCobrarTramo;
  turnos_anteriores: PorCobrarTramo;
  reservas_futuras: PorCobrarTramo;
  items: ReservaPorCobrarItem[];
}

export interface AtencionOperativaResumen {
  por_validar_count: number;
  por_validar_demoradas_count: number;
  por_validar_monto_declarado: number;
  cobros_tras_llegada_count: number;
  cobros_tras_llegada_monto: number;
  turnos_por_cerrar_count: number;
  proxima_fecha_por_cerrar?: string;
}

export interface ActividadDeportivaResumen {
  turnos_hoy_total: number;
  turnos_hoy_completados: number;
  turnos_hoy_confirmados: number;
  turnos_hoy_por_validar: number;
  bloqueos_hoy: number;
  reservas_confirmadas_vigentes: number;
}

export interface ProximaReservaDashboardItem {
  id: string;
  fecha: string;
  es_hoy: boolean;
  en_curso: boolean;
  inicio: string;
  fin: string;
  cancha_id: string;
  cancha_nombre: string;
  cancha_modalidad: ModalidadCancha | string;
  cliente_nombre: string;
  origen: OrigenReservaDueno;
  estado: EstadoReservaDueno;
  monto_total: number;
  adelanto_recibido: number;
  saldo_por_cobrar: number;
  alerta_demora: boolean;
  faltas_complejo: number;
  alerta_faltas: boolean;
}

export interface OperacionSedeResumen {
  atencion: AtencionOperativaResumen;
  actividad: ActividadDeportivaResumen;
  proximas_reservas: ProximaReservaDashboardItem[];
}

export interface DuenoDashboardResponse {
  complejo_id: string;
  zona_horaria: string;
  fecha_hoy: string;
  generado_at: string;
  periodo: DashboardPeriodoInfo;
  cobros_periodo: CobrosRegistradosResumen;
  cobros_historico: CobrosRegistradosResumen;
  cobros_hoy: CobrosHoyResumen;
  serie_cobros: DashboardSerieCobros;
  turnos_periodo: TurnosFinanzasResumen;
  por_cobrar: PorCobrarSedeResumen;
  operacion: OperacionSedeResumen;
}
