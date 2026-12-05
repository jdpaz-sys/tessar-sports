"use client";

import {
  AlertCircle,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  X,
} from "lucide-react";
import { type ReactNode, type FormEvent, useEffect, useRef, useState } from "react";
import { DUENO_CACHE_KEYS, invalidateDuenoResources } from "@/webapp/api/dueno";
import type { DuenoRecepcionistaItem } from "@/webapp/types/dueno";
import { createDuenoRecepcionista, updateDuenoRecepcionista } from "@/webapp/api/duenoOperacionConfig";
import { PeruPhoneInput } from "@/webapp/components/PeruPhoneInput";
import {
  generateSecureTempPassword,
  validateEmailGoCompatible,
  validatePasswordGoCompatible,
} from "@/webapp/features/dueno/config/operacionConfigHelpers";
import { useSedeActiva } from "@/webapp/features/dueno/sedes/SedeActivaContext";
import { planQuotaError } from "./PlanQuotaBanner";
import { useSubmitLock } from "@/webapp/hooks/useSubmitLock";
import {
  resolvePhoneForPayload,
  validatePeruPhoneField,
} from "@/webapp/lib/peruPhone";
import { ApiClientError, isAbortError } from "@/webapp/types/api";

interface RecepcionistaFormDrawerProps {
  open: boolean;
  onClose: () => void;
  recepcionista: DuenoRecepcionistaItem | null;
  isPublicContact: boolean;
  onSaved: (message: string) => void;
}

export function RecepcionistaFormDrawer({
  open,
  onClose,
  recepcionista,
  isPublicContact,
  onSaved,
}: RecepcionistaFormDrawerProps) {
  const { actualizarResumen } = useSedeActiva();
  const [nombreCompleto, setNombreCompleto] = useState(recepcionista?.nombre_completo ?? "");
  const [telefono, setTelefono] = useState(recepcionista?.telefono ?? "");
  const [activo, setActivo] = useState(recepcionista?.activo ?? true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [copied, setCopied] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<ReactNode>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const acquireSubmit = useSubmitLock();
  const abortRef = useRef<AbortController | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose, submitting]);

  if (!open) return null;

  const handleGeneratePassword = () => {
    const generated = generateSecureTempPassword(12);
    setPassword(generated);
    setShowPassword(true);
    setCopied(false);
    setFieldErrors((prev) => {
      if (!prev.password) return prev;
      const next = { ...prev };
      delete next.password;
      return next;
    });
  };

  const handleCopyPassword = async () => {
    if (!password) return;
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 2_200);
    } catch {
      setErrorMsg(
        "Tu navegador bloqueó el portapapeles. Muestra la clave y cópiala manualmente."
      );
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMsg(null);
    setFieldErrors({});

    const cleanName = nombreCompleto.trim();
    const cleanPhone = resolvePhoneForPayload(telefono, recepcionista?.telefono);
    const cleanEmail = email.trim().toLowerCase();
    const nextErrors: Record<string, string> = {};

    const runeCount = Array.from(cleanName).length;
    if (runeCount < 2 || runeCount > 150) {
      nextErrors.nombre_completo =
        "El nombre completo debe tener entre 2 y 150 caracteres.";
    }
    const phoneChanged = !recepcionista || cleanPhone !== recepcionista.telefono.trim();
    if (phoneChanged) {
      const phoneError = validatePeruPhoneField(telefono, {
        required: true,
        legacyOriginal: recepcionista?.telefono,
      });
      if (phoneError) {
        nextErrors.telefono = phoneError;
      }
    }
    if (!recepcionista) {
      if (!validateEmailGoCompatible(cleanEmail)) {
        nextErrors.email = "Ingresa un correo electrónico válido.";
      }
      const pwdProblem = validatePasswordGoCompatible(password);
      if (pwdProblem) {
        nextErrors.password = pwdProblem;
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    const release = acquireSubmit();
    if (!release) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setSubmitting(true);

    try {
      if (recepcionista) {
        await updateDuenoRecepcionista(recepcionista.id, {
          nombre_completo: cleanName,
          ...(phoneChanged ? { telefono: cleanPhone } : {}),
          ...(activo !== recepcionista.activo ? { activo } : {}),
        }, controller.signal);
      } else {
        await createDuenoRecepcionista({
          nombre_completo: cleanName,
          telefono: cleanPhone,
          email: cleanEmail,
          password,
        }, controller.signal);
      }

      invalidateDuenoResources(DUENO_CACHE_KEYS.complejo);
      void actualizarResumen();
      if (controller.signal.aborted) return;
      setPassword("");
      onSaved(recepcionista
        ? `Cambios guardados para ${cleanName}.`
        : `Cuenta de recepción creada para ${cleanName}. Comparte sus credenciales de forma segura.`);
      onClose();
    } catch (err: unknown) {
      if (controller.signal.aborted || isAbortError(err)) return;
      if (err instanceof ApiClientError) {
        setFieldErrors(err.details);
        setErrorMsg(planQuotaError(err) ?? err.message);
      } else {
        setErrorMsg("No se pudo guardar la cuenta de recepción. Verifica tu conexión.");
      }
    } finally {
      release();
      if (!controller.signal.aborted) setSubmitting(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="recepcionista-drawer-title" className="fixed inset-0 z-50 flex items-end justify-center lg:items-stretch lg:justify-end">
      <div aria-hidden="true" onClick={() => !submitting && onClose()} className="fixed inset-0 bg-[#0B2239]/55 backdrop-blur-[2px]" />

      <div className="relative z-10 flex max-h-[90dvh] w-full flex-col overflow-y-auto rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:p-6 lg:h-full lg:max-h-none lg:max-w-lg lg:rounded-none lg:rounded-l-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-[#E5E7EB] pb-4">
          <h2 id="recepcionista-drawer-title" className="text-lg font-bold text-[#111827]">
            {recepcionista ? "Editar recepcionista" : "Nuevo recepcionista"}
          </h2>
          <button type="button" onClick={onClose} disabled={submitting} aria-label="Cerrar panel" className="flex min-h-11 min-w-11 items-center justify-center rounded-xl text-[#6B7280] hover:bg-[#F8FAFC] hover:text-[#111827] disabled:opacity-50">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
          {errorMsg && (
            <div role="alert" className="flex items-start gap-2 rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] p-3 text-xs font-medium text-[#DC2626]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label htmlFor="rec-nombre" className="mb-1.5 block text-xs font-semibold text-[#111827]">Nombre completo</label>
            <input id="rec-nombre" type="text" maxLength={150} required disabled={submitting} value={nombreCompleto} onChange={(e) => setNombreCompleto(e.target.value)} placeholder="Ej. Lucía Paredes" className="min-h-11 w-full min-w-0 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 text-base md:text-sm text-[#111827] placeholder:text-[#6B7280] focus:border-[#124696] focus:bg-white focus:outline-none" />
            {fieldErrors.nombre_completo && <p className="mt-1 text-xs font-medium text-[#DC2626]">{fieldErrors.nombre_completo}</p>}
          </div>

          <div>
            <label htmlFor="rec-telefono" className="mb-1.5 block text-xs font-semibold text-[#111827]">Teléfono celular</label>
            <PeruPhoneInput
              id="rec-telefono"
              required
              disabled={submitting}
              value={telefono}
              legacyOriginal={recepcionista?.telefono}
              onChange={(cleanDigits) => {
                setTelefono(cleanDigits);
                if (fieldErrors.telefono) {
                  setFieldErrors((prev) => {
                    const next = { ...prev };
                    delete next.telefono;
                    return next;
                  });
                }
              }}
              error={fieldErrors.telefono}
            />
          </div>

          {recepcionista ? (
            <div className="space-y-2">
              <label className="flex min-h-11 items-center gap-3 text-sm font-semibold text-[#0B2239]">
                <input
                  type="checkbox"
                  checked={activo}
                  onChange={(event) => setActivo(event.target.checked)}
                  disabled={submitting}
                  className="size-5 accent-[#16A34A]"
                />
                Acceso activo
              </label>
              {isPublicContact && (!activo || !telefono.trim()) && (
                <p role="status" className="rounded-xl border border-[#F59E0B] bg-amber-50 p-3 text-xs text-[#0B2239]">
                  {!activo
                    ? "Al desactivar este contacto, los jugadores verán el teléfono principal del complejo."
                    : "Para volver al teléfono principal, cambia el contacto público desde Perfil. La cuenta requiere un número válido."}
                </p>
              )}
            </div>
          ) : (
            <>
              <div>
                <label htmlFor="rec-email" className="mb-1.5 block text-xs font-semibold text-[#111827]">Correo de acceso</label>
                <input id="rec-email" type="email" inputMode="email" autoComplete="off" maxLength={180} required disabled={submitting} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="recepcion@tucomplejo.pe" className="min-h-11 w-full min-w-0 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 text-base md:text-sm text-[#111827] placeholder:text-[#6B7280] focus:border-[#124696] focus:bg-white focus:outline-none" />
                {fieldErrors.email && <p className="mt-1 text-xs font-medium text-[#DC2626]">{fieldErrors.email}</p>}
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label htmlFor="rec-password" className="text-xs font-semibold text-[#111827]">Contraseña temporal</label>
                  <span className="text-[11px] text-[#6B7280]">Mínimo 8 caracteres</span>
                </div>

                <div className="relative flex items-center">
                  <input id="rec-password" type={showPassword ? "text" : "password"} autoComplete="new-password" maxLength={128} required disabled={submitting} value={password} onChange={(e) => { setPassword(e.target.value); setCopied(false); }} placeholder="Genera o escribe una clave segura" className="min-h-11 w-full min-w-0 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] pr-12 pl-3.5 font-mono text-base md:text-sm text-[#111827] placeholder:font-sans placeholder:text-[#6B7280] focus:border-[#124696] focus:bg-white focus:outline-none" />
                  <button type="button" onClick={() => setShowPassword((p) => !p)} disabled={submitting} aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"} className="absolute right-0.5 flex min-h-11 min-w-11 items-center justify-center rounded-xl text-[#6B7280] hover:text-[#111827]">
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {fieldErrors.password && <p className="mt-1 text-xs font-medium text-[#DC2626]">{fieldErrors.password}</p>}

                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <button type="button" onClick={handleGeneratePassword} disabled={submitting} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[#124696] px-3.5 text-xs font-bold text-white shadow-2xs transition-colors hover:bg-[#0E3A7D] disabled:opacity-60">
                    <KeyRound className="h-3.5 w-3.5" />
                    <span>Generar clave</span>
                  </button>

                  <button type="button" onClick={() => { void handleCopyPassword(); }} disabled={submitting || !password} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-3.5 text-xs font-bold text-[#111827] transition-colors hover:bg-[#F8FAFC] disabled:opacity-50">
                    {copied ? <Check className="h-3.5 w-3.5 text-[#16A34A]" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copied ? "Copiada" : "Copiar"}</span>
                  </button>
                </div>

                <p className="mt-2 text-xs leading-relaxed text-[#6B7280]">
                  Copia y entrega esta clave antes de guardar. Por seguridad no se almacena en texto plano y el recepcionista podrá cambiarla desde Mi Cuenta.
                </p>
              </div>
            </>
          )}

          <div className="flex items-center gap-3 border-t border-[#E5E7EB] pt-4">
            <button type="button" onClick={onClose} disabled={submitting} className="min-h-11 flex-1 rounded-xl border border-[#E5E7EB] bg-white px-4 py-2.5 text-sm font-semibold text-[#111827] hover:bg-[#F8FAFC] disabled:opacity-50">
              Cancelar
            </button>
            <button type="submit" disabled={submitting} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#124696] px-4 py-2.5 text-sm font-bold text-white shadow-2xs hover:bg-[#0E3A7D] disabled:opacity-65">
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{submitting ? "Guardando…" : recepcionista ? "Guardar cambios" : "Crear cuenta"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
