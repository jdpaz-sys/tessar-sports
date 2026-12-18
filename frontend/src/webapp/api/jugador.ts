import { apiRequest, apiRequestBlob } from "@/webapp/api/client";
import { resolvePublicMediaUrl } from "@/webapp/api/duenoConfig";
import { ApiClientError } from "@/webapp/types/api";
import type {
  CotizacionJugadorResponse,
  CotizarJugadorPayload,
  CrearResenaJugadorPayload,
  CrearReservaJugadorPayload,
  CrearReservaJugadorResponse,
  FiltroMisReservas,
  JugadorReservaDetail,
  JugadorReservasListResponse,
  ReprogramarReservaPayload,
  ResenaCreadaJugador,
  SubirComprobanteJugadorInput,
  SubirComprobanteJugadorResponse,
} from "@/webapp/types/jugador";

const UPLOAD_COMPROBANTE_TIMEOUT_MS = 30_000;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const MAX_EVIDENCIA_BYTES = 5 * 1024 * 1024;
export const TIPOS_IMAGEN_COMPROBANTE = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export function esRutaRelativaSegura(ruta: string): boolean {
  return (
    typeof ruta === "string" &&
    ruta.startsWith("/") &&
    !ruta.startsWith("//") &&
    !/[\u0000-\u001f\u007f\\]/.test(ruta)
  );
}

export function esUuidValido(valor: string | null | undefined): valor is string {
  return typeof valor === "string" && UUID_REGEX.test(valor.trim());
}

export function rutaMisReservas(reservaId?: string): string {
  if (reservaId && esUuidValido(reservaId)) {
    const candidata = `/mis-reservas?reserva=${encodeURIComponent(reservaId.trim())}`;
    return esRutaRelativaSegura(candidata) ? candidata : "/mis-reservas";
  }
  return "/mis-reservas";
}

export function rutaDetalleReserva(reservaId: string): string {
  if (!esUuidValido(reservaId)) return "/mis-reservas";
  const candidata = `/mis-reservas/${encodeURIComponent(reservaId.trim())}`;
  return esRutaRelativaSegura(candidata) ? candidata : "/mis-reservas";
}

export function sanitizarUrlImagenPublica(
  rawUrl: string | null | undefined
): string | null {
  if (!rawUrl) return null;
  const limpia = rawUrl.trim();
  if (
    !limpia ||
    limpia.startsWith("//") ||
    /[\u0000-\u001f\u007f\\]/.test(limpia) ||
    /^(javascript|data|vbscript|file):/i.test(limpia)
  ) {
    return null;
  }

  const resuelta = resolvePublicMediaUrl(limpia);
  if (!resuelta) return null;

  try {
    const parsed = new URL(resuelta);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

export function cotizarTurnoJugador(
  slug: string,
  payload: CotizarJugadorPayload,
  signal?: AbortSignal
): Promise<CotizacionJugadorResponse> {
  const cupon = payload.codigo_cupon?.trim().toUpperCase();
  const body: Record<string, unknown> = {
    cancha_id: payload.cancha_id,
    inicio: payload.inicio,
    fin: payload.fin,
    ...(cupon ? { codigo_cupon: cupon } : {}),
  };
  return apiRequest<CotizacionJugadorResponse>(
    `/api/v1/jugador/complejos/${encodeURIComponent(slug)}/cotizar`,
    {
      method: "POST",
      body,
      auth: true,
      signal,
    }
  );
}

export function crearReservaJugador(
  payload: CrearReservaJugadorPayload,
  signal?: AbortSignal
): Promise<CrearReservaJugadorResponse> {
  const cupon = payload.codigo_cupon?.trim().toUpperCase();
  const body: Record<string, unknown> = {
    complejo_id: payload.complejo_id,
    cancha_id: payload.cancha_id,
    inicio: payload.inicio,
    fin: payload.fin,
    acepta_terminos: payload.acepta_terminos,
    ...(payload.importes_esperados ? { importes_esperados: payload.importes_esperados } : {}),
    ...(cupon ? { codigo_cupon: cupon } : {}),
  };
  return apiRequest<CrearReservaJugadorResponse>("/api/v1/jugador/reservas", {
    method: "POST",
    body,
    auth: true,
    signal,
  });
}

export function subirComprobanteJugador(
  input: SubirComprobanteJugadorInput,
  signal?: AbortSignal
): Promise<SubirComprobanteJugadorResponse> {
  const formData = new FormData();
  formData.append("metodo_pago_id", input.metodoPagoId.trim());
  formData.append("codigo_operacion", input.codigoOperacion.trim());
  formData.append("monto_declarado", input.montoDeclarado.toFixed(2));
  formData.append("evidencia", input.archivo, input.archivo.name);

  return apiRequest<SubirComprobanteJugadorResponse>(
    `/api/v1/jugador/reservas/${encodeURIComponent(input.reservaId.trim())}/comprobante`,
    {
      method: "POST",
      body: formData,
      auth: true,
      timeoutMs: UPLOAD_COMPROBANTE_TIMEOUT_MS,
      signal,
    }
  );
}

export function listarMisReservas(
  filtro: FiltroMisReservas = {},
  signal?: AbortSignal
): Promise<JugadorReservasListResponse> {
  const params = new URLSearchParams();
  if (filtro.estado) params.set("estado", filtro.estado);
  if (filtro.papelera) params.set("papelera", "1");
  if (typeof filtro.limit === "number") params.set("limit", String(filtro.limit));
  if (typeof filtro.offset === "number") params.set("offset", String(filtro.offset));
  const qs = params.toString();

  return apiRequest<JugadorReservasListResponse>(
    `/api/v1/jugador/reservas${qs ? `?${qs}` : ""}`,
    {
      auth: true,
      signal,
    }
  );
}

/** Envía a la papelera (o restaura) una reserva terminal. No afecta el historial del complejo. */
export function moverReservaPapelera(
  reservaId: string,
  enPapelera: boolean,
  signal?: AbortSignal
): Promise<void> {
  return apiRequest<void>(
    `/api/v1/jugador/reservas/${encodeURIComponent(reservaId.trim())}/${enPapelera ? "papelera" : "restaurar"}`,
    { method: "POST", auth: true, signal }
  );
}

/** Envía a la papelera todo el historial terminal visible del jugador. */
export function limpiarHistorialReservas(signal?: AbortSignal): Promise<{ movidas: number }> {
  return apiRequest<{ movidas: number }>("/api/v1/jugador/reservas/limpiar", {
    method: "POST",
    auth: true,
    signal,
  });
}

export function obtenerDetalleMiReserva(
  reservaId: string,
  signal?: AbortSignal
): Promise<JugadorReservaDetail> {
  return apiRequest<JugadorReservaDetail>(
    `/api/v1/jugador/reservas/${encodeURIComponent(reservaId.trim())}`,
    {
      auth: true,
      signal,
    }
  );
}

export function obtenerEvidenciaComprobanteJugador(
  comprobanteId: string,
  signal?: AbortSignal
): Promise<Blob> {
  return apiRequestBlob(
    `/api/v1/comprobantes/${encodeURIComponent(comprobanteId.trim())}/evidencia`,
    signal
  );
}

export function crearResenaVerificada(
  reservaId: string,
  payload: CrearResenaJugadorPayload,
  signal?: AbortSignal
): Promise<ResenaCreadaJugador> {
  const comentario = payload.comentario?.trim();
  const body: Record<string, unknown> = {
    estrellas: payload.estrellas,
    ...(comentario ? { comentario } : {}),
  };
  return apiRequest<ResenaCreadaJugador>(
    `/api/v1/jugador/reservas/${encodeURIComponent(reservaId.trim())}/resena`,
    {
      method: "POST",
      body,
      auth: true,
      signal,
    }
  );
}

export function cancelarReservaJugador(
  reservaId: string,
  opciones: { motivo?: string; avisoFueraDeVentana?: boolean } = {},
  signal?: AbortSignal
): Promise<JugadorReservaDetail> {
  const motivo = opciones.motivo?.trim();
  const accion = opciones.avisoFueraDeVentana ? "no-podre-asistir" : "cancelar";
  return apiRequest<JugadorReservaDetail>(
    `/api/v1/jugador/reservas/${encodeURIComponent(reservaId.trim())}/${accion}`,
    {
      method: "POST",
      body: motivo ? { motivo } : {},
      auth: true,
      signal,
    }
  );
}

export function reprogramarReservaJugador(
  reservaId: string,
  payload: ReprogramarReservaPayload,
  cotizar: boolean
): Promise<JugadorReservaDetail> {
  const accion = cotizar ? "reprogramar/cotizar" : "reprogramar";
  return apiRequest<JugadorReservaDetail>(
    `/api/v1/jugador/reservas/${encodeURIComponent(reservaId)}/${accion}`,
    { method: "POST", body: { ...payload }, auth: true }
  );
}

const MENSAJES_POR_CODIGO: Record<string, string> = {
  PRICE_CHANGED:
    "El importe o adelanto del turno cambió. Revisa la cotización actualizada antes de confirmar.",
  SLOT_NOT_AVAILABLE:
    "Este horario acaba de ocuparse por otro jugador. Elige otro turno libre.",
  HOLD_EXPIRED:
    "El tiempo límite del bloqueo temporal venció antes de registrar el comprobante.",
  INVALID_RESERVA_STATE:
    "El estado de la reserva cambió recientemente. Actualizamos la vista con la información vigente.",
  COMPLEJO_NO_DISPONIBLE:
    "Este complejo no está recibiendo nuevas reservas en este momento.",
  COMPLEJO_CERRADO:
    "El complejo no atiende en el día seleccionado.",
  OUT_OF_OPERATING_HOURS:
    "El horario solicitado está fuera del horario de atención del complejo.",
  SLOT_IN_PAST:
    "Ese horario ya inició o acaba de pasar. Elige un turno posterior.",
  MARGEN_ANTICIPACION_INSUFICIENTE:
    "Este horario requiere mayor anticipación según las reglas del complejo. Elige un turno más adelante.",
  TARIFA_NO_CONFIGURADA:
    "No hay una tarifa activa configurada para todo el bloque seleccionado.",
  COUPON_NOT_FOUND:
    "El código de cupón ingresado no existe en este complejo.",
  COUPON_INACTIVE:
    "Este cupón no se encuentra activo actualmente.",
  COUPON_NOT_VALID_YET:
    "Este cupón aún no inicia su vigencia.",
  COUPON_EXPIRED:
    "Este cupón ya expiró.",
  COUPON_EXHAUSTED:
    "Este cupón alcanzó su límite máximo de usos.",
  COUPON_NOT_STACKABLE_DEAD_HOUR:
    "Este cupón no es acumulable con tarifas promocionales de hora muerta.",
  METODO_PAGO_NOT_FOUND:
    "El medio de cobro seleccionado ya no está disponible en el complejo.",
  METODO_PAGO_NO_MANUAL:
    "Selecciona un medio de pago directo (Yape, Plin o transferencia).",
  MONTO_NO_CONCILIADO:
    "El monto del comprobante debe coincidir exactamente con el adelanto requerido.",
  FILE_TOO_LARGE:
    "La captura supera el máximo permitido de 5 MB. Elige una imagen más liviana.",
  INVALID_FILE_TYPE:
    "La captura debe ser una imagen válida en formato JPG, PNG o WEBP.",
  RESERVA_NO_COMPLETADA:
    "Solo puedes publicar una reseña verificada cuando la reserva figura como completada.",
  RESENA_YA_EXISTE:
    "Esta reserva ya cuenta con una reseña verificada publicada.",
  CANCELLATION_WINDOW_EXPIRED:
    "Ya venció la ventana de anticipación para cancelar directamente, pero puedes avisar al complejo que no podrás asistir.",
  LIMITE_REPROGRAMACIONES:
    "Ya agotaste las dos reprogramaciones permitidas para esta reserva.",
  TOO_MANY_ACTIVE_HOLDS:
    "Ya tienes reservas pendientes de pago. Paga o cancela una antes de reservar otra.",
  HOLD_COOLDOWN:
    "Cancelaste o dejaste vencer varias reservas seguidas. Espera unos minutos para volver a reservar.",
  RATE_LIMIT_EXCEEDED:
    "Realizaste demasiadas solicitudes seguidas. Espera unos segundos e inténtalo nuevamente.",
};

export function mensajeErrorJugador(error: unknown, fallback: string): string {
  if (error instanceof ApiClientError) {
    const porCodigo = MENSAJES_POR_CODIGO[error.code];
    if (porCodigo) return porCodigo;
    const primerDetalle = Object.values(error.details)[0];
    if (primerDetalle) return primerDetalle;
    if (error.message) return error.message;
  }
  return fallback;
}
