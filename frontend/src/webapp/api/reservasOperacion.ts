import { apiRequest, apiRequestBlob } from "./client";
import { DUENO_CACHE_KEYS, invalidateDuenoResources, reservasQueryString, type ListDuenoReservasQuery } from "./dueno";
import { getSession } from "./storage";
import { ApiClientError } from "@/webapp/types/api";
import type { MetodoPagoSaldo, ReservaOperativaDetalle, ReservasOperativasList } from "@/webapp/types/reservasOperacion";

function prefijoOperacion() {
  switch (getSession()?.user.rol) {
    case "DUENO": return "/dueno";
    case "RECEPCIONISTA": return "/recepcionista";
    default:
      throw new ApiClientError({ status: 403, code: "FORBIDDEN", message: "Acceso restringido." });
  }
}

export async function listarReservasOperativas(query: ListDuenoReservasQuery, signal: AbortSignal) {
  return apiRequest<ReservasOperativasList>(`${prefijoOperacion()}/reservas${reservasQueryString(query)}`, { signal });
}

export async function obtenerEvidenciaReserva(id: string, signal: AbortSignal) {
  return apiRequestBlob(`${prefijoOperacion()}/comprobantes/${encodeURIComponent(id)}/evidencia`, signal);
}

export async function buscarReservaPorQR(codigo: string, signal: AbortSignal) {
  return apiRequest<ReservaOperativaDetalle>(`${prefijoOperacion()}/reservas/qr/${encodeURIComponent(codigo)}`, { signal });
}

export type AccionReserva =
  | { tipo: "aprobar" }
  | { tipo: "rechazar"; motivo: string }
  | { tipo: "checkin"; metodoPago?: MetodoPagoSaldo }
  | { tipo: "no-show"; motivo?: string };

export async function actualizarReservaOperativa(id: string, accion: AccionReserva, signal: AbortSignal) {
  const prefijo = prefijoOperacion();
  const body = accion.tipo === "rechazar" || (accion.tipo === "no-show" && accion.motivo)
    ? { motivo: accion.motivo }
    : accion.tipo === "checkin" && accion.metodoPago
      ? { metodo_pago_saldo: accion.metodoPago }
      : undefined;

  const reserva = await apiRequest<ReservaOperativaDetalle>(
    `${prefijo}/reservas/${encodeURIComponent(id)}/${accion.tipo}`,
    { method: "POST", body, signal },
  );
  if (prefijo === "/dueno") {
    invalidateDuenoResources(DUENO_CACHE_KEYS.porValidar);
    invalidateDuenoResources("dueno:operativo:");
  }
  return reserva;
}
