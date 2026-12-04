"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";
import { DUENO_CACHE_KEYS, getDuenoComplejo } from "@/webapp/api/dueno";
import { useSwrResource } from "@/webapp/api/useSwrResource";
import { DuenoErrorState } from "@/webapp/features/dueno/components/DuenoInicioSkeleton";
import { ConfigCanchasTab } from "@/webapp/features/dueno/config/ConfigCanchasTab";
import { ConfigCobrosTab } from "@/webapp/features/dueno/config/ConfigCobrosTab";
import { ConfigCuponesTab } from "@/webapp/features/dueno/config/ConfigCuponesTab";
import { ConfigFotosTab } from "@/webapp/features/dueno/config/ConfigFotosTab";
import { ConfigHorariosTab } from "@/webapp/features/dueno/config/ConfigHorariosTab";
import { ConfigPerfilReglasTab } from "@/webapp/features/dueno/config/ConfigPerfilReglasTab";
import { ConfigRecepcionistasTab } from "@/webapp/features/dueno/config/ConfigRecepcionistasTab";
import { ConfigTarifasTab } from "@/webapp/features/dueno/config/ConfigTarifasTab";
import {
  DUENO_CONFIG_TABS,
  parseDuenoConfigTab,
} from "@/webapp/features/dueno/config/configTabs";
import { ConfigUbicacionTab } from "@/webapp/features/dueno/config/ConfigUbicacionTab";
import { formatComplejoHeading } from "@/webapp/features/dueno/lib/duenoInicioHelpers";
import type { DuenoConfigTabId } from "@/webapp/types/dueno";

export function DuenoConfigSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <div className="h-7 w-64 animate-pulse rounded-lg bg-[#E5E7EB]" />
          <div className="h-4 w-44 animate-pulse rounded bg-[#E5E7EB]/70" />
        </div>
        <div className="h-8 w-36 animate-pulse rounded-full bg-slate-100" />
      </div>
      <div className="h-12 w-full animate-pulse rounded-2xl border border-[#E5E7EB] bg-white" />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="h-80 animate-pulse rounded-2xl border border-[#E5E7EB] bg-white" />
        <div className="h-80 animate-pulse rounded-2xl border border-[#E5E7EB] bg-white" />
      </div>
    </div>
  );
}

export function DuenoConfigView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeTab = parseDuenoConfigTab(searchParams.get("tab"));

  const complejoSwr = useSwrResource(
    DUENO_CACHE_KEYS.complejo,
    getDuenoComplejo
  );

  const handleSelectTab = useCallback(
    (nextTab: DuenoConfigTabId) => {
      router.replace(`/dueno/config?tab=${nextTab}`, { scroll: false });
    },
    [router]
  );

  if (complejoSwr.isLoading) {
    return <DuenoConfigSkeleton />;
  }

  if (!complejoSwr.data) {
    return (
      <DuenoErrorState
        message={
          complejoSwr.error?.message ??
          "No se pudo cargar la configuración de tu complejo deportivo."
        }
        onRetry={() => {
          void complejoSwr.revalidate();
        }}
        retrying={complejoSwr.isValidating}
      />
    );
  }

  const complejo = complejoSwr.data;
  const heading = formatComplejoHeading(complejo);

  return (
    <div className="space-y-5">
      <header className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <Link
              href="/dueno"
              className="mb-1 inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-[#124696] transition-colors hover:text-[#0E3A7D]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Volver al resumen del complejo</span>
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-[#111827] sm:text-3xl">
              Configuración del complejo
            </h1>
            <p className="mt-0.5 truncate text-sm font-medium text-[#6B7280]">
              {heading.fullTitle}
            </p>
          </div>

          {complejo.publicado ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#16A34A]/30 bg-[#DCFCE7] px-3 py-1.5 text-xs font-bold text-[#16A34A]">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-[#16A34A]"
              />
              <span>Publicado</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-slate-500"
              />
              <span>En configuración</span>
            </span>
          )}
        </div>

        <nav
          aria-label="Secciones de configuración del complejo"
          className="-mx-4 overflow-x-auto border-b border-[#E5E7EB] bg-white px-4 sm:mx-0 sm:rounded-t-2xl sm:border sm:px-3"
        >
          <div role="tablist" className="flex min-w-max items-center gap-1">
            {DUENO_CONFIG_TABS.map((tabItem) => {
              const selected = activeTab === tabItem.id;
              return (
                <button
                  key={tabItem.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => handleSelectTab(tabItem.id)}
                  className={`relative inline-flex min-h-11 shrink-0 items-center gap-1.5 px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                    selected
                      ? "text-[#124696]"
                      : "text-[#6B7280] hover:text-[#111827]"
                  }`}
                >
                  <span>{tabItem.label}</span>
                  {selected && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-2 bottom-0 h-0.5 rounded-t-full bg-[#124696]"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      </header>

      <div>
        {activeTab === "perfil" && (
          <ConfigPerfilReglasTab key={complejo.id} complejo={complejo} />
        )}
        {activeTab === "ubicacion" && (
          <ConfigUbicacionTab key={complejo.id} complejo={complejo} />
        )}
        {activeTab === "fotos" && <ConfigFotosTab />}
        {activeTab === "canchas" && <ConfigCanchasTab />}
        {activeTab === "horarios" && <ConfigHorariosTab />}
        {activeTab === "tarifas" && <ConfigTarifasTab />}
        {activeTab === "cobros" && <ConfigCobrosTab />}
        {activeTab === "cupones" && <ConfigCuponesTab />}
        {activeTab === "recepcionistas" && <ConfigRecepcionistasTab contactoId={complejo.contacto_recepcionista_id} />}
      </div>
    </div>
  );
}
