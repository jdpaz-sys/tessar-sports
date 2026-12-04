"use client";

import { Copy, Upload } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { createDuenoSolicitudSaas } from "@/webapp/api/dueno";
import { resolvePublicMediaUrl } from "@/webapp/api/duenoConfig";
import { isAbortError } from "@/webapp/types/api";
import type { PlanComercial } from "@/webapp/types/duenoPlan";
import type { MetodoPagoSaas, PagoSaasPublico, SolicitudPagoSaas, TipoComprobanteSunat } from "@/webapp/types/pagosSaas";
import { describeError, DuenoDialog, Field, inputClass, IssueMessage, primaryButton, secondaryButton, type FormIssue } from "../components/DuenoForms";
import { metodoLabels, soles } from "./format";

const acceptedImages = ["image/jpeg", "image/png", "image/webp"];
const inputFields = [
  "metodo_pago_saas", "codigo_operacion", "tipo_comprobante_solicitado",
  "cliente_num_doc", "cliente_razon_social", "cliente_direccion_fiscal", "comprobante",
];

function documentoValido(doc: string, tipo: TipoComprobanteSunat): boolean {
  if (tipo === "BOLETA") return /^[0-9]{8}$/.test(doc);
  if (!/^(10|15|16|17|20)[0-9]{9}$/.test(doc)) return false;
  const sum = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2].reduce((total, weight, idx) => total + Number(doc[idx]) * weight, 0);
  return Number(doc[10]) === (11 - sum % 11) % 10;
}

function canalesDisponibles(pago: PagoSaasPublico): MetodoPagoSaas[] {
  const configured: MetodoPagoSaas[] = [];
  if (pago.yape_numero || pago.qr_url) configured.push("YAPE");
  if (pago.plin_numero || pago.qr_url) configured.push("PLIN");
  if (pago.banco_nombre && (pago.cuenta_numero || pago.cci)) configured.push("TRANSFERENCIA");
  return configured;
}

function DatosCobro({ pago, precio }: { pago: PagoSaasPublico; precio: number }) {
  const [copyStatus, setCopyStatus] = useState("");
  const total = Math.round(precio * 100);
  const subtotal = pago.aplica_igv ? Math.floor((total * 100 + 59) / 118) : total;
  const qr = resolvePublicMediaUrl(pago.qr_url);
  const cuentas = [
    { label: "Yape", value: pago.yape_numero },
    { label: "Plin", value: pago.plin_numero },
    { label: "Cuenta bancaria", value: pago.cuenta_numero },
    { label: "CCI", value: pago.cci },
  ];

  async function copiar(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopyStatus(`${label} copiado.`);
    } catch {
      setCopyStatus("Selecciona y copia el número desde la pantalla.");
    }
  }

  return (
    <section aria-labelledby="realiza-pago" className="space-y-4">
      <div>
        <h3 id="realiza-pago" className="text-lg font-bold">1. Realiza el pago</h3>
        <p className="text-sm text-slate-600">Envía el importe al titular indicado y guarda la captura de la operación.</p>
      </div>
      <dl className="grid grid-cols-3 gap-2 rounded-xl bg-slate-100 p-3 text-sm tabular-nums sm:px-4">
        <div><dt className="text-xs text-slate-700">Subtotal</dt><dd className="font-semibold">{soles(subtotal / 100)}</dd></div>
        <div><dt className="text-xs text-slate-700">{pago.aplica_igv ? "IGV 18%" : "IGV"}</dt><dd className="font-semibold">{soles((total - subtotal) / 100)}</dd></div>
        <div><dt className="text-xs text-slate-700">Total a pagar</dt><dd className="font-bold text-[#124696]">{soles(total / 100)}</dd></div>
      </dl>
      <div className="grid gap-4 rounded-2xl border border-slate-200 p-4 sm:grid-cols-[auto_1fr]">
        {qr && (
          // eslint-disable-next-line @next/next/no-img-element -- QR administrado en el origen público de la API.
          <img src={qr} alt="QR de cobro del administrador" width={176} height={176} className="mx-auto h-44 w-44 rounded-lg bg-white object-contain" />
        )}
        <div className="min-w-0 space-y-2 break-words">
          <p className="text-sm"><span className="text-slate-600">Titular</span> <strong>{pago.titular}</strong></p>
          {pago.emisor_razon_social && <p className="text-sm">{pago.emisor_razon_social}</p>}
          {pago.emisor_ruc && <p className="text-sm text-slate-700">RUC {pago.emisor_ruc}</p>}
          {pago.banco_nombre && <p className="text-sm font-semibold">{pago.banco_nombre}</p>}
          {cuentas.map(({ label, value }) => value && (
            <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2" key={label}>
              <span className="min-w-0 text-sm"><span className="block text-xs text-slate-600">{label}</span><strong className="break-all tabular-nums">{value}</strong></span>
              <button aria-label={`Copiar ${label}`} className={`${secondaryButton} shrink-0`} type="button" onClick={() => void copiar(label, value)}>
                <Copy size={15} aria-hidden="true" /> Copiar
              </button>
            </div>
          ))}
          <p role="status" className="text-xs text-slate-700">{copyStatus}</p>
        </div>
      </div>
      {pago.instrucciones && <p className="whitespace-pre-wrap break-words text-sm text-slate-700">{pago.instrucciones}</p>}
    </section>
  );
}

export function PagoPlanDialog({ plan, pago, onClose, onCreated, onConflict }: {
  plan: PlanComercial;
  pago: PagoSaasPublico;
  onClose: () => void;
  onCreated: (created: SolicitudPagoSaas) => void;
  onConflict: () => void;
}) {
  const [tipo, setTipo] = useState<TipoComprobanteSunat>("BOLETA");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState<FormIssue | null>(null);
  const [fileError, setFileError] = useState<string>();
  const request = useRef<AbortController | null>(null);
  const previewUrl = useRef<string | undefined>(undefined);
  const nrus = pago.regimen_tributario === "NRUS";
  const tipoEfectivo = nrus ? "BOLETA" : tipo;
  const channels = canalesDisponibles(pago);

  useEffect(() => () => {
    request.current?.abort();
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
  }, []);

  function selectFile(candidate: File | undefined) {
    if (!candidate || request.current) return;
    if (candidate.size > 5 * 1024 * 1024) {
      setFileError("La imagen debe pesar como máximo 5 MiB.");
      return;
    }
    if (!candidate.size || !acceptedImages.includes(candidate.type)) {
      setFileError("Selecciona una imagen JPG, PNG o WebP.");
      return;
    }
    setFileError(undefined);
    setIssue((current) => current && { ...current, details: { ...current.details, comprobante: "" } });
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    const url = URL.createObjectURL(candidate);
    previewUrl.current = url;
    setPreview(url);
    setFile(candidate);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current || !pago.configurado) return;
    const form = new FormData(event.currentTarget);
    const details: Record<string, string> = {};
    const read = (key: string) => String(form.get(key) ?? "").trim();
    const doc = read("cliente_num_doc");
    const code = read("codigo_operacion");
    const customer = read("cliente_razon_social");
    const address = read("cliente_direccion_fiscal");
    if (!documentoValido(doc, tipoEfectivo)) {
      details.cliente_num_doc = tipoEfectivo === "FACTURA"
        ? "Ingresa un RUC válido de 11 dígitos." : "Ingresa un DNI de ocho dígitos.";
    }
    if (!code || [...code].length > 80 || /\p{Cc}/u.test(code)) details.codigo_operacion = "Ingresa de 1 a 80 caracteres válidos.";
    if (!customer || [...customer].length > 200 || customer.includes("\0")) details.cliente_razon_social = "Ingresa de 1 a 200 caracteres válidos.";
    if ([...address].length > 300 || address.includes("\0")) details.cliente_direccion_fiscal = "Ingresa hasta 300 caracteres válidos.";
    if (!file) details.comprobante = "Adjunta la captura del pago.";
    if (Object.keys(details).length || !file) {
      setIssue({ message: "Revisa los campos indicados.", details });
      return;
    }
    form.set("plan_id", plan.id);
    form.set("codigo_operacion", code);
    form.set("tipo_comprobante_solicitado", tipoEfectivo);
    form.set("cliente_num_doc", doc);
    form.set("cliente_razon_social", customer);
    form.set("cliente_direccion_fiscal", address);
    form.set("comprobante", file, file.name);
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setIssue(null);
    try {
      onCreated(await createDuenoSolicitudSaas(form, controller.signal));
    } catch (error) {
      if (!isAbortError(error)) {
        const next = describeError(error, "No se pudo enviar el pago. Vuelve a intentarlo.");
        setIssue(next);
        if (next.code && ["SOLICITUD_PENDIENTE_EXISTE", "EMISOR_SOLO_BOLETA", "PAGO_SAAS_NO_CONFIGURADO"].includes(next.code)) onConflict();
      }
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <DuenoDialog title={`Pago · ${plan.nombre}`} onClose={onClose} busy={busy}>
      {!pago.configurado ? <p className="rounded-xl bg-slate-100 p-4 text-sm">
        El administrador todavía no ha habilitado los canales de pago.
      </p> : <div className="space-y-6">
        <DatosCobro pago={pago} precio={plan.precio} />
        <form onSubmit={submit} aria-labelledby="registra-pago" className="space-y-4 border-t border-slate-200 pt-5">
          <h3 id="registra-pago" className="text-lg font-bold">2. Registra tu pago</h3>
          {issue && <IssueMessage issue={issue} fields={inputFields} />}
          <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
            <Field name="metodo_pago_saas" label="Medio de pago" issue={issue}>
              <select key={channels.join("-")} name="metodo_pago_saas" className={inputClass} defaultValue={channels[0]}>
                {channels.map((method) => <option key={method} value={method}>{metodoLabels[method]}</option>)}
              </select>
            </Field>
            <Field name="codigo_operacion" label="Código de operación" hint="Busca el número de operación en el detalle de Yape, Plin o tu banco." issue={issue}>
              <input name="codigo_operacion" required maxLength={80} aria-invalid={Boolean(issue?.details.codigo_operacion)} className={inputClass} />
            </Field>
            <Field name="tipo_comprobante_solicitado" label="Comprobante SUNAT" issue={issue}>
              <select name="tipo_comprobante_solicitado" className={inputClass} value={tipoEfectivo} onChange={(e) => setTipo(e.target.value === "FACTURA" ? "FACTURA" : "BOLETA")}>
                <option value="BOLETA">Boleta (DNI)</option>
                <option value="FACTURA" disabled={nrus}>Factura (RUC)</option>
              </select>
            </Field>
            <Field name="cliente_num_doc" label={tipoEfectivo === "FACTURA" ? "RUC" : "DNI"} issue={issue}>
              <input name="cliente_num_doc" required inputMode="numeric" maxLength={tipoEfectivo === "FACTURA" ? 11 : 8}
                aria-invalid={Boolean(issue?.details.cliente_num_doc)} className={inputClass} />
            </Field>
            {nrus && <p className="rounded-lg bg-slate-100 p-3 text-xs text-slate-700 sm:col-span-2">
              El emisor opera en Nuevo RUS. Se emitirá una boleta de venta con DNI.
            </p>}
            <Field name="cliente_razon_social" label={tipoEfectivo === "FACTURA" ? "Razón social" : "Nombres completos"} issue={issue}>
              <input name="cliente_razon_social" required maxLength={200} aria-invalid={Boolean(issue?.details.cliente_razon_social)} className={inputClass} />
            </Field>
            <Field name="cliente_direccion_fiscal" label="Dirección fiscal (opcional)" issue={issue}>
              <input name="cliente_direccion_fiscal" maxLength={300} aria-invalid={Boolean(issue?.details.cliente_direccion_fiscal)} className={inputClass} />
            </Field>
            <div className="space-y-3 rounded-xl border border-dashed border-slate-400 p-3 sm:col-span-2"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); selectFile(e.dataTransfer.files[0]); }}>
              <Field name="comprobante" label="Captura del pago" hint="Puedes arrastrar una imagen JPG, PNG o WebP de hasta 5 MiB." issue={issue}>
                <span className={`${secondaryButton} w-fit cursor-pointer focus-within:outline-2 focus-within:outline-offset-2`}>
                  <Upload size={16} aria-hidden="true" /> {file ? "Cambiar imagen" : "Elegir imagen"}
                  <input type="file" className="sr-only" accept={acceptedImages.join(",")} onChange={(e) => {
                    selectFile(e.currentTarget.files?.[0]);
                    e.currentTarget.value = "";
                  }} />
                </span>
              </Field>
              {fileError && <p role="alert" className="text-sm text-red-800">{fileError}</p>}
              {file && <p className="break-all text-xs text-slate-600">{file.name}</p>}
              {preview && (
                // eslint-disable-next-line @next/next/no-img-element -- vista previa local de la captura seleccionada.
                <img src={preview} alt="Vista previa de la captura del pago" className="max-h-56 max-w-full rounded-lg object-contain" />
              )}
            </div>
          </fieldset>
          <button type="submit" className={primaryButton} disabled={busy}>{busy ? "Enviando solicitud…" : "Enviar pago para validar"}</button>
        </form>
      </div>}
    </DuenoDialog>
  );
}
