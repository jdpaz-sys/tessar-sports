"use client";

import { Check, Receipt } from "lucide-react";
import { useState } from "react";
import { setCachedData } from "@/webapp/api/cache";
import { duenoCacheKey, getDuenoHistorialSaas, getDuenoPlanes } from "@/webapp/api/dueno";
import { useSwrResource } from "@/webapp/api/useSwrResource";
import type { MisComplejos, PlanComercial, SedeDueno } from "@/webapp/types/duenoPlan";
import type { PagoSaasPublico, SolicitudPagoSaas } from "@/webapp/types/pagosSaas";
import { describeError, IssueMessage, primaryButton, secondaryButton } from "../components/DuenoForms";
import { useSedeActiva } from "../sedes/SedeActivaContext";
import { ArchivoSaasDialog, EstadoSolicitud, HistorialSaas, type ArchivoSaas } from "./HistorialSaas";
import { PagoPlanDialog } from "./PagoPlanDialog";
import { fecha, metodoLabels, periodicidad, soles } from "./format";

const quotas = [
  { label: "Sedes", max: "max_complejos", use: "complejos_total" },
  { label: "Canchas", max: "max_canchas", use: "canchas_activas" },
  { label: "Fotos", max: "max_fotos", use: "fotos_total" },
  { label: "Cupones", max: "max_cupones", use: "cupones_activos" },
  { label: "Recepcionistas", max: "max_recepcionistas", use: "recepcionistas_activos" },
] as const;

const estados: Record<SedeDueno["estado_suscripcion"], string> = {
  PRUEBA: "En prueba", ACTIVA: "Activa", VENCIDA: "Vencida", SUSPENDIDA: "Suspendida",
};

function ResumenPlan({ resumen, sede, actualizadoEn }: { resumen: MisComplejos; sede: SedeDueno; actualizadoEn: number }) {
  const { plan_actual: plan, uso_actual: uso } = resumen;
  const days = sede.suscripcion_vence_at
    ? Math.max(0, Math.ceil((Date.parse(sede.suscripcion_vence_at) - actualizadoEn) / 86_400_000)) : null;
  const estado = days === 0 && ["PRUEBA", "ACTIVA"].includes(sede.estado_suscripcion)
    ? "Vencida" : estados[sede.estado_suscripcion];

  return (
    <section aria-label="Resumen y uso del plan" className="overflow-hidden rounded-3xl border border-slate-200 bg-white">
      <div className="grid gap-5 bg-[#0B2239] p-5 text-white sm:p-6 lg:grid-cols-[1fr_auto]">
        <div>
          <p className="text-sm text-slate-200">Plan actual{plan ? ` · ${periodicidad(plan.periodicidad)}` : ""}</p>
          <h2 className="mt-1 break-words text-2xl font-bold">{plan?.nombre ?? "Sin plan asignado"}</h2>
        </div>
        <dl className="grid grid-cols-2 gap-3 text-sm sm:flex sm:gap-6">
          <div><dt className="text-slate-300">Suscripción</dt><dd className="font-semibold">{estado}</dd></div>
          <div><dt className="text-slate-300">Vencimiento</dt><dd className="font-semibold">{fecha(sede.suscripcion_vence_at)}</dd></div>
          {days !== null && <div><dt className="text-slate-300">Días restantes</dt><dd className="font-semibold tabular-nums">{days}</dd></div>}
        </dl>
      </div>
      <div className="p-5 sm:p-6">
        <h3 className="text-lg font-bold text-[#0B2239]">Uso de tu plan</h3>
        <p className="mt-1 text-sm text-slate-600">Sedes de tu cuenta y recursos de {sede.nombre}.</p>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {quotas.map(({ label, max, use }) => {
            const limit = plan?.[max];
            const count = uso[use];
            const atLimit = limit != null && count >= limit;
            const pct = limit == null ? 0 : limit === 0 ? 100 : Math.min(100, count / limit * 100);
            return <li key={use} className="min-w-0 rounded-xl border border-slate-200 p-3">
              <p className="text-sm font-semibold text-[#0B2239]">{label}</p>
              <p className="mt-1 text-sm tabular-nums text-slate-700">{count}{limit != null && ` / ${limit}`}
                {limit === null && <span className="ml-2 text-xs font-semibold">Ilimitado</span>}</p>
              {limit != null && <>
                <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}
                  aria-valuetext={`${count} de ${limit}`} className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                  <div style={{ width: `${pct}%` }} className={`h-full rounded-full ${atLimit ? "bg-[#F59E0B]" : "bg-[#16A34A]"}`} />
                </div>
                {atLimit && <p className="mt-1 text-xs font-semibold text-amber-950">Límite alcanzado</p>}
              </>}
            </li>;
          })}
        </ul>
      </div>
    </section>
  );
}

function PlanCard({ plan, actual, pago, blocked, elegir }: {
  plan: PlanComercial; actual: boolean; pago: PagoSaasPublico; blocked: boolean; elegir: () => void;
}) {
  const reportes = { BASICO: "Básico", ESTANDAR: "Estándar", COMPLETO: "Completo" };
  return (
    <article className={`flex min-w-0 flex-col rounded-2xl border bg-white p-5 ${actual ? "border-[#124696] ring-1 ring-[#124696]" : "border-slate-200"}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="break-words text-lg font-bold text-[#0B2239]">{plan.nombre}</h3>
        {actual && <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-[#124696]">Plan actual</span>}
      </div>
      <p className="mt-3 text-3xl font-bold tabular-nums text-[#0B2239]">{soles(plan.precio)}</p>
      <p className="text-sm text-slate-700">{periodicidad(plan.periodicidad)}</p>
      <p className="mt-1 text-xs text-slate-600">{pago.aplica_igv ? "Incluye IGV 18%"
        : pago.regimen_tributario === "NRUS" ? "Exonerado IGV — NRUS" : "IGV S/ 0.00"}</p>
      {plan.descripcion && <p className="mt-4 break-words text-sm text-slate-700">{plan.descripcion}</p>}
      <ul className="mt-4 mb-5 space-y-2 border-t border-slate-200 pt-4 text-sm text-slate-700">
        {quotas.map(({ label, max }) => <li key={max} className="flex justify-between gap-2">
          {label} <strong className="text-[#0B2239]">{plan[max] ?? "Ilimitado"}</strong>
        </li>)}
        <li className="flex justify-between gap-2">Reportes <strong className="text-[#0B2239]">{reportes[plan.nivel_reportes as keyof typeof reportes] ?? plan.nivel_reportes}</strong></li>
        <li className="flex justify-between gap-2">Exportación CSV <strong className="text-[#0B2239]">{plan.permite_exportar_reportes ? "Incluida" : "No incluida"}</strong></li>
      </ul>
      <button type="button" disabled={blocked} aria-describedby={blocked ? "motivo-pago-deshabilitado" : undefined}
        onClick={elegir} className={`${primaryButton} mt-auto w-full`}>{actual ? "Renovar este plan" : "Elegir plan"}</button>
    </article>
  );
}

export function MiPlanView() {
  const { sedeActiva, resumen, actualizadoEn, actualizarResumen } = useSedeActiva();
  const planesKey = duenoCacheKey("mi-plan:catalogo");
  const historialKey = duenoCacheKey("mi-plan:historial");
  const planes = useSwrResource(planesKey, getDuenoPlanes);
  const historial = useSwrResource(historialKey, getDuenoHistorialSaas);
  const [selectedId, setSelectedId] = useState<string>();
  const [archivo, setArchivo] = useState<ArchivoSaas>();
  const [confirmed, setConfirmed] = useState(false);
  const data = planes.data;
  const pending = data?.solicitud_pendiente;
  const selected = data?.planes.find((plan) => plan.id === selectedId);
  const blocked = Boolean(pending) || !data?.pago_saas.configurado || Boolean(planes.error);

  function refresh() {
    void actualizarResumen();
    void planes.revalidate();
    void historial.revalidate();
  }

  function onPaid(created: SolicitudPagoSaas) {
    if (data) setCachedData(planesKey, { ...data, solicitud_pendiente: created });
    setCachedData(historialKey, [created, ...(historial.data ?? []).filter((item) => item.id !== created.id)]);
    setSelectedId(undefined);
    setConfirmed(true);
    refresh();
  }

  return (
    <div className="space-y-8 text-[#0B2239]">
      <header>
        <h1 className="text-3xl font-extrabold tracking-tight">Mi Plan</h1>
        <p className="mt-1 text-sm text-slate-600">Consulta tu suscripción, registra tus pagos y accede a tus comprobantes.</p>
      </header>
      {confirmed && <p role="status" className="flex items-center gap-2 rounded-xl bg-green-50 p-4 text-sm font-semibold text-green-900">
        <Check size={18} className="shrink-0" aria-hidden="true" /> Pago registrado. Ya está en revisión.
      </p>}
      {resumen && sedeActiva && <ResumenPlan resumen={resumen} sede={sedeActiva} actualizadoEn={actualizadoEn} />}
      {pending && (
        <section aria-label="Solicitud en revisión" className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#F59E0B] bg-amber-50 p-4 sm:p-5">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="break-words font-bold">{pending.plan_nombre} · {soles(pending.monto_total)}</h2>
              <EstadoSolicitud estado={pending.estado} />
            </div>
            <p className="break-all text-sm text-slate-700">{metodoLabels[pending.metodo_pago_saas]} · Operación {pending.codigo_operacion}</p>
            <p className="text-sm text-amber-950">Podrás enviar otro pago cuando termine la revisión.</p>
          </div>
          <button className={secondaryButton} type="button" onClick={() => setArchivo({ solicitud: pending, tipo: "evidencia" })}>
            <Receipt size={16} aria-hidden="true" /> Ver mi comprobante
          </button>
        </section>
      )}
      <section aria-labelledby="planes-disponibles" className="space-y-4">
        <h2 id="planes-disponibles" className="text-xl font-bold">Planes disponibles</h2>
        {planes.error && <div className="space-y-2">
          <IssueMessage issue={describeError(planes.error, "No se pudo cargar el catálogo.")} />
          <button type="button" className={secondaryButton} onClick={() => void planes.revalidate()}>Reintentar catálogo</button>
        </div>}
        {data && blocked && <p id="motivo-pago-deshabilitado" className="text-sm text-slate-700">
          {pending ? "La elección de planes se habilitará al terminar la revisión de tu pago."
            : planes.error ? "Actualiza el catálogo antes de elegir un plan."
            : "El administrador todavía no ha habilitado los canales de pago."}
        </p>}
        {planes.isLoading && <p role="status" className="text-sm text-slate-600">Cargando planes…</p>}
        {data?.planes.length === 0 && <p className="text-sm text-slate-600">No hay planes comerciales disponibles.</p>}
        {data && <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.planes.map((plan) => <PlanCard key={plan.id} plan={plan}
            actual={plan.id === data.plan_actual_id} pago={data.pago_saas} blocked={blocked} elegir={() => setSelectedId(plan.id)} />)}
        </div>}
      </section>
      <section aria-labelledby="historial-saas" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="historial-saas" className="text-xl font-bold">Historial de pagos</h2>
          <button type="button" className={secondaryButton} onClick={refresh} disabled={planes.isValidating || historial.isValidating}>
            {historial.isValidating ? "Actualizando…" : "Actualizar"}
          </button>
        </div>
        {historial.error && <IssueMessage issue={describeError(historial.error, "No se pudo cargar el historial.")} />}
        {historial.isLoading && <p role="status" className="text-sm text-slate-600">Cargando historial…</p>}
        {historial.data && <HistorialSaas solicitudes={historial.data} abrir={setArchivo} />}
      </section>
      {selected && data && !pending && <PagoPlanDialog plan={selected} pago={data.pago_saas}
        onClose={() => setSelectedId(undefined)} onCreated={onPaid} onConflict={refresh} />}
      {archivo && <ArchivoSaasDialog archivo={archivo} onClose={() => setArchivo(undefined)} />}
    </div>
  );
}
