import { apiRequest } from "@/webapp/api/client";
import type {
  ComplejoFichaPublica,
  CotizacionPublica,
  DisponibilidadPublica,
  FiltrosComplejosPublicos,
  ListaComplejosPublicos,
  ListaComplejosPublicosPorCursor,
  RangoReservaPublica,
  ResenasPublicas,
} from "@/webapp/types/publico";

type ConsultaPorOffset = FiltrosComplejosPublicos & {
  limit?: number;
  offset?: number;
  cursor?: never;
};

type ConsultaPorCursor = Omit<FiltrosComplejosPublicos, "orden"> & {
  limit?: number;
  cursor: string;
  orden?: "default";
  offset?: never;
};

export function listarComplejosPublicos(
  consulta: ConsultaPorOffset,
  signal?: AbortSignal
): Promise<ListaComplejosPublicos>;
export function listarComplejosPublicos(
  consulta: ConsultaPorCursor,
  signal?: AbortSignal
): Promise<ListaComplejosPublicosPorCursor>;
export function listarComplejosPublicos(
  consulta: ConsultaPorOffset | ConsultaPorCursor,
  signal?: AbortSignal
) {
  const params = new URLSearchParams();
  for (const [nombre, valor] of Object.entries(consulta)) {
    if (valor !== undefined && valor !== "") params.set(nombre, String(valor));
  }

  return apiRequest<ListaComplejosPublicos | ListaComplejosPublicosPorCursor>(
    `/api/v1/public/complejos?${params}`,
    { auth: false, credentials: "omit", signal }
  );
}

export function rutaComplejoPublico(slug: string): string {
  return `/explorar/${encodeURIComponent(slug)}`;
}

function endpointComplejo(slug: string) {
  return `/api/v1/public/complejos/${encodeURIComponent(slug)}`;
}

export function obtenerFichaComplejo(slug: string, signal?: AbortSignal) {
  return apiRequest<ComplejoFichaPublica>(endpointComplejo(slug), {
    auth: false, credentials: "omit", signal,
  });
}

export function obtenerDisponibilidad(slug: string, canchaId: string, fecha: string, signal?: AbortSignal) {
  const params = new URLSearchParams({ cancha_id: canchaId, fecha });
  return apiRequest<DisponibilidadPublica>(`${endpointComplejo(slug)}/disponibilidad?${params}`, {
    auth: false, credentials: "omit", signal,
  });
}

export function listarResenasPublicas(slug: string, offset: number, limit: number, signal?: AbortSignal) {
  const params = new URLSearchParams({ offset: String(offset), limit: String(limit) });
  return apiRequest<ResenasPublicas>(`${endpointComplejo(slug)}/resenas?${params}`, {
    auth: false, credentials: "omit", signal,
  });
}

export function cotizarTurnoPublico(slug: string, rango: RangoReservaPublica, signal?: AbortSignal) {
  return apiRequest<CotizacionPublica>(`${endpointComplejo(slug)}/cotizar`, {
    method: "POST", body: { ...rango }, auth: false, credentials: "omit", signal,
  });
}
