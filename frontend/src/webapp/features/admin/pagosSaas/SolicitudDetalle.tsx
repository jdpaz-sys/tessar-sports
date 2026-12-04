import { Check, Copy, ExternalLink, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  approveSolicitudPagoSaas,
  getArchivoSolicitudSaas,
  rejectSolicitudPagoSaas,
  saveComprobanteSunat,
} from "@/webapp/api/adminPagosSaas";
import { formatSoles } from "@/webapp/lib/peruFormat";
import { ApiClientError } from "@/webapp/types/api";
import type { SolicitudPagoAdmin, SolicitudPagoSaas } from "@/webapp/types/pagosSaas";
import {
  archivoError, danger, ErrorSaas, EstadoBadge, field, pdfTypes, primary, secondary, sunatLabel,
} from "./pagosSaasUi";

function Dato({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-slate-600">{label}</dt>
      <dd className="mt-1 break-words text-sm font-semibold text-[#0B2239]">{children}</dd>
    </div>
  );
}

function CopiarDato({ label, value }: { label: string; value: string }) {
  const [status, setStatus] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus("Copiado");
    } catch {
      setStatus("Selecciona y copia el texto.");
    }
  }
  return (
    <Dato label={label}>
      <span className="select-all">{value}</span>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <button className={secondary} type="button" onClick={() => void copy()} aria-label={`Copiar ${label}`}>
          <Copy aria-hidden="true" className="size-4" /> Copiar
        </button>
        <span role="status" className="text-xs font-normal text-slate-600">{status}</span>
      </div>
    </Dato>
  );
}

function ArchivoPrivado({
  id,
  tipo,
  onHide,
}: {
  id: string;
  tipo: "evidencia" | "comprobante-sunat";
  onHide?: () => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ attempt: number; url: string } | { attempt: number; error: unknown }>();
  const [expanded, setExpanded] = useState(false);
  const evidence = tipo === "evidencia";

  useEffect(() => {
    const controller = new AbortController();
    let url: string | undefined;

    void getArchivoSolicitudSaas(id, tipo, controller.signal).then((blob) => {
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(blob);
      setResult({ attempt, url });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setResult({ attempt, error });
    });

    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, tipo, attempt]);

  if (result?.attempt !== attempt) {
    return <p role="status" className="text-sm text-slate-600">{evidence ? "Cargando evidencia…" : "Cargando PDF…"}</p>;
  }
  if ("error" in result) {
    return (
      <div className="space-y-2">
        <ErrorSaas error={result.error} />
        <button type="button" className={secondary} onClick={() => setAttempt(attempt + 1)}>Reintentar</button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {evidence && (
        // eslint-disable-next-line @next/next/no-img-element -- Es un Blob privado disponible solo en el navegador.
        <img src={result.url} alt="Evidencia de pago adjuntada por el dueño"
          className={`mx-auto w-full rounded-lg border border-slate-200 bg-slate-50 object-contain ${expanded ? "max-h-none" : "max-h-64"}`}
          onError={() => setResult({ attempt, error: "No se pudo mostrar la evidencia. Vuelve a cargarla." })} />
      )}
      <div className="flex flex-wrap gap-2">
        {evidence && (
          <button type="button" className={secondary} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {expanded ? "Reducir imagen" : "Ampliar imagen"}
          </button>
        )}
        <a className={secondary} href={result.url} target="_blank" rel="noopener noreferrer">
          <ExternalLink aria-hidden="true" className="size-4" /> {evidence ? "Abrir evidencia" : "Ver PDF"}
        </a>
        {!evidence && (
          <>
            <a className={secondary} href={result.url} download="comprobante-sunat.pdf">Descargar PDF</a>
            <button type="button" className={secondary} onClick={onHide}>Ocultar enlaces</button>
          </>
        )}
      </div>
    </div>
  );
}

const revisionFormat = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima", dateStyle: "medium", timeStyle: "long", hourCycle: "h23",
});

function fechaRevision(date: string | null) {
  return date ? <time dateTime={date}>{revisionFormat.format(new Date(date))}</time> : "—";
}

const formatos = { FACTURA: "F001-000001", BOLETA: "B001-000001" };
type Accion = "aprobar" | "rechazar" | "sunat";

export function SolicitudDetalle({
  solicitud,
  onClose,
  onChange,
  onRefresh,
}: {
  solicitud: SolicitudPagoAdmin;
  onClose: () => void;
  onChange: (value: SolicitudPagoSaas) => void;
  onRefresh: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState<Accion | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [numero, setNumero] = useState(solicitud.comprobante_sunat_numero ?? "");
  const [pdf, setPdf] = useState<File | null>(null);
  const [pdfError, setPdfError] = useState("");
  const [showPdf, setShowPdf] = useState(false);
  const [processed, setProcessed] = useState(false);
  const formato = formatos[solicitud.tipo_comprobante_solicitado];
  const numberPattern = formato[0] + "[A-Z0-9]{3}-[0-9]{1,8}";

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>, accion: Accion) {
    event.preventDefault();
    if (pending || processed || (accion === "sunat" && pdfError)) return;
    setError(null);
    setNotice("");
    const data = new FormData(event.currentTarget);
    const sunat = numero.trim();
    const motivo = String(data.get("motivo_rechazo") ?? "").trim();
    const dias = data.get("dias_regalo");
    const diasRegalo = dias ? Number(dias) : undefined;

    if (accion !== "rechazar" && (sunat || accion === "sunat") && !new RegExp(`^${numberPattern}$`).test(sunat)) {
      setError(`Ingresa un número con el formato ${formato}, con 1 a 8 dígitos después del guion.`);
      return;
    }
    if (accion === "rechazar" && (Array.from(motivo).length < 5 || Array.from(motivo).length > 300 || motivo.includes("\u0000"))) {
      setError("Escribe un motivo de rechazo de 5 a 300 caracteres válidos.");
      return;
    }
    if (accion === "aprobar" && diasRegalo !== undefined && (!Number.isInteger(diasRegalo) || diasRegalo < 0 || diasRegalo > 60)) {
      setError("Ingresa un número entero de días de regalo entre 0 y 60.");
      return;
    }

    setPending(accion);
    const form = event.currentTarget;
    try {
      const result = accion === "aprobar"
        ? await approveSolicitudPagoSaas(solicitud.id, {
          dias_regalo: diasRegalo,
          observaciones: String(data.get("observaciones") ?? "").trim() || undefined,
          comprobante_sunat_numero: sunat || undefined,
        })
        : accion === "rechazar"
          ? await rejectSolicitudPagoSaas(solicitud.id, motivo)
          : await saveComprobanteSunat(solicitud.id, sunat, pdf);
      setNumero(result.comprobante_sunat_numero ?? "");
      setShowPdf(false);
      setPdf(null);
      if (accion === "sunat") form.reset();
      onChange(result);
      setNotice({
        aprobar: "Solicitud aprobada y plan activado.",
        rechazar: "Solicitud rechazada.",
        sunat: "Comprobante SUNAT guardado.",
      }[accion]);
    } catch (err) {
      setError(err);
      if (err instanceof ApiClientError && err.code === "SOLICITUD_YA_PROCESADA") {
        setProcessed(true);
        onRefresh();
      }
    } finally {
      setPending(null);
    }
  }

  const numeroField = (required: boolean) => (
    <label className="grid gap-1.5 text-sm font-medium text-slate-700">
      {required ? "N.º de comprobante SUNAT" : "N.º de comprobante SUNAT (opcional)"}
      <input className={field} value={numero} required={required} maxLength={13} placeholder={formato}
        autoCapitalize="characters" spellCheck={false} onChange={(event) => setNumero(event.target.value.toUpperCase())} />
      <span className="text-xs font-normal text-slate-600">
        Ejemplo {formato}. {required ? "Registra el número emitido en Emprender SUNAT." : "Puedes dejarlo vacío para activar el plan ahora y registrarlo después."}
      </span>
    </label>
  );

  return (
    <dialog ref={dialog} onCancel={(event) => { event.preventDefault(); if (!pending) onClose(); }}
      aria-labelledby="solicitud-pago-title"
      className="fixed inset-x-0 bottom-0 m-0 max-h-[92dvh] w-full max-w-none flex-col overflow-hidden rounded-t-2xl bg-white text-[#0B2239] shadow-2xl backdrop:bg-[#0B2239]/55 open:flex sm:inset-y-0 sm:left-auto sm:right-0 sm:max-h-dvh sm:h-dvh sm:max-w-xl sm:rounded-none">
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <h2 id="solicitud-pago-title" className="text-lg font-bold">Detalle de solicitud</h2>
          <p className="truncate text-sm text-slate-600">{solicitud.complejo.nombre} · {solicitud.dueno.nombre_completo}</p>
        </div>
        <button type="button" className={secondary + " w-11 shrink-0"} disabled={Boolean(pending)} onClick={onClose} aria-label="Cerrar detalle">
          <X aria-hidden="true" className="size-5" />
        </button>
      </header>
      <div className="min-h-0 space-y-5 overflow-y-auto overscroll-contain p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
        <section className="space-y-3" aria-label="Resumen del pago">
          <div className="flex flex-wrap items-center gap-2">
            <EstadoBadge estado={solicitud.estado} />
            <span className="text-sm text-slate-700">SUNAT · {sunatLabel[solicitud.estado_emision_sunat]}</span>
          </div>
          <dl className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-3">
            <Dato label="Monto total">{formatSoles(solicitud.monto_total)}</Dato>
            <Dato label="Subtotal gravado">{formatSoles(solicitud.subtotal_gravado)}</Dato>
            <Dato label={`IGV (${solicitud.igv_tasa}%)`}>{formatSoles(solicitud.igv_monto)}</Dato>
            <Dato label={solicitud.periodicidad === "MENSUAL" ? "Plan mensual" : "Plan anual"}>{solicitud.plan_nombre}</Dato>
            <Dato label={solicitud.metodo_pago_saas}>{solicitud.codigo_operacion}</Dato>
            <Dato label="Tipo de comprobante">{solicitud.tipo_comprobante_solicitado === "FACTURA" ? "Factura" : "Boleta"}</Dato>
          </dl>
          <h3 className="font-bold">Datos para Emprender SUNAT</h3>
          <dl className="grid grid-cols-2 gap-3">
            <CopiarDato label={solicitud.cliente_tipo_doc} value={solicitud.cliente_num_doc} />
            <CopiarDato label="Razón social" value={solicitud.cliente_razon_social} />
            <div className="col-span-2"><Dato label="Dirección fiscal">{solicitud.cliente_direccion_fiscal ?? "Sin dirección registrada"}</Dato></div>
          </dl>
        </section>

        <section className="space-y-3 border-t border-slate-200 pt-4">
          <h3 className="font-bold">Evidencia del pago</h3>
          <ArchivoPrivado id={solicitud.id} tipo="evidencia" />
        </section>

        {solicitud.estado === "POR_VALIDAR" && (
          <section className="space-y-3 border-t border-slate-200 pt-4">
            <h3 className="font-bold">Validar pago</h3>
            {solicitud.alerta_operacion_duplicada && (
              <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
                <strong>Operación repetida — conciliar.</strong> Confirma el abono real en Yape, Plin o el banco antes de aprobar.
              </p>
            )}
            {!rejecting ? (
              <form onSubmit={(event) => void submit(event, "aprobar")}>
                <fieldset disabled={Boolean(pending) || processed} className="min-w-0 space-y-3">
                  {solicitud.dias_regalo_disponible && (
                    <label className="grid gap-1.5 text-sm font-medium text-slate-700">
                      Días de regalo primera compra (0–60)
                      <input className={field} type="number" name="dias_regalo" min={0} max={60} step={1} />
                    </label>
                  )}
                  <label className="grid gap-1.5 text-sm font-medium text-slate-700">
                    Observaciones (opcional)
                    <textarea className={field} name="observaciones" maxLength={2000} rows={2} />
                  </label>
                  {numeroField(false)}
                  {error != null && <ErrorSaas error={error} />}
                  <div className="flex flex-wrap gap-2">
                    <button type="submit" className={primary}>{pending ? "Aprobando…" : "Aprobar y activar plan"}</button>
                    <button type="button" className={secondary} onClick={() => { setError(null); setRejecting(true); }}>Rechazar solicitud</button>
                  </div>
                </fieldset>
              </form>
            ) : (
              <form onSubmit={(event) => void submit(event, "rechazar")}>
                <fieldset disabled={Boolean(pending) || processed} className="min-w-0 space-y-3">
                  <label className="grid gap-1.5 text-sm font-medium text-slate-700">
                    Motivo de rechazo (5–300 caracteres)
                    <textarea className={field} name="motivo_rechazo" rows={3} required minLength={5} maxLength={300} />
                  </label>
                  <p className="text-sm text-slate-600">El dueño podrá consultar este motivo. El rechazo cerrará la solicitud.</p>
                  {error != null && <ErrorSaas error={error} />}
                  <div className="flex flex-wrap gap-2">
                    <button className={danger} type="submit">{pending ? "Rechazando…" : "Confirmar rechazo"}</button>
                    <button className={secondary} type="button" onClick={() => { setError(null); setRejecting(false); }}>Volver a aprobación</button>
                  </div>
                </fieldset>
              </form>
            )}
          </section>
        )}

        {notice && <p role="status" className="flex items-center gap-2 rounded-lg bg-green-50 p-3 text-sm font-semibold text-green-800"><Check aria-hidden="true" className="size-4 shrink-0" />{notice}</p>}

        {solicitud.estado === "APROBADA" && (
          <section className="space-y-3 border-t border-slate-200 pt-4">
            <h3 className="font-bold">Emisión SUNAT</h3>
            <dl className="grid grid-cols-2 gap-3">
              <Dato label="Aprobada el">{fechaRevision(solicitud.revisado_at)}</Dato>
              <Dato label="N.º registrado">{solicitud.comprobante_sunat_numero ?? "Pendiente"}</Dato>
              {solicitud.dias_regalo_otorgados > 0 && <Dato label="Días de regalo otorgados">{solicitud.dias_regalo_otorgados}</Dato>}
            </dl>
            {solicitud.tiene_pdf_sunat && (showPdf
              ? <ArchivoPrivado id={solicitud.id} tipo="comprobante-sunat" onHide={() => setShowPdf(false)} />
              : <button className={secondary} type="button" disabled={Boolean(pending)} onClick={() => setShowPdf(true)}>Ver / Descargar PDF SUNAT</button>)}
            <form onSubmit={(event) => void submit(event, "sunat")}>
              <fieldset disabled={Boolean(pending)} className="min-w-0 space-y-3">
                {numeroField(true)}
                <label className="grid gap-1.5 text-sm font-medium text-slate-700">
                  PDF (opcional, hasta 5 MiB)
                  <input type="file" accept="application/pdf" className={field + " file:mr-2 file:font-semibold"}
                    onChange={(event) => {
                      const file = event.target.files?.[0] ?? null;
                      const problem = file ? archivoError(file, pdfTypes) : "";
                      setPdfError(problem);
                      setPdf(problem ? null : file);
                      if (problem) event.target.value = "";
                    }} />
                </label>
                {pdfError && (
                  <div className="space-y-2">
                    <ErrorSaas error={pdfError} />
                    <button className={secondary} type="button" onClick={() => setPdfError("")}>Continuar sin adjuntar PDF</button>
                  </div>
                )}
                {solicitud.tiene_pdf_sunat && numero.trim() !== solicitud.comprobante_sunat_numero && !pdf && (
                  <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Si corriges el número sin adjuntar otro PDF, se retirará el PDF del comprobante anterior.</p>
                )}
                {error != null && <ErrorSaas error={error} />}
                <button className={primary} type="submit" disabled={Boolean(pdfError)}>
                  {pending ? "Guardando…" : solicitud.comprobante_sunat_numero ? "Actualizar comprobante SUNAT" : "Registrar comprobante SUNAT"}
                </button>
              </fieldset>
            </form>
          </section>
        )}
        {solicitud.estado === "RECHAZADA" && (
          <dl className="space-y-3 border-t border-slate-200 pt-4">
            <Dato label="Rechazada el">{fechaRevision(solicitud.revisado_at)}</Dato>
            <Dato label="Motivo de rechazo">{solicitud.motivo_rechazo ?? "—"}</Dato>
          </dl>
        )}
      </div>
    </dialog>
  );
}
