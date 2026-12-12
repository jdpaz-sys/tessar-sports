"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useEffect, useEffectEvent, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  getRegistrationTerms,
  login,
  loginJugadorWithProvider,
  logoutForAccountSwitch,
  registerJugadorAndLogin,
} from "@/webapp/api/auth";
import { getSocialAuthAdapter } from "@/webapp/api/socialAuth";
import { PeruPhoneInput } from "@/webapp/components/PeruPhoneInput";
import { getHomeRouteForRole, useAuth } from "@/webapp/features/auth/AuthContext";
import { useSubmitLock } from "@/webapp/hooks/useSubmitLock";
import { isValidPeruMobile, PERU_PHONE_ERROR_MESSAGE } from "@/webapp/lib/peruPhone";
import { ApiClientError } from "@/webapp/types/api";
import type { UserRole } from "@/webapp/types/auth";
import { SocialAuthSection } from "./SocialAuthSection";
import { MICRO_CLICK } from "./CelebracionDeportiva";
import { PublicLegalLink } from "./PublicLegalLink";

const reasons = {
  acceso: "Ingresa o crea tu cuenta de jugador",
  mis_reservas: "Inicia sesión o regístrate para ver tus reservas y tickets QR",
  cuenta: "Inicia sesión o regístrate para gestionar tu cuenta",
  reservar: "Inicia sesión o crea tu cuenta para confirmar tu reserva",
  resena: "Inicia sesión o crea tu cuenta para publicar tu reseña verificada",
};

export type PublicAuthReason = keyof typeof reasons;

export const playerAccessRoleLabels: Record<UserRole, string> = {
  SUPER_ADMIN: "Superadministrador",
  DUENO: "Dueño",
  RECEPCIONISTA: "Recepcionista",
  JUGADOR: "Jugador",
};

const tabs = { login: "Iniciar sesión", register: "Crear cuenta" };
type Mode = keyof typeof tabs;
type Field = "nombre_completo" | "email" | "password" | "telefono" | "aceptar_terminos_globales";

const primary = `inline-flex min-h-11 items-center justify-center rounded-full bg-[#0B2239] px-4 py-2 text-center text-sm font-semibold text-white hover:bg-[#124696] disabled:opacity-60 ${MICRO_CLICK}`;
const focus = "focus-visible:border-[#124696] focus-visible:ring-2 focus-visible:ring-[#124696]/25 focus-visible:outline-none";
const input = `min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-base aria-invalid:border-red-600 ${focus}`;
const label = "grid gap-1 text-sm font-medium";

function validateField(field: Field, value: string, registering: boolean): string {
  switch (field) {
    case "nombre_completo": {
      const count = [...value.trim()].length;
      return count < 2 || count > 150 ? "Ingresa tu nombre completo (entre 2 y 150 caracteres)." : "";
    }
    case "email":
      if (!value.trim()) return "Ingresa tu correo electrónico.";
      if (registering && (new TextEncoder().encode(value.trim().toLowerCase()).length > 255 || !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/u.test(value.trim()))) {
        return "Ingresa un correo electrónico válido.";
      }
      return "";
    case "password":
      if (registering) {
        const length = new TextEncoder().encode(value).length;
        if (/^\p{White_Space}*$/u.test(value)) return "Ingresa una contraseña que no sea solo espacios.";
        if (length < 8 || length > 128) return "Usa una contraseña de 8 a 128 bytes. Algunos caracteres ocupan más de un byte.";
      }
      return value ? "" : "Ingresa tu contraseña.";
    case "telefono":
      return isValidPeruMobile(value) ? "" : PERU_PHONE_ERROR_MESSAGE;
    case "aceptar_terminos_globales":
      return value === "on" ? "" : "Acepta los términos y condiciones para crear tu cuenta.";
  }
}

export function JugadorAccessDialog({
  reason,
  onClose,
  onSuccess,
}: {
  reason: PublicAuthReason;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const { user, status } = useAuth();
  const isPlayer = user?.rol === "JUGADOR" && user.activo;
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const acquire = useSubmitLock();
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [duplicate, setDuplicate] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [terms, setTerms] = useState<Awaited<ReturnType<typeof getRegistrationTerms>>>();
  const [termsFailed, setTermsFailed] = useState(false);
  const [termsAttempt, setTermsAttempt] = useState(0);
  const registering = mode === "register";

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  const complete = useEffectEvent(() => {
    dialog.current?.close();
    onSuccess();
  });

  useEffect(() => {
    if (isPlayer) complete();
  }, [isPlayer]);

  useEffect(() => {
    if (!registering || user || terms) return;
    const controller = new AbortController();
    void getRegistrationTerms(controller.signal).then((result) => {
      if (!controller.signal.aborted) setTerms(result);
    }).catch(() => {
      if (!controller.signal.aborted) setTermsFailed(true);
    });
    return () => controller.abort();
  }, [registering, terms, termsAttempt, user]);

  function switchMode(next: Mode) {
    setMode(next);
    setErrors({});
    setError("");
    setNotice("");
    setDuplicate(false);
    setTermsFailed(false);
  }

  function handleTabKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === "Home" || (event.key !== "End" && registering) ? "login" : "register";
    switchMode(next);
    document.getElementById(`${id}-tab-${next}`)?.focus();
  }

  function validate(field: Field, value: string) {
    setErrors((current) => ({ ...current, [field]: validateField(field, value, registering) }));
  }

  function fieldProps(field: Field) {
    return {
      id: `${id}-${field}`,
      name: field,
      "aria-invalid": Boolean(errors[field]),
      "aria-describedby": errors[field] ? `${id}-${field}-error` : undefined,
    };
  }

  function fieldError(field: Field) {
    return errors[field] ? (
      <span id={`${id}-${field}-error`} className="text-xs font-medium text-red-600">{errors[field]}</span>
    ) : null;
  }

  async function run(action: () => Promise<void>, fallback: string) {
    const release = acquire();
    if (!release) return;
    setError("");
    setNotice("");
    setDuplicate(false);
    setBusy(true);
    try {
      await action();
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.code === "EMAIL_ALREADY_EXISTS" && err.status === 409) {
          setDuplicate(true);
          setErrors({ email: "Ya existe una cuenta con este correo." });
        } else if (err.status === 400 || err.status === 422) {
          setErrors(err.details);
          setError(Object.keys(err.details).length ? "Revisa los campos indicados." : err.message);
        } else if (err.status === 401) {
          setError("Revisa el correo y la contraseña de tu cuenta de jugador.");
        } else if (err.status === 429) {
          setError("Demasiados intentos. Espera unos minutos e inténtalo de nuevo.");
        } else if (err.code === "ACTIVE_SESSION" || err.code === "ACCOUNT_INACTIVE") {
          setError(err.message);
        } else {
          setError(fallback);
        }
      } else {
        setError(fallback);
      }
    } finally {
      release();
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const credentials = { email: String(form.get("email") ?? "").trim(), password: String(form.get("password") ?? "") };
    const values: Partial<Record<Field, string>> = registering ? {
      nombre_completo: String(form.get("nombre_completo") ?? "").trim(),
      ...credentials,
      telefono: String(form.get("telefono") ?? ""),
      aceptar_terminos_globales: String(form.get("aceptar_terminos_globales") ?? ""),
    } : credentials;
    const invalid: Partial<Record<Field, string>> = {};
    for (const field of Object.keys(values) as Field[]) {
      const message = validateField(field, values[field] ?? "", registering);
      if (message) invalid[field] = message;
    }
    setEmail(credentials.email);
    setErrors(invalid);
    setError("");
    setDuplicate(false);
    const firstInvalid = Object.keys(invalid)[0];
    if (firstInvalid) {
      document.getElementById(`${id}-${firstInvalid}`)?.focus();
      return;
    }

    void run(async () => {
      if (!registering) {
        await login(credentials, "JUGADOR");
        return;
      }
      if (!terms) return;
      const result = await registerJugadorAndLogin({
        ...credentials,
        nombre_completo: values.nombre_completo ?? "",
        telefono: `+51${values.telefono}`,
        aceptar_terminos_globales: true,
      });
      if (result === "registered") {
        switchMode("login");
        setNotice("Tu cuenta ya está creada. Inicia sesión con el mismo correo y contraseña.");
      }
    }, registering
      ? "No pudimos completar el registro. Inténtalo de nuevo."
      : "No pudimos iniciar sesión. Inténtalo de nuevo.");
  }

  function continueWithGoogle(credential: string) {
    const adapter = getSocialAuthAdapter("google");
    if (adapter) {
      void run(() => loginJugadorWithProvider(() => adapter.authenticate(credential)),
        "No pudimos continuar con Google. Inténtalo de nuevo.");
    }
  }

  const staff = user && !isPlayer ? user : null;
  const canEnter = status !== "loading" && !user;

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-reason`}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
      className="fixed inset-x-0 top-auto bottom-0 m-0 mx-auto max-h-[92dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-3xl bg-white text-[#0B2239] shadow-xl backdrop:bg-[#0B2239]/50 md:inset-y-0 md:my-auto md:rounded-3xl"
    >
      <div className="px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-6 sm:pt-5">
        <div className="flex items-center justify-between gap-2">
          <h2 id={`${id}-title`} className="text-xl font-bold">
            {staff ? "Cambia a una cuenta de jugador" : "Acceso de jugador"}
          </h2>
          <button type="button" disabled={busy} onClick={onClose} aria-label="Cerrar"
            className={`grid size-11 shrink-0 place-items-center rounded-full hover:bg-slate-100 disabled:opacity-60 ${focus}`}>
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>
        <p id={`${id}-reason`} className="mb-3 text-sm text-slate-700">{reasons[reason]}</p>
        {reason === "reservar" && (
          <p className="mb-4 rounded-xl border border-[#16A34A]/25 bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#0B2239]">
            Tu cancha, fecha y horario seleccionados se mantienen guardados mientras ingresas.
          </p>
        )}

        {status === "loading" && <p role="status" className="text-sm">Verificando sesión…</p>}
        {staff && (
          <>
            <p className="text-sm leading-relaxed text-slate-700">
              Tienes una sesión activa con el rol {playerAccessRoleLabels[staff.rol]}.
            </p>
            <div className="mt-4 grid gap-2">
              <button type="button" disabled={busy} className={primary}
                onClick={() => void run(logoutForAccountSwitch, "No pudimos confirmar el cierre de sesión. Inténtalo de nuevo.")}>
                {busy ? "Cerrando sesión…" : "Cerrar sesión y entrar como jugador"}
              </button>
              {staff.activo && staff.rol !== "JUGADOR" && !busy && (
                <Link href={getHomeRouteForRole(staff.rol)} prefetch={false}
                  className={`inline-flex min-h-11 items-center justify-center rounded-full border border-slate-300 px-4 text-sm font-semibold hover:bg-slate-50 ${focus}`}>
                  Ir a mi panel
                </Link>
              )}
            </div>
          </>
        )}

        {canEnter && (
          <>
            <div role="tablist" aria-label="Acceso de jugador" className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
              {(Object.keys(tabs) as Mode[]).map((tab) => (
                <button key={tab} id={`${id}-tab-${tab}`} role="tab" type="button"
                  aria-selected={mode === tab} aria-controls={`${id}-panel`} tabIndex={mode === tab ? 0 : -1}
                  disabled={busy} onClick={() => { if (mode !== tab) switchMode(tab); }} onKeyDown={handleTabKey}
                  className={`min-h-11 rounded-lg px-2 text-sm font-semibold ${focus} ${MICRO_CLICK} ${mode === tab ? "bg-white shadow-sm" : "text-slate-600 hover:bg-white/60"}`}>
                  {tabs[tab]}
                </button>
              ))}
            </div>

            <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${mode}`}>
              {notice && <p role="status" className="mb-3 rounded-lg bg-slate-100 p-3 text-sm">{notice}</p>}
              <form key={mode} onSubmit={submit} noValidate>
                <fieldset disabled={busy} className="grid min-w-0 gap-3">
                  {registering && (
                    <label className={label}>
                      Nombre completo
                      <input {...fieldProps("nombre_completo")} autoComplete="name" required className={input}
                        onChange={(event) => { if (errors.nombre_completo) validate("nombre_completo", event.currentTarget.value); }}
                        onBlur={(event) => validate("nombre_completo", event.currentTarget.value)} />
                      {fieldError("nombre_completo")}
                    </label>
                  )}
                  <label className={label}>
                    Correo electrónico
                    <input {...fieldProps("email")} type="email" autoComplete={registering ? "email" : "username"}
                      autoCapitalize="none" spellCheck={false} required value={email} className={input}
                      onChange={(event) => {
                        setEmail(event.currentTarget.value);
                        setDuplicate(false);
                        if (errors.email) validate("email", event.currentTarget.value);
                      }}
                      onBlur={(event) => validate("email", event.currentTarget.value)} />
                    {fieldError("email")}
                  </label>
                  {duplicate && (
                    <button type="button" onClick={() => {
                      switchMode("login");
                      document.getElementById(`${id}-tab-login`)?.focus();
                    }} className={`min-h-11 justify-self-start text-left text-sm font-semibold text-[#124696] underline ${focus}`}>
                      Ya tengo cuenta, iniciar sesión
                    </button>
                  )}
                  {registering && (
                    <div>
                      <label htmlFor={`${id}-telefono`} className="mb-1 block text-sm font-medium">Celular WhatsApp</label>
                      <PeruPhoneInput id={`${id}-telefono`} name="telefono" required error={errors.telefono}
                        onBlur={(event) => validate("telefono", event.currentTarget.value)}
                        onChange={(value) => { if (errors.telefono) validate("telefono", value); }}
                        className="[&>div:has(input:focus-visible)]:border-[#124696] [&>div:has(input:focus-visible)]:ring-2 [&>div:has(input:focus-visible)]:ring-[#124696]/25" />
                    </div>
                  )}
                  <label className={label}>
                    Contraseña
                    <input {...fieldProps("password")} type="password" autoComplete={registering ? "new-password" : "current-password"}
                      required className={input}
                      onChange={(event) => { if (errors.password) validate("password", event.currentTarget.value); }}
                      onBlur={(event) => validate("password", event.currentTarget.value)} />
                    {fieldError("password")}
                  </label>
                  {registering && (
                    <div className="grid gap-1 text-sm">
                      {terms ? (
                        <>
                          <details className="rounded-lg bg-slate-50 px-3 text-slate-700">
                            <summary className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg font-medium ${focus}`}>
                              <span aria-hidden="true">+</span> Resumen rápido de términos ({terms.version})
                            </summary>
                            <p className="pb-3 text-xs leading-relaxed sm:text-sm">{terms.resumen}</p>
                          </details>
                          <label className="flex min-h-11 cursor-pointer items-center gap-2">
                            <input {...fieldProps("aceptar_terminos_globales")} type="checkbox" required
                              className={`size-4 shrink-0 accent-[#124696] ${focus}`}
                              onChange={(event) => validate("aceptar_terminos_globales", event.currentTarget.checked ? "on" : "")} />
                            <span>Acepto los términos y condiciones globales y la política de privacidad.</span>
                          </label>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-[#124696]">
                            <PublicLegalLink
                              href="/terminos"
                              target="_blank"
                              rel="noopener"
                              prefetch={false}
                              className={`inline-flex min-h-9 items-center underline underline-offset-4 hover:text-[#0B2239] ${focus}`}
                            >
                              Términos y condiciones
                            </PublicLegalLink>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <PublicLegalLink
                              href="/privacidad"
                              target="_blank"
                              rel="noopener"
                              prefetch={false}
                              className={`inline-flex min-h-9 items-center underline underline-offset-4 hover:text-[#0B2239] ${focus}`}
                            >
                              Política de privacidad (Ley N.° 29733)
                            </PublicLegalLink>
                          </div>
                          {fieldError("aceptar_terminos_globales")}
                        </>
                      ) : termsFailed ? (
                        <button type="button" className={`min-h-11 text-left font-semibold text-[#124696] underline ${focus}`}
                          onClick={() => {
                            setTermsFailed(false);
                            setTermsAttempt((current) => current + 1);
                          }}>
                          No se pudieron cargar los términos. Reintentar
                        </button>
                      ) : <p role="status" className="text-slate-600">Cargando términos y condiciones…</p>}
                    </div>
                  )}
                  <button type="submit" disabled={busy || (registering && !terms)} className={primary}>
                    {busy ? (registering ? "Creando tu cuenta…" : "Ingresando…") : tabs[mode]}
                  </button>
                </fieldset>
              </form>
            </div>
            <SocialAuthSection disabled={busy} onCredential={continueWithGoogle} />
            {!registering && (
              <p className="mt-3 border-t border-slate-100 pt-2.5 text-center text-xs text-slate-500">
                Consulta{" "}
                <PublicLegalLink
                  href="/terminos"
                  target="_blank"
                  rel="noopener"
                  prefetch={false}
                  className={`font-semibold text-slate-600 underline underline-offset-4 hover:text-[#124696] ${focus}`}
                >
                  Términos de uso
                </PublicLegalLink>{" "}
                y{" "}
                <PublicLegalLink
                  href="/privacidad"
                  target="_blank"
                  rel="noopener"
                  prefetch={false}
                  className={`font-semibold text-slate-600 underline underline-offset-4 hover:text-[#124696] ${focus}`}
                >
                  Privacidad
                </PublicLegalLink>
                .
              </p>
            )}
          </>
        )}
        {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
      </div>
    </dialog>
  );
}
