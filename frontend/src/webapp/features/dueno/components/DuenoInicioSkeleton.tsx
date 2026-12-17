import { AlertCircle, RefreshCw } from "lucide-react";

export function DuenoDashboardDataSkeleton() {
  return (
    <div className="grid min-h-40 gap-5 rounded-[1.25rem] border border-slate-200 bg-white p-5 sm:grid-cols-2" aria-busy="true">
      <p role="status" className="sr-only">Cargando indicadores económicos y operativos…</p>
      {[0, 1].map((item) => (
        <div key={item} className="space-y-3 motion-safe:animate-pulse" aria-hidden="true">
          <div className="h-5 w-36 rounded bg-slate-200" />
          <div className="h-12 rounded-lg bg-slate-100" />
        </div>
      ))}
    </div>
  );
}

export function DuenoInicioSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Cargando panel del complejo">
      <div className="space-y-2 pt-1 motion-safe:animate-pulse" aria-hidden="true">
        <div className="h-4 w-32 rounded bg-slate-200" />
        <div className="h-8 w-56 rounded-lg bg-slate-200" />
      </div>
      <div className="h-56 rounded-[1.25rem] border border-slate-200/85 bg-[#F4F8FD] p-4 sm:h-52 sm:p-6 motion-safe:animate-pulse" aria-hidden="true">
        <div className="h-5 w-36 rounded bg-slate-200" />
        <div className="mt-5 h-12 w-44 rounded-lg bg-[#DCE8F5]" />
        <div className="mt-5 h-10 w-28 rounded-lg bg-slate-200/70" />
      </div>
      <DuenoDashboardDataSkeleton />
    </div>
  );
}

interface DuenoErrorStateProps {
  title?: string;
  message: string;
  onRetry: () => void;
  retrying?: boolean;
}

export function DuenoErrorState({
  title = "No pudimos sincronizar los datos de tu complejo",
  message,
  onRetry,
  retrying = false,
}: DuenoErrorStateProps) {
  return (
    <section
      role="alert"
      className="rounded-2xl border border-[#FECDD3] bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] sm:p-7"
    >
      <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FFF1F2] text-[#DC2626]">
            <AlertCircle className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-bold text-[#0F172A]">
              {title}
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
          className="inline-flex min-h-11 w-full shrink-0 touch-manipulation items-center justify-center gap-2 rounded-xl bg-[#124696] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#0B2239] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696] disabled:opacity-65 sm:w-auto"
        >
          <RefreshCw
            className={`h-4 w-4 ${retrying ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          <span>{retrying ? "Reintentando…" : "Reintentar"}</span>
        </button>
      </div>
    </section>
  );
}
