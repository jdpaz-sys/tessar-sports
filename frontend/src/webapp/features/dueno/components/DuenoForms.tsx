"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { ApiClientError } from "@/webapp/types/api";

export const primaryButton =
  "inline-flex min-h-11 touch-manipulation items-center justify-center gap-2 rounded-xl bg-[#124696] px-4 py-2 text-sm font-semibold text-white transition-[background-color,transform] duration-150 ease-out select-none hover:bg-[#0B2239] active:scale-[0.97] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600 motion-reduce:transform-none";
export const secondaryButton =
  "inline-flex min-h-11 touch-manipulation items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-[#124696] transition-[background-color,transform] duration-150 ease-out select-none hover:bg-slate-50 active:scale-[0.97] disabled:opacity-60 motion-reduce:transform-none";
export const inputClass =
  "min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-[#0B2239] focus-visible:outline-2 focus-visible:outline-[#124696] md:text-sm";

const errorMessages: Record<string, string> = {
  LIMITE_PLAN_COMPLEJOS:
    "Tu plan ya alcanzó el límite de sedes. Consulta las opciones en Mi Plan.",
  SUSCRIPCION_NO_VIGENTE:
    "Tu suscripción debe estar vigente para crear una sede. Puedes renovarla en Mi Plan.",
  SLUG_ALREADY_EXISTS:
    "Ese identificador ya está en uso. Prueba otro o déjalo vacío para generarlo automáticamente.",
  SOLICITUD_PENDIENTE_EXISTE:
    "Ya tienes un pago por validar. Podrás enviar otro cuando termine la revisión.",
  EMISOR_SOLO_BOLETA:
    "El emisor solo puede emitir boletas. Actualiza los datos del plan y usa tu DNI.",
  PAGO_SAAS_NO_CONFIGURADO:
    "El administrador todavía no ha habilitado los canales de pago. Vuelve a consultar más tarde.",
  ARCHIVO_DEMASIADO_GRANDE:
    "La captura supera los 5 MiB. Reduce su tamaño y vuelve a cargarla.",
  ARCHIVO_NO_ADMITIDO:
    "Selecciona una captura válida en JPG, PNG o WebP.",
  ARCHIVO_REQUERIDO: "Adjunta una captura de tu pago.",
  SOLICITUD_O_ARCHIVO_NO_ENCONTRADO:
    "La solicitud o el archivo ya no está disponible. Actualiza el historial.",
  CODIGO_OPERACION_DUPLICADO:
    "Ese código de operación ya se usó para un pago aprobado. Verifica el comprobante.",
  INVALID_MULTIPART: "Vuelve a adjuntar la captura y envía el formulario.",
  VALIDATION_ERROR: "Revisa los campos indicados y vuelve a intentarlo.",
};

export interface FormIssue {
  message: string;
  details: Record<string, string>;
  code?: string;
}

export function describeError(error: unknown, fallback: string): FormIssue {
  if (!(error instanceof ApiClientError)) {
    return { message: fallback, details: {} };
  }
  return {
    code: error.code,
    message: errorMessages[error.code] ?? error.message,
    details:
      error.code === "SLUG_ALREADY_EXISTS"
        ? {
            ...error.details,
            slug: "Usa otro identificador o deja este campo vacío.",
          }
        : error.details,
  };
}

export function Field({
  name,
  label,
  hint,
  issue,
  children,
}: {
  name: string;
  label: string;
  hint?: string;
  issue?: FormIssue | null;
  children: ReactNode;
}) {
  const detail = issue?.details[name];
  return (
    <label className="grid min-w-0 gap-1.5 text-sm font-medium text-[#0B2239]">
      <span>{label}</span>
      {children}
      {hint && <span className="text-xs font-normal text-slate-600">{hint}</span>}
      {detail && (
        <span className="text-xs font-semibold text-red-700">{detail}</span>
      )}
    </label>
  );
}

export function IssueMessage({
  issue,
  fields = [],
}: {
  issue: FormIssue;
  fields?: readonly string[];
}) {
  const extra = Object.entries(issue.details).filter(
    ([key]) => !fields.includes(key)
  );
  return (
    <div
      role="alert"
      className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
    >
      <p>{issue.message}</p>
      {extra.length > 0 && (
        <ul className="mt-1 list-disc pl-5">
          {extra.map(([key, detail]) => (
            <li key={key}>{detail}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function DuenoDialog({
  title,
  children,
  onClose,
  busy = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  busy?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onClose();
        }
      }}
      className="fixed inset-x-0 top-auto bottom-0 m-0 max-h-[90dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-[24px] bg-white p-0 text-[#0B2239] shadow-2xl backdrop:bg-[#0B2239]/55 backdrop:backdrop-blur-[2px] md:inset-0 md:m-auto md:w-[min(44rem,calc(100%-2rem))] md:rounded-3xl"
    >
      <div
        aria-hidden="true"
        className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-slate-300 md:hidden"
      />
      <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-200/80 bg-white px-5 py-3 sm:px-7">
        <h2 id={titleId} className="text-lg font-bold sm:text-xl">
          {title}
        </h2>
        <button
          type="button"
          aria-label="Cerrar"
          disabled={busy}
          onClick={onClose}
          className={secondaryButton}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </header>
      <div className="px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-7 sm:pb-7">
        {children}
      </div>
    </dialog>
  );
}
