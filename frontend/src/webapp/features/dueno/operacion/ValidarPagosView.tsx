"use client";

import { Check, FileImage, RefreshCw, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { actualizarReservaOperativa, listarReservasOperativas, type AccionReserva } from "@/webapp/api/reservasOperacion";
import { formatSoles } from "@/webapp/lib/peruFormat";
import { ApiClientError } from "@/webapp/types/api";
import type { ReservaOperativaItem, ReservasOperativasList } from "@/webapp/types/reservasOperacion";
import { VisorComprobante } from "./VisorComprobante";
import { aviso, campo, ContactoReserva, errorOperacion, formatearHorarioReserva, peligro, secundario, verde } from "./reservasUI";

const TAMANO_PAGINA = 24;
const MOTIVOS = ["Captura ilegible", "Monto incompleto", "Abono no recibido"];

function TarjetaPago({ reserva, enviar, abrir, procesando }: {
  reserva: ReservaOperativaItem;
  enviar: (accion: AccionReserva) => void;
  abrir: (id: string) => void;
  procesando: boolean;
}) {
  const comprobante = reserva.ultimo_comprobante_pendiente;
  const [rechazando, setRechazando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const motivoId = useId();
  const minutos = reserva.minutos_espera_validacion;
  const saldoPendiente = reserva.saldo_pendiente > 0;
  const requiereComprobante = reserva.monto_adelanto > 0;

  return (
    <article className="flex min-w-0 flex-col rounded-2xl border border-slate-300 bg-white text-[#0B2239] shadow-sm">
      <div className="flex flex-1 flex-col gap-3 p-4 sm:p-5">
        <header className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-extrabold">Por validar</span>
            {minutos !== undefined && (
              <span className={`text-xs font-bold tabular-nums ${reserva.alerta_demora ? "text-amber-900" : "text-slate-600"}`}>
                {minutos < 1 ? "Recibida hace menos de 1 min" : `En espera · ${minutos} min`}
              </span>
            )}
          </div>
          <h2 className="break-words text-xl font-extrabold">{reserva.cancha_nombre} <span className="text-base font-semibold text-slate-600">· {reserva.cancha_modalidad}</span></h2>
          <p className="text-sm font-semibold tabular-nums text-slate-700">{formatearHorarioReserva(reserva.inicio, reserva.fin)}</p>
        </header>
        <ContactoReserva reserva={reserva} />

        <dl className="grid grid-cols-2 gap-3 rounded-xl bg-slate-100 p-3 tabular-nums sm:grid-cols-3">
          <div>
            <dt className="text-xs font-semibold text-slate-700">Pago declarado</dt>
            <dd className="text-lg font-extrabold">{comprobante ? formatSoles(comprobante.monto_declarado) : requiereComprobante ? "Sin datos" : formatSoles(0)}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-slate-700">Total</dt>
            <dd className="text-lg font-extrabold">{formatSoles(reserva.monto_total)}</dd>
          </div>
          <div className={saldoPendiente ? "col-span-2 rounded-lg bg-amber-100 px-2 py-1 sm:col-span-1" : "col-span-2 sm:col-span-1"}>
            <dt className="text-xs font-semibold">Saldo en puerta</dt>
            <dd className="text-lg font-extrabold">{formatSoles(reserva.saldo_pendiente)}</dd>
          </div>
        </dl>

        <div className="mt-auto space-y-2">
          {comprobante ? (
            <p className="flex flex-wrap gap-x-3 gap-y-1 break-all text-sm font-bold">
              <span>{comprobante.metodo_pago_tipo}</span>
              {comprobante.codigo_operacion && <span className="font-medium tabular-nums text-slate-700">Operación {comprobante.codigo_operacion}</span>}
            </p>
          ) : (
            <p className="text-sm font-semibold text-slate-700">{requiereComprobante ? "Comprobante pendiente sin registrar" : "Solicitud sin adelanto"}</p>
          )}
          {comprobante?.evidencia_endpoint && (
            <button type="button" className={`${secundario} w-full`} onClick={() => abrir(comprobante.id)}>
              <FileImage className="size-4" aria-hidden="true" /> Ver comprobante
            </button>
          )}
          {comprobante && !comprobante.evidencia_endpoint && <p className="text-sm font-semibold text-amber-900">Captura no disponible</p>}
        </div>
      </div>
      <div className="space-y-3 border-t border-slate-200 p-4 sm:p-5">
        {rechazando ? (
          <form className="space-y-3" onSubmit={(event) => {
            event.preventDefault();
            if (motivo.trim()) enviar({ tipo: "rechazar", motivo: motivo.trim() });
          }}>
            <p className="text-sm font-semibold">Al rechazar, el horario quedará libre de inmediato.</p>
            {requiereComprobante && (
              <div className="flex flex-wrap gap-2">
                {MOTIVOS.map((opcion) => (
                  <button type="button" className={secundario} key={opcion} disabled={procesando} onClick={() => setMotivo(opcion)}>{opcion}</button>
                ))}
              </div>
            )}
            <label htmlFor={motivoId} className="block text-sm font-bold">Motivo del rechazo</label>
            <textarea id={motivoId} className={campo} rows={2} maxLength={255} disabled={procesando} required value={motivo} onChange={(event) => setMotivo(event.target.value)} />
            <div className="flex flex-wrap gap-2">
              <button type="submit" className={peligro} disabled={procesando || !motivo.trim()}>Confirmar rechazo</button>
              <button type="button" className={secundario} disabled={procesando} onClick={() => setRechazando(false)}>Cancelar</button>
            </div>
          </form>
        ) : (
          <div className="grid gap-2 min-[390px]:grid-cols-[1fr_auto]">
            <button type="button" className={verde} disabled={procesando} onClick={() => enviar({ tipo: "aprobar" })}>
              <Check className="size-4 shrink-0" aria-hidden="true" /> {requiereComprobante ? "Confirmar pago" : "Confirmar reserva"}
            </button>
            <button type="button" className={peligro} disabled={procesando} onClick={() => setRechazando(true)}>Rechazar</button>
          </div>
        )}
      </div>
    </article>
  );
}

export function ValidarPagosView() {
  const [data, setData] = useState<ReservasOperativasList>();
  const [fecha, setFecha] = useState("");
  const [pagina, setPagina] = useState(0);
  const [cargando, setCargando] = useState(true);
  const [errorLista, setErrorLista] = useState("");
  const [resultado, setResultado] = useState<{ texto: string; error?: boolean }>();
  const [procesando, setProcesando] = useState<string>();
  const [evidencia, setEvidencia] = useState<string>();
  const listado = useRef<AbortController | null>(null);
  const accionActiva = useRef<AbortController | null>(null);

  const cargar = useCallback(async () => {
    listado.current?.abort();
    const controller = new AbortController();
    listado.current = controller;
    const { signal } = controller;
    setCargando(true);
    setErrorLista("");

    try {
      const offset = pagina * TAMANO_PAGINA;
      const actual = await listarReservasOperativas({
        estado: "POR_VALIDAR",
        origen: "APP",
        fecha_desde: fecha || undefined,
        fecha_hasta: fecha || undefined,
        limit: TAMANO_PAGINA,
        offset,
      }, signal);
      if (signal.aborted) return;
      if (offset > 0 && offset >= actual.total) {
        setPagina(Math.max(0, Math.ceil(actual.total / TAMANO_PAGINA) - 1));
      } else {
        setData(actual);
      }
    } catch (error) {
      if (!signal.aborted) setErrorLista(errorOperacion(error, "No se pudo cargar la bandeja. Vuelve a actualizar."));
    } finally {
      if (!signal.aborted) setCargando(false);
    }
  }, [fecha, pagina]);

  useEffect(() => {
    let activo = true;
    const refrescar = () => { if (activo && !accionActiva.current) void cargar(); };
    queueMicrotask(refrescar);
    window.addEventListener("focus", refrescar);
    return () => {
      activo = false;
      listado.current?.abort();
      window.removeEventListener("focus", refrescar);
    };
  }, [cargar]);

  useEffect(() => () => accionActiva.current?.abort(), []);

  async function enviar(reserva: ReservaOperativaItem, accion: AccionReserva) {
    if (accionActiva.current) return;
    const controller = new AbortController();
    accionActiva.current = controller;
    listado.current?.abort();
    setCargando(false);
    setProcesando(reserva.id);
    setResultado(undefined);
    try {
      await actualizarReservaOperativa(reserva.id, accion, controller.signal);
      if (controller.signal.aborted) return;
      setData((actual) => actual && {
        ...actual,
        total: Math.max(0, actual.total - 1),
        items: actual.items.filter((item) => item.id !== reserva.id),
      });
      setResultado({ texto: accion.tipo === "aprobar" ? "Reserva confirmada." : "Solicitud rechazada. El horario quedó libre." });
      void cargar();
    } catch (error) {
      if (controller.signal.aborted) return;
      setResultado({ texto: errorOperacion(error, "No se pudo actualizar la reserva. Verifica el estado en la bandeja."), error: true });
      if (error instanceof ApiClientError && (error.status === 409 || error.status === 404 || error.isNetworkError)) void cargar();
    } finally {
      if (accionActiva.current === controller) {
        accionActiva.current = null;
        if (!controller.signal.aborted) setProcesando(undefined);
      }
    }
  }

  function cambiarPagina(valor: number) {
    listado.current?.abort();
    setData(undefined);
    setCargando(true);
    setPagina(valor);
  }

  return (
    <section className="space-y-5 text-[#0B2239]">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Validar pagos</h1>
          <p aria-live="polite" className="mt-2 text-base font-semibold text-slate-700">
            {data ? <><span className="rounded-full bg-[#F59E0B] px-2.5 py-1 font-extrabold tabular-nums text-[#0B2239]">{data.total}</span> {data.total === 1 ? "solicitud pendiente" : "solicitudes pendientes"}</> : "Solicitudes pendientes"}
          </p>
        </div>
        <button type="button" className={secundario} disabled={cargando || Boolean(procesando)} onClick={() => void cargar()}>
          <RefreshCw className={`size-4 ${cargando ? "animate-spin" : ""}`} aria-hidden="true" /> Actualizar
        </button>
      </header>
      <div className="flex max-w-sm flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1 space-y-1 text-sm font-bold">
          <span>Fecha del partido</span>
          <input type="date" className={campo} value={fecha} disabled={Boolean(procesando)} onChange={(event) => {
            listado.current?.abort();
            setData(undefined);
            setCargando(true);
            setFecha(event.target.value);
            setPagina(0);
          }} />
        </label>
        {fecha && <button type="button" className={secundario} disabled={Boolean(procesando)} onClick={() => {
          listado.current?.abort();
          setData(undefined);
          setCargando(true);
          setFecha("");
          setPagina(0);
        }}>Ver todas</button>}
      </div>

      {procesando && <p role="status" className="text-sm font-bold">Actualizando reserva…</p>}
      {resultado && <p role={resultado.error ? "alert" : "status"} className={resultado.error ? aviso : "rounded-xl bg-green-100 px-4 py-3 text-sm font-bold text-[#0B2239]"}>{resultado.texto}</p>}
      {errorLista && <p role="alert" className={aviso}>{errorLista}</p>}
      {cargando && !data && <div role="status" className="min-h-40 animate-pulse rounded-2xl bg-slate-200 p-5 font-semibold">Cargando solicitudes…</div>}
      {data?.total === 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <ShieldCheck className="mx-auto mb-3 size-9 text-green-700" aria-hidden="true" />
          <h2 className="text-lg font-extrabold">{fecha ? "No hay pagos por validar en esta fecha" : "Todo al día — no tienes pagos por validar"}</h2>
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {data?.items.map((reserva) => (
          <TarjetaPago key={reserva.id} reserva={reserva} enviar={(accion) => void enviar(reserva, accion)}
            abrir={setEvidencia} procesando={Boolean(procesando)} />
        ))}
      </div>
      {data && (pagina > 0 || data.total > TAMANO_PAGINA) && (
        <nav aria-label="Páginas de solicitudes" className="flex flex-wrap items-center justify-center gap-3">
          <button type="button" className={secundario} disabled={pagina === 0 || Boolean(procesando)} onClick={() => cambiarPagina(pagina - 1)}>Anterior</button>
          <span className="text-sm font-semibold tabular-nums">Página {pagina + 1}</span>
          <button type="button" className={secundario} disabled={(pagina + 1) * TAMANO_PAGINA >= data.total || Boolean(procesando)} onClick={() => cambiarPagina(pagina + 1)}>Siguiente</button>
        </nav>
      )}
      {evidencia && data?.items.some((item) => item.ultimo_comprobante_pendiente?.id === evidencia) && (
        <VisorComprobante id={evidencia} cerrar={() => setEvidencia(undefined)} />
      )}
    </section>
  );
}
