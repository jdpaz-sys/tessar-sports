"use client";

import { AlertTriangle, ChevronLeft, ChevronRight, Receipt } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { getConfigPagoSaas, listSolicitudesPagoSaas } from "@/webapp/api/adminPagosSaas";
import { formatSoles } from "@/webapp/lib/peruFormat";
import type { BandejaPagosSaas, ConfigPagoSaas, EstadoSolicitudSaas, SolicitudPagoAdmin } from "@/webapp/types/pagosSaas";
import { CobrosSunat } from "./CobrosSunat";
import { card, ErrorSaas, EstadoBadge, secondary, sunatLabel } from "./pagosSaasUi";
import { SolicitudDetalle } from "./SolicitudDetalle";

const filtros: { value: EstadoSolicitudSaas | ""; label: string }[] = [
  { value: "POR_VALIDAR", label: "Por validar" },
  { value: "APROBADA", label: "Aprobadas" },
  { value: "RECHAZADA", label: "Rechazadas" },
  { value: "", label: "Todas" },
];

const tabs = [
  { id: "solicitudes", label: "Solicitudes de pago" },
  { id: "cobros", label: "Cobros y SUNAT" },
] as const;

type TabId = (typeof tabs)[number]["id"];
type Resource<T> = { data: T } | { error: unknown };

function SolicitudesListado({
  items,
  onSelect,
}: {
  items: SolicitudPagoAdmin[];
  onSelect: (item: SolicitudPagoAdmin) => void;
}) {
  const headers = ["Dueño y complejo", "Plan", "Monto", "Operación", "Comprobante", "Estado"];
  const rows = items.map((item) => {
    const cells: ReactNode[] = [
      <div key="owner">
        <p className="font-semibold text-[#0B2239]">{item.dueno.nombre_completo}</p>
        <p className="mt-0.5 text-slate-600">{item.complejo.nombre}</p>
      </div>,
      <div key="plan">
        <p className="font-medium text-[#0B2239]">{item.plan_nombre}</p>
        <p className="mt-0.5 text-slate-600">{item.periodicidad === "ANUAL" ? "Anual" : "Mensual"}</p>
      </div>,
      <span key="amount" className="font-bold text-[#0B2239] tabular-nums">{formatSoles(item.monto_total)}</span>,
      <div key="payment">
        <p>{({ YAPE: "Yape", PLIN: "Plin", TRANSFERENCIA: "Transferencia" })[item.metodo_pago_saas]}</p>
        <p className="mt-0.5 font-mono text-xs text-slate-600">{item.codigo_operacion}</p>
        {item.alerta_operacion_duplicada && (
          <span className="mt-1 inline-flex items-start gap-1 rounded-md bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-900">
            <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden="true" /> Operación repetida — conciliar
          </span>
        )}
      </div>,
      <div key="tax">
        <p>{item.tipo_comprobante_solicitado === "FACTURA" ? "Factura" : "Boleta"}</p>
        <p className="mt-0.5 text-slate-600">{item.cliente_tipo_doc} {item.cliente_num_doc}</p>
      </div>,
      <div key="status" className="space-y-1">
        <EstadoBadge estado={item.estado} />
        <p className="text-xs text-slate-600">SUNAT · {sunatLabel[item.estado_emision_sunat]}</p>
      </div>,
    ];
    const action = (
      <button className={secondary + " w-full"} type="button" onClick={() => onSelect(item)}
        aria-label={`Ver detalle de ${item.dueno.nombre_completo}, ${item.complejo.nombre}`}>
        Ver detalle
      </button>
    );
    return { id: item.id, cells, action };
  });

  return (
    <>
      <ul className="grid gap-3 sm:grid-cols-2 xl:hidden">
        {rows.map(({ id, cells, action }) => (
          <li key={id} className={card + " flex flex-col gap-3 p-4"}>
            {cells[0]}
            <dl className="grid grow grid-cols-2 gap-3 border-t border-slate-200 pt-3 text-sm">
              {cells.slice(1).map((cell, index) => (
                <div key={headers[index + 1]} className="min-w-0">
                  <dt className="mb-0.5 text-xs text-slate-600">{headers[index + 1]}</dt>
                  <dd className="break-words">{cell}</dd>
                </div>
              ))}
            </dl>
            {action}
          </li>
        ))}
      </ul>
      <div className={card + " hidden overflow-hidden xl:block"}>
        <table aria-label="Solicitudes de pago" className="w-full table-fixed border-collapse text-left text-sm text-slate-800">
          <colgroup>
            <col className="w-[18%]" /><col className="w-[13%]" /><col className="w-[10%]" />
            <col className="w-[17%]" /><col className="w-[15%]" /><col className="w-[15%]" /><col className="w-[12%]" />
          </colgroup>
          <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
            <tr>
              {headers.map((name) => <th key={name} className="px-2.5 py-3" scope="col">{name}</th>)}
              <th scope="col" className="px-2.5 py-3"><span className="sr-only">Acción</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 border-t border-slate-200">
            {rows.map(({ id, cells, action }) => (
              <tr key={id} className="align-top hover:bg-slate-50/60">
                {cells.map((cell, index) => <td key={headers[index]} className="break-words px-2.5 py-3">{cell}</td>)}
                <td className="px-2.5 py-3">{action}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function PagosTabQuerySync({ onSelectTab }: { onSelectTab: (tab: TabId) => void }) {
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");

  useEffect(() => {
    if (tabParam === "cobros" || tabParam === "solicitudes") {
      onSelectTab(tabParam);
    }
  }, [tabParam, onSelectTab]);

  return null;
}

export function AdminPagosSaasView() {
  const [tab, setTab] = useState<TabId>("solicitudes");
  const [estado, setEstado] = useState<EstadoSolicitudSaas | "">("POR_VALIDAR");
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [configAttempt, setConfigAttempt] = useState(0);
  const [configState, setConfigState] = useState<{ attempt: number; resource: Resource<ConfigPagoSaas> }>();
  const [bandejaState, setBandejaState] = useState<{ key: string; revision: number; resource: Resource<BandejaPagosSaas> }>();
  const [detalle, setDetalle] = useState<SolicitudPagoAdmin | null>(null);
  const tabRefs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});
  const filterRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const key = `${estado}:${page}`;

  useEffect(() => {
    const controller = new AbortController();
    void getConfigPagoSaas(controller.signal).then((data) => {
      if (!controller.signal.aborted) setConfigState({ attempt: configAttempt, resource: { data } });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setConfigState({ attempt: configAttempt, resource: { error } });
    });
    return () => controller.abort();
  }, [configAttempt]);

  useEffect(() => {
    const controller = new AbortController();
    void listSolicitudesPagoSaas(estado, page, controller.signal).then((data) => {
      if (controller.signal.aborted) return;
      const lastPage = Math.max(1, data.total_pages);
      if (page > lastPage) {
        setPage(lastPage);
        return;
      }
      setBandejaState({ key, revision, resource: { data } });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setBandejaState({ key, revision, resource: { error } });
    });
    return () => controller.abort();
  }, [estado, key, page, revision]);

  const configResource = configState?.attempt === configAttempt ? configState.resource : undefined;
  const config = configResource && "data" in configResource ? configResource.data : undefined;
  const listResource = bandejaState?.key === key ? bandejaState.resource : undefined;
  const list = listResource && "data" in listResource ? listResource.data : undefined;
  const loading = !listResource || bandejaState?.revision !== revision;

  function refreshList() {
    setRevision((value) => value + 1);
  }

  function switchTab(id: TabId) {
    setTab(id);
    tabRefs.current[id]?.focus();
  }

  function onTabKey(event: KeyboardEvent<HTMLButtonElement>) {
    const next = ({
      Home: "solicitudes",
      End: "cobros",
      ArrowRight: tab === "solicitudes" ? "cobros" : "solicitudes",
      ArrowLeft: tab === "solicitudes" ? "cobros" : "solicitudes",
    } as const)[event.key as "Home" | "End" | "ArrowRight" | "ArrowLeft"];
    if (!next) return;
    event.preventDefault();
    switchTab(next);
  }

  function closeDetail() {
    setDetalle(null);
    requestAnimationFrame(() => {
      const trigger = triggerRef.current;
      if (trigger?.isConnected && trigger.getClientRects().length > 0) trigger.focus();
      else filterRef.current?.focus();
    });
  }

  return (
    <div className="space-y-5 text-[#0B2239] lg:space-y-6">
      <Suspense fallback={null}>
        <PagosTabQuerySync onSelectTab={setTab} />
      </Suspense>
      <header className="flex items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#124696]/10 text-[#124696]"><Receipt aria-hidden="true" className="size-6" /></span>
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Pagos SaaS</h1>
          <p className="text-sm text-slate-600">Valida abonos y registra los comprobantes de suscripción.</p>
        </div>
      </header>
      <div role="tablist" aria-label="Secciones de Pagos SaaS" className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 sm:w-fit">
        {tabs.map(({ id, label }) => (
          <button key={id} type="button" id={`pagos-tab-${id}`} ref={(node) => { tabRefs.current[id] = node; }}
            role="tab" aria-selected={tab === id} aria-controls={`pagos-panel-${id}`} tabIndex={tab === id ? 0 : -1}
            onClick={() => switchTab(id)} onKeyDown={onTabKey}
            className={`min-h-11 rounded-lg px-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[#124696] sm:px-5 ${tab === id ? "bg-[#124696] text-white" : "text-slate-700 hover:bg-white"}`}>
            {label}
          </button>
        ))}
      </div>
      <section id="pagos-panel-solicitudes" role="tabpanel" aria-labelledby="pagos-tab-solicitudes" hidden={tab !== "solicitudes"} className="space-y-4">
        {config?.configurado === false && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
            <p className="flex items-center gap-2"><AlertTriangle aria-hidden="true" className="size-4 shrink-0" /> Completa los datos del emisor y configura tus cuentas o QR para recibir pagos.</p>
            <button type="button" className={secondary} onClick={() => switchTab("cobros")}>Ir a Cobros y SUNAT</button>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div role="group" aria-label="Filtrar por estado" className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
            {filtros.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                ref={estado === value ? filterRef : undefined}
                aria-pressed={estado === value}
                onClick={() => { setEstado(value); setPage(1); }}
                className={`min-h-11 rounded-full border px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[#124696] ${estado === value ? "border-[#124696] bg-[#124696]/10 text-[#124696]" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>
                {label}
              </button>
            ))}
          </div>
          {list && <p className="text-sm text-slate-600">{list.total} {list.total === 1 ? "solicitud" : "solicitudes"}</p>}
        </div>
        {loading && <p role="status" className="text-sm text-slate-600">{list ? "Actualizando solicitudes…" : "Cargando solicitudes…"}</p>}
        {!loading && listResource && "error" in listResource && (
          <div className="space-y-2">
            <ErrorSaas error={listResource.error} />
            <button type="button" className={secondary} onClick={refreshList}>Reintentar carga</button>
          </div>
        )}
        {list && (
          list.items.length === 0 ? (
            <div className={card + " grid justify-items-center gap-2 p-8 text-center"}>
              <Receipt aria-hidden="true" className="size-7 text-slate-400" />
              <p className="font-semibold">{estado === "POR_VALIDAR" ? "No hay pagos por validar" : "No hay solicitudes en este filtro"}</p>
            </div>
          ) : (
            <SolicitudesListado items={list.items} onSelect={(item) => {
              triggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
              setDetalle(item);
            }} />
          )
        )}
        {list && list.total_pages > 1 && (
          <nav aria-label="Paginación de solicitudes" className="flex flex-wrap items-center justify-center gap-2 text-sm sm:justify-end">
            <button type="button" className={secondary} disabled={loading || page <= 1} onClick={() => setPage(page - 1)}>
              <ChevronLeft aria-hidden="true" className="size-4" /> Anterior
            </button>
            <span aria-live="polite" className="px-1">Página {list.page} de {list.total_pages}</span>
            <button type="button" className={secondary} disabled={loading || page >= list.total_pages} onClick={() => setPage(page + 1)}>
              Siguiente <ChevronRight aria-hidden="true" className="size-4" />
            </button>
          </nav>
        )}
      </section>
      <section id="pagos-panel-cobros" role="tabpanel" aria-labelledby="pagos-tab-cobros" hidden={tab !== "cobros"}>
        {!configResource && <p role="status" className="text-sm text-slate-600">Cargando configuración de cobros…</p>}
        {configResource && "error" in configResource && (
          <div className="space-y-2">
            <ErrorSaas error={configResource.error} />
            <button type="button" className={secondary} onClick={() => setConfigAttempt(configAttempt + 1)}>Reintentar carga</button>
          </div>
        )}
        {config && <CobrosSunat config={config} onConfig={(data) => setConfigState({ attempt: configAttempt, resource: { data } })} />}
      </section>
      {detalle && (
        <SolicitudDetalle key={detalle.id} solicitud={detalle} onClose={closeDetail} onRefresh={refreshList}
          onChange={(update) => {
            setDetalle({ ...detalle, ...update });
            refreshList();
          }} />
      )}
    </div>
  );
}
