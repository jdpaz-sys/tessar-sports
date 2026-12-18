"use client";

import { useEffect, useState } from "react";
import { mensajeErrorJugador, reprogramarReservaJugador } from "@/webapp/api/jugador";
import { obtenerFichaComplejo } from "@/webapp/api/publico";
import { formatDateTimeLima, formatSoles, formatTimeLima, getTodayIsoDateLima } from "@/webapp/lib/peruFormat";
import type { CotizacionReprogramacion, JugadorReservaDetail, ReprogramarReservaPayload } from "@/webapp/types/jugador";

const inputClass = "min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-[#0B2239] focus-visible:outline-2 focus-visible:outline-[#124696]";
const buttonClass = "min-h-11 rounded-full bg-[#124696] px-4 text-sm font-bold text-white hover:bg-[#0B2239] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696]";

export function ReprogramarReservaForm({
  detalle,
  bloqueado,
  acquire,
  onBusy,
  onActualizada,
  onError,
}: {
  detalle: JugadorReservaDetail;
  bloqueado: boolean;
  acquire: () => (() => void) | undefined;
  onBusy: (busy: boolean) => void;
  onActualizada: (detail: JugadorReservaDetail) => void;
  onError: () => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [canchas, setCanchas] = useState<{ id: string; nombre: string }[]>([]);
  const [canchaId, setCanchaId] = useState(detalle.cancha.id);
  const [fecha, setFecha] = useState(getTodayIsoDateLima(new Date(detalle.inicio)));
  const [inicio, setInicio] = useState(formatTimeLima(detalle.inicio));
  const [fin, setFin] = useState(formatTimeLima(detalle.fin));
  const [cotizacion, setCotizacion] = useState<{
    payload: ReprogramarReservaPayload;
    importes: CotizacionReprogramacion;
  }>();
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!abierto) return;
    const controller = new AbortController();
    void obtenerFichaComplejo(detalle.complejo.slug, controller.signal)
      .then((ficha) => {
        if (!controller.signal.aborted) setCanchas(ficha.canchas);
      })
      .catch(() => {
        // La reserva existente puede gestionarse aunque su ficha ya no esté publicada.
      });
    return () => controller.abort();
  }, [abierto, detalle.complejo.slug]);

  const opciones = [
    detalle.cancha,
    ...canchas.filter((cancha) => cancha.id !== detalle.cancha.id),
  ];

  async function consultar() {
    const release = acquire();
    if (!release) return;
    setProcesando(true);
    onBusy(true);
    setError("");
    setCotizacion(undefined);
    try {
      const nuevoInicio = new Date(`${fecha}T${inicio}:00-05:00`);
      const nuevoFin = new Date(`${fecha}T${fin}:00-05:00`);
      // Los complejos pueden cerrar a medianoche (24:00).
      if (fin === "00:00" && inicio !== fin) nuevoFin.setUTCDate(nuevoFin.getUTCDate() + 1);
      if (!Number.isFinite(+nuevoInicio) || !Number.isFinite(+nuevoFin) || nuevoFin <= nuevoInicio) {
        setError("Selecciona un rango de horas válido.");
        return;
      }
      const payload: ReprogramarReservaPayload = {
        cancha_id: canchaId,
        nuevo_inicio: nuevoInicio.toISOString(),
        nuevo_fin: nuevoFin.toISOString(),
        reprogramaciones_esperadas: detalle.reprogramaciones_count,
      };
      const res = await reprogramarReservaJugador(detalle.id, payload, true);
      if (!res.cotizacion_reprogramacion) throw new Error("Cotización no disponible");
      setCotizacion({ payload, importes: res.cotizacion_reprogramacion });
    } catch (err) {
      setError(mensajeErrorJugador(err, "No se pudo consultar el nuevo horario. Inténtalo de nuevo."));
      onError();
    } finally {
      release();
      setProcesando(false);
      onBusy(false);
    }
  }

  async function confirmar() {
    if (!cotizacion) return;
    const release = acquire();
    if (!release) return;
    setProcesando(true);
    onBusy(true);
    setError("");
    try {
      const { payload, importes } = cotizacion;
      const res = await reprogramarReservaJugador(detalle.id, {
        ...payload,
        importes_esperados: { monto_total: importes.monto_total, monto_adelanto: importes.monto_adelanto },
      }, false);
      onActualizada(res);
    } catch (err) {
      setCotizacion(undefined);
      setError(mensajeErrorJugador(err, "No se pudo reprogramar. Consulta de nuevo el horario."));
      onError();
    } finally {
      release();
      setProcesando(false);
      onBusy(false);
    }
  }

  function cambiar(valor: string, setter: (valor: string) => void) {
    setter(valor);
    setCotizacion(undefined);
    setError("");
  }

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-extrabold text-[#0B2239]">Reprogramar reserva</h3>
          <p className="mt-1 text-xs text-slate-600">Cambios disponibles: {2 - detalle.reprogramaciones_count} de 2</p>
        </div>
        <button type="button" disabled={bloqueado || procesando} aria-expanded={abierto}
          onClick={() => { setAbierto(!abierto); setCotizacion(undefined); setError(""); }}
          className="min-h-11 rounded-full border border-[#124696]/30 px-4 text-xs font-bold text-[#124696] disabled:opacity-50">
          {abierto ? "Cerrar" : "Cambiar horario"}
        </button>
      </div>
      {abierto && (
        <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void consultar(); }}>
          <p className="text-xs leading-relaxed text-slate-600">El adelanto validado se aplica al nuevo total según la política vigente. El saldo puede cambiar. Tu reserva y ticket actuales siguen vigentes hasta que confirmes.</p>
          <fieldset disabled={procesando || bloqueado} className="space-y-3">
            <label className="block space-y-1 text-xs font-semibold text-slate-700">
              Cancha
              <select value={canchaId} onChange={(event) => cambiar(event.target.value, setCanchaId)} className={inputClass}>
                {opciones.map((cancha) => <option key={cancha.id} value={cancha.id}>{cancha.nombre}</option>)}
              </select>
            </label>
            <label className="block space-y-1 text-xs font-semibold text-slate-700">
              Nueva fecha (hora de Lima)
              <input required type="date" min={getTodayIsoDateLima()} value={fecha}
                onChange={(event) => cambiar(event.target.value, setFecha)} className={inputClass} />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1 text-xs font-semibold text-slate-700">
                Inicio
                <input required type="time" value={inicio} onChange={(event) => cambiar(event.target.value, setInicio)} className={inputClass} />
              </label>
              <label className="space-y-1 text-xs font-semibold text-slate-700">
                Fin
                <input required type="time" value={fin} onChange={(event) => cambiar(event.target.value, setFin)} className={inputClass} />
              </label>
            </div>
            <button type="submit" className={buttonClass}>{procesando ? "Consultando…" : "Consultar disponibilidad e importe"}</button>
          </fieldset>
          {error && <p role="alert" className="text-xs font-semibold text-red-600">{error}</p>}
          {cotizacion && (
            <div className="space-y-2 rounded-xl border border-[#16A34A]/30 bg-[#F7FAFC] p-3">
              <p className="text-xs font-bold text-[#0B2239]">Nuevo turno disponible al consultar</p>
              <p className="text-sm font-semibold text-[#0B2239]">{formatDateTimeLima(cotizacion.importes.inicio)} – {formatTimeLima(cotizacion.importes.fin)}</p>
              <dl className="space-y-1 text-xs text-slate-700">
                <div className="flex justify-between"><dt>Nuevo total</dt><dd>{formatSoles(cotizacion.importes.monto_total)}</dd></div>
                <div className="flex justify-between"><dt>Adelanto aplicado</dt><dd>{formatSoles(cotizacion.importes.monto_adelanto)}</dd></div>
                <div className="flex justify-between font-bold"><dt>Nuevo saldo en cancha</dt><dd>{formatSoles(cotizacion.importes.saldo_pendiente)}</dd></div>
              </dl>
              <p className="text-xs text-slate-600">Al confirmar se libera el turno anterior, se actualiza tu ticket y se utiliza una reprogramación. Se aplica la política de no devolución; el adelanto original se conserva en tus comprobantes.</p>
              <button type="button" disabled={procesando || bloqueado} onClick={() => void confirmar()} className={buttonClass}>
                {procesando ? "Procesando…" : "Confirmar reprogramación"}
              </button>
            </div>
          )}
        </form>
      )}
    </section>
  );
}
