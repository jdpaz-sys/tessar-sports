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
  CreateDuenoCuponPayload,
  CreateDuenoMetodoPagoPayload,
  CreateDuenoRecepcionistaPayload,
  DuenoCuponItem,
  DuenoMetodoPagoItem,
  DuenoRecepcionistaItem,
  TipoDescuentoCupon,
  TipoMetodoPagoDueno,
  UpdateDuenoCuponPayload,
  UpdateDuenoMetodoPagoPayload,
  UpdateDuenoRecepcionistaPayload,
} from "@/webapp/types/duenoOperacionConfig";

const QR_UPLOAD_TIMEOUT_MS = 30_000;

function normalizeMetodoPagoItem(raw: DuenoMetodoPagoItem): DuenoMetodoPagoItem {
  const rawTipo = String(raw.tipo ?? "").toUpperCase();
  const tipo: TipoMetodoPagoDueno =
    rawTipo === "PLIN" || rawTipo === "TRANSFERENCIA" ? rawTipo : "YAPE";
  return {
    ...raw,
    tipo,
    etiqueta: raw.etiqueta ?? null,
    titular: raw.titular ?? null,
    entidad_financiera: raw.entidad_financiera ?? null,
    numero_destino: raw.numero_destino ?? null,
    cci: raw.cci ?? null,
    qr_url: raw.qr_url ?? null,
    qr_storage_key: raw.qr_storage_key ?? null,
    llave_publica: raw.llave_publica ?? null,
    tiene_credenciales: Boolean(raw.tiene_credenciales),
    instrucciones: raw.instrucciones ?? null,
    activo: Boolean(raw.activo),
  };
}

function normalizeCuponItem(raw: DuenoCuponItem): DuenoCuponItem {
  const rawTipo = String(raw.tipo_descuento ?? "").toUpperCase();
  const tipoDescuento: TipoDescuentoCupon =
    rawTipo === "MONTO_FIJO" ? "MONTO_FIJO" : "PORCENTAJE";
  return {
    ...raw,
    descripcion: raw.descripcion ?? null,
    tipo_descuento: tipoDescuento,
    valor_descuento: toFiniteNumber(raw.valor_descuento, 0),
    valido_hasta: raw.valido_hasta ?? null,
    max_usos:
      raw.max_usos !== null && raw.max_usos !== undefined
        ? toFiniteNumber(raw.max_usos, 1)
        : null,
    usos_actuales: toFiniteNumber(raw.usos_actuales, 0),
    acumulable_hora_muerta: Boolean(raw.acumulable_hora_muerta),
    activo: Boolean(raw.activo),
  };
}

function normalizeRecepcionistaItem(raw: DuenoRecepcionistaItem): DuenoRecepcionistaItem {
  return { ...raw, activo: Boolean(raw.activo) };
}

function upsertCachedListItem<T extends { id: string }>(
  cacheKey: string,
  item: T,
  prependNew = false
): void {
  const cached = getCachedData<T[]>(cacheKey);
  invalidateDuenoResources(cacheKey);
  if (cached) {
    const exists = cached.some((entry) => entry.id === item.id);
    const next = exists
      ? cached.map((entry) => (entry.id === item.id ? item : entry))
      : prependNew ? [item, ...cached] : [...cached, item];
    setCachedData(cacheKey, next);
  }
}

async function syncMetodoPagoAndChecklist(
  scope: number,
  item: DuenoMetodoPagoItem
): Promise<void> {
  upsertCachedListItem(DUENO_CACHE_KEYS.metodosPago, item);
  // Revalidación RN-03 obligatoria del checklist de publicación en /dueno
  invalidateDuenoResources(DUENO_CACHE_KEYS.complejo);
  invalidateDuenoResources("dueno:operativo:");
  const fresh = await getDuenoComplejo().catch(() => undefined);
  if (fresh && scope === getSessionScope()) {
    setCachedData(DUENO_CACHE_KEYS.complejo, fresh);
  }
}

export function getDuenoMetodosPago(signal?: AbortSignal): Promise<DuenoMetodoPagoItem[]> {
  return dedupeDuenoGet(
    DUENO_CACHE_KEYS.metodosPago,
    async () => {
      const raw = await apiRequest<DuenoMetodoPagoItem[]>("/dueno/metodos-pago");
      return Array.isArray(raw) ? raw.map(normalizeMetodoPagoItem) : [];
    },
    signal
  );
}

export async function createDuenoMetodoPago(
  payload: CreateDuenoMetodoPagoPayload,
  signal?: AbortSignal
): Promise<DuenoMetodoPagoItem> {
  const scope = getSessionScope();
  const body: Record<string, unknown> = {
    tipo: payload.tipo,
    titular: payload.titular.trim(),
    activo: payload.activo ?? true,
  };
  if (payload.etiqueta !== undefined) body.etiqueta = payload.etiqueta?.trim() || "";
  if (payload.entidad_financiera !== undefined) body.entidad_financiera = payload.entidad_financiera?.trim() || "";
  if (payload.numero_destino !== undefined) body.numero_destino = payload.numero_destino?.trim() || "";
  if (payload.cci !== undefined) body.cci = payload.cci?.trim() || "";
  if (payload.instrucciones !== undefined) body.instrucciones = payload.instrucciones?.trim() || "";

  const raw = await apiRequest<DuenoMetodoPagoItem>("/dueno/metodos-pago", { method: "POST", body, signal });
  const created = normalizeMetodoPagoItem(raw);
  if (scope === getSessionScope()) await syncMetodoPagoAndChecklist(scope, created);
  return created;
}

export async function updateDuenoMetodoPago(
  metodoId: string,
  payload: UpdateDuenoMetodoPagoPayload,
  signal?: AbortSignal
): Promise<DuenoMetodoPagoItem> {
  const scope = getSessionScope();
  const body: Record<string, unknown> = {};
  if ("etiqueta" in payload) body.etiqueta = payload.etiqueta?.trim() ?? "";
  if ("titular" in payload && payload.titular !== undefined) body.titular = payload.titular?.trim() ?? "";
  if ("entidad_financiera" in payload) body.entidad_financiera = payload.entidad_financiera?.trim() ?? "";
  if ("numero_destino" in payload) body.numero_destino = payload.numero_destino?.trim() ?? "";
  if ("cci" in payload) body.cci = payload.cci?.trim() ?? "";
  if ("instrucciones" in payload) body.instrucciones = payload.instrucciones?.trim() ?? "";
  if (payload.activo !== undefined) body.activo = payload.activo;

  const raw = await apiRequest<DuenoMetodoPagoItem>(
    `/dueno/metodos-pago/${encodeURIComponent(metodoId)}`,
    { method: "PATCH", body, signal }
  );
  const updated = normalizeMetodoPagoItem(raw);
  if (scope === getSessionScope()) await syncMetodoPagoAndChecklist(scope, updated);
  return updated;
}

export async function deactivateDuenoMetodoPago(
  metodoId: string,
  signal?: AbortSignal
): Promise<DuenoMetodoPagoItem> {
  const scope = getSessionScope();
  const raw = await apiRequest<DuenoMetodoPagoItem>(
    `/dueno/metodos-pago/${encodeURIComponent(metodoId)}`,
    { method: "DELETE", signal }
  );
  const updated = normalizeMetodoPagoItem(raw);
  if (scope === getSessionScope()) await syncMetodoPagoAndChecklist(scope, updated);
  return updated;
}

export async function uploadDuenoMetodoPagoQR(
  metodoId: string,
  file: File,
  signal?: AbortSignal
): Promise<DuenoMetodoPagoItem> {
  const scope = getSessionScope();
  const formData = new FormData();
  formData.append("archivo", file, file.name);
  const raw = await apiRequest<DuenoMetodoPagoItem>(
    `/dueno/metodos-pago/${encodeURIComponent(metodoId)}/qr`,
    { method: "POST", body: formData, signal, timeoutMs: QR_UPLOAD_TIMEOUT_MS }
  );
  const updated = normalizeMetodoPagoItem(raw);
  if (scope === getSessionScope()) await syncMetodoPagoAndChecklist(scope, updated);
  return updated;
}

export async function deleteDuenoMetodoPagoQR(
  metodoId: string,
  signal?: AbortSignal
): Promise<DuenoMetodoPagoItem> {
  const scope = getSessionScope();
  const raw = await apiRequest<DuenoMetodoPagoItem>(
    `/dueno/metodos-pago/${encodeURIComponent(metodoId)}/qr`,
    { method: "DELETE", signal }
  );
  const updated = normalizeMetodoPagoItem(raw);
  if (scope === getSessionScope()) await syncMetodoPagoAndChecklist(scope, updated);
  return updated;
}

// ---------- Cupones ----------

export function getDuenoCupones(signal?: AbortSignal): Promise<DuenoCuponItem[]> {
  return dedupeDuenoGet(
    DUENO_CACHE_KEYS.cupones,
    async () => {
      const raw = await apiRequest<DuenoCuponItem[]>("/dueno/cupones");
      return Array.isArray(raw) ? raw.map(normalizeCuponItem) : [];
    },
    signal
  );
}

export async function createDuenoCupon(
  payload: CreateDuenoCuponPayload,
  signal?: AbortSignal
): Promise<DuenoCuponItem> {
  const scope = getSessionScope();
  const body: Record<string, unknown> = {
    codigo: payload.codigo,
    tipo_descuento: payload.tipo_descuento,
    valor_descuento: payload.valor_descuento,
    acumulable_hora_muerta: payload.acumulable_hora_muerta ?? false,
    activo: payload.activo ?? true,
  };
  if (payload.descripcion?.trim()) body.descripcion = payload.descripcion.trim();
  if (payload.valido_desde) body.valido_desde = payload.valido_desde;
  if (payload.valido_hasta) body.valido_hasta = payload.valido_hasta;
  if (payload.max_usos !== null && payload.max_usos !== undefined) body.max_usos = payload.max_usos;

  const raw = await apiRequest<DuenoCuponItem>("/dueno/cupones", { method: "POST", body, signal });
  const created = normalizeCuponItem(raw);
  if (scope === getSessionScope()) upsertCachedListItem(DUENO_CACHE_KEYS.cupones, created, true);
  return created;
}

export async function updateDuenoCupon(
  cuponId: string,
  payload: UpdateDuenoCuponPayload,
  signal?: AbortSignal
): Promise<DuenoCuponItem> {
  const scope = getSessionScope();
  const body: Record<string, unknown> = {};
  if (payload.codigo !== undefined) body.codigo = payload.codigo;
  if ("descripcion" in payload) body.descripcion = payload.descripcion?.trim() ?? "";
  if (payload.tipo_descuento !== undefined) body.tipo_descuento = payload.tipo_descuento;
  if (payload.valor_descuento !== undefined) body.valor_descuento = payload.valor_descuento;
  if (payload.valido_desde !== undefined) body.valido_desde = payload.valido_desde;
  if (payload.valido_hasta) body.valido_hasta = payload.valido_hasta;
  if (payload.max_usos !== null && payload.max_usos !== undefined) body.max_usos = payload.max_usos;
  if (payload.acumulable_hora_muerta !== undefined) body.acumulable_hora_muerta = payload.acumulable_hora_muerta;
  if (payload.activo !== undefined) body.activo = payload.activo;

  const raw = await apiRequest<DuenoCuponItem>(
    `/dueno/cupones/${encodeURIComponent(cuponId)}`,
    { method: "PATCH", body, signal }
  );
  const updated = normalizeCuponItem(raw);
  if (scope === getSessionScope()) upsertCachedListItem(DUENO_CACHE_KEYS.cupones, updated);
  return updated;
}

// ---------- Recepcionistas ----------

export function getDuenoRecepcionistas(signal?: AbortSignal): Promise<DuenoRecepcionistaItem[]> {
  return dedupeDuenoGet(
    DUENO_CACHE_KEYS.recepcionistas,
    async () => {
      const raw = await apiRequest<DuenoRecepcionistaItem[]>("/dueno/recepcionistas");
      return Array.isArray(raw) ? raw.map(normalizeRecepcionistaItem) : [];
    },
    signal
  );
}

export async function createDuenoRecepcionista(
  payload: CreateDuenoRecepcionistaPayload,
  signal?: AbortSignal
): Promise<DuenoRecepcionistaItem> {
  const scope = getSessionScope();
  const raw = await apiRequest<DuenoRecepcionistaItem>("/dueno/recepcionistas", {
    method: "POST",
    body: payload as unknown as Record<string, unknown>,
    signal,
  });
  const created = normalizeRecepcionistaItem(raw);
  if (scope === getSessionScope()) upsertCachedListItem(DUENO_CACHE_KEYS.recepcionistas, created);
  return created;
}

export async function updateDuenoRecepcionista(
  recepcionistaId: string,
  payload: UpdateDuenoRecepcionistaPayload,
  signal?: AbortSignal
): Promise<DuenoRecepcionistaItem> {
  const scope = getSessionScope();
  const raw = await apiRequest<DuenoRecepcionistaItem>(
    `/dueno/recepcionistas/${encodeURIComponent(recepcionistaId)}`,
    { method: "PATCH", body: payload as unknown as Record<string, unknown>, signal }
  );
  const updated = normalizeRecepcionistaItem(raw);
  if (scope === getSessionScope()) upsertCachedListItem(DUENO_CACHE_KEYS.recepcionistas, updated);
  return updated;
}
