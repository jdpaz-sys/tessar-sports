export type NotificacionTipoConocido =
  | "COMPROBANTE_POR_VALIDAR"
  | "RESERVA_POR_VALIDAR"
  | "RESERVA_SLA_VALIDACION"
  | "RESERVA_CONFIRMADA"
  | "COMPROBANTE_RECHAZADO"
  | "RESERVA_NO_SHOW"
  | "FALTAS_UMBRAL"
  | "RESERVA_CANCELADA"
  | "RESERVA_REPROGRAMADA"
  | "RECORDATORIO_PARTIDO"
  | "SUSCRIPCION_VENCIDA"
  | "SUSCRIPCION_POR_VENCER";

export type NotificacionTipo = NotificacionTipoConocido | (string & {});

/**
 * Representa una notificación in-app devuelta por Go (`reservas.NotificacionItem`).
 */
export interface NotificacionItem {
  id: string;
  complejo_id?: string | null;
  reserva_id?: string | null;
  tipo: NotificacionTipo;
  titulo: string;
  mensaje: string;
  leida: boolean;
  leida_at?: string | null;
  created_at: string;
}

/**
 * Respuesta paginada de `GET /api/v1/notificaciones` (`reservas.NotificacionesListResponse`).
 */
export interface NotificacionesListResponse {
  items: NotificacionItem[];
  total: number;
  total_no_leidas: number;
  limit: number;
  offset: number;
}

export interface ListNotificacionesParams {
  solo_no_leidas?: boolean;
  limit?: number;
  offset?: number;
}

/**
 * Respuesta de `POST /api/v1/notificaciones/leer-todas` (`reservas.LeerTodasNotificacionesResponse`).
 */
export interface LeerTodasNotificacionesResponse {
  marcadas_leidas: number;
}
