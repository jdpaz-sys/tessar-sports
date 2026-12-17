export type VistaNotificaciones = "sin_leer" | "todas" | "archivadas";
export type AccionNotificacion = "leer" | "archivar" | "restaurar";
export type AccionBandeja = "leer-todas" | "archivar-leidas";

export interface NotificacionItem {
  id: string;
  complejo_id?: string | null;
  reserva_id?: string | null;
  tipo: string;
  titulo: string;
  mensaje: string;
  leida: boolean;
  leida_at?: string | null;
  archivada_at?: string | null;
  created_at: string;
}

export interface NotificacionesListResponse {
  items: NotificacionItem[];
  total: number;
  total_no_leidas: number;
  total_leidas_activas: number;
  siguiente?: string;
  corte: string;
}

export interface ListNotificacionesParams {
  vista: VistaNotificaciones;
  complejoId?: string;
  antes?: string;
}
