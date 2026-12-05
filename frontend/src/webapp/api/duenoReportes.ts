import { apiRequest, apiRequestBlob, getDuenoComplejoId } from "@/webapp/api/client";
import { getSession } from "@/webapp/api/storage";
import { ApiClientError } from "@/webapp/types/api";
import type { RangoReportes, ResumenReportes } from "@/webapp/types/duenoReportes";

const RESUMEN_PATH = "/dueno/reportes/resumen";

export function comprobarSedeReportes(sedeId: string, signal: AbortSignal): void {
  signal.throwIfAborted();
  if (getSession()?.user.rol !== "DUENO" || getDuenoComplejoId() !== sedeId) {
    throw new DOMException("Cambió el contexto de reportes.", "AbortError");
  }
}

function query({ desde, hasta }: RangoReportes): string {
  return new URLSearchParams({ desde, hasta }).toString();
}

export async function getResumenReportes(sedeId: string, rango: RangoReportes, signal: AbortSignal) {
  comprobarSedeReportes(sedeId, signal);
  // El cliente captura X-Complejo-ID y cancela si cambia la sede o la sesión.
  const resumen = await apiRequest<ResumenReportes>(`${RESUMEN_PATH}?${query(rango)}`, { signal });
  comprobarSedeReportes(sedeId, signal);
  if (resumen.complejo_id !== sedeId) {
    throw new ApiClientError({
      status: 403,
      code: "TENANT_MISMATCH",
      message: "El reporte recibido corresponde a otra sede.",
    });
  }
  return resumen;
}

export async function exportarResumenReportes(sedeId: string, rango: RangoReportes, signal: AbortSignal) {
  comprobarSedeReportes(sedeId, signal);
  const blob = await apiRequestBlob(`${RESUMEN_PATH}/exportar?${query(rango)}`, signal);
  comprobarSedeReportes(sedeId, signal);
  if (!blob.size || blob.type.split(";")[0] !== "text/csv") {
    throw new Error("La respuesta no contiene un CSV válido.");
  }
  return blob;
}
