"use client";

import { Download, Image as ImageIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { getDuenoArchivoSaas } from "@/webapp/api/dueno";
import type { SolicitudPagoSaas } from "@/webapp/types/pagosSaas";
import { describeError, DuenoDialog, IssueMessage, primaryButton, secondaryButton, type FormIssue } from "../components/DuenoForms";
import { fecha, metodoLabels, soles } from "./format";

export type ArchivoSaas = { solicitud: SolicitudPagoSaas; tipo: "evidencia" | "comprobante-sunat" };

const estados = {
  POR_VALIDAR: { label: "Por validar", className: "bg-amber-50 text-amber-950" },
  APROBADA: { label: "Aprobada", className: "bg-green-50 text-green-900" },
  RECHAZADA: { label: "Rechazada", className: "bg-red-50 text-red-800" },
};

export function EstadoSolicitud({ estado }: { estado: SolicitudPagoSaas["estado"] }) {
  const { label, className } = estados[estado];
  return <span className={`w-fit rounded-full px-2.5 py-1 text-xs font-semibold ${className}`}>{label}</span>;
}

export function HistorialSaas({ solicitudes, abrir }: {
  solicitudes: SolicitudPagoSaas[];
  abrir: (archivo: ArchivoSaas) => void;
}) {
  if (solicitudes.length === 0) return <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">Todavía no has registrado pagos.</p>;

  return (
    <ul className="space-y-3">
      {solicitudes.map((item) => (
        <li key={item.id} className="min-w-0 space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="break-words font-bold text-[#0B2239]">{item.plan_nombre}</h3>
            <EstadoSolicitud estado={item.estado} />
          </div>
          <dl className="grid gap-3 text-sm sm:grid-cols-2 xl:grid-cols-4">
            <div>
              <dt className="text-slate-600">Monto</dt>
              <dd className="font-semibold tabular-nums">{soles(item.monto_total)}</dd>
              <dd className="text-xs text-slate-600">Base {soles(item.subtotal_gravado)} · IGV {item.igv_tasa}% {soles(item.igv_monto)}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-slate-600">Operación</dt>
              <dd className="break-all font-semibold">{metodoLabels[item.metodo_pago_saas]} · {item.codigo_operacion}</dd>
            </div>
            <div>
              <dt className="text-slate-600">Fecha de revisión</dt>
              <dd className="font-semibold">{item.revisado_at ? fecha(item.revisado_at) : "Sin revisar"}</dd>
            </div>
            <div>
              <dt className="text-slate-600">Comprobante SUNAT</dt>
              <dd className="font-semibold">{item.comprobante_sunat_numero ? `N.º ${item.comprobante_sunat_numero}`
                : item.estado_emision_sunat === "NO_APLICA" ? "No aplica" : "Pendiente de emisión"}</dd>
            </div>
          </dl>
          <p className="text-xs text-slate-600">Registrada el {fecha(item.created_at)}</p>
          {item.estado === "RECHAZADA" && item.motivo_rechazo && (
            <p className="break-words rounded-lg bg-red-50 p-3 text-sm text-red-800"><strong>Motivo del rechazo</strong><br />{item.motivo_rechazo}</p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={secondaryButton} onClick={() => abrir({ solicitud: item, tipo: "evidencia" })}>
              <ImageIcon size={16} aria-hidden="true" /> Ver captura
            </button>
            {item.tiene_pdf_sunat && <button type="button" className={secondaryButton}
              onClick={() => abrir({ solicitud: item, tipo: "comprobante-sunat" })}>
              <Download size={16} aria-hidden="true" /> Descargar comprobante SUNAT (PDF)
            </button>}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function ArchivoSaasDialog({ archivo, onClose }: { archivo: ArchivoSaas; onClose: () => void }) {
  const { solicitud, tipo } = archivo;
  const [url, setUrl] = useState("");
  const [issue, setIssue] = useState<FormIssue | null>(null);
  const pdf = tipo === "comprobante-sunat";

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let objectUrl: string | undefined;
    getDuenoArchivoSaas(solicitud.id, tipo, signal).then((blob) => {
      if (signal.aborted) return;
      const expectedType = pdf ? "application/pdf" : solicitud.comprobante_mime;
      if (blob.type !== expectedType) {
        throw new Error("El tipo de archivo recibido no coincide.");
      }
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
    }).catch((error: unknown) => {
      if (!signal.aborted) setIssue(describeError(error, "No se pudo abrir el archivo. Vuelve a intentarlo."));
    });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [pdf, solicitud.comprobante_mime, solicitud.id, tipo]);

  const name = solicitud.comprobante_sunat_numero?.replace(/[^A-Z0-9-]/gi, "") || "sunat";
  return (
    <DuenoDialog title={pdf ? "Comprobante SUNAT" : "Captura del pago"} onClose={onClose}>
      {issue ? <IssueMessage issue={issue} /> : !url ? <p role="status" className="text-sm text-slate-600">Cargando archivo privado…</p>
        : pdf
          ? <div className="flex flex-wrap gap-3">
              <a className={primaryButton} href={url} download={`comprobante-${name}.pdf`}>Descargar PDF</a>
              <a className={secondaryButton} href={url} target="_blank" rel="noopener noreferrer">Abrir PDF</a>
            </div>
          // eslint-disable-next-line @next/next/no-img-element -- Object URL privado recuperado con Bearer.
          : <img src={url} alt="Captura de la operación enviada" className="mx-auto max-h-[65dvh] max-w-full rounded-xl object-contain" />}
    </DuenoDialog>
  );
}
