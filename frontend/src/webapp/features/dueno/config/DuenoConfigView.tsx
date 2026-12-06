"use client";

import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coins,
  FileCheck2,
  Image as ImageIcon,
  LayoutGrid,
  MapPin,
  Rocket,
  ShieldCheck,
  TicketPercent,
  Wallet,
  type LucideIcon,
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
  parseExplicitDuenoConfigTab,
} from "@/webapp/features/dueno/config/configTabs";
import { ConfigUbicacionTab } from "@/webapp/features/dueno/config/ConfigUbicacionTab";
import {
  buildRn03Checklist,
  formatComplejoHeading,
  formatModalidadCobroPill,
} from "@/webapp/features/dueno/lib/duenoInicioHelpers";
import { useSedeActiva } from "@/webapp/features/dueno/sedes/SedeActivaContext";
import type { DuenoComplejoPerfil, DuenoConfigTabId } from "@/webapp/types/dueno";
import type { MisComplejos } from "@/webapp/types/duenoPlan";

export function DuenoConfigSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true">
      <div className="space-y-2">
        <div className="h-7 w-56 animate-pulse rounded-lg bg-slate-200/80" />
        <div className="h-4 w-40 animate-pulse rounded bg-slate-200/60" />
      </div>
      <div className="h-48 w-full animate-pulse rounded-2xl border border-slate-200/80 bg-white md:h-12" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="h-44 animate-pulse rounded-2xl border border-slate-200/80 bg-white md:h-80" />
        <div className="hidden h-80 animate-pulse rounded-2xl border border-slate-200/80 bg-white lg:block" />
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

interface HubRowItem {
  id: DuenoConfigTabId;
  title: string;
  icon: LucideIcon;
  meta: string;
  status?: "ready" | "pending";
}

interface HubGroup {
  title: string;
  items: HubRowItem[];
}

function formatQuotaLabel(
  used: number | undefined,
  max: number | null | undefined,
  singular: string,
  plural: string
): string {
  if (used === undefined) return "";
  if (max != null) return `${used}/${max}`;
  return `${used} ${used === 1 ? singular : plural}`;
}

function buildMobileConfigGroups(
  complejo: DuenoComplejoPerfil,
  resumen: MisComplejos | undefined,
  tabStatus: Partial<Record<DuenoConfigTabId, "ready" | "pending">>
): HubGroup[] {
  const cl = complejo.checklist_publicacion;
  const uso = resumen?.uso_actual;
  const plan = resumen?.plan_actual;

  return [
    {
      title: "Tu complejo",
      items: [
        {
          id: "perfil",
          title: "Perfil y reglas",
          icon: FileCheck2,
          meta: formatModalidadCobroPill(complejo),
          status: tabStatus.perfil,
        },
        {
          id: "ubicacion",
          title: "Ubicación GPS",
          icon: MapPin,
          meta: complejo.distrito?.trim() || "Definir mapa",
          status: tabStatus.ubicacion,
        },
        {
          id: "fotos",
          title: "Fotos",
          icon: ImageIcon,
          meta:
            formatQuotaLabel(
              uso?.fotos_total,
              plan?.max_fotos,
              "foto",
              "fotos"
            ) || "Galería",
        },
      ],
    },
    {
      title: "Canchas y precios",
      items: [
        {
          id: "canchas",
          title: "Canchas",
          icon: LayoutGrid,
          meta:
            plan?.max_canchas != null
              ? `${cl.canchas_activas}/${plan.max_canchas} act.`
              : `${cl.canchas_activas} act.`,
          status: tabStatus.canchas,
        },
        {
          id: "horarios",
          title: "Horarios",
          icon: Clock,
          meta: `${cl.horarios_abiertos} días`,
          status: tabStatus.horarios,
        },
        {
          id: "tarifas",
          title: "Tarifas",
          icon: Coins,
          meta: `${cl.tarifas_activas} activas`,
          status: tabStatus.tarifas,
        },
      ],
    },
    {
      title: "Cobros y equipo",
      items: [
        {
          id: "cobros",
          title: "Métodos de cobro",
          icon: Wallet,
          meta:
            cl.metodos_pago_activos > 0
              ? `${cl.metodos_pago_activos} act.`
              : "Yape, Plin, banco",
          status: tabStatus.cobros,
        },
        {
          id: "cupones",
          title: "Cupones",
          icon: TicketPercent,
          meta:
            formatQuotaLabel(
              uso?.cupones_activos,
              plan?.max_cupones,
              "activo",
              "activos"
            ) || "Promociones",
        },
        {
          id: "recepcionistas",
          title: "Recepcionistas",
          icon: ShieldCheck,
          meta:
            formatQuotaLabel(
              uso?.recepcionistas_activos,
              plan?.max_recepcionistas,
              "activo",
              "activos"
            ) || "Accesos puerta",
        },
      ],
    },
  ];
}

function renderConfigTabContent(
  tabId: DuenoConfigTabId,
  complejo: DuenoComplejoPerfil
) {
  switch (tabId) {
    case "perfil":
      return <ConfigPerfilReglasTab key={complejo.id} complejo={complejo} />;
    case "ubicacion":
      return <ConfigUbicacionTab key={complejo.id} complejo={complejo} />;
    case "fotos":
      return <ConfigFotosTab complejo={complejo} />;
    case "canchas":
      return <ConfigCanchasTab />;
    case "horarios":
      return <ConfigHorariosTab />;
    case "tarifas":
      return <ConfigTarifasTab />;
    case "cobros":
      return <ConfigCobrosTab />;
    case "cupones":
      return <ConfigCuponesTab />;
    case "recepcionistas":
      return (
        <ConfigRecepcionistasTab
          contactoId={complejo.contacto_recepcionista_id}
        />
      );
  }
}

export function DuenoConfigView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const explicitTab = parseExplicitDuenoConfigTab(searchParams.get("tab"));
  const activeTab: DuenoConfigTabId = explicitTab ?? "perfil";

  const { resumen } = useSedeActiva();
  const tabButtonRefs = useRef<
    Partial<Record<DuenoConfigTabId, HTMLButtonElement | null>>
  >({});

  const complejoSwr = useSwrResource(
    DUENO_CACHE_KEYS.complejo,
    getDuenoComplejo
  );

  const handleSelectTab = useCallback(
    (nextTab: DuenoConfigTabId) => {
      router.replace(`/dueno/config?tab=${nextTab}`, { scroll: true });
    },
    [router]
  );

  const handleBackToHub = useCallback(() => {
    router.replace("/dueno/config", { scroll: true });
  }, [router]);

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
  const hubGroups = useMemo(
    () =>
      complejo ? buildMobileConfigGroups(complejo, resumen, tabStatus) : [],
    [complejo, resumen, tabStatus]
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
  const activeTabMeta = DUENO_CONFIG_TABS[activeIndex] ?? DUENO_CONFIG_TABS[0];
  const prevTab = activeIndex > 0 ? DUENO_CONFIG_TABS[activeIndex - 1] : null;
  const nextTab =
    activeIndex >= 0 && activeIndex < DUENO_CONFIG_TABS.length - 1
      ? DUENO_CONFIG_TABS[activeIndex + 1]
      : null;

  const nextPendingStep = checklist.steps.find((s) => !s.ready) ?? null;
  const currentTabStatus = tabStatus[activeTab];

  return (
    <div className="space-y-5">
      {/* =====================================================================
          CABECERA Y TABS DE ESCRITORIO INTACTOS (md: / 1440px)
          ===================================================================== */}
      <header className="hidden space-y-3.5 md:block">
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
          className="overflow-x-auto rounded-2xl border border-slate-200/85 bg-white px-2.5 shadow-[0_1px_2px_rgba(11,34,57,0.03)]"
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
                  className={`relative inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-bold transition-colors focus-visible:ring-2 focus-visible:ring-[#124696]/30 focus-visible:outline-none ${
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
                      <Check
                        className="h-2.5 w-2.5 stroke-[3]"
                        aria-hidden="true"
                      />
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

      {/* =====================================================================
          HUB MÓVIL ESTILO AJUSTES DE iOS (< md, cuando no hay ?tab= explícito)
          ===================================================================== */}
      {explicitTab === null ? (
        <>
          <div className="space-y-4 md:hidden">
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-[#0B2239]">
                Configuración
              </h1>
              <p className="mt-0.5 truncate text-xs font-medium text-slate-500">
                Ajustes operativos y reglas de tu sede
              </p>
            </div>

            {!complejo.publicado && (
              <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="tabular-nums font-bold text-[#0B2239]">
                    Publicación: {checklist.completedCount}/{checklist.totalCount}{" "}
                    listos
                  </span>
                  {checklist.canPublish ? (
                    <Link
                      href="/dueno"
                      className="inline-flex min-h-9 touch-manipulation items-center gap-1 rounded-lg bg-[#16A34A] px-3 text-xs font-bold text-white select-none active:scale-[0.97]"
                    >
                      <Rocket className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Publicar</span>
                    </Link>
                  ) : nextPendingStep ? (
                    <Link
                      href={nextPendingStep.href}
                      className="inline-flex min-h-9 touch-manipulation items-center gap-0.5 text-xs font-bold text-[#124696] select-none active:scale-[0.97]"
                    >
                      <span>Siguiente paso</span>
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  ) : null}
                </div>
                <div
                  aria-hidden="true"
                  className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100"
                >
                  <div
                    className="h-full rounded-full bg-[#16A34A]"
                    style={{ width: `${checklist.progressPercent}%` }}
                  />
                </div>
              </div>
            )}

            {hubGroups.map((group) => (
              <section key={group.title} aria-label={group.title}>
                <h2 className="mb-1.5 px-1 text-xs font-bold tracking-wide text-slate-500 uppercase">
                  {group.title}
                </h2>
                <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
                  {group.items.map((row) => {
                    const Icon = row.icon;
                    return (
                      <li key={row.id}>
                        <button
                          type="button"
                          onClick={() => handleSelectTab(row.id)}
                          className="flex min-h-[56px] w-full touch-manipulation items-center justify-between gap-3 px-4 py-2.5 text-left transition-[background-color,transform] duration-150 ease-out select-none hover:bg-slate-50 active:scale-[0.99] active:bg-slate-100/70 motion-reduce:transform-none"
                        >
                          <span className="flex min-w-0 items-center gap-3">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200/80 bg-[#F8FAFC] text-[#0B2239]">
                              <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                            </span>
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-bold text-[#0B2239]">
                                {row.title}
                              </span>
                              <span className="tabular-nums block truncate text-xs text-slate-500">
                                {row.meta}
                              </span>
                            </span>
                          </span>

                          <span className="flex shrink-0 items-center gap-1.5">
                            {row.status === "ready" ? (
                              <span className="rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[11px] font-bold text-[#16A34A]">
                                Listo
                              </span>
                            ) : row.status === "pending" &&
                              !complejo.publicado ? (
                              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                                Falta
                              </span>
                            ) : null}
                            <ChevronRight
                              className="h-4 w-4 text-slate-400"
                              aria-hidden="true"
                            />
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>

          {/* En escritorio sin ?tab= explícito se muestra Perfil y Reglas como siempre */}
          <div className="hidden md:block">
            {renderConfigTabContent("perfil", complejo)}
          </div>
        </>
      ) : (
        <>
          {/* Barra superior nativa de retorno `‹ Configuración` en móvil (< md) */}
          <div className="space-y-2 border-b border-slate-200/80 pb-3 md:hidden">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleBackToHub}
                className="-ml-2 inline-flex min-h-11 touch-manipulation items-center gap-1 rounded-xl px-2 text-sm font-bold text-[#124696] transition-transform duration-150 ease-out select-none active:scale-[0.97] motion-reduce:transform-none"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                <span>Configuración</span>
              </button>

              {currentTabStatus === "ready" ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-[11px] font-bold text-[#16A34A]">
                  <Check className="h-3 w-3 stroke-[2.8]" aria-hidden="true" />
                  <span>Listo</span>
                </span>
              ) : currentTabStatus === "pending" && !complejo.publicado ? (
                <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                  Falta para publicar
                </span>
              ) : null}
            </div>

            <h1 className="text-xl font-extrabold tracking-tight text-[#0B2239]">
              {activeTabMeta.label}
            </h1>
          </div>

          <div>{renderConfigTabContent(explicitTab, complejo)}</div>
        </>
      )}

      {/* Pie de continuidad: en móvil solo dentro de una sección; en escritorio siempre */}
      <nav
        aria-label="Navegación rápida entre secciones"
        className={`${
          explicitTab === null ? "hidden md:flex" : "flex"
        } items-center justify-between gap-3 border-t border-slate-200/80 pt-4`}
      >
        <button
          type="button"
          onClick={handleBackToHub}
          className="inline-flex min-h-11 touch-manipulation items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 text-xs font-semibold text-[#0B2239] select-none active:scale-[0.97] md:hidden"
        >
          <ChevronLeft className="h-4 w-4 text-slate-500" aria-hidden="true" />
          <span>Configuración</span>
        </button>

        {prevTab ? (
          <button
            type="button"
            onClick={() => handleSelectTab(prevTab.id)}
            className="hidden min-h-11 items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 text-sm font-semibold text-[#0B2239] transition-colors hover:bg-slate-50 md:inline-flex"
          >
            <ArrowLeft
              className="h-3.5 w-3.5 text-slate-500"
              aria-hidden="true"
            />
            <span>{prevTab.label}</span>
          </button>
        ) : (
          <span className="hidden md:inline" />
        )}

        {nextTab ? (
          <button
            type="button"
            onClick={() => handleSelectTab(nextTab.id)}
            className="inline-flex min-h-11 touch-manipulation items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 text-xs font-bold text-[#124696] transition-[background-color,border-color,transform] duration-150 ease-out select-none hover:border-[#124696]/35 hover:bg-[#EFF6FF]/60 active:scale-[0.97] motion-reduce:transform-none sm:text-sm"
          >
            <span className="truncate">Siguiente: {nextTab.label}</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </button>
        ) : (
          <Link
            href="/dueno"
            className="inline-flex min-h-11 touch-manipulation items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 text-xs font-bold text-[#124696] transition-colors select-none hover:bg-[#EFF6FF]/60 active:scale-[0.97] sm:text-sm"
          >
            <span>Volver al resumen</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </Link>
        )}
      </nav>
    </div>
  );
}
