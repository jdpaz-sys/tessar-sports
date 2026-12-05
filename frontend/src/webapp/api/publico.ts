import { apiRequest } from "@/webapp/api/client";
import type {
  FiltrosComplejosPublicos,
  ListaComplejosPublicos,
  ListaComplejosPublicosPorCursor,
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
