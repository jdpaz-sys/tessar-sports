import { ArrowDown, Check, ChevronDown, Copy, ExternalLink, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { SITE_CONFIG } from "@/shared/site-config";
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
  archivoError, comprobanteDisponible, danger, ErrorSaas, EstadoBadge, field, pdfTypes, primary, secondary,
} from "./pagosSaasUi";

function Dato({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-slate-600">{label}</dt>
      <dd className="mt-1 wrap-anywhere text-sm font-semibold text-[#0B2239]">{children}</dd>
    </div>
  );
}

function CopiarDato({ label, value, action }: { label: string; value: string; action: string }) {
  const [status, setStatus] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(value);
      setStatus("Copiado ✓");
      timer.current = setTimeout(() => setStatus(""), 1800);
    } catch {
      setStatus("Selecciona y copia el texto.");
    }
  }
  return (
    <Dato label={label}>
      <span className="select-all">{value}</span>
      <div className="mt-2">
        <button className={secondary + " w-full justify-start text-left"} type="button" onClick={() => void copy()} aria-label={action}>
          {status === "Copiado ✓" ? <Check aria-hidden="true" className="size-4 shrink-0 text-[#16A34A]" /> : <Copy aria-hidden="true" className="size-4 shrink-0" />}
          {status === "Copiado ✓" ? "Copiado ✓" : action}
        </button>
        <span role="status" className={status === "Copiado ✓" ? "sr-only" : "text-xs font-normal text-slate-600"}>{status}</span>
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
const pasos = ["Validar pago", "Emitir en SUNAT", "Subir PDF oficial"];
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
  const [showEvidence, setShowEvidence] = useState(false);
  const [editingSunat, setEditingSunat] = useState(false);
  const [processed, setProcessed] = useState(false);
  const numeroInput = useRef<HTMLInputElement>(null);
  const formato = formatos[solicitud.tipo_comprobante_solicitado];
  const numberPattern = formato[0] + "[A-Z0-9]{3}-[0-9]{1,8}";
  const aprobada = solicitud.estado === "APROBADA";
  const rechazada = solicitud.estado === "RECHAZADA";
  const completo = comprobanteDisponible(solicitud);
  const factura = solicitud.tipo_comprobante_solicitado === "FACTURA";
  const documento = factura ? "RUC" : "Documento";
  const nombre = factura ? "Razón social" : "Nombre";
  const pasoActual = rechazada || completo
    ? null
    : aprobada ? (solicitud.comprobante_sunat_numero || editingSunat ? 2 : 1) : 0;

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>, accion: Accion) {
    event.preventDefault();
    if (pending || processed || (accion === "sunat" && (pdfError || !pdf))) return;
    setError(null);
    setNotice("");
    const data = new FormData(event.currentTarget);
    const sunat = numero.trim();
    const motivo = String(data.get("motivo_rechazo") ?? "").trim();
    const dias = data.get("dias_regalo");
    const diasRegalo = dias ? Number(dias) : undefined;

    if (accion === "sunat" && !new RegExp(`^${numberPattern}$`).test(sunat)) {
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
        })
        : accion === "rechazar"
          ? await rejectSolicitudPagoSaas(solicitud.id, motivo)
          : await saveComprobanteSunat(solicitud.id, sunat, pdf);
      setNumero(result.comprobante_sunat_numero ?? "");
      setShowPdf(false);
      setPdf(null);
      setEditingSunat(false);
      if (accion === "sunat") form.reset();
      onChange(result);
      setNotice({
        aprobar: "Solicitud aprobada y plan activado.",
        rechazar: "Solicitud rechazada.",
        sunat: "",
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

  function irAlPdf() {
    setEditingSunat(true);
    numeroInput.current?.focus();
  }

  function cerrarEdicion() {
    setEditingSunat(false);
    setNumero(solicitud.comprobante_sunat_numero ?? "");
    setPdf(null);
    setPdfError("");
    setError(null);
  }

  const pago = (
    <dl className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-3">
      <Dato label="Monto total"><span className="tabular-nums">{formatSoles(solicitud.monto_total)}</span></Dato>
      <Dato label={solicitud.periodicidad === "MENSUAL" ? "Plan mensual" : "Plan anual"}>{solicitud.plan_nombre}</Dato>
      <Dato label={solicitud.metodo_pago_saas}>{solicitud.codigo_operacion}</Dato>
      {solicitud.revisado_at && <Dato label="Revisada el">{fechaRevision(solicitud.revisado_at)}</Dato>}
      {solicitud.dias_regalo_otorgados > 0 && <Dato label="Días de regalo otorgados">{solicitud.dias_regalo_otorgados}</Dato>}
    </dl>
  );

  return (
    <dialog ref={dialog} onCancel={(event) => { event.preventDefault(); if (!pending) onClose(); }}
      aria-labelledby="solicitud-pago-title"
      className="fixed inset-x-0 top-auto bottom-0 m-0 max-h-[92dvh] w-full max-w-none flex-col overflow-hidden rounded-t-2xl bg-white text-[#0B2239] shadow-2xl backdrop:bg-[#0B2239]/55 open:flex sm:inset-y-0 sm:left-auto sm:right-0 sm:max-h-dvh sm:h-dvh sm:max-w-xl sm:rounded-none">
      <header className="shrink-0 border-b border-slate-200 px-4 py-3 sm:px-6">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 id="solicitud-pago-title" className="text-lg font-bold">Detalle de solicitud</h2>
            <p className="truncate text-sm text-slate-600">{solicitud.complejo.nombre} · {solicitud.dueno.nombre_completo}</p>
          </div>
          <button type="button" className={secondary + " w-11 shrink-0"} disabled={Boolean(pending)} onClick={onClose} aria-label="Cerrar detalle">
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>
        <ol aria-label="Progreso del comprobante SUNAT" className="mt-3 grid grid-cols-3 gap-1.5 sm:gap-2">
          {pasos.map((label, index) => {
            const completado = aprobada && (index === 0 || completo || (index === 1 && pasoActual === 2));
            const actual = index === pasoActual;
            return (
              <li key={label} aria-current={actual ? "step" : undefined}
                className={`flex min-w-0 flex-col items-start gap-1 rounded-lg border px-2 py-2 text-xs font-semibold sm:flex-row sm:items-center sm:gap-2 ${actual ? "border-[#124696] bg-[#0B2239] text-white" : completado ? "border-[#16A34A] text-[#0B2239]" : "border-slate-200 text-slate-600"}`}>
                <span aria-hidden="true" className={`grid size-5 shrink-0 place-items-center rounded-full ${completado ? "bg-[#16A34A] text-[#0B2239]" : actual ? "bg-white text-[#0B2239]" : "bg-slate-100"}`}>
                  {completado ? <Check className="size-3.5" /> : index + 1}
                </span>
                <span>{label}{completado && <span className="sr-only"> (completado)</span>}</span>
              </li>
            );
          })}
        </ol>
      </header>
      <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
        {notice && <p role="status" className="sr-only">{notice}</p>}
        {aprobada ? (
          <details className="group rounded-xl border border-slate-200 bg-white p-3" onToggle={(event) => setShowEvidence(event.currentTarget.open)}>
            <summary className="flex min-h-8 cursor-pointer list-none items-center gap-2 rounded-md text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[#124696]">
              <Check aria-hidden="true" className="size-5 shrink-0 text-[#16A34A]" /> Pago validado y plan activado
              <ChevronDown aria-hidden="true" className="ml-auto size-4 shrink-0 group-open:rotate-180" />
            </summary>
            <div className="mt-3 space-y-3">
              {pago}
              {showEvidence && <ArchivoPrivado id={solicitud.id} tipo="evidencia" />}
            </div>
          </details>
        ) : (
          <section className="space-y-3" aria-labelledby="solicitud-validacion">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id="solicitud-validacion" className="font-bold">1. Verificar pago y activar plan</h3>
              <EstadoBadge estado={solicitud.estado} />
            </div>
            {pago}
            <h4 className="text-sm font-semibold">Evidencia privada del pago</h4>
            <ArchivoPrivado id={solicitud.id} tipo="evidencia" />
            {solicitud.alerta_operacion_duplicada && !rechazada && (
              <p className="rounded-lg border border-[#F59E0B] p-3 text-sm">
                <strong>Operación repetida.</strong> Confirma el abono real en Yape, Plin o el banco antes de aprobar.
              </p>
            )}
            {!rechazada && (
              !rejecting ? (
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
                )
            )}
            {rechazada && <dl><Dato label="Motivo de rechazo">{solicitud.motivo_rechazo ?? "—"}</Dato></dl>}
          </section>
        )}

        {aprobada && (
          <>
            <section className="space-y-3 rounded-xl border border-slate-200 p-3 sm:p-4" aria-labelledby="solicitud-emision">
              <div>
                <h3 id="solicitud-emision" className="text-sm font-semibold text-slate-600">2. Emitir comprobante en SUNAT</h3>
                <p className="mt-1 text-lg font-bold text-[#0B2239]">{factura ? "FACTURA ELECTRÓNICA" : "BOLETA DE VENTA"}</p>
              </div>
              <dl className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-3 tabular-nums">
                <Dato label="Base imponible">{formatSoles(solicitud.subtotal_gravado)}</Dato>
                <Dato label={`IGV (${solicitud.igv_tasa}%)`}>{formatSoles(solicitud.igv_monto)}</Dato>
                <Dato label="Total">{formatSoles(solicitud.monto_total)}</Dato>
              </dl>
              <dl className="grid grid-cols-2 gap-3">
                <CopiarDato label={solicitud.cliente_tipo_doc} value={solicitud.cliente_num_doc} action={`Copiar ${documento}`} />
                <CopiarDato label={nombre} value={solicitud.cliente_razon_social} action={`Copiar ${nombre}`} />
                <CopiarDato label="Monto total" value={solicitud.monto_total.toFixed(2)} action="Copiar monto total" />
                <CopiarDato label="Concepto sugerido" value={`Suscripción ${solicitud.plan_nombre} - ${SITE_CONFIG.name}`} action="Copiar concepto sugerido" />
                {solicitud.cliente_direccion_fiscal && (
                  <div className="col-span-2"><Dato label="Dirección fiscal">{solicitud.cliente_direccion_fiscal}</Dato></div>
                )}
              </dl>
              <p className="text-sm text-slate-600">En SUNAT SOL o la app Emprender SUNAT, pega estos datos, emite el comprobante y descarga el PDF para subirlo en el Paso 3.</p>
              <div className="flex flex-wrap gap-2">
                <a className={primary} href="https://e-menu.sunat.gob.pe/cl-ti-itmenu/MenuInternet.htm" target="_blank" rel="noopener noreferrer">
                  Abrir Portal SOL SUNAT <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
                </a>
                {pasoActual === 1 && (
                  <button type="button" className={secondary} onClick={irAlPdf}>
                    Ya emití el comprobante <ArrowDown aria-hidden="true" className="size-4 shrink-0" />
                  </button>
                )}
              </div>
            </section>

            <section className="space-y-3 rounded-xl border border-slate-200 p-3 sm:p-4" aria-labelledby="solicitud-pdf">
              <h3 id="solicitud-pdf" className="font-bold">3. Registrar serie y subir PDF oficial</h3>
              {completo && (
                <div className="space-y-3">
                  <p role="status" className="flex items-center gap-2 rounded-lg border border-[#16A34A] p-3 text-sm font-semibold">
                    <Check aria-hidden="true" className="size-5 shrink-0 text-[#16A34A]" /> Comprobante emitido y disponible para el dueño
                  </p>
                  <dl><Dato label="Serie y correlativo">{solicitud.comprobante_sunat_numero}</Dato></dl>
                  {showPdf && <ArchivoPrivado id={solicitud.id} tipo="comprobante-sunat" onHide={() => setShowPdf(false)} />}
                  <div className="flex flex-wrap gap-2">
                    {!showPdf && <button className={secondary} type="button" onClick={() => setShowPdf(true)}>Ver / descargar PDF SUNAT</button>}
                    {!editingSunat && <button className={secondary} type="button" onClick={() => setEditingSunat(true)}>Reemplazar comprobante</button>}
                  </div>
                </div>
              )}
              {(!completo || editingSunat) && (
                <form onSubmit={(event) => void submit(event, "sunat")}>
                  <fieldset disabled={Boolean(pending) || processed} className="min-w-0 space-y-3">
                    <label className="grid gap-1.5 text-sm font-medium text-slate-700">
                      Serie y correlativo
                      <input ref={numeroInput} className={field} value={numero} required maxLength={13} placeholder={formato}
                        autoCapitalize="characters" spellCheck={false}
                        onChange={(event) => {
                          setEditingSunat(true);
                          setNumero(event.target.value.toUpperCase());
                        }} />
                    </label>
                    <label className="grid min-w-0 gap-1.5 rounded-lg border border-dashed border-slate-400 p-3 text-sm font-medium text-slate-700">
                      PDF oficial descargado de SUNAT (hasta 5 MiB)
                      <input type="file" accept="application/pdf" required className={field + " file:mr-2 file:border-0 file:bg-white file:font-semibold"}
                        onChange={(event) => {
                          const file = event.target.files?.[0] ?? null;
                          const problem = file ? archivoError(file, pdfTypes) : "";
                          setEditingSunat(true);
                          setPdfError(problem);
                          setPdf(problem ? null : file);
                          if (problem) event.target.value = "";
                        }} />
                    </label>
                    {pdfError && <ErrorSaas error={pdfError} />}
                    {error != null && <ErrorSaas error={error} />}
                    <div className="flex flex-wrap gap-2">
                      <button className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-[#0B2239] px-3 py-2 text-sm font-semibold text-white hover:bg-[#124696] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696] disabled:opacity-50"
                        type="submit" disabled={Boolean(pdfError)}>
                        {pending ? "Guardando…" : "Guardar comprobante y habilitar descarga al dueño"}
                      </button>
                      {completo && <button className={secondary} type="button" onClick={cerrarEdicion}>Cancelar reemplazo</button>}
                    </div>
                  </fieldset>
                </form>
              )}
            </section>
          </>
        )}
      </div>
    </dialog>
  );
}
