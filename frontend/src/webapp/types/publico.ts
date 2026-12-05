import type { ModalidadCancha } from "@/webapp/types/dueno";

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
