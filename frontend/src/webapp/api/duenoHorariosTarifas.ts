import { getCachedData, setCachedData } from "@/webapp/api/cache";
import { apiRequest, toFiniteNumber } from "@/webapp/api/client";
import {
  DUENO_CACHE_KEYS,
  dedupeDuenoGet,
  getDuenoComplejo,
  invalidateDuenoResources,
} from "@/webapp/api/dueno";
import { getSessionScope } from "@/webapp/api/storage";
import type {
  CreateDuenoTarifaPayload,
  DeleteResourceResult,
  DuenoHorarioAtencionItem,
  DuenoTarifaFranjaItem,
  ListDuenoTarifasQuery,
  UpdateDuenoTarifaPayload,
  UpsertDuenoHorariosPayload,
} from "@/webapp/types/dueno";

function normalizeHorarioItem(
  raw: DuenoHorarioAtencionItem
): DuenoHorarioAtencionItem {
  return {
    ...raw,
    dia_semana: toFiniteNumber(raw.dia_semana, 0),
    minuto_apertura: toFiniteNumber(raw.minuto_apertura, 480),
    minuto_cierre: toFiniteNumber(raw.minuto_cierre, 1380),
    cerrado: Boolean(raw.cerrado),
  };
}

function normalizeTarifaItem(
  raw: DuenoTarifaFranjaItem
): DuenoTarifaFranjaItem {
  return {
    ...raw,
    cancha_id: raw.cancha_id ?? null,
    dia_semana: toFiniteNumber(raw.dia_semana, 0),
    minuto_inicio: toFiniteNumber(raw.minuto_inicio, 480),
    minuto_fin: toFiniteNumber(raw.minuto_fin, 540),
    precio_hora: toFiniteNumber(raw.precio_hora, 0),
    etiqueta: raw.etiqueta ?? null,
    es_hora_muerta: Boolean(raw.es_hora_muerta),
    activa: Boolean(raw.activa),
  };
}

async function syncComplejoChecklist(scope: number): Promise<void> {
  invalidateDuenoResources(DUENO_CACHE_KEYS.complejo);
  invalidateDuenoResources("dueno:operativo:");
  const fresh = await getDuenoComplejo().catch(() => undefined);
  if (fresh && scope === getSessionScope()) {
    setCachedData(DUENO_CACHE_KEYS.complejo, fresh);
  }
}

export function getDuenoHorarios(
  signal?: AbortSignal
): Promise<DuenoHorarioAtencionItem[]> {
  return dedupeDuenoGet(
    DUENO_CACHE_KEYS.horarios,
    async () => {
      const raw = await apiRequest<DuenoHorarioAtencionItem[]>(
        "/dueno/horarios"
      );
      return Array.isArray(raw) ? raw.map(normalizeHorarioItem) : [];
    },
    signal
  );
}

export async function upsertDuenoHorarios(
  payload: UpsertDuenoHorariosPayload,
  signal?: AbortSignal
): Promise<DuenoHorarioAtencionItem[]> {
  const scope = getSessionScope();
  const raw = await apiRequest<DuenoHorarioAtencionItem[]>("/dueno/horarios", {
    method: "PUT",
    body: payload as unknown as Record<string, unknown>,
    signal,
  });
  const normalized = Array.isArray(raw) ? raw.map(normalizeHorarioItem) : [];
  if (scope === getSessionScope()) {
    invalidateDuenoResources(DUENO_CACHE_KEYS.horarios);
    setCachedData(DUENO_CACHE_KEYS.horarios, normalized);
    await syncComplejoChecklist(scope);
  }
  return normalized;
}

export function getDuenoTarifas(
  query?: ListDuenoTarifasQuery,
  signal?: AbortSignal
): Promise<DuenoTarifaFranjaItem[]> {
  const params = new URLSearchParams();
  if (query?.cancha_id) {
    params.set("cancha_id", query.cancha_id);
  }
  if (query?.dia_semana !== undefined) {
    params.set("dia_semana", String(query.dia_semana));
  }
  if (query?.activa !== undefined) {
    params.set("activa", String(query.activa));
  }
  const qs = params.toString();
  const cacheKey = qs
    ? `${DUENO_CACHE_KEYS.tarifas}?${qs}`
    : DUENO_CACHE_KEYS.tarifas;
  const path = qs ? `/dueno/tarifas?${qs}` : "/dueno/tarifas";

  return dedupeDuenoGet(
    cacheKey,
    async () => {
      const raw = await apiRequest<DuenoTarifaFranjaItem[]>(path);
      return Array.isArray(raw) ? raw.map(normalizeTarifaItem) : [];
    },
    signal
  );
}

export function getAllDuenoTarifas(
  signal?: AbortSignal
): Promise<DuenoTarifaFranjaItem[]> {
  return getDuenoTarifas(undefined, signal);
}

function upsertCachedTarifa(item: DuenoTarifaFranjaItem): void {
  const cached = getCachedData<DuenoTarifaFranjaItem[]>(
    DUENO_CACHE_KEYS.tarifas
  );
  invalidateDuenoResources(DUENO_CACHE_KEYS.tarifas);
  if (cached) {
    const exists = cached.some((entry) => entry.id === item.id);
    const next = exists
      ? cached.map((entry) => (entry.id === item.id ? item : entry))
      : [...cached, item];
    setCachedData(DUENO_CACHE_KEYS.tarifas, next);
  }
}

export async function syncDuenoTarifasChecklist(): Promise<void> {
  const scope = getSessionScope();
  invalidateDuenoResources(DUENO_CACHE_KEYS.tarifas);
  await syncComplejoChecklist(scope);
}

export interface CreateDuenoTarifaOptions {
  skipChecklistSync?: boolean;
  signal?: AbortSignal;
}

export async function createDuenoTarifa(
  payload: CreateDuenoTarifaPayload,
  options: CreateDuenoTarifaOptions = {}
): Promise<DuenoTarifaFranjaItem> {
  const scope = getSessionScope();
  const body: Record<string, unknown> = {
    cancha_id: payload.cancha_id ?? null,
    dia_semana: payload.dia_semana,
    minuto_inicio: payload.minuto_inicio,
    minuto_fin: payload.minuto_fin,
    precio_hora: payload.precio_hora,
    etiqueta: payload.etiqueta?.trim() ? payload.etiqueta.trim() : "",
    es_hora_muerta: payload.es_hora_muerta ?? false,
    activa: payload.activa ?? true,
  };

  const raw = await apiRequest<DuenoTarifaFranjaItem>("/dueno/tarifas", {
    method: "POST",
    body,
    signal: options.signal,
  });
  const created = normalizeTarifaItem(raw);

  if (scope === getSessionScope()) {
    upsertCachedTarifa(created);
    if (!options.skipChecklistSync) {
      await syncComplejoChecklist(scope);
    }
  }
  return created;
}

export interface MultiDayTarifaFailure {
  diaSemana: number;
  reason: string;
}

export interface CreateMultiDayTarifasResult {
  savedDias: number[];
  failedDias: MultiDayTarifaFailure[];
}

export async function createMultiDayDuenoTarifas(
  dias: readonly number[],
  basePayload: Omit<CreateDuenoTarifaPayload, "dia_semana">,
  extractReason: (err: unknown) => string,
  isCancelled: (err: unknown) => boolean,
  signal?: AbortSignal
): Promise<CreateMultiDayTarifasResult> {
  const savedDias: number[] = [];
  const failedDias: MultiDayTarifaFailure[] = [];
  const multi = dias.length > 1;

  for (const dia of dias) {
    if (signal?.aborted) break;
    try {
      await createDuenoTarifa(
        { ...basePayload, dia_semana: dia },
        { skipChecklistSync: multi, signal }
      );
      savedDias.push(dia);
    } catch (err: unknown) {
      if (signal?.aborted || isCancelled(err)) {
        break;
      }
      failedDias.push({ diaSemana: dia, reason: extractReason(err) });
    }
  }

  if (multi && savedDias.length > 0 && !signal?.aborted) {
    await syncDuenoTarifasChecklist();
  }

  return { savedDias, failedDias };
}

export async function updateDuenoTarifa(
  tarifaId: string,
  payload: UpdateDuenoTarifaPayload,
  signal?: AbortSignal
): Promise<DuenoTarifaFranjaItem> {
  const scope = getSessionScope();
  const body: Record<string, unknown> = {};

  if ("cancha_id" in payload) {
    body.cancha_id = payload.cancha_id ?? null;
  }
  if (payload.dia_semana !== undefined) {
    body.dia_semana = payload.dia_semana;
  }
  if (payload.minuto_inicio !== undefined) {
    body.minuto_inicio = payload.minuto_inicio;
  }
  if (payload.minuto_fin !== undefined) {
    body.minuto_fin = payload.minuto_fin;
  }
  if (payload.precio_hora !== undefined) {
    body.precio_hora = payload.precio_hora;
  }
  if ("etiqueta" in payload) {
    // Go UpdateTarifa usa *string + normalizeOptionalString: cadena vacía limpia a NULL en BD.
    body.etiqueta = payload.etiqueta?.trim() ? payload.etiqueta.trim() : "";
  }
  if (payload.es_hora_muerta !== undefined) {
    body.es_hora_muerta = payload.es_hora_muerta;
  }
  if (payload.activa !== undefined) {
    body.activa = payload.activa;
  }

  const raw = await apiRequest<DuenoTarifaFranjaItem>(
    `/dueno/tarifas/${encodeURIComponent(tarifaId)}`,
    {
      method: "PATCH",
      body,
      signal,
    }
  );
  const updated = normalizeTarifaItem(raw);

  if (scope === getSessionScope()) {
    upsertCachedTarifa(updated);
    await syncComplejoChecklist(scope);
  }
  return updated;
}

export async function deleteDuenoTarifa(
  tarifaId: string,
  signal?: AbortSignal
): Promise<DeleteResourceResult> {
  const scope = getSessionScope();
  const result = await apiRequest<DeleteResourceResult>(
    `/dueno/tarifas/${encodeURIComponent(tarifaId)}`,
    {
      method: "DELETE",
      signal,
    }
  );

  if (scope === getSessionScope()) {
    const cached = getCachedData<DuenoTarifaFranjaItem[]>(
      DUENO_CACHE_KEYS.tarifas
    );
    invalidateDuenoResources(DUENO_CACHE_KEYS.tarifas);
    if (cached) {
      setCachedData(
        DUENO_CACHE_KEYS.tarifas,
        cached.filter((entry) => entry.id !== tarifaId)
      );
    }
    await syncComplejoChecklist(scope);
  }
  return result;
}
