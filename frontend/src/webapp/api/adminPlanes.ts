import { invalidateCache, setCachedData } from "@/webapp/api/cache";
import { apiRequest, toFiniteNumber } from "@/webapp/api/client";
import type { ConfiguracionPlan, CreatePlanRequest, Plan, UpdatePlanRequest } from "@/webapp/types/admin";
import { ADMIN_CACHE_KEYS } from "./adminCacheKeys";

function normalizePlan(raw: Plan): Plan {
  return {
    ...raw,
    max_complejos: raw.max_complejos ?? null,
    max_canchas: raw.max_canchas ?? null,
    max_recepcionistas: raw.max_recepcionistas ?? null,
    max_cupones: raw.max_cupones ?? null,
    max_fotos: raw.max_fotos ?? null,
    nivel_reportes: raw.nivel_reportes ?? "COMPLETO",
    permite_exportar_reportes: raw.permite_exportar_reportes === true,
    orden: toFiniteNumber(raw.orden, 0),
    cantidad_duracion: toFiniteNumber(raw.cantidad_duracion, 1),
    precio: toFiniteNumber(raw.precio, 0),
    descripcion: raw.descripcion ?? null,
    activo: Boolean(raw.activo),
  };
}

function planLimitsPayload(input: Partial<ConfiguracionPlan>): Record<string, unknown> {
  const keys = [
    "max_complejos",
    "max_canchas",
    "max_recepcionistas",
    "max_cupones",
    "max_fotos",
    "nivel_reportes",
    "permite_exportar_reportes",
    "orden",
  ] as const;
  const payload: Record<string, unknown> = {};
  for (const key of keys) {
    if (input[key] !== undefined) {
      payload[key] = input[key];
    }
  }
  return payload;
}

export async function listAdminPlanes(
  params?: { activo?: boolean },
  signal?: AbortSignal
): Promise<Plan[]> {
  const query =
    params?.activo !== undefined ? `?activo=${String(params.activo)}` : "";
  const raw = await apiRequest<Plan[] | null>(`/admin/planes${query}`, {
    method: "GET",
    auth: true,
    signal,
  });
  const items = Array.isArray(raw) ? raw.map(normalizePlan) : [];
  const cacheKey =
    params?.activo === undefined
      ? ADMIN_CACHE_KEYS.planesAll
      : `${ADMIN_CACHE_KEYS.planesPrefix}:${String(params.activo)}`;
  setCachedData(cacheKey, items);
  return items;
}

export async function createAdminPlan(
  input: CreatePlanRequest,
  signal?: AbortSignal
): Promise<Plan> {
  const periodicidad = input.periodicidad;
  const precio =
    periodicidad === "PRUEBA"
      ? 0
      : Math.round(toFiniteNumber(input.precio, 0) * 100) / 100;

  // Serialización estricta compatible con DisallowUnknownFields() en Go (nunca incluye color_pastel)
  const payload: Record<string, unknown> = {
    codigo: input.codigo ? input.codigo.trim().toUpperCase() : "",
    nombre: input.nombre.trim(),
    periodicidad,
    unidad_duracion: input.unidad_duracion,
    cantidad_duracion: Math.trunc(toFiniteNumber(input.cantidad_duracion, 1)),
    precio,
    ...planLimitsPayload(input),
  };

  const cleanDesc = input.descripcion?.trim();
  if (cleanDesc) {
    payload.descripcion = cleanDesc;
  }
  if (input.activo !== undefined) {
    payload.activo = Boolean(input.activo);
  }

  const created = await apiRequest<Plan>("/admin/planes", {
    method: "POST",
    body: payload,
    auth: true,
    signal,
  });

  invalidateCache(ADMIN_CACHE_KEYS.planesPrefix);
  invalidateCache(ADMIN_CACHE_KEYS.metricas);
  return normalizePlan(created);
}

export async function updateAdminPlan(
  planId: string,
  input: UpdatePlanRequest,
  signal?: AbortSignal
): Promise<Plan> {
  // Serialización estricta compatible con DisallowUnknownFields() en Go (nunca incluye color_pastel)
  const payload: Record<string, unknown> = planLimitsPayload(input);
  if (input.nombre !== undefined) {
    payload.nombre = input.nombre.trim();
  }
  if (input.precio !== undefined) {
    payload.precio = Math.round(toFiniteNumber(input.precio, 0) * 100) / 100;
  }
  if (input.descripcion !== undefined) {
    payload.descripcion = input.descripcion.trim();
  }
  if (input.activo !== undefined) {
    payload.activo = Boolean(input.activo);
  }

  const updated = await apiRequest<Plan>(
    `/admin/planes/${encodeURIComponent(planId)}`,
    {
      method: "PATCH",
      body: payload,
      auth: true,
      signal,
    }
  );

  invalidateCache(ADMIN_CACHE_KEYS.planesPrefix);
  invalidateCache(ADMIN_CACHE_KEYS.metricas);
  return normalizePlan(updated);
}
