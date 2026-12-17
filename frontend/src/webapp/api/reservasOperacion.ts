import { invalidateCache } from "./cache";
import { apiRequest, apiRequestBlob, getDuenoComplejoId } from "./client";
import { DUENO_CACHE_KEYS, invalidateDuenoResources, reservasQueryString, type ListDuenoReservasQuery } from "./dueno";
import { esUuidValido } from "./jugador";
import { getSession } from "./storage";
import { ApiClientError } from "@/webapp/types/api";
import type {
  CanchaAgenda, CrearBloqueo, CrearReservaExterna, MetodoPagoSaldo,
  ReservaOperativaDetalle, ReservaOperativaItem, ReservasOperativasList, ResumenCalendarioAgenda,
} from "@/webapp/types/reservasOperacion";

function prefijoOperacion() {
  switch (getSession()?.user.rol) {
    case "DUENO": return "/dueno";
    case "RECEPCIONISTA": return "/recepcionista";
    default:
      throw new ApiClientError({ status: 403, code: "FORBIDDEN", message: "Acceso restringido." });
  }
}

export function recepcionPorValidarCacheKey(): string {
  const user = getSession()?.user;
  return `recepcion:${user?.id ?? "sin-sesion"}:${user?.complejo_id ?? "sin-sede"}:reservas:por-validar`;
}

export function invalidarPorValidarOperativo(): void {
  const rol = getSession()?.user.rol;
  if (rol === "DUENO") {
    invalidateDuenoResources(DUENO_CACHE_KEYS.porValidar);
  } else if (rol === "RECEPCIONISTA") {
    invalidateCache(recepcionPorValidarCacheKey());
  }
}

function claveContextoRecepcion(): string | undefined {
  const user = getSession()?.user;
  if (!user?.id) return undefined;
  const sedeId = user.rol === "DUENO" ? getDuenoComplejoId() : user.rol === "RECEPCIONISTA" ? (user.complejo_id ?? undefined) : undefined;
  if (!esUuidValido(sedeId)) return undefined;
  return `fdp:recepcion-turno:${user.id}:${sedeId}`;
}

export function leerTurnoRecepcionActivo(): string | undefined {
  const clave = claveContextoRecepcion();
  if (!clave || typeof window === "undefined") return undefined;
  try {
    const guardado = window.sessionStorage.getItem(clave);
    return esUuidValido(guardado) ? guardado : undefined;
  } catch {
    return undefined;
  }
}

export function guardarTurnoRecepcionActivo(reservaId: string): void {
  const clave = claveContextoRecepcion();
  if (!clave || !esUuidValido(reservaId) || typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(clave, reservaId);
  } catch {
    // Si el navegador bloquea sessionStorage, la operación continúa en memoria/URL.
  }
}

export function limpiarTurnoRecepcionActivo(): void {
  const clave = claveContextoRecepcion();
  if (!clave || typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(clave);
  } catch {
    // Ignorar restricciones de almacenamiento del navegador.
  }
}

export function detalleAReservaOperativaItem(detalle: ReservaOperativaDetalle): ReservaOperativaItem {
  const comprobantePendiente = detalle.comprobantes.find((item) => item.estado_revision === "PENDIENTE");
  const esperaMs = detalle.por_validar_desde ? Math.max(0, Date.now() - Date.parse(detalle.por_validar_desde)) : undefined;
  return {
    id: detalle.id,
    complejo_id: detalle.complejo_id,
    cancha_id: detalle.cancha.id,
    cancha_nombre: detalle.cancha.nombre,
    cancha_modalidad: detalle.cancha.modalidad,
    origen: detalle.origen,
    estado: detalle.estado,
    inicio: detalle.inicio,
    fin: detalle.fin,
    duracion_min: detalle.duracion_min,
    jugador_id: detalle.jugador_id,
    jugador_nombre: detalle.jugador_nombre,
    jugador_telefono: detalle.jugador_telefono,
    cliente_externo_nombre: detalle.cliente_externo_nombre,
    cliente_externo_telefono: detalle.cliente_externo_telefono,
    motivo_bloqueo: detalle.motivo_bloqueo,
    notas_internas: detalle.notas_internas,
    precio_base: detalle.precio_base,
    monto_descuento: detalle.monto_descuento,
    monto_total: detalle.monto_total,
    monto_adelanto: detalle.monto_adelanto,
    saldo_pendiente: detalle.saldo_pendiente,
    metodo_pago_saldo: detalle.metodo_pago_saldo,
    saldo_pagado_at: detalle.saldo_pagado_at,
    hold_expira_at: detalle.hold_expira_at,
    por_validar_desde: detalle.por_validar_desde,
    alerta_demora: detalle.alerta_demora,
    minutos_espera_validacion: esperaMs !== undefined ? Math.floor(esperaMs / 60_000) : undefined,
    ultimo_comprobante_pendiente: comprobantePendiente,
    codigo_qr: detalle.codigo_qr,
    checkin_at: detalle.checkin_at,
    asistencia_corregida: Boolean(detalle.correccion_inasistencia),
    cancelado_at: detalle.cancelado_at,
    motivo_cancelacion: detalle.motivo_cancelacion,
    reembolso_pendiente: detalle.reembolso_pendiente,
    reembolso_resuelto_at: detalle.reembolso_resuelto_at,
    reprogramaciones_count: detalle.reprogramaciones_count,
    faltas_complejo: detalle.faltas_complejo ?? 0,
    alerta_faltas: Boolean(detalle.alerta_faltas),
    created_at: detalle.created_at,
    updated_at: detalle.updated_at,
  };
}

export async function listarReservasOperativas(query: ListDuenoReservasQuery, signal?: AbortSignal) {
  return apiRequest<ReservasOperativasList>(`${prefijoOperacion()}/reservas${reservasQueryString(query)}`, { signal });
}

export function obtenerResumenPorValidarRecepcion(signal?: AbortSignal) {
  return listarReservasOperativas({ estado: "POR_VALIDAR", limit: 1 }, signal);
}

export function listarCanchasAgenda(signal: AbortSignal) {
  return apiRequest<CanchaAgenda[]>(`${prefijoOperacion()}/canchas?activa=true`, { signal });
}

export function obtenerCalendarioAgenda(mes: string, cancha: string, signal: AbortSignal) {
  const query = new URLSearchParams({ mes });
  if (cancha) query.set("cancha_id", cancha);
  return apiRequest<ResumenCalendarioAgenda>(`/dueno/reservas/calendario?${query}`, { signal });
}

export async function listarAgendaDiaria(fecha: string, signal: AbortSignal, incluirInasistenciasRecepcion = false) {
  const prefijo = prefijoOperacion();
  const query = { fecha_desde: fecha, fecha_hasta: fecha, limit: 100, incluir_llegadas: prefijo === "/recepcionista" };

  async function listarDia(ruta: string) {
    const items: ReservaOperativaItem[] = [];
    for (let offset = 0; ; offset += query.limit) {
      signal.throwIfAborted();
      const filtros = { ...query, offset };
      const pagina = await apiRequest<ReservasOperativasList>(
        `${prefijo}/reservas${ruta}${reservasQueryString(filtros)}`, { signal }
      );
      items.push(...pagina.items);
      if (!pagina.items.length || offset + pagina.items.length >= pagina.total) return items;
    }
  }

  const [activas, historial] = await Promise.all([
    listarDia(""),
    prefijo === "/dueno" ? listarDia("/historial")
      : incluirInasistenciasRecepcion ? listarDia("/inasistencias") : [],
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
  | { tipo: "cancelar" | "corregir-inasistencia"; motivo: string };

export async function actualizarReservaOperativa(id: string, accion: AccionReserva, signal: AbortSignal) {
  const prefijo = prefijoOperacion();
  if (accion.tipo === "cancelar" && prefijo !== "/dueno") {
    throw new ApiClientError({ status: 403, code: "FORBIDDEN", message: "Solo el dueño puede cancelar turnos o liberar bloqueos." });
  }
  const body = accion.tipo === "rechazar" || accion.tipo === "cancelar" || accion.tipo === "corregir-inasistencia" || (accion.tipo === "no-show" && accion.motivo)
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
  invalidarPorValidarOperativo();
  if (prefijo === "/dueno") {
    invalidateDuenoResources("dueno:operativo:");
  }
  return reserva;
}
