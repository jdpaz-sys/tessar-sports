import { ADMIN_CACHE_KEYS } from "@/webapp/api/adminCacheKeys";
import { invalidateCache } from "@/webapp/api/cache";
import { apiRequest, apiRequestBlob } from "@/webapp/api/client";
import type {
  AprobarPagoSaasInput,
  BandejaPagosSaas,
  ConfigPagoSaas,
  ConfigPagoSaasInput,
  EstadoSolicitudSaas,
  SolicitudPagoSaas,
} from "@/webapp/types/pagosSaas";

const CONFIG = "/admin/config-pago-saas";
const SOLICITUDES = "/admin/solicitudes-suscripcion";
const UPLOAD_TIMEOUT_MS = 30_000;

export function getConfigPagoSaas(signal?: AbortSignal) {
  return apiRequest<ConfigPagoSaas>(CONFIG, { signal });
}

export function saveConfigPagoSaas(body: ConfigPagoSaasInput) {
  return apiRequest<ConfigPagoSaas>(CONFIG, { method: "PUT", body });
}

export function uploadQrPagoSaas(file: File) {
  const body = new FormData();
  body.set("qr", file);
  return apiRequest<ConfigPagoSaas>(`${CONFIG}/qr`, {
    method: "POST",
    body,
    timeoutMs: UPLOAD_TIMEOUT_MS,
  });
}

export function listSolicitudesPagoSaas(
  estado: EstadoSolicitudSaas | "",
  page: number,
  signal?: AbortSignal
) {
  const params = new URLSearchParams({ page: String(page), limit: "20" });
  if (estado) params.set("estado", estado);
  return apiRequest<BandejaPagosSaas>(`${SOLICITUDES}?${params}`, { signal });
}

function solicitudPath(id: string) {
  return `${SOLICITUDES}/${encodeURIComponent(id)}`;
}

export async function approveSolicitudPagoSaas(id: string, body: AprobarPagoSaasInput) {
  const result = await apiRequest<SolicitudPagoSaas>(`${solicitudPath(id)}/aprobar`, {
    method: "POST",
    body,
  });
  invalidateCache(ADMIN_CACHE_KEYS.complejosPrefix);
  invalidateCache(ADMIN_CACHE_KEYS.metricas);
  return result;
}

export function rejectSolicitudPagoSaas(id: string, motivo_rechazo: string) {
  return apiRequest<SolicitudPagoSaas>(`${solicitudPath(id)}/rechazar`, {
    method: "POST",
    body: { motivo_rechazo },
  });
}

export function saveComprobanteSunat(id: string, numero: string, pdf: File | null) {
  const body = new FormData();
  body.set("comprobante_sunat_numero", numero);
  if (pdf) body.set("pdf", pdf);
  return apiRequest<SolicitudPagoSaas>(`${solicitudPath(id)}/comprobante-sunat`, {
    method: "POST",
    body,
    timeoutMs: UPLOAD_TIMEOUT_MS,
  });
}

export function getArchivoSolicitudSaas(
  id: string,
  archivo: "evidencia" | "comprobante-sunat",
  signal?: AbortSignal
) {
  return apiRequestBlob(`${solicitudPath(id)}/${archivo}`, signal);
}
