import { SITE_CONFIG } from "@/shared/site-config";
import { getCachedData, setCachedData } from "@/webapp/api/cache";
import { apiRequest } from "@/webapp/api/client";
import {
  cacheDuenoComplejo,
  dedupeDuenoGet,
  getDuenoComplejo,
  invalidateDuenoResources,
  DUENO_CACHE_KEYS,
  normalizeComplejoPerfil,
} from "@/webapp/api/dueno";
import { getSessionScope } from "@/webapp/api/storage";
import type {
  ComplejoFotoItem,
  CreateDuenoCanchaPayload,
  DeleteResourceResult,
  DuenoCanchaItem,
  DuenoComplejoPerfil,
  UpdateComplejoFotoPayload,
  UpdateDuenoCanchaPayload,
  UpdateDuenoComplejoPayload,
} from "@/webapp/types/dueno";

const MEDIA_UPLOAD_TIMEOUT_MS = 30_000;

export function resolvePublicMediaUrl(
  rawUrl: string | null | undefined
): string | null {
  if (!rawUrl) {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }
  if (
    /^https?:\/\//i.test(trimmed) ||
    trimmed.startsWith("blob:") ||
    trimmed.startsWith("data:")
  ) {
    return trimmed;
  }
  try {
    const apiUrl = new URL(SITE_CONFIG.apiBaseUrl);
    if (typeof window !== "undefined") {
      const { hostname, protocol } = window.location;
      const isLocalOrLan =
        hostname === "localhost" ||
        hostname === "127.0.0.1" ||
        hostname === "[::1]" ||
        /^192\.168\.\d{1,3}\.\d{1,3}$/.test(hostname);
      if (process.env.NODE_ENV !== "production" && isLocalOrLan) {
        apiUrl.hostname = hostname;
        apiUrl.protocol = protocol;
        apiUrl.port = apiUrl.port || "8080";
      }
    }
    const origin = apiUrl.origin.replace(/\/+$/, "");
    if (trimmed.startsWith("/")) {
      return `${origin}${trimmed}`;
    }
    return `${origin}/${trimmed}`;
  } catch {
    return trimmed;
  }
}

export interface UploadComplejoFotoInput {
  file: File;
  es_portada?: boolean;
  orden?: number;
  descripcion?: string;
}

export async function updateDuenoComplejo(
  payload: UpdateDuenoComplejoPayload,
  signal?: AbortSignal
): Promise<DuenoComplejoPerfil> {
  const scope = getSessionScope();
  const raw = await apiRequest<DuenoComplejoPerfil>("/dueno/complejo", {
    method: "PATCH",
    body: payload as Record<string, unknown>,
    signal,
  });
  const normalized = normalizeComplejoPerfil(raw);
  if (scope === getSessionScope()) {
    cacheDuenoComplejo(normalized);
  }
  return normalized;
}

function syncFotoMutation(fotoId: string, updated?: ComplejoFotoItem): void {
  const cached = getCachedData<ComplejoFotoItem[]>(DUENO_CACHE_KEYS.fotos);
  invalidateDuenoResources(DUENO_CACHE_KEYS.fotos);
  if (cached) {
    const remaining = cached.filter((item) => item.id !== fotoId);
    if (updated) {
      if (updated.es_portada) {
        for (const [index, item] of remaining.entries()) {
          if (item.es_portada) remaining[index] = { ...item, es_portada: false };
        }
      }
      remaining.push(updated);
    }
    remaining.sort((a, b) => a.orden - b.orden || Date.parse(a.created_at) - Date.parse(b.created_at));
    setCachedData(DUENO_CACHE_KEYS.fotos, remaining);
  }
  invalidateDuenoResources(DUENO_CACHE_KEYS.complejo);
}

export async function uploadDuenoFoto(
  input: UploadComplejoFotoInput,
  signal?: AbortSignal
): Promise<ComplejoFotoItem> {
  const scope = getSessionScope();
  const formData = new FormData();
  formData.append("archivo", input.file, input.file.name);
  if (input.es_portada !== undefined) {
    formData.append("es_portada", String(input.es_portada));
  }
  if (input.orden !== undefined) {
    formData.append("orden", String(input.orden));
  }
  if (input.descripcion !== undefined && input.descripcion.trim() !== "") {
    formData.append("descripcion", input.descripcion.trim());
  }

  const created = await apiRequest<ComplejoFotoItem>("/dueno/fotos", {
    method: "POST",
    body: formData,
    signal,
    timeoutMs: MEDIA_UPLOAD_TIMEOUT_MS,
  });

  if (scope === getSessionScope()) {
    syncFotoMutation(created.id, created);
  }
  return created;
}

export async function updateDuenoFoto(
  fotoId: string,
  payload: UpdateComplejoFotoPayload,
  signal?: AbortSignal
): Promise<ComplejoFotoItem> {
  const scope = getSessionScope();
  const updated = await apiRequest<ComplejoFotoItem>(
    `/dueno/fotos/${encodeURIComponent(fotoId)}`,
    {
      method: "PATCH",
      body: payload as Record<string, unknown>,
      signal,
    }
  );
  if (scope === getSessionScope()) {
    syncFotoMutation(updated.id, updated);
  }
  return updated;
}

export async function deleteDuenoFoto(
  fotoId: string,
  signal?: AbortSignal
): Promise<DeleteResourceResult> {
  const scope = getSessionScope();
  const result = await apiRequest<DeleteResourceResult>(
    `/dueno/fotos/${encodeURIComponent(fotoId)}`,
    {
      method: "DELETE",
      signal,
    }
  );
  if (scope === getSessionScope()) {
    syncFotoMutation(fotoId);
  }
  return result;
}

export function getDuenoCanchas(
  signal?: AbortSignal
): Promise<DuenoCanchaItem[]> {
  return dedupeDuenoGet(
    DUENO_CACHE_KEYS.canchas,
    async () => {
      const raw = await apiRequest<DuenoCanchaItem[]>("/dueno/canchas");
      return Array.isArray(raw) ? raw : [];
    },
    signal
  );
}

async function syncCanchaMutation(cancha: DuenoCanchaItem): Promise<void> {
  const cached = getCachedData<DuenoCanchaItem[]>(DUENO_CACHE_KEYS.canchas);
  invalidateDuenoResources(DUENO_CACHE_KEYS.canchas);
  if (cached) {
    const exists = cached.some((item) => item.id === cancha.id);
    setCachedData(
      DUENO_CACHE_KEYS.canchas,
      exists ? cached.map((item) => item.id === cancha.id ? cancha : item) : [...cached, cancha]
    );
  }
  invalidateDuenoResources(DUENO_CACHE_KEYS.complejo);
  invalidateDuenoResources("dueno:operativo:");
  // Comparte el GET con Inicio y DuenoShell. Un fallo del GET no revierte el guardado.
  await getDuenoComplejo().catch(() => undefined);
}

export async function createDuenoCancha(
  payload: CreateDuenoCanchaPayload,
  signal?: AbortSignal
): Promise<DuenoCanchaItem> {
  const scope = getSessionScope();
  const created = await apiRequest<DuenoCanchaItem>("/dueno/canchas", {
    method: "POST",
    body: payload as unknown as Record<string, unknown>,
    signal,
  });
  if (scope === getSessionScope()) {
    await syncCanchaMutation(created);
  }
  return created;
}

export async function updateDuenoCancha(
  canchaId: string,
  payload: UpdateDuenoCanchaPayload,
  signal?: AbortSignal
): Promise<DuenoCanchaItem> {
  const scope = getSessionScope();
  const updated = await apiRequest<DuenoCanchaItem>(
    `/dueno/canchas/${encodeURIComponent(canchaId)}`,
    {
      method: "PATCH",
      body: payload as unknown as Record<string, unknown>,
      signal,
    }
  );
  if (scope === getSessionScope()) {
    await syncCanchaMutation(updated);
  }
  return updated;
}

export async function deactivateDuenoCancha(
  canchaId: string,
  signal?: AbortSignal
): Promise<DuenoCanchaItem> {
  const scope = getSessionScope();
  const updated = await apiRequest<DuenoCanchaItem>(
    `/dueno/canchas/${encodeURIComponent(canchaId)}`,
    {
      method: "DELETE",
      signal,
    }
  );
  if (scope === getSessionScope()) {
    await syncCanchaMutation(updated);
  }
  return updated;
}

export async function uploadDuenoCanchaFoto(
  canchaId: string,
  file: File,
  signal?: AbortSignal
): Promise<DuenoCanchaItem> {
  const scope = getSessionScope();
  const formData = new FormData();
  formData.append("archivo", file, file.name);
  const updated = await apiRequest<DuenoCanchaItem>(
    `/dueno/canchas/${encodeURIComponent(canchaId)}/foto`,
    {
      method: "POST",
      body: formData,
      signal,
      timeoutMs: MEDIA_UPLOAD_TIMEOUT_MS,
    }
  );
  if (scope === getSessionScope()) {
    await syncCanchaMutation(updated);
  }
  return updated;
}

export async function deleteDuenoCanchaFoto(
  canchaId: string,
  signal?: AbortSignal
): Promise<DuenoCanchaItem> {
  const scope = getSessionScope();
  const updated = await apiRequest<DuenoCanchaItem>(
    `/dueno/canchas/${encodeURIComponent(canchaId)}/foto`,
    {
      method: "DELETE",
      signal,
    }
  );
  if (scope === getSessionScope()) {
    await syncCanchaMutation(updated);
  }
  return updated;
}
