import type { ReactNode } from "react";
import { ApiClientError } from "@/webapp/types/api";
import type { EstadoEmisionSunat, EstadoSolicitudSaas, SolicitudPagoSaas } from "@/webapp/types/pagosSaas";

export const card = "rounded-2xl border border-slate-200 bg-white";
export const field = "min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-[#0B2239] md:text-sm focus-visible:outline-2 focus-visible:outline-[#124696]";
const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696] disabled:opacity-50";
export const secondary = button + " border border-slate-300 bg-white text-[#0B2239] hover:bg-slate-50";
export const primary = button + " bg-[#124696] text-white hover:bg-[#0B2239]";
export const danger = button + " bg-red-600 text-white hover:bg-red-600/90";

export const imageTypes = ["image/jpeg", "image/png", "image/webp"];
export const pdfTypes = ["application/pdf"];
export const maxFileBytes = 5 * 1024 * 1024;

export function archivoError(file: File, types: string[]) {
  if (file.size > maxFileBytes) return "El archivo no debe superar 5 MiB.";
  if (file.size === 0 || !types.includes(file.type)) {
    return types === pdfTypes ? "Selecciona un PDF válido." : "Selecciona una imagen JPG, PNG o WebP.";
  }
  return "";
}

const errores: Record<string, string> = {
  SOLICITUD_YA_PROCESADA: "Otro proceso ya revisó esta solicitud. Cierra el detalle y consulta el estado actualizado.",
  CODIGO_OPERACION_DUPLICADO: "Este código ya se aprobó para el mismo medio de pago. Concilia el abono en la cuenta antes de continuar.",
  DIAS_REGALO_SOLO_PRIMERA_COMPRA: "Los días de regalo ya no están disponibles. Retira el valor y vuelve a aprobar.",
  NUMERO_SUNAT_INVALIDO: "Revisa la serie y el correlativo. La factura empieza con F y la boleta con B.",
  ARCHIVO_DEMASIADO_GRANDE: "Selecciona un archivo de hasta 5 MiB.",
  ARCHIVO_NO_ADMITIDO: "El contenido del archivo no es válido. Vuelve a exportarlo en un formato admitido.",
  SOLICITUD_O_ARCHIVO_NO_ENCONTRADO: "La solicitud o el archivo ya no está disponible. Actualiza la bandeja.",
  VALIDATION_ERROR: "Revisa los datos e inténtalo de nuevo.",
};

const campos: Record<string, string> = {
  emisor_ruc: "RUC del emisor",
  emisor_razon_social: "Razón social del emisor",
  regimen_tributario: "Régimen tributario",
  aplica_igv: "Aplica IGV",
  titular: "Titular",
  yape_numero: "Número Yape",
  plin_numero: "Número Plin",
  banco_nombre: "Banco",
  cuenta_numero: "Número de cuenta",
  cci: "CCI",
  instrucciones: "Instrucciones",
  dias_regalo: "Días de regalo",
  observaciones: "Observaciones",
  motivo_rechazo: "Motivo de rechazo",
  comprobante_sunat_numero: "N.º de comprobante SUNAT",
};

export function ErrorSaas({ error }: { error: unknown }) {
  const api = error instanceof ApiClientError ? error : null;
  const message = api ? errores[api.code] ?? api.message
    : typeof error === "string" ? error : "No se pudo completar la operación. Inténtalo de nuevo.";
  const details = Object.entries(api?.details ?? {});

  return (
    <div role="alert" className="rounded-lg border border-red-600/35 bg-white px-3 py-2 text-sm text-red-600">
      <p>{message}</p>
      {details.length > 0 && (
        <ul className="mt-1 list-disc space-y-1 pl-5">
          {details.map(([key, value]) => <li key={key}>{campos[key] ?? key} — {value}</li>)}
        </ul>
      )}
    </div>
  );
}

export const estadoLabel: Record<EstadoSolicitudSaas, string> = {
  POR_VALIDAR: "Por validar",
  APROBADA: "Aprobada",
  RECHAZADA: "Rechazada",
};

const estadoColor: Record<EstadoSolicitudSaas, string> = {
  POR_VALIDAR: "bg-white text-[#0B2239] ring-[#F59E0B]",
  APROBADA: "bg-white text-[#0B2239] ring-[#16A34A]",
  RECHAZADA: "bg-white text-red-600 ring-red-600/35",
};

export function EstadoBadge({ estado }: { estado: EstadoSolicitudSaas }) {
  return <span className={`inline-flex rounded-full px-2 py-1 text-xs font-semibold ring-1 ring-inset ${estadoColor[estado]}`}>{estadoLabel[estado]}</span>;
}

export function comprobanteDisponible(solicitud: SolicitudPagoSaas) {
  return Boolean(solicitud.comprobante_sunat_numero && solicitud.tiene_pdf_sunat);
}

export function pendienteSunat(solicitud: SolicitudPagoSaas) {
  return solicitud.estado === "APROBADA" && !comprobanteDisponible(solicitud);
}

export const sunatLabel: Record<EstadoEmisionSunat, string> = {
  PENDIENTE: "Pendiente",
  EMITIDO_API: "Emitido",
  EMITIDO_MANUAL: "Emitido",
  NO_APLICA: "No aplica",
};

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="text-base font-bold text-[#0B2239]">{children}</h2>;
}
