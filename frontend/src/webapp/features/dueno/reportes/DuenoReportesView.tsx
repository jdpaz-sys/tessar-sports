"use client";

import { CalendarRange, Download, LockKeyhole } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { comprobarSedeReportes, exportarResumenReportes, getResumenReportes } from "@/webapp/api/duenoReportes";
import { useSedeActiva } from "@/webapp/features/dueno/sedes/SedeActivaContext";
import { formatDateLima } from "@/webapp/lib/peruFormat";
import { ApiClientError, isAbortError } from "@/webapp/types/api";
import type { SedeDueno } from "@/webapp/types/duenoPlan";
import type { RangoReportes, ResumenReportes } from "@/webapp/types/duenoReportes";
import { cardClass, periodoVacio, ResumenReportesPanel, ResumenSkeleton } from "./ResumenReportesPanel";
import { describirErrorReportes, esNivelReportes, NIVELES, PRESETS, rangoPreset, validarRango, type Preset } from "./reportesPeriodo";

type Politica = Pick<ResumenReportes, "nivel_reportes" | "max_dias_rango" | "permite_exportar_reportes">;

const secondaryButton = "inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-[#124696] hover:bg-blue-50";
const primaryButton = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#124696] px-4 text-sm font-semibold text-white hover:bg-[#0B2239] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600";
const dateInput = "mt-1 min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 text-base text-[#0B2239] md:text-sm";

export function DuenoReportesView() {
  const { sedeActiva } = useSedeActiva();
  const searchParams = useSearchParams();
  const desde = searchParams.get("desde");
  const hasta = searchParams.get("hasta");
  return sedeActiva ? (
    <ReportesSede key={JSON.stringify([sedeActiva.id, desde, hasta])} sede={sedeActiva} desde={desde} hasta={hasta} />
  ) : null;
}

function resolverPeriodoInicialReportes(
  desdeUrl: string | null,
  hastaUrl: string | null
): { rango: RangoReportes; preset: Preset | undefined } {
  if (desdeUrl && hastaUrl) {
    const candidato = { desde: desdeUrl, hasta: hastaUrl };
    if (!validarRango(candidato, NIVELES.COMPLETO.maxDias)) {
      const coincidencia = PRESETS.find(({ id }) => {
        const ref = rangoPreset(id);
        return ref.desde === desdeUrl && ref.hasta === hastaUrl;
      });
      return { rango: candidato, preset: coincidencia?.id };
    }
  }
  return { rango: rangoPreset("mes"), preset: "mes" };
}

function ReportesSede({ sede, desde, hasta }: { sede: SedeDueno; desde: string | null; hasta: string | null }) {
  const { resumen, actualizarResumen } = useSedeActiva();
  const nivelContexto = resumen?.plan_actual?.nivel_reportes;
  const permiteExportar = resumen?.plan_actual?.permite_exportar_reportes;
  const clavePlan = `${nivelContexto}:${permiteExportar}`;
  const [inicial] = useState(() => resolverPeriodoInicialReportes(desde, hasta));
  const [politica, setPolitica] = useState<{ clave: string; datos: Politica }>();
  const [consulta, setConsulta] = useState(() => ({ rango: inicial.rango, intento: 0 }));
  const [fechas, setFechas] = useState(inicial.rango);
  const [error, setError] = useState<string>();
  const [preset, setPreset] = useState<Preset | undefined>(inicial.preset);
  const politicaVigente = politica?.clave === clavePlan ? politica.datos : undefined;
  const nivel = politicaVigente?.nivel_reportes ?? (esNivelReportes(nivelContexto) ? nivelContexto : undefined);
  const maxDias = politicaVigente?.max_dias_rango ?? (nivel ? NIVELES[nivel].maxDias : 366);
  // Go mide el tramo entre extremos para Básico/Estándar, y el intervalo inclusivo para Completo.
  const maxFechas = nivel && nivel !== "COMPLETO" ? maxDias + 1 : maxDias;

  const registrarPolitica = useCallback((datos: Politica) => {
    setPolitica({ clave: clavePlan, datos });
    if (nivelContexto !== undefined &&
      (nivelContexto !== datos.nivel_reportes || permiteExportar !== datos.permite_exportar_reportes)) {
      void actualizarResumen();
    }
  }, [actualizarResumen, clavePlan, nivelContexto, permiteExportar]);

  function aplicar(rango: RangoReportes, nuevoPreset?: Preset) {
    const problema = validarRango(rango, maxFechas);
    setError(problema);
    if (problema) return;
    setFechas(rango);
    setPreset(nuevoPreset);
    setConsulta((anterior) => ({ rango, intento: anterior.intento + 1 }));
  }

  function aplicarPersonalizado(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    aplicar(fechas);
  }

  const errorPlan = validarRango(consulta.rango, maxFechas);

  return (
    <div className="space-y-5 tabular-nums">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-[#0B2239] sm:text-3xl">Reportes</h1>
          <p className="mt-1 text-sm text-slate-600">Cobros y actividad de <strong className="break-words font-semibold">{sede.nombre}</strong>.</p>
        </div>
        {nivel && (
          <span className="rounded-full border border-blue-100 bg-blue-50 px-3 py-1 text-xs font-semibold text-[#124696]">
            Reportes · {NIVELES[nivel].label}
          </span>
        )}
      </header>

      <section aria-labelledby="periodo-reportes" className={`${cardClass} p-4 sm:p-5`}>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <h2 id="periodo-reportes" className="flex items-center gap-2 font-semibold text-[#0B2239]">
            <CalendarRange size={18} className="text-[#124696]" aria-hidden="true" />
            Período del reporte
          </h2>
          <p className="text-xs text-slate-600">Hora de Lima · Hasta {maxFechas} fechas calendario</p>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap" role="group" aria-label="Períodos rápidos">
          {PRESETS.map(({ id, label }) => (
            <button key={id} type="button" aria-pressed={preset === id}
              className={`${secondaryButton} aria-pressed:border-[#124696] aria-pressed:bg-blue-50`}
              onClick={() => aplicar(rangoPreset(id), id)}>
              {label}
            </button>
          ))}
        </div>
        <form noValidate onSubmit={aplicarPersonalizado} className="mt-4">
          <div className="grid grid-cols-2 items-end gap-2 sm:flex sm:flex-wrap sm:gap-3">
            <label className="min-w-0 text-xs font-semibold text-slate-700">
              Desde
              <input type="date" required value={fechas.desde} className={dateInput} aria-invalid={Boolean(error)}
                aria-describedby={error ? "error-periodo-reportes" : undefined}
                onChange={(event) => { setFechas({ ...fechas, desde: event.target.value }); setError(undefined); }} />
            </label>
            <label className="min-w-0 text-xs font-semibold text-slate-700">
              Hasta
              <input type="date" required value={fechas.hasta} className={dateInput} aria-invalid={Boolean(error)}
                aria-describedby={error ? "error-periodo-reportes" : undefined}
                onChange={(event) => { setFechas({ ...fechas, hasta: event.target.value }); setError(undefined); }} />
            </label>
            <button type="submit" className={`${secondaryButton} col-span-2`}>Aplicar fechas</button>
          </div>
          {error && <p id="error-periodo-reportes" role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
        </form>
      </section>

      {errorPlan ? (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          El período supera el límite del plan vigente. {errorPlan}
        </p>
      ) : (
        <ResultadoPeriodo key={`${clavePlan}:${consulta.intento}`} sede={sede} rango={consulta.rango}
          permiteExportar={permiteExportar === true} registrarPolitica={registrarPolitica}
          actualizarPlan={actualizarResumen} reintentar={() => aplicar(consulta.rango, preset)} />
      )}
    </div>
  );
}

function ResultadoPeriodo({ sede, rango, permiteExportar, registrarPolitica, actualizarPlan, reintentar }: {
  sede: SedeDueno;
  rango: RangoReportes;
  permiteExportar: boolean;
  registrarPolitica: (datos: Politica) => void;
  actualizarPlan: () => Promise<void>;
  reintentar: () => void;
}) {
  const [resultado, setResultado] = useState<{ resumen: ResumenReportes } | { error: string }>();
  const [exportando, setExportando] = useState(false);
  const [exportacionBloqueada, setExportacionBloqueada] = useState(false);
  const [verAviso, setVerAviso] = useState(false);
  const [feedback, setFeedback] = useState<{ texto: string; error?: boolean }>();
  const descarga = useRef<AbortController | null>(null);
  const resumen = resultado && "resumen" in resultado ? resultado.resumen : undefined;
  const bloqueado = !permiteExportar || resumen?.permite_exportar_reportes === false || exportacionBloqueada;
  const sedeId = sede.id;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    void getResumenReportes(sedeId, rango, signal).then((datos) => {
      if (signal.aborted) return;
      registrarPolitica(datos);
      setResultado({ resumen: datos });
    }).catch((fallo: unknown) => {
      if (signal.aborted || isAbortError(fallo)) return;
      setResultado({ error: describirErrorReportes(fallo, "No se pudo cargar el reporte. Intenta nuevamente.") });
      if (fallo instanceof ApiClientError && fallo.code === "LIMITE_PLAN_REPORTES") void actualizarPlan();
    });

    return () => {
      controller.abort();
      descarga.current?.abort();
    };
  }, [actualizarPlan, rango, registrarPolitica, sedeId]);

  async function exportar() {
    if (bloqueado) {
      setVerAviso((visible) => !visible);
      return;
    }
    if (!resumen || descarga.current) return;
    if (periodoVacio(resumen)) {
      setFeedback({ texto: "El período no tiene reservas ni movimientos para exportar." });
      return;
    }

    const controller = new AbortController();
    descarga.current = controller;
    setExportando(true);
    setFeedback(undefined);
    try {
      const { signal } = controller;
      const blob = await exportarResumenReportes(sedeId, rango, signal);
      comprobarSedeReportes(sedeId, signal);
      const slug = sede.slug.toLowerCase().replace(/[^a-z0-9-]+/g, "-").slice(0, 64) || "sede";
      const enlace = document.createElement("a");
      const url = URL.createObjectURL(blob);
      try {
        enlace.href = url;
        enlace.download = `reporte-${slug}-${rango.desde}_${rango.hasta}.csv`;
        document.body.append(enlace);
        enlace.click();
      } finally {
        enlace.remove();
        URL.revokeObjectURL(url);
      }
      setFeedback({ texto: "Descarga CSV iniciada." });
    } catch (fallo) {
      if (controller.signal.aborted || isAbortError(fallo)) return;
      if (fallo instanceof ApiClientError && fallo.code === "PLAN_NO_PERMITE_EXPORTAR") {
        setExportacionBloqueada(true);
        setVerAviso(true);
        void actualizarPlan();
      } else {
        setFeedback({ texto: describirErrorReportes(fallo, "No se pudo descargar el CSV. Intenta nuevamente."), error: true });
        if (fallo instanceof ApiClientError && fallo.code === "LIMITE_PLAN_REPORTES") void actualizarPlan();
      }
    } finally {
      descarga.current = null;
      if (!controller.signal.aborted) setExportando(false);
    }
  }

  const desde = formatDateLima(`${rango.desde}T00:00:00-05:00`);
  const hasta = formatDateLima(`${rango.hasta}T00:00:00-05:00`);

  return (
    <section aria-labelledby="resultado-periodo-reportes" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="resultado-periodo-reportes" className="text-lg font-bold text-[#0B2239]">Resumen del período</h2>
          <p className="text-sm text-slate-600">{desde === hasta ? desde : `${desde} al ${hasta}`}</p>
        </div>
        <button type="button" className={bloqueado ? `${secondaryButton} gap-2` : primaryButton}
          disabled={!bloqueado && (!resumen || exportando)}
          aria-expanded={bloqueado ? verAviso : undefined}
          aria-controls={bloqueado ? "aviso-plan-csv" : undefined}
          onClick={() => void exportar()}>
          {bloqueado ? <LockKeyhole size={16} aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}
          {exportando ? "Exportando..." : "Exportar CSV"}
        </button>
      </div>

      {bloqueado && (
        <div id="aviso-plan-csv" hidden={!verAviso} className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <p>El plan vigente de esta sede no permite exportar CSV. Consulta los planes que incluyen la descarga.</p>
          <Link href="/dueno/plan" className="inline-flex min-h-11 items-center font-semibold text-[#124696] underline underline-offset-4">
            Mejorar plan
          </Link>
        </div>
      )}
      {feedback && <p role={feedback.error ? "alert" : "status"} className={`text-sm ${feedback.error ? "text-red-700" : "text-slate-700"}`}>{feedback.texto}</p>}

      {!resultado && <ResumenSkeleton />}
      {resultado && "error" in resultado && (
        <div className={`${cardClass} p-4`}>
          <p role="alert" className="mb-3 text-sm text-red-700">{resultado.error}</p>
          <button type="button" className={secondaryButton} onClick={reintentar}>Reintentar</button>
        </div>
      )}
      {resumen && <ResumenReportesPanel resumen={resumen} />}
    </section>
  );
}
