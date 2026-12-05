import type { ModalidadCancha, SuperficieCancha } from "@/webapp/types/dueno";

export type OrdenComplejosPublicos = "default" | "mejor_calificados";

export interface FiltrosComplejosPublicos {
  q?: string;
  departamento?: string;
  provincia?: string;
  distrito?: string;
  modalidad?: ModalidadCancha;
  orden?: OrdenComplejosPublicos;
  lat?: number;
  lng?: number;
  radio_km?: number;
}

export interface ComplejoPublico {
  id: string;
  slug: string;
  nombre: string;
  direccion_escrita: string;
  referencias: string | null;
  distrito: string;
  provincia: string;
  departamento: string;
  lat: number;
  lng: number;
  distancia_metros: number | null;
  foto_portada_url: string | null;
  tarifa_desde: number | null;
  rating_promedio: number;
  total_resenas: number;
  modalidades: string[];
  servicios: string[];
}

interface ListaComplejosPublicosBase {
  items: ComplejoPublico[];
  limit: number;
  modo_busqueda: "GPS" | "ZONA";
  radio_km?: number;
}

export interface ListaComplejosPublicos extends ListaComplejosPublicosBase {
  total: number;
  offset: number;
}

export interface ListaComplejosPublicosPorCursor extends ListaComplejosPublicosBase {
  siguiente_cursor?: string;
}

export interface FotoComplejoPublica {
  id: string;
  url: string;
  descripcion: string | null;
  orden: number;
  es_portada: boolean;
}

export interface CanchaPublica {
  id: string;
  nombre: string;
  modalidad: ModalidadCancha;
  superficie: SuperficieCancha;
  techada: boolean;
  iluminacion: boolean;
  foto_url: string | null;
  orden: number;
  rating_promedio: number;
  total_resenas: number;
}

export interface TarifaPublica {
  id: string;
  cancha_id: string | null;
  dia_semana: number;
  minuto_inicio: number;
  minuto_fin: number;
  precio_hora: number;
  etiqueta: string | null;
  es_hora_muerta: boolean;
}

export interface ComplejoFichaPublica {
  id: string;
  slug: string;
  nombre: string;
  acepta_reservas: boolean;
  motivo?: string;
  descripcion?: string;
  departamento: string;
  provincia: string;
  distrito: string;
  direccion_escrita?: string;
  referencias?: string;
  telefono_contacto?: string;
  lat?: number;
  lng?: number;
  rating_promedio: number;
  total_resenas: number;
  servicios: string[];
  fotos: FotoComplejoPublica[];
  canchas: CanchaPublica[];
  horarios: { dia_semana: number; minuto_apertura: number; minuto_cierre: number; cerrado: boolean }[];
  tarifas: TarifaPublica[];
  reglas_reserva?: {
    unidad_reserva_min: number;
    hold_duracion_min: number;
    tipo_adelanto: string;
    valor_adelanto: number;
    horas_min_cancelacion: number;
    terminos_reserva: string;
  };
  tipos_metodos_pago: string[];
}

export interface TurnoPublico {
  inicio: string;
  fin: string;
  hora_inicio: string;
  hora_fin: string;
  disponible: boolean;
  motivo_no_disponible?: "PASADO" | "OCUPADO" | "SIN_TARIFA";
  precio: number | null;
  es_hora_muerta: boolean;
  etiqueta_tarifa?: string;
}

export interface DisponibilidadPublica {
  complejo_id: string;
  complejo_slug: string;
  cancha_id: string;
  cancha_nombre: string;
  fecha: string;
  zona_horaria: "America/Lima";
  unidad_reserva_min: number;
  cerrado: boolean;
  hora_apertura?: string;
  hora_cierre?: string;
  slots: TurnoPublico[];
}

export interface ResenasPublicas {
  rating_promedio: number;
  total_resenas: number;
  total: number;
  limit: number;
  offset: number;
  items: {
    id: string;
    cancha_id: string;
    cancha_nombre: string;
    jugador_nombre_publico: string;
    estrellas: number;
    comentario: string | null;
    created_at: string;
  }[];
}

export interface RangoReservaPublica {
  cancha_id: string;
  inicio: string;
  fin: string;
}

export interface CotizacionPublica {
  disponible: boolean;
  monto_total: number;
  monto_adelanto: number;
  saldo_pendiente: number;
}
