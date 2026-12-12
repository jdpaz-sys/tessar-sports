"use client";

import {
  AlertCircle,
  ArrowLeft,
  Clock,
  Eye,
  EyeOff,
  Loader2,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { SITE_CONFIG } from "@/shared/site-config";
import { loginUnified } from "@/webapp/api/auth";
import { AdminEntryLoader } from "@/webapp/features/auth/AdminEntryLoader";
import { useAuth } from "@/webapp/features/auth/AuthContext";
import { LoginBrandPanel } from "@/webapp/features/auth/LoginBrandPanel";
import {
  resolvePostLoginDestination,
  sanitizeNextPath,
} from "@/webapp/features/auth/loginRedirect";
import { useSubmitLock } from "@/webapp/hooks/useSubmitLock";
import { ApiClientError, isAbortError } from "@/webapp/types/api";

function mapLoginError(err: unknown): {
  message: string;
  tone: "danger" | "warning";
} {
  if (err instanceof ApiClientError) {
    if (err.status === 429 || err.code === "RATE_LIMIT_EXCEEDED") {
      const waitText = err.retryAfterSeconds
        ? ` Intenta nuevamente en ${err.retryAfterSeconds} segundos.`
        : " Espera unos segundos antes de volver a intentarlo.";
      return {
        message: `Demasiados intentos seguidos.${waitText}`,
        tone: "warning",
      };
    }

    if (err.status === 401 || err.code === "INVALID_CREDENTIALS") {
      return {
        message:
          "Correo o contraseña incorrectos. Verifica tus datos e inténtalo nuevamente.",
        tone: "danger",
      };
    }

    if (err.status === 403 || err.code === "ACCOUNT_INACTIVE") {
      return {
        message:
          "Tu cuenta se encuentra inactiva. Comunícate con la administración de tu complejo o soporte.",
        tone: "danger",
      };
    }

    if (err.isTimeout || err.isNetworkError || err.status === 0) {
      return {
        message:
          "No pudimos conectar con el servidor. Verifica tu señal de internet e inténtalo de nuevo.",
        tone: "danger",
      };
    }

    return {
      message: err.message || "No se pudo iniciar sesión. Inténtalo nuevamente.",
      tone: "danger",
    };
  }

  return {
    message: "Ocurrió un inconveniente de red al verificar tus credenciales.",
    tone: "danger",
  };
}

export function LoginPageSkeleton() {
  return (
    <div className="min-h-screen min-h-[100dvh] bg-[#F7FAFC] lg:grid lg:grid-cols-12">
      <div className="hidden bg-[#0B2239] lg:col-span-5 lg:block xl:col-span-6" />
      <div className="flex min-h-screen min-h-[100dvh] items-center justify-center px-4 py-8 lg:col-span-7 xl:col-span-6">
        <div
          aria-busy="true"
          className="w-full max-w-[420px] animate-pulse rounded-2xl border border-[#E5E7EB] bg-white p-6 sm:p-8"
        >
          <div className="mx-auto h-12 w-12 rounded-2xl bg-slate-100" />
          <div className="mx-auto mt-4 h-5 w-44 rounded bg-slate-200" />
          <div className="mx-auto mt-2 h-4 w-56 rounded bg-slate-100" />
          <div className="mt-7 space-y-4">
            <div className="h-12 w-full rounded-xl bg-slate-100" />
            <div className="h-12 w-full rounded-xl bg-slate-100" />
            <div className="h-12 w-full rounded-xl bg-slate-200" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function LoginView() {
  const { user, status } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next");
  const safeNext = sanitizeNextPath(rawNext);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [alertState, setAlertState] = useState<{
    message: string;
    tone: "danger" | "warning";
  } | null>(null);

  const acquireSubmit = useSubmitLock();
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (status === "authenticated" && user) {
      router.replace(resolvePostLoginDestination(user.rol, rawNext));
    }
  }, [status, user, rawNext, router]);

  if (status === "loading" || (status === "authenticated" && user)) {
    return <AdminEntryLoader label="Preparando tu panel..." />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setAlertState({
        message: "Ingresa tu correo electrónico y tu contraseña para continuar.",
        tone: "danger",
      });
      return;
    }

    const release = acquireSubmit();
    if (!release) {
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSubmitting(true);
    setAlertState(null);

    try {
      const loggedUser = await loginUnified(
        { email: cleanEmail, password },
        controller.signal
      );
      if (controller.signal.aborted) {
        return;
      }
      router.replace(resolvePostLoginDestination(loggedUser.rol, rawNext));
    } catch (err: unknown) {
      if (controller.signal.aborted || isAbortError(err)) {
        return;
      }
      setAlertState(mapLoginError(err));
    } finally {
      release();
      if (!controller.signal.aborted) {
        setSubmitting(false);
      }
    }
  };

  return (
    <div className="min-h-screen min-h-[100dvh] bg-[#F7FAFC] text-[#0B2239] lg:grid lg:grid-cols-12">
      <LoginBrandPanel />

      <main className="flex min-h-screen min-h-[100dvh] flex-col items-center justify-center bg-[#F7FAFC] px-4 py-8 sm:px-6 lg:col-span-7 xl:col-span-6">
        <div className="mb-4 flex w-full max-w-[420px] items-center justify-between lg:mb-5">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-xs font-semibold text-[#6B7280] transition-colors hover:text-[#0B2239]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Volver al inicio</span>
          </Link>
          <Link
            href="/explorar"
            className="inline-flex min-h-11 items-center rounded-xl px-2 text-xs font-semibold text-[#124696] transition-colors hover:text-[#0E3A7D]"
          >
            Explorar canchas
          </Link>
        </div>

        <section
          aria-labelledby="login-heading"
          className="w-full max-w-[420px] rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-[0_2px_12px_rgba(11,34,57,0.05)] sm:p-8"
        >
          <div className="mb-6 flex flex-col items-center text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white lg:hidden">
              <Image
                src={SITE_CONFIG.media.logo}
                alt={SITE_CONFIG.shortName}
                width={1536}
                height={1024}
                sizes="64px"
                priority
                className="h-auto w-14 max-w-none shrink-0 object-contain"
              />
            </div>
            <p className="text-sm font-bold tracking-tight text-[#124696]">
              {SITE_CONFIG.name}
            </p>
            <h1
              id="login-heading"
              className="mt-1.5 text-2xl font-bold tracking-tight text-[#111827]"
            >
              Iniciar sesión
            </h1>
            <p className="mt-1 text-sm text-[#6B7280]">
              Panel de Complejos y Jugadores
            </p>
          </div>

          {safeNext && !alertState && (
            <div className="mb-4 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-3.5 py-2.5 text-xs font-medium text-[#124696]">
              Ingresa con tu cuenta para continuar a la sección solicitada.
            </div>
          )}

          {alertState && (
            <div
              role="alert"
              className={`mb-4 flex items-start gap-2.5 rounded-xl border p-3.5 text-sm font-medium ${
                alertState.tone === "warning"
                  ? "border-[#F59E0B] bg-[#FEF3C7] text-[#92400E]"
                  : "border-[#FECDD3] bg-[#FFF1F2] text-[#DC2626]"
              }`}
            >
              {alertState.tone === "warning" ? (
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
              )}
              <span>{alertState.message}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="mb-1.5 block text-xs font-semibold text-[#111827]"
              >
                Correo electrónico
              </label>
              <input
                id="login-email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={submitting}
                placeholder="tucorreo@ejemplo.com"
                className="min-h-12 w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 text-base text-[#111827] placeholder:text-[#6B7280]/70 focus:border-[#124696] focus:bg-white focus:ring-2 focus:ring-[#124696]/15 focus:outline-none disabled:opacity-60"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block text-xs font-semibold text-[#111827]"
              >
                Contraseña
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={submitting}
                  placeholder="••••••••"
                  className="min-h-12 w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] py-2.5 pr-12 pl-3.5 text-base text-[#111827] placeholder:text-[#6B7280]/70 focus:border-[#124696] focus:bg-white focus:ring-2 focus:ring-[#124696]/15 focus:outline-none disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={
                    showPassword ? "Ocultar contraseña" : "Mostrar contraseña"
                  }
                  className="absolute top-1/2 right-1 flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-lg text-[#6B7280] transition-colors hover:text-[#111827]"
                >
                  {showPassword ? (
                    <EyeOff className="h-5 w-5" />
                  ) : (
                    <Eye className="h-5 w-5" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#124696] px-4 py-3 text-base font-semibold text-white shadow-xs transition-colors hover:bg-[#0E3A7D] active:scale-[0.99] disabled:opacity-65"
            >
              {submitting && <Loader2 className="h-5 w-5 animate-spin" />}
              <span>{submitting ? "Iniciando sesión..." : "Iniciar sesión"}</span>
            </button>
          </form>

          <div className="mt-6 border-t border-[#E5E7EB] pt-4 text-center">
            <Link
              href="/registro"
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-medium text-[#6B7280] transition-colors hover:text-[#111827]"
            >
              <span>¿Eres jugador nuevo?</span>
              <span className="font-semibold text-[#124696] underline-offset-4 hover:text-[#0E3A7D] hover:underline">
                Crear cuenta
              </span>
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
