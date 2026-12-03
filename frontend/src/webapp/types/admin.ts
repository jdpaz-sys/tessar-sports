export type PlanPeriodicidad = "PRUEBA" | "MENSUAL" | "ANUAL";

export type PlanUnidadDuracion = "DIAS" | "MESES";

export type EstadoSuscripcion =
  | "PRUEBA"
  | "ACTIVA"
  | "VENCIDA"
  | "SUSPENDIDA";

export type EstadoHistorialSuscripcion = EstadoSuscripcion | "CANCELADA";

export type NivelReportes = "BASICO" | "ESTANDAR" | "COMPLETO";

export interface ConfiguracionPlan {
  max_complejos: number | null;
  max_canchas: number | null;
  max_recepcionistas: number | null;
  max_cupones: number | null;
  max_fotos: number | null;
  nivel_reportes: NivelReportes;
  permite_exportar_reportes: boolean;
  orden: number;
}

export interface Plan extends ConfiguracionPlan {
  id: string;
  codigo: string;
  nombre: string;
  periodicidad: PlanPeriodicidad;
  unidad_duracion: PlanUnidadDuracion;
  cantidad_duracion: number;
  precio: number;
  descripcion: string | null;
  activo: boolean;
  created_at: string;
  updated_at: string;
}

export interface CreatePlanRequest extends ConfiguracionPlan {
  codigo?: string;
  nombre: string;
  periodicidad: PlanPeriodicidad;
  unidad_duracion: PlanUnidadDuracion;
  cantidad_duracion: number;
  precio: number;
  descripcion?: string;
  activo?: boolean;
}

export interface UpdatePlanRequest extends Partial<ConfiguracionPlan> {
  nombre?: string;
  precio?: number;
  descripcion?: string;
  activo?: boolean;
}

export interface ComplejosMetricas {
  total: number;
  prueba: number;
  activa: number;
  vencida: number;
  suspendida: number;
  por_vencer_7_dias: number;
}

export interface IngresosMetricas {
  total: number;
  mes_actual: number;
  moneda: string;
}

export interface ReservasMetricas {
  total: number;
  confirmadas: number;
  completadas: number;
  confirmadas_completadas: number;
}

export interface MetricasGlobalesResponse {
  complejos: ComplejosMetricas;
  ingresos_suscripciones: IngresosMetricas;
  reservas: ReservasMetricas;
  generado_at: string;
}

export interface CreateDuenoInput {
  email: string;
  password: string;
  nombre_completo: string;
  telefono: string;
}

interface DatosComplejo {
  nombre: string;
  slug?: string;
  descripcion?: string;
  telefono_contacto?: string;
  departamento?: string;
  provincia?: string;
  distrito?: string;
}

interface AltaDuenoNuevo extends RenovarSuscripcionRequest {
  dueno: CreateDuenoInput;
  dueno_id?: never;
}

export type CreateComplejoRequest = DatosComplejo & (
  | AltaDuenoNuevo
  | { dueno_id: string; dueno?: never }
);

export interface DuenoResumen {
  id: string;
  email: string;
  nombre_completo: string;
  telefono: string | null;
  activo: boolean;
}

export interface PlanVigenteResumen {
  id: string;
  codigo: string;
  nombre: string;
  periodicidad: PlanPeriodicidad;
  precio: number;
}

export interface ComplejoItem {
  id: string;
  slug: string;
  nombre: string;
  descripcion: string | null;
  telefono_contacto: string | null;
  departamento: string;
  provincia: string;
  distrito: string;
  publicado: boolean;
  estado_suscripcion: EstadoSuscripcion;
  suscripcion_vence_at: string | null;
  dueno: DuenoResumen;
  plan_actual: PlanVigenteResumen | null;
  created_at: string;
  updated_at: string;
}

export interface SuscripcionHistorialItem {
  dias_regalo: number;
  id: string;
  complejo_id: string;
  plan_id: string;
  plan_nombre: string;
  periodicidad: PlanPeriodicidad;
  monto_cobrado: number;
  metodo_pago_saas: string | null;
  referencia_pago: string | null;
  estado: EstadoHistorialSuscripcion;
  inicio_at: string;
  fin_at: string;
  registrado_por: string;
  registrado_por_nombre?: string | null;
  observaciones: string | null;
  created_at: string;
}

export interface ComplejoDetalleResponse extends ComplejoItem {
  dias_regalo_disponible: boolean;
  historial: SuscripcionHistorialItem[];
}

export interface OperacionSuscripcionResponse extends ComplejoItem {
  evento_historial: SuscripcionHistorialItem;
}

export interface ListComplejosParams {
  estado_suscripcion?: EstadoSuscripcion;
  por_vencer_dias?: number;
  page?: number;
  limit?: number;
}

export interface ComplejosListResponse {
  items: ComplejoItem[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
}

export interface RenovarSuscripcionRequest {
  dias_regalo?: number;
  plan_id: string;
  monto_cobrado?: number;
  metodo_pago_saas?: string;
  referencia_pago?: string;
  observaciones?: string;
}

export interface CambiarEstadoSuscripcionRequest {
  estado: EstadoSuscripcion;
  motivo?: string;
  observaciones?: string;
}
