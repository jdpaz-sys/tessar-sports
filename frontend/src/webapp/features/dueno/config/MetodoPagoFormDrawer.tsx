"use client";

import { AlertCircle, CheckCircle2, Loader2, QrCode, Trash2, X } from "lucide-react";
import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from "react";
import { resolvePublicMediaUrl } from "@/webapp/api/duenoConfig";
import {
  createDuenoMetodoPago,
  deleteDuenoMetodoPagoQR,
  updateDuenoMetodoPago,
  uploadDuenoMetodoPagoQR,
} from "@/webapp/api/duenoOperacionConfig";
import { compressImageForUpload } from "@/webapp/features/dueno/config/imageCompression";
import { PeruPhoneInput } from "@/webapp/components/PeruPhoneInput";
import {
  ENTIDADES_BANCARIAS_PRESET,
  type EntidadBancariaPreset,
  getMetodoPagoBrandBadge,
  getMetodoPagoTipoTitle,
  resolveBankPresetSelection,
} from "@/webapp/features/dueno/config/operacionConfigHelpers";
import { useSubmitLock } from "@/webapp/hooks/useSubmitLock";
import {
  normalizePeruPhone,
  resolvePhoneForPayload,
  validatePeruPhoneField,
} from "@/webapp/lib/peruPhone";
import { ApiClientError, isAbortError } from "@/webapp/types/api";
import type { DuenoMetodoPagoItem, TipoMetodoPagoDueno } from "@/webapp/types/dueno";

interface MetodoPagoFormDrawerProps {
  open: boolean;
  metodo: DuenoMetodoPagoItem | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}

const TIPOS_METODO: readonly TipoMetodoPagoDueno[] = ["YAPE", "PLIN", "TRANSFERENCIA"];

export function MetodoPagoFormDrawer({ open, metodo, onClose, onSaved }: MetodoPagoFormDrawerProps) {
  const isEditing = metodo !== null;
  const initialBank = resolveBankPresetSelection(metodo?.entidad_financiera);

  const [tipo, setTipo] = useState<TipoMetodoPagoDueno>(metodo?.tipo ?? "YAPE");
  const [bankPreset, setBankPreset] = useState<EntidadBancariaPreset>(initialBank.preset);
  const [customBank, setCustomBank] = useState<string>(initialBank.customName);
  const [titular, setTitular] = useState<string>(metodo?.titular ?? "");
  const [numeroDestino, setNumeroDestino] = useState<string>(metodo?.numero_destino ?? "");
  const [cci, setCci] = useState<string>(metodo?.cci ?? "");
  const [etiqueta, setEtiqueta] = useState<string>(metodo?.etiqueta ?? "");
  const [instrucciones, setInstrucciones] = useState<string>(metodo?.instrucciones ?? "");
  const [activo, setActivo] = useState<boolean>(metodo?.activo ?? true);

  const [createdMetodo, setCreatedMetodo] = useState<DuenoMetodoPagoItem | null>(null);
  const savedMetodo = metodo ?? createdMetodo;

  const [pendingQrFile, setPendingQrFile] = useState<File | null>(null);
  const [localQrPreview, setLocalQrPreview] = useState<string | null>(null);
  const [removeExistingQr, setRemoveExistingQr] = useState(false);

  const [optimizingQr, setOptimizingQr] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [partialOkMsg, setPartialOkMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const acquireSubmit = useSubmitLock();
  const abortRef = useRef<AbortController | null>(null);
  const qrJobRef = useRef<AbortController | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const qrInputRef = useRef<HTMLInputElement | null>(null);

  const revokePreview = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  };

  useEffect(() => () => {
    abortRef.current?.abort();
    qrJobRef.current?.abort();
    revokePreview();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting && !optimizingQr) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose, submitting, optimizingQr]);

  if (!open) return null;

  const isWallet = tipo === "YAPE" || tipo === "PLIN";
  const currentQrSrc = localQrPreview ?? (!removeExistingQr ? resolvePublicMediaUrl(savedMetodo?.qr_url) : null);

  const handleSelectQr = async (event: ChangeEvent<HTMLInputElement>) => {
    const raw = event.target.files?.[0];
    if (!raw || qrJobRef.current || submitting) return;
    const job = new AbortController();
    qrJobRef.current = job;
    setErrorMsg(null);
    setOptimizingQr(true);
    try {
      const compressed = await compressImageForUpload(raw);
      if (job.signal.aborted) return;
      revokePreview();
      const nextUrl = URL.createObjectURL(compressed.file);
      previewUrlRef.current = nextUrl;
      setLocalQrPreview(nextUrl);
      setPendingQrFile(compressed.file);
      setRemoveExistingQr(false);
    } catch (err: unknown) {
      if (!job.signal.aborted) setErrorMsg(err instanceof Error ? err.message : "No se pudo procesar el código QR.");
    } finally {
      qrJobRef.current = null;
      if (!job.signal.aborted) setOptimizingQr(false);
      if (qrInputRef.current) qrInputRef.current.value = "";
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (qrJobRef.current) return;
    setErrorMsg(null);
    setPartialOkMsg(null);
    setFieldErrors({});

    const cleanTitular = titular.trim();
    const cleanDestino = isWallet
      ? resolvePhoneForPayload(numeroDestino, metodo?.numero_destino)
      : numeroDestino.trim();
    const cleanCci = cci.trim();
    const cleanEtiqueta = etiqueta.trim();
    const cleanInstr = instrucciones.trim();
    const resolvedBank = tipo === "TRANSFERENCIA" ? (bankPreset === "OTRO" ? customBank.trim() : bankPreset) : "";

    const nextErrors: Record<string, string> = {};
    if (!cleanTitular || cleanTitular.length > 150) nextErrors.titular = "Ingresa el nombre del titular (máx. 150 caracteres).";
    const hasPersistedQr = Boolean(savedMetodo?.qr_url && !removeExistingQr);
    if (isWallet) {
      const walletPhoneErr = validatePeruPhoneField(numeroDestino, {
        required: !hasPersistedQr,
        legacyOriginal: metodo?.numero_destino,
      });
      if (walletPhoneErr) {
        nextErrors.numero_destino = walletPhoneErr;
      }
    } else if (!cleanDestino && !hasPersistedQr) {
      nextErrors.numero_destino = "Ingresa el número de cuenta bancaria.";
    } else if (cleanDestino.length > 50) {
      nextErrors.numero_destino = "El número no puede exceder los 50 caracteres.";
    }
    if (tipo === "TRANSFERENCIA") {
      if (!resolvedBank) nextErrors.entidad_financiera = "Indica la entidad financiera.";
      else if (resolvedBank.length > 60) nextErrors.entidad_financiera = "Máximo 60 caracteres.";
      if (cleanCci.length > 25) nextErrors.cci = "El CCI no puede exceder los 25 caracteres.";
    }
    if (cleanEtiqueta.length > 80) nextErrors.etiqueta = "Máximo 80 caracteres.";
    if (cleanInstr.length > 255) nextErrors.instrucciones = "Máximo 255 caracteres.";
    if (Object.keys(nextErrors).length > 0) return setFieldErrors(nextErrors);

    const release = acquireSubmit();
    if (!release) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setSubmitting(true);

    let persistedRecord: DuenoMetodoPagoItem | null = savedMetodo;
    try {
      const commonFields = {
        titular: cleanTitular,
        numero_destino: cleanDestino || null,
        etiqueta: cleanEtiqueta || null,
        instrucciones: cleanInstr || null,
        entidad_financiera: tipo === "TRANSFERENCIA" ? resolvedBank : null,
        cci: tipo === "TRANSFERENCIA" ? cleanCci || null : null,
        activo,
      };
      const saved = savedMetodo
        ? await updateDuenoMetodoPago(savedMetodo.id, commonFields, controller.signal)
        : await createDuenoMetodoPago({ tipo, ...commonFields }, controller.signal);

      persistedRecord = saved;
      if (!savedMetodo && !controller.signal.aborted) setCreatedMetodo(saved);
      if (controller.signal.aborted) return;

      if (isWallet && pendingQrFile) {
        await uploadDuenoMetodoPagoQR(saved.id, pendingQrFile, controller.signal);
        setPendingQrFile(null);
      } else if (isWallet && removeExistingQr && saved.qr_url) {
        await deleteDuenoMetodoPagoQR(saved.id, controller.signal);
        setRemoveExistingQr(false);
      }
      if (controller.signal.aborted) return;

      const label = getMetodoPagoTipoTitle(saved.tipo);
      onSaved(isEditing ? `Método ${label} actualizado correctamente.` : `Método ${label} registrado correctamente.`);
      onClose();
    } catch (err: unknown) {
      if (controller.signal.aborted || isAbortError(err)) return;
      if (!isEditing && persistedRecord && (pendingQrFile || removeExistingQr)) {
        const msg = "Se creó el método de cobro, pero no se pudo procesar el código QR.";
        setPartialOkMsg(msg);
        onSaved(msg);
      }
      if (err instanceof ApiClientError) {
        setFieldErrors(err.details);
        const missing = err.requisitosFaltantes[0]?.mensaje;
        setErrorMsg(missing ? `${err.message}: ${missing}` : err.message);
      } else {
        setErrorMsg("No se pudo guardar el método de cobro. Verifica tu conexión.");
      }
    } finally {
      release();
      if (!controller.signal.aborted) setSubmitting(false);
    }
  };

  const lockedBadge = savedMetodo ? getMetodoPagoBrandBadge(savedMetodo) : null;
  const inputCls = "min-h-11 w-full min-w-0 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 text-base md:text-sm text-[#111827] placeholder:text-[#6B7280] focus:border-[#124696] focus:bg-white focus:outline-none";

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="metodo-drawer-title" className="fixed inset-0 z-50 flex items-end justify-center lg:items-stretch lg:justify-end">
      <div aria-hidden="true" onClick={() => !submitting && !optimizingQr && onClose()} className="fixed inset-0 bg-[#0B2239]/55 backdrop-blur-[2px]" />
      <div className="relative z-10 flex max-h-[90dvh] w-full flex-col overflow-y-auto rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:p-6 lg:h-full lg:max-h-none lg:max-w-lg lg:rounded-none lg:rounded-l-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-[#E5E7EB] pb-4">
          <h2 id="metodo-drawer-title" className="text-lg font-bold text-[#111827]">{isEditing ? "Editar método de cobro" : "Agregar método de cobro"}</h2>
          <button type="button" onClick={onClose} disabled={submitting || optimizingQr} aria-label="Cerrar panel" className="flex min-h-11 min-w-11 items-center justify-center rounded-xl text-[#6B7280] hover:bg-[#F8FAFC] hover:text-[#111827] disabled:opacity-50"><X className="h-5 w-5" /></button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
          {partialOkMsg && <output className="flex items-start gap-2 rounded-xl border border-[#16A34A]/30 bg-[#DCFCE7] p-3 text-xs font-semibold text-[#16A34A]"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /><span>{partialOkMsg}</span></output>}
          {errorMsg && <div role="alert" className="flex items-start gap-2 rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] p-3 text-xs font-medium text-[#DC2626]"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><span>{errorMsg}</span></div>}

          <div>
            <span className="mb-1.5 block text-xs font-semibold text-[#111827]">Tipo de medio de cobro</span>
            {savedMetodo && lockedBadge ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 py-2.5">
                <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${lockedBadge.badgeClassName}`}>
                  {lockedBadge.dotClassName && <span aria-hidden="true" className={`h-2 w-2 rounded-full ${lockedBadge.dotClassName}`} />}
                  <span>{lockedBadge.label}</span>
                </span>
                <span className="text-xs text-[#6B7280]">Tipo fijo tras el registro</span>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {TIPOS_METODO.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    disabled={submitting}
                    aria-pressed={tipo === opt}
                    onClick={() => {
                      setTipo(opt);
                      if (opt === "YAPE" || opt === "PLIN") {
                        setNumeroDestino((prev) => normalizePeruPhone(prev));
                      }
                      setFieldErrors({});
                      setErrorMsg(null);
                    }}
                    className={`min-h-11 rounded-xl border px-2.5 py-2 text-xs font-bold transition-colors ${tipo === opt ? "border-[#124696] bg-[#124696] text-white shadow-2xs" : "border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#F8FAFC]"}`}
                  >
                    {opt === "TRANSFERENCIA" ? "Transferencia" : getMetodoPagoTipoTitle(opt)}
                  </button>
                ))}
              </div>
            )}
          </div>

          {tipo === "TRANSFERENCIA" && (
            <div>
              <span className="mb-1.5 block text-xs font-semibold text-[#111827]">Entidad financiera</span>
              <div className="flex flex-wrap gap-2">
                {[...ENTIDADES_BANCARIAS_PRESET, "OTRO" as const].map((item) => (
                  <button key={item} type="button" disabled={submitting} aria-pressed={bankPreset === item} onClick={() => setBankPreset(item)} className={`min-h-11 rounded-xl border px-3.5 text-xs font-bold transition-colors ${bankPreset === item ? "border-[#16A34A] bg-[#DCFCE7] text-[#16A34A]" : "border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#F8FAFC]"}`}>
                    {item === "OTRO" ? "Otro banco" : item}
                  </button>
                ))}
              </div>
              {bankPreset === "OTRO" && <input type="text" maxLength={60} disabled={submitting} value={customBank} onChange={(e) => setCustomBank(e.target.value)} placeholder="Ej. Banco de la Nación, Caja Huacho" className={`mt-2 ${inputCls}`} />}
              {fieldErrors.entidad_financiera && <p className="mt-1 text-xs font-medium text-[#DC2626]">{fieldErrors.entidad_financiera}</p>}
            </div>
          )}

          <div>
            <label htmlFor="mp-titular" className="mb-1.5 block text-xs font-semibold text-[#111827]">Nombre del titular</label>
            <input id="mp-titular" type="text" maxLength={150} required disabled={submitting} value={titular} onChange={(e) => setTitular(e.target.value)} placeholder="Ej. Carlos Mendoza" className={inputCls} />
            {fieldErrors.titular && <p className="mt-1 text-xs font-medium text-[#DC2626]">{fieldErrors.titular}</p>}
          </div>

          <div className={tipo === "TRANSFERENCIA" ? "grid grid-cols-1 gap-3 sm:grid-cols-2" : ""}>
            <div>
              <label htmlFor="mp-destino" className="mb-1.5 block text-xs font-semibold text-[#111827]">{isWallet ? "Número celular afiliado" : "Número de cuenta"}</label>
              {isWallet ? (
                <PeruPhoneInput
                  id="mp-destino"
                  disabled={submitting}
                  value={numeroDestino}
                  legacyOriginal={metodo?.numero_destino}
                  onChange={(cleanDigits) => {
                    setNumeroDestino(cleanDigits);
                    if (fieldErrors.numero_destino) {
                      setFieldErrors((prev) => {
                        const next = { ...prev };
                        delete next.numero_destino;
                        return next;
                      });
                    }
                  }}
                  error={fieldErrors.numero_destino}
                />
              ) : (
                <>
                  <input id="mp-destino" type="text" inputMode="numeric" maxLength={50} disabled={submitting} value={numeroDestino} onChange={(e) => setNumeroDestino(e.target.value)} placeholder="191-00000000-0-12" className={`tabular-nums font-semibold placeholder:font-normal ${inputCls}`} />
                  {fieldErrors.numero_destino && <p className="mt-1 text-xs font-medium text-[#DC2626]">{fieldErrors.numero_destino}</p>}
                </>
              )}
            </div>
            {tipo === "TRANSFERENCIA" && (
              <div>
                <label htmlFor="mp-cci" className="mb-1.5 block text-xs font-semibold text-[#111827]">CCI (opcional)</label>
                <input id="mp-cci" type="text" inputMode="numeric" maxLength={25} disabled={submitting} value={cci} onChange={(e) => setCci(e.target.value)} placeholder="00219100000000000012" className={`tabular-nums font-semibold placeholder:font-normal ${inputCls}`} />
                {fieldErrors.cci && <p className="mt-1 text-xs font-medium text-[#DC2626]">{fieldErrors.cci}</p>}
              </div>
            )}
          </div>

          {isWallet && (
            <div>
              <span className="mb-1.5 block text-xs font-semibold text-[#111827]">Imagen de código QR (opcional)</span>
              <input ref={qrInputRef} type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" onChange={handleSelectQr} disabled={submitting || optimizingQr} className="sr-only" />
              {currentQrSrc ? (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={currentQrSrc} alt="Código QR de cobro" className="h-20 w-20 rounded-lg border border-[#E5E7EB] bg-white p-1 object-contain" />
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => qrInputRef.current?.click()} disabled={submitting || optimizingQr} className="min-h-11 rounded-xl border border-[#E5E7EB] bg-white px-3.5 text-xs font-bold text-[#111827] hover:bg-[#F8FAFC]">Cambiar QR</button>
                    <button type="button" onClick={() => { revokePreview(); setLocalQrPreview(null); setPendingQrFile(null); setRemoveExistingQr(true); }} disabled={submitting || optimizingQr} aria-label="Eliminar código QR" className="flex min-h-11 min-w-11 items-center justify-center rounded-xl bg-[#DC2626] text-white"><Trash2 className="h-4 w-4" /></button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => qrInputRef.current?.click()} disabled={submitting || optimizingQr} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-3 text-xs font-semibold text-[#6B7280] hover:border-[#124696] hover:text-[#124696]">
                  {optimizingQr ? <Loader2 className="h-4 w-4 animate-spin text-[#124696]" /> : <QrCode className="h-4 w-4" />}
                  <span>{optimizingQr ? "Optimizando QR..." : "Subir imagen del código QR (JPG, PNG o WebP)"}</span>
                </button>
              )}
            </div>
          )}

          <div>
            <label htmlFor="mp-etiqueta" className="mb-1.5 block text-xs font-semibold text-[#111827]">Etiqueta opcional</label>
            <input id="mp-etiqueta" type="text" maxLength={80} disabled={submitting} value={etiqueta} onChange={(e) => setEtiqueta(e.target.value)} placeholder="Ej. Cuenta principal complejo" className={inputCls} />
            {fieldErrors.etiqueta && <p className="mt-1 text-xs font-medium text-[#DC2626]">{fieldErrors.etiqueta}</p>}
          </div>

          <div>
            <label htmlFor="mp-instrucciones" className="mb-1.5 block text-xs font-semibold text-[#111827]">Instrucciones opcionales</label>
            <textarea id="mp-instrucciones" rows={2} maxLength={255} disabled={submitting} value={instrucciones} onChange={(e) => setInstrucciones(e.target.value)} placeholder="Ej. Enviar captura legible con el código de operación." className="w-full min-w-0 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3 text-base md:text-sm text-[#111827] placeholder:text-[#6B7280] focus:border-[#124696] focus:bg-white focus:outline-none" />
            {fieldErrors.instrucciones && <p className="mt-1 text-xs font-medium text-[#DC2626]">{fieldErrors.instrucciones}</p>}
          </div>

          <div className="rounded-2xl border border-[#E5E7EB] bg-[#F8FAFC] p-3.5">
            <button type="button" role="switch" aria-checked={activo} disabled={submitting} onClick={() => setActivo((p) => !p)} className="flex min-h-11 w-full items-center justify-between gap-3 px-1 text-left">
              <span className="text-sm font-semibold text-[#111827]">Método activo para jugadores</span>
              <span className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${activo ? "bg-[#16A34A]" : "bg-[#CBD5E1]"}`}>
                <span className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${activo ? "translate-x-5" : "translate-x-0.5"}`} />
              </span>
            </button>
          </div>

          <div className="flex items-center gap-3 border-t border-[#E5E7EB] pt-4">
            <button type="button" onClick={onClose} disabled={submitting || optimizingQr} className="min-h-11 flex-1 rounded-xl border border-[#E5E7EB] bg-white px-4 py-2.5 text-sm font-semibold text-[#111827] hover:bg-[#F8FAFC] disabled:opacity-50">Cancelar</button>
            <button type="submit" disabled={submitting || optimizingQr} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#124696] px-4 py-2.5 text-sm font-bold text-white shadow-2xs hover:bg-[#0E3A7D] disabled:opacity-65">
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{submitting ? "Guardando..." : "Guardar método"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
