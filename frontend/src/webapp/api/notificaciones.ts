import { invalidateCache } from "@/webapp/api/cache";
import { apiRequest } from "@/webapp/api/client";
import { esUuidValido, rutaDetalleReserva } from "@/webapp/api/jugador";
import { getSessionScope } from "@/webapp/api/storage";
import { VALIDAR_ROUTE } from "@/webapp/features/auth/loginRedirect";
import { ApiClientError } from "@/webapp/types/api";
import type { UserRole } from "@/webapp/types/auth";
import type {
  AccionBandeja,
  AccionNotificacion,
  ListNotificacionesParams,
  NotificacionesListResponse,
  NotificacionItem,
} from "@/webapp/types/notificaciones";

function consultaNotificaciones(complejoId?: string) {
  const query = new URLSearchParams();
  if (complejoId) query.set("complejo_id", complejoId);
  return query;
}

export function consultarResumenNotificaciones(complejoId: string | undefined, desde: string | undefined, signal: AbortSignal) {
  const query = consultaNotificaciones(complejoId);
  if (desde) query.set("desde", desde);
  return apiRequest<{ total_no_leidas: number; revision: string; corte: string; nuevas: string[] }>(
    `/notificaciones/resumen?${query}`, { signal },
  );
}

interface InFlightListEntry {
  controller: AbortController;
  subscribers: number;
  promise: Promise<NotificacionesListResponse>;
}

const inFlightLists = new Map<string, InFlightListEntry>();
let revision = 0;

export function invalidarBandeja(cacheKey: string) {
  revision += 1;
  invalidateCache(`${cacheKey}lista:`);
}

export function listarNotificaciones(
  params: ListNotificacionesParams,
  signal: AbortSignal
): Promise<NotificacionesListResponse> {
  if (signal.aborted) {
    return Promise.reject(new DOMException("Solicitud cancelada.", "AbortError"));
  }

  const query = consultaNotificaciones(params.complejoId);
  query.set("vista", params.vista);
  if (params.antes) query.set("antes", params.antes);
  const dedupeKey = `${getSessionScope()}:${revision}:${query}`;

  let entry = inFlightLists.get(dedupeKey);
  if (!entry) {
    const controller = new AbortController();
    const promise = apiRequest<NotificacionesListResponse>(`/notificaciones?${query}`, {
      signal: controller.signal,
    }).then((res) => {
      // Versiones anteriores ignoran la sede solicitada y devuelven la bandeja de la cuenta.
      if (!res?.corte) {
        throw new ApiClientError({
          status: 409, code: "NOTIFICACIONES_API_ANTERIOR",
          message: "Actualiza la API para consultar la bandeja de esta sede.",
        });
      }
      return res;
    }).finally(() => {
      if (inFlightLists.get(dedupeKey)?.controller === controller) {
        inFlightLists.delete(dedupeKey);
      }
    });

    entry = { controller, subscribers: 0, promise };
    inFlightLists.set(dedupeKey, entry);
  }

  const currentEntry = entry;
  currentEntry.subscribers += 1;

  return new Promise<NotificacionesListResponse>((resolve, reject) => {
    let settled = false;

    const releaseSubscriber = () => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", onAbort);
      currentEntry.subscribers = Math.max(0, currentEntry.subscribers - 1);
      if (currentEntry.subscribers === 0 && inFlightLists.get(dedupeKey) === currentEntry) {
        inFlightLists.delete(dedupeKey);
        currentEntry.controller.abort();
      }
    };

    const onAbort = () => {
      releaseSubscriber();
      reject(new DOMException("Solicitud cancelada.", "AbortError"));
    };

    signal.addEventListener("abort", onAbort, { once: true });

    currentEntry.promise.then(
      (value) => {
        releaseSubscriber();
        resolve(value);
      },
      (err) => {
        releaseSubscriber();
        reject(err);
      }
    );
  });
}

export function actualizarNotificacion(
  id: string,
  accion: AccionNotificacion,
  complejoId: string | undefined,
  signal: AbortSignal,
) {
  const query = consultaNotificaciones(complejoId);
  return apiRequest<NotificacionItem>(
    `/notificaciones/${encodeURIComponent(id)}/${accion}?${query}`,
    { method: "PATCH", signal },
  );
}

export function actualizarNotificacionesSeleccionadas(
  ids: string[],
  accion: AccionNotificacion,
  complejoId: string | undefined,
  signal: AbortSignal,
) {
  const query = consultaNotificaciones(complejoId);
  return apiRequest<{ procesadas: number; omitidas: number }>(
    `/notificaciones/seleccion?${query}`,
    { method: "POST", body: { ids, accion }, signal },
  );
}

export function actualizarBandeja(
  accion: AccionBandeja,
  corte: string,
  complejoId: string | undefined,
  signal: AbortSignal,
) {
  const query = consultaNotificaciones(complejoId);
  query.set("corte", corte);
  return apiRequest<{ marcadas_leidas?: number; archivadas?: number }>(
    `/notificaciones/${accion}?${query}`,
    { method: "POST", signal },
  );
}

export function resolverDestinoNotificacion(
  item: NotificacionItem,
  rol: UserRole,
  complejoId?: string,
): { href: string; label: string } | null {
  if (rol === "RECEPCIONISTA") {
    if (!esUuidValido(complejoId) || item.complejo_id !== complejoId || !esUuidValido(item.reserva_id)) return null;
    const query = `?reserva=${encodeURIComponent(item.reserva_id)}`;
    switch (item.tipo) {
      case "RESERVA_POR_VALIDAR":
        return { href: VALIDAR_ROUTE + query, label: "Revisar solicitud" };
      case "COMPROBANTE_POR_VALIDAR":
        return { href: VALIDAR_ROUTE + query, label: "Validar pago" };
      case "RESERVA_CONFIRMADA":
      case "COMPROBANTE_RECHAZADO":
      case "RESERVA_CANCELADA":
      case "RESERVA_REPROGRAMADA":
      case "RESERVA_NO_SHOW":
      case "COBRO_EN_CANCHA_PENDIENTE":
        return { href: "/dueno/agenda" + query, label: "Ver turno" };
      default:
        return null;
    }
  }

  if (esUuidValido(item.reserva_id)) {
    if (rol === "JUGADOR") return { href: rutaDetalleReserva(item.reserva_id), label: "Ver reserva" };
    if (rol === "DUENO") {
      const tipoReserva = item.tipo.toUpperCase();
      if (tipoReserva === "RESERVA_POR_VALIDAR") {
        return { href: `/dueno/validar?reserva=${encodeURIComponent(item.reserva_id)}`, label: "Revisar solicitud" };
      }
      if (tipoReserva.includes("POR_VALIDAR") || tipoReserva.includes("SLA_VALIDACION")) {
        return { href: `/dueno/validar?reserva=${encodeURIComponent(item.reserva_id)}`, label: "Validar pago" };
      }
      return { href: `/dueno/agenda?reserva=${encodeURIComponent(item.reserva_id)}`, label: "Ver turno" };
    }
  }

  const tipo = item.tipo.toUpperCase();
  if (rol === "DUENO" && (tipo.includes("SUSCRIPCION") || tipo.includes("SAAS") || tipo.includes("PLAN"))) {
    return { href: "/dueno/plan", label: "Ver plan" };
  }
  if (rol === "SUPER_ADMIN") {
    if (tipo.includes("COMPLEJO")) return { href: "/admin/complejos", label: "Ver complejos" };
    if (tipo.includes("PLAN") && !tipo.includes("PAGO")) return { href: "/admin/planes", label: "Ver planes" };
    if (tipo.includes("SAAS") || tipo.includes("SUSCRIPCION") || tipo.includes("PAGO")) {
      return { href: "/admin/pagos-saas", label: "Ver pagos" };
    }
  }
  return null;
}
