import { apiRequest, apiRequestBlob } from "./client";
import { DUENO_CACHE_KEYS, invalidateDuenoResources, reservasQueryString, type ListDuenoReservasQuery } from "./dueno";
import { getSession } from "./storage";
import { ApiClientError } from "@/webapp/types/api";
import type {
  CanchaAgenda, CrearBloqueo, CrearReservaExterna, MetodoPagoSaldo,
  ReservaOperativaDetalle, ReservaOperativaItem, ReservasOperativasList,
} from "@/webapp/types/reservasOperacion";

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

export function listarCanchasAgenda(signal: AbortSignal) {
  return apiRequest<CanchaAgenda[]>(`${prefijoOperacion()}/canchas?activa=true`, { signal });
}

export async function listarAgendaDiaria(fecha: string, signal: AbortSignal) {
  const prefijo = prefijoOperacion();
  const query = { fecha_desde: fecha, fecha_hasta: fecha, limit: 100, incluir_llegadas: prefijo === "/recepcionista" };

  async function listarDia(historial: boolean) {
    const items: ReservaOperativaItem[] = [];
    for (let offset = 0; ; offset += query.limit) {
      signal.throwIfAborted();
      const filtros = { ...query, offset };
      const pagina = historial
        ? await apiRequest<ReservasOperativasList>(`${prefijo}/reservas/historial${reservasQueryString(filtros)}`, { signal })
        : await listarReservasOperativas(filtros, signal);
      items.push(...pagina.items);
      if (!pagina.items.length || offset + pagina.items.length >= pagina.total) return items;
    }
  }

  const [activas, historial] = await Promise.all([
    listarDia(false),
    prefijo === "/dueno" ? listarDia(true) : [],
  ]);
  const porId = new Map<string, ReservaOperativaItem>();
  for (const item of [...activas, ...historial]) {
    const anterior = porId.get(item.id);
    if (!anterior || Date.parse(anterior.updated_at) <= Date.parse(item.updated_at)) porId.set(item.id, item);
  }
  return [...porId.values()].sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio));
}

export function obtenerDetalleAgenda(id: string, signal: AbortSignal) {
  return apiRequest<ReservaOperativaDetalle>(`${prefijoOperacion()}/reservas/${encodeURIComponent(id)}`, { signal });
}

export async function obtenerEvidenciaReserva(id: string, signal: AbortSignal) {
  return apiRequestBlob(`${prefijoOperacion()}/comprobantes/${encodeURIComponent(id)}/evidencia`, signal);
}

export async function buscarReservaPorQR(codigo: string, signal: AbortSignal) {
  return apiRequest<ReservaOperativaDetalle>(`${prefijoOperacion()}/reservas/qr/${encodeURIComponent(codigo)}`, { signal });
}

export type AccionReserva =
  | { tipo: "aprobar" }
  | { tipo: "cobrar-saldo"; metodoPago: MetodoPagoSaldo }
  | { tipo: "rechazar"; motivo: string }
  | { tipo: "checkin"; metodoPago?: MetodoPagoSaldo }
  | { tipo: "no-show"; motivo?: string }
  | { tipo: "cancelar"; motivo: string };

export async function actualizarReservaOperativa(id: string, accion: AccionReserva, signal: AbortSignal) {
  const prefijo = prefijoOperacion();
  if (accion.tipo === "cancelar" && prefijo !== "/dueno") {
    throw new ApiClientError({ status: 403, code: "FORBIDDEN", message: "Solo el dueño puede cancelar turnos o liberar bloqueos." });
  }
  const body = accion.tipo === "rechazar" || accion.tipo === "cancelar" || (accion.tipo === "no-show" && accion.motivo)
    ? { motivo: accion.motivo }
    : (accion.tipo === "checkin" || accion.tipo === "cobrar-saldo") && accion.metodoPago
      ? { metodo_pago_saldo: accion.metodoPago }
      : undefined;

  return guardarOperacion(
    prefijo,
    `${prefijo}/reservas/${encodeURIComponent(id)}/${accion.tipo}`,
    body,
    signal,
  );
}

export function crearReservaExterna(body: CrearReservaExterna, signal: AbortSignal) {
  const prefijo = prefijoOperacion();
  return guardarOperacion(prefijo, `${prefijo}/reservas/externas`, body, signal);
}

export function crearBloqueoAgenda(body: CrearBloqueo, signal: AbortSignal) {
  const prefijo = prefijoOperacion();
  return guardarOperacion(prefijo, `${prefijo}/bloqueos`, body, signal);
}

async function guardarOperacion(prefijo: string, path: string, body: Record<string, unknown> | undefined, signal: AbortSignal) {
  const reserva = await apiRequest<ReservaOperativaDetalle>(path, { method: "POST", body, signal });
  signal.throwIfAborted();
  if (prefijo === "/dueno") {
    invalidateDuenoResources(DUENO_CACHE_KEYS.porValidar);
    invalidateDuenoResources("dueno:operativo:");
  }
  return reserva;
}
