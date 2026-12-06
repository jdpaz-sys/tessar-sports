import {
  getCachedData,
  invalidateCache,
  setCachedData,
} from "@/webapp/api/cache";
import { apiRequest } from "@/webapp/api/client";
import {
  esRutaRelativaSegura,
  esUuidValido,
  rutaMisReservas,
} from "@/webapp/api/jugador";
import { getSession, getSessionScope } from "@/webapp/api/storage";
import { ApiClientError } from "@/webapp/types/api";
import type { UserRole } from "@/webapp/types/auth";
import type {
  LeerTodasNotificacionesResponse,
  ListNotificacionesParams,
  NotificacionesListResponse,
  NotificacionItem,
} from "@/webapp/types/notificaciones";

export const NOTIFICACIONES_CACHE_PREFIX = "notificaciones:bandeja:";
export const NOTIFICACIONES_DEFAULT_LIMIT = 20;
export const NOTIFICACIONES_MAX_LIMIT = 50;

export function buildNotificacionesCacheKey(userId: string): string {
  return `${NOTIFICACIONES_CACHE_PREFIX}${userId}`;
}

/**
 * En el router Go (`backend/internal/http/router.go`), `/api/v1/notificaciones`
 * está protegido con `RequireRole(SUPER_ADMIN, DUENO, JUGADOR)`.
 */
export function soportaBandejaNotificacionesApi(
  rol: UserRole | null | undefined
): boolean {
  return rol === "JUGADOR" || rol === "DUENO" || rol === "SUPER_ADMIN";
}

function crearBandejaVacia(
  limit = NOTIFICACIONES_DEFAULT_LIMIT,
  offset = 0
): NotificacionesListResponse {
  return {
    items: [],
    total: 0,
    total_no_leidas: 0,
    limit,
    offset,
  };
}

function normalizarLimit(limit?: number): number {
  if (typeof limit !== "number" || !Number.isFinite(limit)) {
    return NOTIFICACIONES_DEFAULT_LIMIT;
  }
  return Math.min(
    NOTIFICACIONES_MAX_LIMIT,
    Math.max(1, Math.trunc(limit))
  );
}

function normalizarOffset(offset?: number): number {
  if (typeof offset !== "number" || !Number.isFinite(offset)) {
    return 0;
  }
  return Math.max(0, Math.trunc(offset));
}

interface InFlightListEntry {
  controller: AbortController;
  subscribers: number;
  promise: Promise<NotificacionesListResponse>;
}

const inFlightLists = new Map<string, InFlightListEntry>();

export function listarNotificaciones(
  params: ListNotificacionesParams = {},
  signal?: AbortSignal
): Promise<NotificacionesListResponse> {
  const limit = normalizarLimit(params.limit);
  const offset = normalizarOffset(params.offset);
  const soloNoLeidas = Boolean(params.solo_no_leidas);

  if (signal?.aborted) {
    return Promise.reject(
      new DOMException("Solicitud cancelada.", "AbortError")
    );
  }

  const session = getSession();
  if (
    !session?.accessToken ||
    !session.user?.activo ||
    !soportaBandejaNotificacionesApi(session.user.rol)
  ) {
    return Promise.resolve(crearBandejaVacia(limit, offset));
  }

  const scope = getSessionScope();
  const dedupeKey = `${scope}:${session.user.id}:${soloNoLeidas ? "1" : "0"}:${limit}:${offset}`;

  let entry = inFlightLists.get(dedupeKey);
  if (!entry) {
    const controller = new AbortController();
    const query = new URLSearchParams({
      limit: String(limit),
      offset: String(offset),
    });
    if (soloNoLeidas) {
      query.set("solo_no_leidas", "true");
    }

    const promise = apiRequest<NotificacionesListResponse>(
      `/notificaciones?${query.toString()}`,
      {
        method: "GET",
        auth: true,
        signal: controller.signal,
      }
    )
      .then((res) => ({
        items: Array.isArray(res.items) ? res.items : [],
        total: typeof res.total === "number" ? Math.max(0, res.total) : 0,
        total_no_leidas:
          typeof res.total_no_leidas === "number"
            ? Math.max(0, res.total_no_leidas)
            : 0,
        limit: typeof res.limit === "number" ? res.limit : limit,
        offset: typeof res.offset === "number" ? res.offset : offset,
      }))
      .catch((err: unknown) => {
        if (
          err instanceof ApiClientError &&
          (err.status === 401 || err.status === 403)
        ) {
          return crearBandejaVacia(limit, offset);
        }
        throw err;
      })
      .finally(() => {
        inFlightLists.delete(dedupeKey);
      });

    entry = { controller, subscribers: 0, promise };
    inFlightLists.set(dedupeKey, entry);
  }

  const currentEntry = entry;
  currentEntry.subscribers += 1;

  if (!signal) {
    return currentEntry.promise.finally(() => {
      currentEntry.subscribers = Math.max(0, currentEntry.subscribers - 1);
    });
  }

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

export async function marcarNotificacionLeida(
  notificacionId: string,
  signal?: AbortSignal
): Promise<NotificacionItem | null> {
  if (!esUuidValido(notificacionId)) {
    return null;
  }

  const session = getSession();
  if (
    !session?.accessToken ||
    !session.user?.activo ||
    !soportaBandejaNotificacionesApi(session.user.rol)
  ) {
    return null;
  }

  const userId = session.user.id;
  const cacheKey = buildNotificacionesCacheKey(userId);
  const prev = getCachedData<NotificacionesListResponse>(cacheKey);
  const nowIso = new Date().toISOString();

  if (prev) {
    const target = prev.items.find((item) => item.id === notificacionId.trim());
    if (target && !target.leida) {
      setCachedData<NotificacionesListResponse>(cacheKey, {
        ...prev,
        total_no_leidas: Math.max(0, prev.total_no_leidas - 1),
        items: prev.items.map((item) =>
          item.id === target.id
            ? { ...item, leida: true, leida_at: item.leida_at ?? nowIso }
            : item
        ),
      });
    }
  }

  try {
    const updated = await apiRequest<NotificacionItem>(
      `/notificaciones/${encodeURIComponent(notificacionId.trim())}/leer`,
      {
        method: "PATCH",
        auth: true,
        signal,
      }
    );
    return updated;
  } catch (err: unknown) {
    if (
      err instanceof ApiClientError &&
      (err.status === 401 || err.status === 403 || err.status === 404)
    ) {
      return null;
    }
    invalidateCache(cacheKey);
    throw err;
  }
}

export async function marcarTodasNotificacionesLeidas(
  signal?: AbortSignal
): Promise<LeerTodasNotificacionesResponse> {
  const session = getSession();
  if (
    !session?.accessToken ||
    !session.user?.activo ||
    !soportaBandejaNotificacionesApi(session.user.rol)
  ) {
    return { marcadas_leidas: 0 };
  }

  const userId = session.user.id;
  const cacheKey = buildNotificacionesCacheKey(userId);
  const prev = getCachedData<NotificacionesListResponse>(cacheKey);
  const nowIso = new Date().toISOString();

  if (prev && prev.total_no_leidas > 0) {
    setCachedData<NotificacionesListResponse>(cacheKey, {
      ...prev,
      total_no_leidas: 0,
      items: prev.items.map((item) =>
        item.leida ? item : { ...item, leida: true, leida_at: nowIso }
      ),
    });
  }

  try {
    return await apiRequest<LeerTodasNotificacionesResponse>(
      "/notificaciones/leer-todas",
      {
        method: "POST",
        auth: true,
        signal,
      }
    );
  } catch (err: unknown) {
    if (
      err instanceof ApiClientError &&
      (err.status === 401 || err.status === 403)
    ) {
      return { marcadas_leidas: 0 };
    }
    invalidateCache(cacheKey);
    throw err;
  }
}

/**
 * Resuelve la ruta interna relativa y segura de navegación al pulsar una notificación.
 * Garantiza `startsWith("/") && !startsWith("//")` y caracteres de control prohibidos.
 */
export function resolverDestinoNotificacion(
  item: Pick<NotificacionItem, "tipo" | "reserva_id" | "complejo_id">,
  rol: UserRole
): string | null {
  const tipo = String(item.tipo ?? "").trim().toUpperCase();
  let candidata = "";

  switch (rol) {
    case "JUGADOR": {
      candidata = esUuidValido(item.reserva_id)
        ? rutaMisReservas(item.reserva_id)
        : "/mis-reservas";
      break;
    }
    case "DUENO": {
      if (
        tipo === "COMPROBANTE_POR_VALIDAR" ||
        tipo === "RESERVA_POR_VALIDAR" ||
        tipo === "RESERVA_SLA_VALIDACION"
      ) {
        candidata = "/dueno/validar";
      } else if (
        tipo === "SUSCRIPCION_VENCIDA" ||
        tipo === "SUSCRIPCION_POR_VENCER" ||
        tipo.includes("SUSCRIPCION") ||
        tipo.includes("SAAS") ||
        tipo.includes("PLAN")
      ) {
        candidata = "/dueno/plan";
      } else if (
        tipo === "RESERVA_CANCELADA" ||
        tipo === "RESERVA_REPROGRAMADA" ||
        tipo === "RESERVA_CONFIRMADA" ||
        tipo === "RESERVA_NO_SHOW" ||
        tipo === "RECORDATORIO_PARTIDO" ||
        esUuidValido(item.reserva_id)
      ) {
        candidata = "/dueno/agenda";
      } else {
        candidata = "/dueno";
      }
      break;
    }
    case "RECEPCIONISTA": {
      candidata =
        tipo === "RESERVA_CANCELADA" || tipo === "RESERVA_REPROGRAMADA"
          ? "/dueno/agenda"
          : "/dueno/validar";
      break;
    }
    case "SUPER_ADMIN": {
      if (tipo.includes("COMPLEJO")) {
        candidata = "/admin/complejos";
      } else if (tipo.includes("PLAN") && !tipo.includes("PAGO")) {
        candidata = "/admin/planes";
      } else if (
        tipo.includes("SAAS") ||
        tipo.includes("SUSCRIPCION") ||
        tipo.includes("PAGO")
      ) {
        candidata = "/admin/pagos-saas";
      } else {
        candidata = "/admin/pagos-saas";
      }
      break;
    }
  }

  return candidata && esRutaRelativaSegura(candidata) ? candidata : null;
}
