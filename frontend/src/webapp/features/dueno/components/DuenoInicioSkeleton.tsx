import { AlertCircle, RefreshCw } from "lucide-react";

export function DuenoInicioSkeleton() {
  return (
    <div className="space-y-5 lg:space-y-6" aria-busy="true" aria-label="Cargando panel del complejo">
      {/* Cabecera proporcional */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <div className="h-7 w-64 animate-pulse rounded-lg bg-slate-200/80 sm:w-80" />
          <div className="h-4 w-44 animate-pulse rounded-md bg-slate-200/60" />
        </div>
        <div className="h-8 w-36 animate-pulse rounded-full bg-slate-200/70" />
      </div>

      {/* Grilla 4 KPIs proporcional */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4 lg:gap-5">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="h-[108px] animate-pulse rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-5"
          >
            <div className="h-3.5 w-24 rounded bg-slate-200/70" />
            <div className="mt-4 h-8 w-28 rounded-lg bg-slate-200/90" />
          </div>
        ))}
      </div>

      {/* Tarjeta principal proporcional */}
      <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <div className="h-5 w-48 animate-pulse rounded bg-slate-200/80" />
          <div className="h-9 w-32 animate-pulse rounded-xl bg-slate-100" />
        </div>
        <div className="space-y-3">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="h-16 animate-pulse rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]"
            />
          ))}
        </div>
      </div>

      {/* Tarjeta suscripción proporcional */}
      <div className="h-[74px] animate-pulse rounded-2xl border border-[#E2E8F0] bg-white p-4" />
    </div>
  );
}

interface DuenoErrorStateProps {
  message: string;
  onRetry: () => void;
  retrying?: boolean;
}

export function DuenoErrorState({
  message,
  onRetry,
  retrying = false,
}: DuenoErrorStateProps) {
  return (
    <section
      role="alert"
      className="rounded-2xl border border-[#FECDD3] bg-white p-6 shadow-[0_1px_3px_rgba(15,23,42,0.04)] sm:p-8"
    >
      <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FFF1F2] text-[#DC2626]">
            <AlertCircle className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-base font-bold text-[#0F172A]">
              No pudimos sincronizar los datos de tu complejo
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-[#475569]">
              {message ||
                "Revisa tu conexión a internet e inténtalo nuevamente."}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onRetry}
          disabled={retrying}
          className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-[#1E40AF] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-65 sm:w-auto"
        >
          <RefreshCw className={`h-4 w-4 ${retrying ? "animate-spin" : ""}`} />
          <span>{retrying ? "Reintentando..." : "Reintentar"}</span>
        </button>
      </div>
    </section>
  );
}
