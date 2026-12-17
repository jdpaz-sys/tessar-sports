import { BarChart3, CalendarDays, CircleDollarSign, Clock3, Wallet } from "lucide-react";
import Link from "next/link";
import { ContextualHelp } from "@/webapp/components/planes/ContextualHelp";
import { formatSoles } from "@/webapp/lib/peruFormat";
import { formatModalidadLabel } from "@/webapp/features/dueno/config/configTabs";
import type { EstadoReporte, NivelReportes, OrigenReporte, ResumenReportes } from "@/webapp/types/duenoReportes";

export const cardClass = "min-w-0 rounded-2xl border border-slate-200 bg-white";
const numero = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 2 });

const ESTADOS: Record<EstadoReporte, string> = {
  PENDIENTE_PAGO: "Pendientes de pago",
  POR_VALIDAR: "Por validar",
  CONFIRMADA: "Confirmadas",
  COMPLETADA: "Completadas",
  EXPIRADA: "Expiradas",
  RECHAZADA: "Rechazadas",
  CANCELADA: "Canceladas",
  NO_SHOW: "Inasistencias",
};

const ORIGENES: Record<OrigenReporte, string> = {
  APP: "App",
  EXTERNA: "Externas",
  BLOQUEO_MANTENIMIENTO: "Bloqueos de mantenimiento",
};

export function periodoVacio({ conteos, finanzas }: ResumenReportes): boolean {
  return conteos.total === 0 && Object.values(finanzas).every((valor) => valor === 0);
}

export function ResumenSkeleton() {
  return (
    <div aria-busy="true" className="space-y-5">
      <p role="status" className="sr-only">Cargando resumen del período…</p>
      <div aria-hidden="true" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className={`${cardClass} h-36 p-4 motion-safe:animate-pulse`}>
            <div className="mb-4 h-8 w-8 rounded-lg bg-slate-100" />
            <div className="mb-2 h-3 w-2/3 rounded bg-slate-100" />
            <div className="h-5 w-1/2 rounded bg-slate-100" />
          </div>
        ))}
      </div>
    </div>
  );
}

function PlanOcupacion({ nivel }: { nivel: NivelReportes }) {
  return (
    <section className={`${cardClass} flex flex-wrap items-center justify-between gap-4 p-5`}>
      <div className="flex min-w-0 items-start gap-3">
        <span className="rounded-xl bg-amber-50 p-2.5 text-amber-800">
          <BarChart3 size={19} aria-hidden="true" />
        </span>
        <div>
          <h2 className="font-semibold text-[#0B2239]">
            {nivel === "BASICO" ? "Ocupación por cancha" : "Reportes de períodos más largos"}
          </h2>
          <p className="mt-1 max-w-xl text-sm text-slate-600">
            {nivel === "BASICO"
              ? "Estándar añade reservas efectivas, horas disponibles, ocupadas y bloqueadas, y tasa de ocupación por cancha."
              : "Completo permite consultar hasta 366 fechas calendario en un mismo reporte."}
          </p>
        </div>
      </div>
      <Link href="/dueno/plan" className="inline-flex min-h-11 items-center rounded-lg border border-slate-200 px-4 text-sm font-semibold text-[#124696] hover:bg-blue-50">
        Ver planes
      </Link>
    </section>
  );
}

export function ResumenReportesPanel({ resumen }: { resumen: ResumenReportes }) {
  const { finanzas, conteos, ocupacion_por_cancha, nivel_reportes } = resumen;
  const vacio = periodoVacio(resumen);
  const metricas = [
    {
      label: "Ingresos asociados a los turnos del período",
      valor: formatSoles(finanzas.ingresos_confirmados_total),
      detalle: "Ingresos brutos · Por fecha del turno",
      icono: CircleDollarSign,
      tono: "bg-green-50 text-green-800",
    },
    {
      label: "Por cobrar en los turnos del período",
      valor: formatSoles(finanzas.saldos_pendientes_por_cobrar),
      detalle: "De turnos confirmados y llegadas registradas",
      icono: Clock3,
      tono: "bg-amber-50 text-amber-800",
    },
    {
      label: "Total de registros",
      valor: numero.format(conteos.total),
      detalle: "Reservas y bloqueos de mantenimiento",
      icono: CalendarDays,
      tono: "bg-blue-50 text-[#124696]",
    },
    {
      label: "Reservas completadas",
      valor: numero.format(conteos.por_estado.COMPLETADA),
      detalle: "Según el estado de la reserva",
      icono: Wallet,
      tono: "bg-slate-100 text-[#0B2239]",
    },
  ];

  const canchas = [...ocupacion_por_cancha]
    .sort((a, b) => b.tasa_ocupacion_porcentaje - a.tasa_ocupacion_porcentaje);

  return (
    <div className="space-y-5">
      {vacio && (
        <p role="status" className={`${cardClass} px-4 py-4 text-sm text-slate-700`}>
          <strong className="text-[#0B2239]">Sin reservas ni movimientos en este período.</strong>{" "}
          Amplía las fechas o revisa la sede seleccionada.
        </p>
      )}

      <dl aria-label="Indicadores del período" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {metricas.map(({ label, valor, detalle, icono: Icono, tono }) => (
          <div key={label} className={`${cardClass} min-h-36 p-4`}>
            <span className={`mb-2 inline-flex rounded-lg p-2 ${tono}`}><Icono size={17} aria-hidden="true" /></span>
            <dt className="text-sm font-medium text-slate-700">{label}</dt>
            <dd className="mt-0.5 break-words text-2xl font-bold tracking-tight text-[#0B2239]">{valor}</dd>
            <dd className="mt-1 text-xs text-slate-600">{detalle}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="cobros-reportes" className={`${cardClass} px-5 py-4`}>
        <div className="flex items-center justify-between gap-2">
          <h2 id="cobros-reportes" className="font-semibold text-[#0B2239]">Detalle por fecha del turno</h2>
          <ContextualHelp
            label="Cómo se agrupan los cobros en Reportes"
            heading="Cobros de los turnos"
            items={[
              { body: "El reporte agrupa adelantos validados y cobros en cancha por la fecha de la reserva. El dashboard también permite ver cuándo se registró cada cobro." },
              { body: "El saldo de las inasistencias queda fuera de los cobros pendientes. Los adelantos retenidos siguen registrados como ingresos brutos." },
            ]}
          />
        </div>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="flex flex-wrap justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-sm">
            <dt className="text-slate-700">Adelantos recibidos</dt>
            <dd className="font-semibold text-[#0B2239]">{formatSoles(finanzas.adelantos_cobrados)}</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-sm">
            <dt className="text-slate-700">Cobros en cancha</dt>
            <dd className="font-semibold text-[#0B2239]">{formatSoles(finanzas.saldos_cobrados)}</dd>
          </div>
          {finanzas.inasistencias_no_cobradas > 0 && (
            <div className="flex flex-wrap justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-sm sm:col-span-2">
              <dt className="text-slate-700">Importe no cobrado de inasistencias</dt>
              <dd className="font-semibold text-[#0B2239]">{formatSoles(finanzas.inasistencias_no_cobradas)}</dd>
            </div>
          )}
        </dl>
        {finanzas.reembolsos_pendientes_count > 0 && (
          <p className="mt-3 text-sm text-slate-700">
            Reembolsos pendientes: {numero.format(finanzas.reembolsos_pendientes_count)}
          </p>
        )}
      </section>

      {!vacio && (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className={`${cardClass} p-5`} aria-labelledby="estados-reportes">
            <h2 id="estados-reportes" className="font-semibold text-[#0B2239]">Por estado</h2>
            <dl className="mt-3 grid gap-x-5 gap-y-2.5 sm:grid-cols-2">
              {(Object.keys(ESTADOS) as EstadoReporte[]).map((estado) => (
                <div key={estado} className="flex justify-between gap-2 text-sm">
                  <dt className={estado === "NO_SHOW" || estado === "CANCELADA" ? "text-red-700" : "text-slate-700"}>{ESTADOS[estado]}</dt>
                  <dd className="font-semibold text-[#0B2239]">{numero.format(conteos.por_estado[estado])}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section className={`${cardClass} p-5`} aria-labelledby="origenes-reportes">
            <h2 id="origenes-reportes" className="font-semibold text-[#0B2239]">Por origen</h2>
            <dl className="mt-3 space-y-2.5">
              {(Object.keys(ORIGENES) as OrigenReporte[]).map((origen) => (
                <div key={origen} className="flex justify-between gap-2 text-sm">
                  <dt className="text-slate-700">{ORIGENES[origen]}</dt>
                  <dd className="font-semibold text-[#0B2239]">{numero.format(conteos.por_origen[origen])}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      )}

      {nivel_reportes !== "BASICO" && (
        <section aria-labelledby="ocupacion-reportes" className={`${cardClass} p-5`}>
          <h2 id="ocupacion-reportes" className="font-semibold text-[#0B2239]">Ocupación por cancha</h2>
          <p className="mt-1 text-sm text-slate-600">Ordenada por tasa de ocupación. Los bloqueos se muestran por separado.</p>
          {canchas.length === 0 ? (
            <p className="mt-4 text-sm text-slate-600">No hay canchas activas ni con registros en este período.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {canchas.map((cancha) => (
                <li key={cancha.cancha_id} className="py-4 last:pb-0">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="break-words text-sm font-semibold text-[#0B2239]">{cancha.cancha_nombre}</h3>
                      <p className="text-xs text-slate-600">
                        {formatModalidadLabel(cancha.modalidad)}{cancha.activa ? "" : " · Inactiva"}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-semibold text-[#124696]">
                      {numero.format(cancha.tasa_ocupacion_porcentaje)} %
                    </span>
                  </div>
                  <div aria-hidden="true" className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-[#124696]"
                      style={{ width: `${Math.max(0, Math.min(100, cancha.tasa_ocupacion_porcentaje))}%` }} />
                  </div>
                  <dl className="mt-2 grid grid-cols-2 gap-2 text-xs text-slate-600 sm:grid-cols-4">
                    <div><dt>Disponibles</dt><dd className="font-semibold text-[#0B2239]">{numero.format(cancha.horas_disponibles)} h</dd></div>
                    <div><dt>Ocupadas</dt><dd className="font-semibold text-[#0B2239]">{numero.format(cancha.horas_ocupadas)} h</dd></div>
                    <div><dt>Bloqueadas</dt><dd className="font-semibold text-[#0B2239]">{numero.format(cancha.horas_bloqueadas)} h</dd></div>
                    <div><dt>Reservas efectivas</dt><dd className="font-semibold text-[#0B2239]">{numero.format(cancha.reservas_efectivas)}</dd></div>
                  </dl>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {nivel_reportes !== "COMPLETO" && <PlanOcupacion nivel={nivel_reportes} />}
    </div>
  );
}
