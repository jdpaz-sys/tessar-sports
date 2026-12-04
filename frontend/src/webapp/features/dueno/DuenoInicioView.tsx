"use client";

import { CheckCircle2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  DUENO_CACHE_KEYS,
  getDuenoComplejo,
  getDuenoFotos,
  getDuenoOperativoHoyBundle,
  getDuenoSolicitudesPorValidar,
} from "@/webapp/api/dueno";
import { useSwrResource } from "@/webapp/api/useSwrResource";
import { DuenoEnConfiguracionView } from "@/webapp/features/dueno/components/DuenoEnConfiguracionView";
import {
  DuenoErrorState,
  DuenoInicioSkeleton,
} from "@/webapp/features/dueno/components/DuenoInicioSkeleton";
import { DuenoOperativoView } from "@/webapp/features/dueno/components/DuenoOperativoView";
import { useTransientBanner } from "@/webapp/hooks/useTransientBanner";
import { getTodayIsoDateLima } from "@/webapp/lib/peruFormat";

export function DuenoInicioView() {
  const [nowMs, setNowMs] = useState(Date.now);
  const todayLima = useMemo(() => getTodayIsoDateLima(new Date(nowMs)), [nowMs]);

  useEffect(() => {
    const updateClock = () => setNowMs(Date.now());
    const timer = window.setInterval(updateClock, 10_000);
    window.addEventListener("focus", updateClock);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", updateClock);
    };
  }, []);

  const { feedbackBanner, showTransientBanner } = useTransientBanner(6_000);

  const complejoSwr = useSwrResource(
    DUENO_CACHE_KEYS.complejo,
    getDuenoComplejo
  );

  const isPublicado = complejoSwr.data?.publicado === true;
  const enConfiguracion = complejoSwr.data?.publicado === false;

  const fotosSwr = useSwrResource(DUENO_CACHE_KEYS.fotos, getDuenoFotos, {
    enabled: enConfiguracion,
  });

  const porValidarSwr = useSwrResource(
    DUENO_CACHE_KEYS.porValidar,
    getDuenoSolicitudesPorValidar,
    { enabled: isPublicado }
  );

  const fetchOperativoHoy = useCallback(
    (signal: AbortSignal) => getDuenoOperativoHoyBundle(todayLima, signal),
    [todayLima]
  );

  const operativoHoySwr = useSwrResource(
    DUENO_CACHE_KEYS.operativoHoy(todayLima),
    fetchOperativoHoy,
    { enabled: isPublicado }
  );

  const handleRefreshAll = useCallback(() => {
    void complejoSwr.revalidate();
    if (complejoSwr.data?.publicado === false) {
      void fotosSwr.revalidate();
    }
    if (complejoSwr.data?.publicado === true) {
      void Promise.all([
        porValidarSwr.revalidate(),
        operativoHoySwr.revalidate(),
      ]);
    }
  }, [complejoSwr, fotosSwr, porValidarSwr, operativoHoySwr]);

  const handlePublishedSuccess = useCallback(() => {
    showTransientBanner(
      "Tu complejo se publicó correctamente."
    );
  }, [showTransientBanner]);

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
    porValidarSwr.isValidating ||
    operativoHoySwr.isValidating;

  return (
    <div className="space-y-4">
      {feedbackBanner && (
        <output className="flex items-center gap-2.5 rounded-2xl border border-[#16A34A]/30 bg-[#DCFCE7] px-4 py-3 text-sm font-semibold text-[#16A34A]">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-[#16A34A]" />
          <span>{feedbackBanner}</span>
        </output>
      )}

      {complejoSwr.data.publicado ? (
        <DuenoOperativoView
          complejo={complejoSwr.data}
          nowMs={nowMs}
          porValidarData={porValidarSwr.data}
          porValidarErrorMessage={porValidarSwr.error?.message ?? null}
          operativoHoy={operativoHoySwr.data}
          isLoadingOperativo={operativoHoySwr.isLoading}
          operativoErrorMessage={operativoHoySwr.error?.message ?? null}
          isRefreshing={isRefreshingAny}
          onRefreshAll={handleRefreshAll}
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
