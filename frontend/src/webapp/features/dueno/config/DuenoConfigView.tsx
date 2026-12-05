"use client";

import {
  ArrowLeft,
  ArrowRight,
  Check,
  Rocket,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef } from "react";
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
import {
  buildRn03Checklist,
  formatComplejoHeading,
} from "@/webapp/features/dueno/lib/duenoInicioHelpers";
import type { DuenoComplejoPerfil, DuenoConfigTabId } from "@/webapp/types/dueno";

export function DuenoConfigSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <div className="h-7 w-64 animate-pulse rounded-lg bg-slate-200/80" />
          <div className="h-4 w-44 animate-pulse rounded bg-slate-200/60" />
        </div>
        <div className="h-8 w-36 animate-pulse rounded-full bg-slate-100" />
      </div>
      <div className="h-12 w-full animate-pulse rounded-2xl border border-slate-200/80 bg-white" />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="h-80 animate-pulse rounded-2xl border border-slate-200/80 bg-white" />
        <div className="h-80 animate-pulse rounded-2xl border border-slate-200/80 bg-white" />
      </div>
    </div>
  );
}

function getTabStatusMap(
  complejo: DuenoComplejoPerfil
): Partial<Record<DuenoConfigTabId, "ready" | "pending">> {
  const cl = complejo.checklist_publicacion;
  const missing = new Set(cl.requisitos_faltantes.map((r) => r.codigo));

  const perfilReady =
    Boolean(complejo.terminos_reserva?.trim()) &&
    !missing.has("TERMINOS_RESERVA_REQUERIDOS") &&
    !missing.has("ADELANTO_INVALIDO");

  const ubicacionReady =
    complejo.lat !== null &&
    complejo.lng !== null &&
    Boolean(complejo.direccion_escrita?.trim()) &&
    !missing.has("UBICACION_REQUERIDA") &&
    !missing.has("DIRECCION_REQUERIDA");

  const canchasReady =
    cl.canchas_activas >= 1 && !missing.has("CANCHA_ACTIVA_REQUERIDA");
  const horariosReady =
    cl.horarios_abiertos >= 1 && !missing.has("HORARIO_ABIERTO_REQUERIDO");
  const tarifasReady =
    cl.tarifas_activas >= 1 && !missing.has("TARIFA_ACTIVA_REQUERIDA");

  const requiresCobros =
    complejo.modalidad_pago === "CON_ADELANTO" ||
    complejo.exigir_adelanto_si_4_faltas;
  const cobrosReady =
    cl.metodos_pago_activos >= 1 &&
    !missing.has("METODO_PAGO_ACTIVO_REQUERIDO");

  return {
    perfil: perfilReady ? "ready" : "pending",
    ubicacion: ubicacionReady ? "ready" : "pending",
    canchas: canchasReady ? "ready" : "pending",
    horarios: horariosReady ? "ready" : "pending",
    tarifas: tarifasReady ? "ready" : "pending",
    ...(requiresCobros ? { cobros: cobrosReady ? "ready" : "pending" } : {}),
  };
}

export function DuenoConfigView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeTab = parseDuenoConfigTab(searchParams.get("tab"));
  const tabButtonRefs = useRef<
    Partial<Record<DuenoConfigTabId, HTMLButtonElement | null>>
  >({});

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

  useEffect(() => {
    const activeBtn = tabButtonRefs.current[activeTab];
    activeBtn?.scrollIntoView({
      inline: "center",
      block: "nearest",
      behavior: "smooth",
    });
  }, [activeTab]);

  const complejo = complejoSwr.data;
  const checklist = useMemo(
    () => (complejo ? buildRn03Checklist(complejo) : null),
    [complejo]
  );
  const tabStatus = useMemo(
    () => (complejo ? getTabStatusMap(complejo) : {}),
    [complejo]
  );

  if (complejoSwr.isLoading) {
    return <DuenoConfigSkeleton />;
  }

  if (!complejo || !checklist) {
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

  const heading = formatComplejoHeading(complejo);
  const activeIndex = DUENO_CONFIG_TABS.findIndex((t) => t.id === activeTab);
  const prevTab = activeIndex > 0 ? DUENO_CONFIG_TABS[activeIndex - 1] : null;
  const nextTab =
    activeIndex >= 0 && activeIndex < DUENO_CONFIG_TABS.length - 1
      ? DUENO_CONFIG_TABS[activeIndex + 1]
      : null;

  const nextPendingStep = checklist.steps.find((s) => !s.ready) ?? null;

  return (
    <div className="space-y-5">
      <header className="space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <Link
              href="/dueno"
              className="mb-1 inline-flex min-h-10 items-center gap-1.5 text-xs font-semibold text-[#124696] transition-colors hover:text-[#0E3A7D]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Volver al resumen del complejo</span>
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-[#0B2239] sm:text-3xl">
              Configuración del complejo
            </h1>
            <p className="mt-0.5 truncate text-sm font-medium text-slate-600">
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

        {/* Franja guía de publicación cuando la sede aún está En configuración */}
        {!complejo.publicado && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/85 bg-white px-4 py-3 shadow-[0_1px_2px_rgba(11,34,57,0.03)]">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[#0B2239]">
                    Progreso para publicar:{" "}
                    <span className="tabular-nums text-[#16A34A]">
                      {checklist.completedCount}/{checklist.totalCount}
                    </span>{" "}
                    pasos obligatorios
                  </span>
                  <span className="tabular-nums hidden font-bold text-slate-500 sm:inline">
                    {checklist.progressPercent}%
                  </span>
                </div>
                <div
                  aria-hidden="true"
                  className="mt-1.5 h-1.5 w-full max-w-md overflow-hidden rounded-full bg-slate-100"
                >
                  <div
                    className="h-full rounded-full bg-[#16A34A] transition-all duration-200 motion-reduce:transition-none"
                    style={{ width: `${checklist.progressPercent}%` }}
                  />
                </div>
              </div>
            </div>

            {checklist.canPublish ? (
              <Link
                href="/dueno"
                className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#16A34A] px-3.5 py-2 text-xs font-bold text-white shadow-2xs transition-colors hover:bg-[#15803D]"
              >
                <Rocket className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Publicar complejo ahora</span>
              </Link>
            ) : nextPendingStep ? (
              <Link
                href={nextPendingStep.href}
                className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-xl border border-[#124696]/25 bg-[#EFF6FF] px-3 py-1.5 text-xs font-bold text-[#124696] transition-colors hover:bg-blue-100/70"
              >
                <span>Siguiente pendiente: {nextPendingStep.title}</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </Link>
            ) : null}
          </div>
        )}

        <nav
          aria-label="Secciones de configuración del complejo"
          className="-mx-4 overflow-x-auto border-y border-slate-200/85 bg-white px-4 sm:mx-0 sm:rounded-2xl sm:border sm:px-2.5 sm:shadow-[0_1px_2px_rgba(11,34,57,0.03)]"
        >
          <div role="tablist" className="flex min-w-max items-center gap-1 py-1">
            {DUENO_CONFIG_TABS.map((tabItem) => {
              const selected = activeTab === tabItem.id;
              const status = tabStatus[tabItem.id];
              return (
                <button
                  key={tabItem.id}
                  ref={(el) => {
                    tabButtonRefs.current[tabItem.id] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => handleSelectTab(tabItem.id)}
                  className={`relative inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors focus-visible:ring-2 focus-visible:ring-[#124696]/30 focus-visible:outline-none sm:text-sm ${
                    selected
                      ? "bg-[#EFF6FF] text-[#124696]"
                      : "text-slate-600 hover:bg-slate-50 hover:text-[#0B2239]"
                  }`}
                >
                  <span>{tabItem.label}</span>
                  {status === "ready" ? (
                    <span
                      aria-label="Completado"
                      className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#DCFCE7] text-[#16A34A]"
                    >
                      <Check className="h-2.5 w-2.5 stroke-[3]" aria-hidden="true" />
                    </span>
                  ) : status === "pending" && !complejo.publicado ? (
                    <span
                      aria-label="Pendiente para publicar"
                      className="h-2 w-2 rounded-full bg-[#F59E0B]"
                    />
                  ) : null}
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
        {activeTab === "recepcionistas" && (
          <ConfigRecepcionistasTab
            contactoId={complejo.contacto_recepcionista_id}
          />
        )}
      </div>

      {/* Continuidad fluida entre pestañas en móvil y escritorio */}
      <nav
        aria-label="Navegación rápida entre secciones"
        className="flex items-center justify-between gap-3 border-t border-slate-200/80 pt-4"
      >
        {prevTab ? (
          <button
            type="button"
            onClick={() => handleSelectTab(prevTab.id)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 text-xs font-semibold text-[#0B2239] transition-colors hover:bg-slate-50 sm:text-sm"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <span>{prevTab.label}</span>
          </button>
        ) : (
          <span />
        )}

        {nextTab ? (
          <button
            type="button"
            onClick={() => handleSelectTab(nextTab.id)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 text-xs font-bold text-[#124696] transition-colors hover:border-[#124696]/35 hover:bg-[#EFF6FF]/60 sm:text-sm"
          >
            <span>Siguiente: {nextTab.label}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : (
          <Link
            href="/dueno"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 text-xs font-bold text-[#124696] transition-colors hover:bg-[#EFF6FF]/60 sm:text-sm"
          >
            <span>Volver al resumen</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        )}
      </nav>
    </div>
  );
}
