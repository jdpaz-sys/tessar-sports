"use client";

import Link from "next/link";
import { useSedeActiva } from "@/webapp/features/dueno/sedes/SedeActivaContext";
import { ApiClientError } from "@/webapp/types/api";

const QUOTAS = {
  LIMITE_PLAN_CANCHAS: { limit: "max_canchas", usage: "canchas_activas", label: "canchas activas" },
  LIMITE_PLAN_FOTOS: { limit: "max_fotos", usage: "fotos_total", label: "fotos de galería" },
  LIMITE_PLAN_CUPONES: { limit: "max_cupones", usage: "cupones_activos", label: "cupones activos", excluded: "cupones" },
  RECEPCIONISTAS_LIMITE: { limit: "max_recepcionistas", usage: "recepcionistas_activos", label: "recepcionistas activos", excluded: "recepcionistas" },
} as const;

type QuotaCode = keyof typeof QUOTAS;

export function usePlanQuota(code: QuotaCode) {
  const { resumen } = useSedeActiva();
  if (!resumen) return undefined;

  const definition = QUOTAS[code];
  const { plan_actual, uso_actual } = resumen;
  // Sin plan asignado, solo recepción conserva un tope en el backend.
  const limit = plan_actual ? plan_actual[definition.limit] : code === "RECEPCIONISTAS_LIMITE" ? 2 : null;
  const used = uso_actual[definition.usage];
  return {
    label: definition.label,
    limit,
    used,
    reached: limit !== null && used >= limit,
    excluded: "excluded" in definition ? definition.excluded : undefined,
  };
}

function ImprovePlanLink() {
  return (
    <Link href="/dueno/plan" className="inline-flex min-h-11 items-center font-bold text-[#124696] underline underline-offset-4">
      Mejorar plan
    </Link>
  );
}

export function PlanQuotaBanner({ quota }: { quota: ReturnType<typeof usePlanQuota> }) {
  if (!quota) return null;

  return (
    <div
      role="status"
      className={`flex min-h-11 flex-wrap items-center justify-between gap-x-3 rounded-xl border px-3 text-sm text-[#0B2239] ${
        quota.reached ? "border-[#F59E0B] bg-amber-50" : "border-slate-200 bg-slate-50"
      }`}
    >
      <div className="py-2">
        <p className="font-semibold tabular-nums">
          {quota.limit === null ? `${quota.used} ${quota.label} · Ilimitado` : `${quota.used} / ${quota.limit} ${quota.label}`}
        </p>
        {quota.reached && (
          <p className="text-xs">
            {quota.limit === 0 && quota.excluded
              ? `Tu plan actual no incluye ${quota.excluded}.`
              : "Alcanzaste el límite de tu plan."}
          </p>
        )}
      </div>
      {quota.reached && <ImprovePlanLink />}
    </div>
  );
}

export function planQuotaError(error: unknown) {
  if (!(error instanceof ApiClientError) || error.status !== 422 || !Object.hasOwn(QUOTAS, error.code)) {
    return undefined;
  }
  const { label } = QUOTAS[error.code as QuotaCode];
  return (
    <>
      Alcanzaste el límite de {label} de tu plan. {error.message} <ImprovePlanLink />
    </>
  );
}
