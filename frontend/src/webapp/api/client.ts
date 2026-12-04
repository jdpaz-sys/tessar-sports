import { SITE_CONFIG } from "@/shared/site-config";
import { withSessionLock } from "@/webapp/api/sessionLock";
import {
  clearSession,
  getSession,
  getSessionScope,
  setSession,
  subscribeSessionChange,
} from "@/webapp/api/storage";
import { invalidateCache } from "@/webapp/api/cache";
import {
  ApiClientError,
  type ApiErrorEnvelope,
  type ApiSuccessEnvelope,
  isAbortError,
} from "@/webapp/types/api";
import type { AuthTokensResponse } from "@/webapp/types/auth";

const REQUEST_TIMEOUT_MS = 12_000;

export const FRESH_TOKEN_MARGIN_MS = 5_000;
let refreshInFlight: Promise<NonNullable<ReturnType<typeof getSession>>> | null = null;
let duenoTenant: { scope: number; id: string; controller: AbortController } | undefined;
let unsubscribeTenantSession: (() => void) | undefined;

export function getDuenoComplejoId(): string | undefined {
  return duenoTenant?.scope === getSessionScope() ? duenoTenant.id : undefined;
}

export function setDuenoComplejoId(id: string | undefined): void {
  const scope = getSessionScope();
  if (duenoTenant?.scope === scope && duenoTenant.id === id) return;
  const previous = duenoTenant;
  duenoTenant = id ? { scope, id, controller: new AbortController() } : undefined;
  previous?.controller.abort();
  if (previous?.scope === scope) invalidateCache();
  if (id && !unsubscribeTenantSession) {
    unsubscribeTenantSession = subscribeSessionChange(() => {
      if (duenoTenant && duenoTenant.scope !== getSessionScope()) {
        setDuenoComplejoId(undefined);
      }
    });
  } else if (!id) {
    unsubscribeTenantSession?.();
    unsubscribeTenantSession = undefined;
  }
}

export interface ApiRequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: Record<string, unknown> | FormData;
  headers?: Record<string, string>;
  auth?: boolean;
  credentials?: RequestCredentials;
  retryUnauthorized?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
  duenoComplejoId?: string | null;
}

function isLoopback(host: string): boolean {
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
}

function getApiBaseUrl(): string {
  const url = new URL(SITE_CONFIG.apiBaseUrl);
  if (typeof window !== "undefined") {
    const { hostname, protocol } = window.location;
    if (
      process.env.NODE_ENV !== "production" &&
      (isLoopback(hostname) || /^192\.168\.\d{1,3}\.\d{1,3}$/.test(hostname))
    ) {
      const port = url.port || "8080";
      url.hostname = hostname;
      url.protocol = protocol;
      url.port = port;
    }
    if (protocol === "https:" && url.protocol !== "https:") {
      throw insecureApiUrl();
    }
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    (process.env.NODE_ENV === "production" &&
      url.protocol === "http:" &&
      !isLoopback(url.hostname))
  ) {
    throw insecureApiUrl();
  }
  return url.href.replace(/\/+$/, "");
}

function insecureApiUrl(): ApiClientError {
  return new ApiClientError({
    status: 0,
    code: "INSECURE_API_URL",
    message: "Configura NEXT_PUBLIC_API_URL con una URL HTTPS para conectar con la API.",
  });
}

function buildUrl(path: string): string {
  const base = getApiBaseUrl();
  if (path.startsWith("/api/v1/")) {
    return `${base.replace(/\/api\/v1$/, "")}${path}`;
  }
  return `${base}/${path.replace(/^\/+/, "")}`;
}

function createTimedSignal(
  callerSignal: AbortSignal | undefined,
  timeoutMs: number
): {
  signal: AbortSignal;
  didTimeout: () => boolean;
  cleanup: () => void;
} {
  const controller = new AbortController();
  let timedOut = false;

  const onCallerAbort = () => {
    controller.abort(callerSignal?.reason);
  };

  if (callerSignal) {
    if (callerSignal.aborted) {
      controller.abort(callerSignal.reason);
    } else {
      callerSignal.addEventListener("abort", onCallerAbort, { once: true });
    }
  }

  const timerId = setTimeout(() => {
    if (!controller.signal.aborted) {
      timedOut = true;
      controller.abort();
    }
  }, timeoutMs);

  const cleanup = () => {
    clearTimeout(timerId);
    if (callerSignal) {
      callerSignal.removeEventListener("abort", onCallerAbort);
    }
  };

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup,
  };
}

function parseRetryAfterHeader(headerValue: string | null): number | null {
  if (!headerValue) {
    return null;
  }
  const parsed = Number.parseInt(headerValue, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

async function parseErrorResponse(response: Response): Promise<ApiClientError> {
  const retryAfterSeconds = parseRetryAfterHeader(
    response.headers.get("Retry-After")
  );
  let code = `HTTP_${response.status}`;
  let message = "No se pudo completar la solicitud.";
  let details: Record<string, string> = {};
  let requisitosFaltantes: ApiClientError["requisitosFaltantes"] = [];

  try {
    const json = (await response.json()) as Partial<ApiErrorEnvelope>;
    if (json && typeof json === "object" && json.error) {
      if (typeof json.error.code === "string" && json.error.code) {
        code = json.error.code;
      }
      if (typeof json.error.message === "string" && json.error.message) {
        message = json.error.message;
      }
      if (json.error.details && typeof json.error.details === "object") {
        details = json.error.details;
      }
      if (Array.isArray(json.error.requisitos_faltantes)) {
        requisitosFaltantes = json.error.requisitos_faltantes;
      }
    }
  } catch {
    if (response.status === 429) {
      code = "RATE_LIMIT_EXCEEDED";
      message = "Demasiadas solicitudes. Intenta nuevamente en unos segundos.";
    } else if (response.status >= 500) {
      code = "INTERNAL_ERROR";
      message = "El servidor experimentó un inconveniente temporal.";
    }
  }

  return new ApiClientError({
    status: response.status,
    code,
    message,
    details,
    requisitosFaltantes,
    retryAfterSeconds,
  });
}

function expiredSession(): ApiClientError {
  return new ApiClientError({
    status: 401,
    code: "UNAUTHORIZED",
    message: "Sesión expirada. Ingresa nuevamente.",
  });
}

export function refreshSession(rejectedAccessToken?: string) {
  if (refreshInFlight) {
    return refreshInFlight;
  }

  const scope = getSessionScope();
  refreshInFlight = withSessionLock(async () => {
    const current = getSession();
    if (
      current &&
      current.accessToken !== rejectedAccessToken &&
      current.expiresAt > Date.now() + FRESH_TOKEN_MARGIN_MS
    ) {
      return current;
    }
    if (getSessionScope() !== scope) {
      throw expiredSession();
    }

    try {
      const tokens = await apiRequest<AuthTokensResponse>("/auth/refresh", {
        method: "POST",
        auth: false,
        credentials: "include",
      });
      if (getSessionScope() !== scope) {
        throw expiredSession();
      }
      return setSession(tokens);
    } catch (error) {
      if (
        getSessionScope() === scope &&
        error instanceof ApiClientError &&
        [400, 401, 403].includes(error.status)
      ) {
        clearSession();
      }
      throw error;
    }
  }).finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

type HttpResult<T> = { data: T } | { error: ApiClientError };

async function performFetch<T>(
  path: string,
  options: ApiRequestOptions,
  read: (response: Response) => Promise<T>,
  accessToken?: string
): Promise<HttpResult<T>> {
  const {
    method = "GET",
    body,
    headers: customHeaders,
    credentials,
    signal: callerSignal,
    timeoutMs = REQUEST_TIMEOUT_MS,
  } = options;

  const headers: Record<string, string> = {
    Accept: "application/json",
    ...customHeaders,
  };

  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  if (body !== undefined && !isFormData && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const timed = createTimedSignal(callerSignal, timeoutMs);

  try {
    const response = await fetch(buildUrl(path), {
      method,
      headers,
      credentials,
      cache: "no-store",
      redirect: "error",
      body:
        body === undefined
          ? undefined
          : isFormData
            ? body
            : JSON.stringify(body),
      signal: timed.signal,
    });

    if (!response.ok) {
      const error = await parseErrorResponse(response);
      timed.signal.throwIfAborted();
      return { error };
    }
    if (response.status === 204) {
      return { data: undefined as T };
    }
    return { data: await read(response) };
  } catch (error) {
    if (timed.didTimeout()) {
      throw new ApiClientError({
        status: 0,
        code: "REQUEST_TIMEOUT",
        message:
          "El servidor tardó demasiado en responder. Revisa tu conexión e inténtalo de nuevo.",
        isTimeout: true,
        isNetworkError: true,
      });
    }
    if (isAbortError(error) || error instanceof ApiClientError) {
      throw error;
    }
    throw new ApiClientError({
      status: 0,
      code: "NETWORK_ERROR",
      message:
        "No se pudo conectar con el servidor. Verifica tu conexión a internet.",
      isNetworkError: true,
    });
  } finally {
    timed.cleanup();
  }
}

export function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  return request(path, options, async (response) => {
    const envelope = (await response.json()) as ApiSuccessEnvelope<T>;
    return envelope.data;
  });
}

export function apiRequestBlob(path: string, signal?: AbortSignal): Promise<Blob> {
  return request(path, { signal, headers: { Accept: "*/*" } }, (response) => response.blob());
}

async function request<T>(
  path: string,
  options: ApiRequestOptions,
  read: (response: Response) => Promise<T>
): Promise<T> {
  const { auth = true, retryUnauthorized = true, signal } = options;
  const scope = getSessionScope();
  const accessToken = auth ? getSession()?.accessToken : undefined;
  if (auth && !accessToken) {
    throw expiredSession();
  }

  const isDuenoRequest = auth && path.startsWith("/dueno/") && getSession()?.user.rol === "DUENO";
  const useActiveTenant = isDuenoRequest && options.duenoComplejoId === undefined;
  const tenant = useActiveTenant && duenoTenant?.scope === scope ? duenoTenant : undefined;
  const tenantId = useActiveTenant ? tenant?.id : isDuenoRequest ? options.duenoComplejoId : undefined;
  const requestSignal = tenant
    ? signal ? AbortSignal.any([signal, tenant.controller.signal]) : tenant.controller.signal
    : signal;
  const requestOptions = {
    ...options,
    signal: requestSignal,
    headers: tenantId ? { ...options.headers, "X-Complejo-ID": tenantId } : options.headers,
  };

  function checkScope(): void {
    requestSignal?.throwIfAborted();
    if (auth && scope !== getSessionScope()) {
      throw new DOMException("La sesión cambió.", "AbortError");
    }
  }

  let result = await performFetch(path, requestOptions, read, accessToken);
  checkScope();
  let usedToken = accessToken;
  if (auth && retryUnauthorized && "error" in result && result.error.status === 401) {
    const renewed = await refreshSession(accessToken);
    checkScope();
    usedToken = renewed.accessToken;
    result = await performFetch(path, requestOptions, read, usedToken);
    checkScope();
  }
  if ("error" in result) {
    if (auth && retryUnauthorized && result.error.status === 401) {
      await withSessionLock(async () => {
        if (scope === getSessionScope() && getSession()?.accessToken === usedToken) {
          clearSession();
        }
      });
    }
    throw result.error;
  }
  return result.data;
}

export function toFiniteNumber(value: unknown, fallback = 0): number {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : fallback;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}
