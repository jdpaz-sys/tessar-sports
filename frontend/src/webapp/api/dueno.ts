import { invalidateCache, setCachedData } from "@/webapp/api/cache";
import { apiRequest, apiRequestBlob, getDuenoComplejoId, toFiniteNumber } from "@/webapp/api/client";
import { getSession, getSessionScope } from "@/webapp/api/storage";
import { ApiClientError, isAbortError } from "@/webapp/types/api";
import type {
  ComplejoFotoItem,
  DuenoComplejoPerfil,
  DuenoOperativoHoyBundle,
  DuenoReporteResumenResponse,
  DuenoReservaItem,
  DuenoReservasListResponse,
  EstadoReservaDueno,
  OrigenReservaDueno,
} from "@/webapp/types/dueno";
import type { CatalogoDueno, MisComplejos, NuevaSede } from "@/webapp/types/duenoPlan";
import type { SolicitudPagoSaas } from "@/webapp/types/pagosSaas";

export function duenoCacheKey(resource: string): string {
  const user = getSession()?.user;
  return `dueno:${user?.id ?? "sin-sesion"}:${getDuenoComplejoId() ?? "sin-sede"}:${resource}`;
}

export const DUENO_CACHE_KEYS = {
  prefix: "dueno:",
  get complejo() { return duenoCacheKey("complejo"); },
  get fotos() { return duenoCacheKey("fotos"); },
  get canchas() { return duenoCacheKey("canchas"); },
  get horarios() { return duenoCacheKey("horarios"); },
  get tarifas() { return duenoCacheKey("tarifas"); },
  get metodosPago() { return duenoCacheKey("metodos-pago"); },
  get cupones() { return duenoCacheKey("cupones"); },
  get recepcionistas() { return duenoCacheKey("recepcionistas"); },
  get porValidar() { return duenoCacheKey("reservas:por-validar"); },
  operativoHoy: (fechaLima: string) => duenoCacheKey(`operativo:hoy:${fechaLima}`),
} as const;

const inFlightMap = new Map<string, Promise<unknown>>();

export function invalidateDuenoResources(prefix: string): void {
  const keyPrefix = prefix === "dueno:operativo:" ? duenoCacheKey("operativo:") : prefix;
  const scopedPrefix = `${getSessionScope()}:${keyPrefix}`;
  for (const key of inFlightMap.keys()) {
    if (key.startsWith(scopedPrefix)) {
      inFlightMap.delete(key);
    }
  }
  invalidateCache(keyPrefix);
}

export function dedupeDuenoGet<T>(
  dedupeKey: string,
  runner: () => Promise<T>,
  callerSignal?: AbortSignal
): Promise<T> {
  const scopeKey = `${getSessionScope()}:${dedupeKey}`;
  const existing = inFlightMap.get(scopeKey) as Promise<T> | undefined;
  const shared = existing ?? runner().finally(() => {
    if (inFlightMap.get(scopeKey) === shared) {
      inFlightMap.delete(scopeKey);
    }
  });

  if (!existing) {
    inFlightMap.set(scopeKey, shared);
  }

  if (!callerSignal) {
    return shared;
  }

  return new Promise<T>((resolve, reject) => {
    if (callerSignal.aborted) {
      reject(new DOMException("Solicitud cancelada.", "AbortError"));
      return;
    }
    const onAbort = () => {
      reject(new DOMException("Solicitud cancelada.", "AbortError"));
    };
    callerSignal.addEventListener("abort", onAbort, { once: true });
    shared.then(
      (val) => {
        callerSignal.removeEventListener("abort", onAbort);
        resolve(val);
      },
      (err: unknown) => {
        callerSignal.removeEventListener("abort", onAbort);
        reject(err);
      }
    );
  });
}

export function normalizeComplejoPerfil(
  raw: DuenoComplejoPerfil
): DuenoComplejoPerfil {
  return {
    ...raw,
    valor_adelanto: toFiniteNumber(raw.valor_adelanto, 0),
    servicios: Array.isArray(raw.servicios) ? raw.servicios : [],
    checklist_publicacion: {
      listo_para_publicar: Boolean(raw.checklist_publicacion?.listo_para_publicar),
      canchas_activas: toFiniteNumber(raw.checklist_publicacion?.canchas_activas, 0),
      horarios_abiertos: toFiniteNumber(
        raw.checklist_publicacion?.horarios_abiertos,
        0
      ),
      tarifas_activas: toFiniteNumber(raw.checklist_publicacion?.tarifas_activas, 0),
      metodos_pago_activos: toFiniteNumber(
        raw.checklist_publicacion?.metodos_pago_activos,
        0
      ),
      requisitos_faltantes: Array.isArray(
        raw.checklist_publicacion?.requisitos_faltantes
      )
        ? raw.checklist_publicacion.requisitos_faltantes
        : [],
    },
  };
}

function normalizeReservaItem(item: DuenoReservaItem): DuenoReservaItem {
  return {
    ...item,
    precio_base: toFiniteNumber(item.precio_base, 0),
    monto_descuento: toFiniteNumber(item.monto_descuento, 0),
    monto_total: toFiniteNumber(item.monto_total, 0),
    monto_adelanto: toFiniteNumber(item.monto_adelanto, 0),
    saldo_pendiente: toFiniteNumber(item.saldo_pendiente, 0),
    faltas_complejo: toFiniteNumber(item.faltas_complejo, 0),
  };
}

function normalizeReservasList(
  raw: DuenoReservasListResponse
): DuenoReservasListResponse {
  return {
    items: Array.isArray(raw.items) ? raw.items.map(normalizeReservaItem) : [],
    total: toFiniteNumber(raw.total, 0),
    limit: toFiniteNumber(raw.limit, 50),
    offset: toFiniteNumber(raw.offset, 0),
  };
}

export function getDuenoComplejo(
  signal?: AbortSignal
): Promise<DuenoComplejoPerfil> {
  return dedupeDuenoGet(
    DUENO_CACHE_KEYS.complejo,
    async () => {
      const raw = await apiRequest<DuenoComplejoPerfil>("/dueno/complejo");
      return normalizeComplejoPerfil(raw);
    },
    signal
  );
}

export async function publishDuenoComplejo(
  signal?: AbortSignal
): Promise<DuenoComplejoPerfil> {
  const scope = getSessionScope();
  const raw = await apiRequest<DuenoComplejoPerfil>("/dueno/complejo/publicar", {
    method: "POST",
    signal,
  });
  const normalized = normalizeComplejoPerfil(raw);
  if (scope === getSessionScope()) {
    cacheDuenoComplejo(normalized);
  }
  return normalized;
}

export function cacheDuenoComplejo(complejo: DuenoComplejoPerfil): void {
  invalidateDuenoResources(DUENO_CACHE_KEYS.complejo);
  setCachedData(DUENO_CACHE_KEYS.complejo, complejo);
  invalidateDuenoResources("dueno:operativo:");
}

export function getDuenoFotos(signal?: AbortSignal): Promise<ComplejoFotoItem[]> {
  return dedupeDuenoGet(
    DUENO_CACHE_KEYS.fotos,
    async () => {
      const raw = await apiRequest<ComplejoFotoItem[]>("/dueno/fotos");
      return Array.isArray(raw) ? raw : [];
    },
    signal
  );
}

export interface ListDuenoReservasQuery {
  incluir_llegadas?: boolean;
  fecha_desde?: string;
  fecha_hasta?: string;
  cancha_id?: string;
  estado?: EstadoReservaDueno;
  origen?: OrigenReservaDueno;
  limit?: number;
  offset?: number;
}

export function reservasQueryString(query: ListDuenoReservasQuery): string {
  const params = new URLSearchParams();
  if (query.incluir_llegadas) {
    params.set("incluir_llegadas", "true");
  }
  if (query.fecha_desde) {
    params.set("fecha_desde", query.fecha_desde);
  }
  if (query.fecha_hasta) {
    params.set("fecha_hasta", query.fecha_hasta);
  }
  if (query.cancha_id) {
    params.set("cancha_id", query.cancha_id);
  }
  if (query.estado) {
    params.set("estado", query.estado);
  }
  if (query.origen) {
    params.set("origen", query.origen);
  }
  if (query.limit !== undefined) {
    params.set("limit", String(query.limit));
  }
  if (query.offset !== undefined) {
    params.set("offset", String(query.offset));
  }
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export async function getDuenoReservas(
  query: ListDuenoReservasQuery = {},
  signal?: AbortSignal
): Promise<DuenoReservasListResponse> {
  const qs = reservasQueryString(query);
  const path = `/dueno/reservas${qs}`;
  const raw = await apiRequest<DuenoReservasListResponse>(path, { signal });
  return normalizeReservasList(raw);
}

async function getAllDuenoReservas(query: ListDuenoReservasQuery): Promise<DuenoReservasListResponse> {
  const scope = getSessionScope();
  const sede = getDuenoComplejoId();
  const firstPage = await getDuenoReservas({ ...query, limit: 100 });
  const items = [...firstPage.items];
  while (items.length < firstPage.total) {
    if (scope !== getSessionScope() || sede !== getDuenoComplejoId()) {
      throw new DOMException("Cambió el contexto de la solicitud.", "AbortError");
    }
    const page = await getDuenoReservas({ ...query, limit: 100, offset: items.length });
    if (page.items.length === 0) break;
    items.push(...page.items);
  }
  return { ...firstPage, items };
}

export function getDuenoSolicitudesPorValidar(
  signal?: AbortSignal
): Promise<DuenoReservasListResponse> {
  return dedupeDuenoGet(
    DUENO_CACHE_KEYS.porValidar,
    () => getAllDuenoReservas({ estado: "POR_VALIDAR" }),
    signal
  );
}

export async function getDuenoReporteResumen(
  desde: string,
  hasta: string,
  signal?: AbortSignal
): Promise<DuenoReporteResumenResponse> {
  const params = new URLSearchParams({ desde, hasta });
  const raw = await apiRequest<DuenoReporteResumenResponse>(
    `/dueno/reportes/resumen?${params.toString()}`,
    { signal }
  );
  return {
    ...raw,
    finanzas: {
      ingresos_confirmados_total: toFiniteNumber(
        raw.finanzas?.ingresos_confirmados_total,
        0
      ),
      adelantos_cobrados: toFiniteNumber(raw.finanzas?.adelantos_cobrados, 0),
      saldos_cobrados: toFiniteNumber(raw.finanzas?.saldos_cobrados, 0),
      saldos_pendientes_por_cobrar: toFiniteNumber(
        raw.finanzas?.saldos_pendientes_por_cobrar,
        0
      ),
      reembolsos_pendientes_count: toFiniteNumber(
        raw.finanzas?.reembolsos_pendientes_count,
        0
      ),
    },
    ocupacion_por_cancha: Array.isArray(raw.ocupacion_por_cancha)
      ? raw.ocupacion_por_cancha
      : [],
  };
}

export function getDuenoOperativoHoyBundle(
  fechaLima: string,
  signal?: AbortSignal
): Promise<DuenoOperativoHoyBundle> {
  return dedupeDuenoGet(
    DUENO_CACHE_KEYS.operativoHoy(fechaLima),
    async () => {
      const [agendaSettled, resumenSettled] = await Promise.allSettled([
        getAllDuenoReservas({
          fecha_desde: fechaLima,
          fecha_hasta: fechaLima,
        }),
        getDuenoReporteResumen(fechaLima, fechaLima),
      ]);

      if (
        agendaSettled.status === "rejected" &&
        resumenSettled.status === "rejected"
      ) {
        if (isAbortError(agendaSettled.reason)) {
          throw agendaSettled.reason;
        }
        if (agendaSettled.reason instanceof ApiClientError) {
          throw agendaSettled.reason;
        }
        if (resumenSettled.reason instanceof ApiClientError) {
          throw resumenSettled.reason;
        }
        throw new ApiClientError({
          status: 0,
          code: "NETWORK_ERROR",
          message:
            "No se pudo cargar la operación del día. Revisa tu conexión e inténtalo de nuevo.",
          isNetworkError: true,
        });
      }

      const extractMessage = (reason: unknown): string =>
        reason instanceof ApiClientError
          ? reason.message
          : "No se pudo sincronizar una sección del panel.";

      return {
        fecha: fechaLima,
        agendaHoy:
          agendaSettled.status === "fulfilled" ? agendaSettled.value : null,
        resumenHoy:
          resumenSettled.status === "fulfilled" ? resumenSettled.value : null,
        agendaErrorMessage:
          agendaSettled.status === "rejected"
            ? extractMessage(agendaSettled.reason)
            : null,
        resumenErrorMessage:
          resumenSettled.status === "rejected"
            ? extractMessage(resumenSettled.reason)
            : null,
      };
    },
    signal
  );
}

const SOLICITUDES_SAAS = "/dueno/suscripciones/solicitudes";

export function getMisComplejos(signal: AbortSignal, complejoId: string | null) {
  return apiRequest<MisComplejos>("/dueno/mis-complejos", { signal, duenoComplejoId: complejoId });
}

export function createDuenoSede(body: NuevaSede, signal: AbortSignal) {
  return apiRequest<{ id: string }>("/dueno/complejos", { method: "POST", body, signal });
}

export function getDuenoPlanes(signal: AbortSignal) {
  return apiRequest<CatalogoDueno>("/dueno/planes", { signal });
}

export function getDuenoHistorialSaas(signal: AbortSignal) {
  return apiRequest<SolicitudPagoSaas[]>(SOLICITUDES_SAAS, { signal });
}

export function createDuenoSolicitudSaas(body: FormData, signal: AbortSignal) {
  return apiRequest<SolicitudPagoSaas>(SOLICITUDES_SAAS, {
    method: "POST", body, signal, timeoutMs: 30_000,
  });
}

export function getDuenoArchivoSaas(id: string, recurso: "evidencia" | "comprobante-sunat", signal: AbortSignal) {
  return apiRequestBlob(`${SOLICITUDES_SAAS}/${encodeURIComponent(id)}/${recurso}`, signal);
}
