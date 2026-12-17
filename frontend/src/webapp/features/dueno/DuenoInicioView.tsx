"use client";

import { CheckCircle2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  DUENO_CACHE_KEYS,
  getDuenoComplejo,
  getDuenoDashboard,
  getDuenoFotos,
  invalidateDuenoResources,
} from "@/webapp/api/dueno";
import { useSwrResource } from "@/webapp/api/useSwrResource";
import { DuenoEnConfiguracionView } from "@/webapp/features/dueno/components/DuenoEnConfiguracionView";
import {
  DuenoErrorState,
  DuenoInicioSkeleton,
} from "@/webapp/features/dueno/components/DuenoInicioSkeleton";
import { DuenoOperativoView } from "@/webapp/features/dueno/components/DuenoOperativoView";
import { useTransientBanner } from "@/webapp/hooks/useTransientBanner";
import { getDaysRemainingLima, getTodayIsoDateLima } from "@/webapp/lib/peruFormat";
import type { DuenoDashboardQuery } from "@/webapp/types/dueno";

const DEFAULT_DASHBOARD_QUERY: DuenoDashboardQuery = { periodo: "mes" };

export function DuenoInicioView() {
  const [nowMs, setNowMs] = useState(Date.now);
  const [dashboardQuery, setDashboardQuery] = useState<DuenoDashboardQuery>(
    DEFAULT_DASHBOARD_QUERY
  );

  const { feedbackBanner, showTransientBanner } = useTransientBanner(6_000);

  const complejoSwr = useSwrResource(
    DUENO_CACHE_KEYS.complejo,
    getDuenoComplejo
  );
  const vencimiento = complejoSwr.data?.suscripcion_vence_at;

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      const hoy = getTodayIsoDateLima(now);
      const vigencia = getDaysRemainingLima(vencimiento, now);
      setNowMs((previous) => {
        const before = new Date(previous);
        const sameDay = getTodayIsoDateLima(before) === hoy;
        const sameExpiry = getDaysRemainingLima(vencimiento, before) === vigencia;
        return sameDay && sameExpiry ? previous : now.getTime();
      });
    };
    updateClock();
    const timer = window.setInterval(updateClock, 15_000);
    window.addEventListener("focus", updateClock);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", updateClock);
    };
  }, [vencimiento]);

  const isPublicado = complejoSwr.data?.publicado === true;
  const enConfiguracion = complejoSwr.data?.publicado === false;

  const fotosSwr = useSwrResource(DUENO_CACHE_KEYS.fotos, getDuenoFotos, {
    enabled: enConfiguracion,
  });

  const fetchDashboard = useCallback(
    (signal: AbortSignal) => getDuenoDashboard(dashboardQuery, signal),
    [dashboardQuery]
  );

  const dashboardSwr = useSwrResource(
    DUENO_CACHE_KEYS.dashboard(dashboardQuery),
    fetchDashboard,
    { enabled: isPublicado }
  );
  const { revalidate: revalidateDashboard } = dashboardSwr;
  const fechaLima = getTodayIsoDateLima(new Date(nowMs));
  const fechaAnterior = useRef(fechaLima);

  useEffect(() => {
    if (fechaAnterior.current === fechaLima) return;
    fechaAnterior.current = fechaLima;
    void revalidateDashboard();
  }, [fechaLima, revalidateDashboard]);

  const handleRefreshAll = useCallback(() => {
    void complejoSwr.revalidate();
    if (complejoSwr.data?.publicado === false) {
      void fotosSwr.revalidate();
    }
    if (complejoSwr.data?.publicado === true) {
      invalidateDuenoResources(DUENO_CACHE_KEYS.porValidar);
      invalidateDuenoResources("dueno:operativo:");
    }
  }, [complejoSwr, fotosSwr]);

  const handlePublishedSuccess = useCallback(() => {
    showTransientBanner("Tu complejo se publicó correctamente.");
  }, [showTransientBanner]);

  const handleOperationSuccess = useCallback(
    (message: string) => {
      showTransientBanner(message);
    },
    [showTransientBanner]
  );

  if (complejoSwr.isLoading) {
    return <DuenoInicioSkeleton />;
  }

  if (!complejoSwr.data) {
    return (
      <DuenoErrorState
        message={
          complejoSwr.error?.message ??
          "No se pudo obtener la información de tu complejo deportivo."
        }
        onRetry={() => {
          void complejoSwr.revalidate();
        }}
        retrying={complejoSwr.isValidating}
      />
    );
  }

  const isRefreshingAny =
    complejoSwr.isValidating ||
    fotosSwr.isValidating ||
    dashboardSwr.isValidating;

  return (
    <div className="space-y-4">
      {feedbackBanner && (
        <output className="flex items-center gap-2.5 rounded-2xl border border-[#16A34A]/30 bg-[#DCFCE7] px-4 py-3 text-sm font-semibold text-[#16A34A]">
          <CheckCircle2
            className="h-5 w-5 shrink-0 text-[#16A34A]"
            aria-hidden="true"
          />
          <span>{feedbackBanner}</span>
        </output>
      )}

      {complejoSwr.data.publicado ? (
        <DuenoOperativoView
          complejo={complejoSwr.data}
          nowMs={nowMs}
          query={dashboardQuery}
          onChangeQuery={setDashboardQuery}
          dashboardData={dashboardSwr.data}
          isLoadingDashboard={dashboardSwr.isLoading}
          isValidatingDashboard={dashboardSwr.isValidating}
          dashboardErrorMessage={dashboardSwr.error?.message ?? null}
          isRefreshing={isRefreshingAny}
          onRefreshAll={handleRefreshAll}
          onRefreshDashboard={revalidateDashboard}
          onOperationSuccess={handleOperationSuccess}
        />
      ) : (
        <DuenoEnConfiguracionView
          complejo={complejoSwr.data}
          fotosCount={fotosSwr.data?.length ?? 0}
          fotosLoaded={fotosSwr.data !== undefined}
          fotosErrorMessage={fotosSwr.error?.message ?? null}
          isRefreshing={isRefreshingAny}
          onRefreshAll={handleRefreshAll}
          onPublishedSuccess={handlePublishedSuccess}
        />
      )}
    </div>
  );
}
