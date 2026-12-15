"use client";

import { useEffect, useState } from "react";
import { actualizarReservaOperativa, obtenerDetalleAgenda, type AccionReserva } from "@/webapp/api/reservasOperacion";
import { formatDateTimeLima, formatSoles } from "@/webapp/lib/peruFormat";
import { ApiClientError, isAbortError } from "@/webapp/types/api";
import { METODOS_PAGO_SALDO, type MetodoPagoSaldo, type ReservaOperativaDetalle } from "@/webapp/types/reservasOperacion";
import { useMutacionAgenda } from "./agendaUI";
import {
  aviso, campo, ContactoReserva, DialogoOperativo, errorOperacion, formatearHorarioReserva,
  labelsEstadoReserva, peligro, primario, secundario, verde,
} from "./reservasUI";
import { VisorComprobante } from "./VisorComprobante";

const textos = {
  rechazar: { accion: "Rechazar", confirmar: "Confirmar rechazo", mensaje: "La solicitud será rechazada y el horario quedará libre.", exito: "Solicitud rechazada." },
  cancelar: { accion: "Cancelar reserva", confirmar: "Confirmar cancelación", mensaje: "La reserva se cancelará y el horario quedará libre.", exito: "Reserva cancelada." },
  "no-show": { accion: "Marcar inasistencia", confirmar: "Confirmar inasistencia", mensaje: "Se registrará la inasistencia y se conservará el adelanto.", exito: "Inasistencia registrada." },
  liberar: { accion: "Liberar horario", confirmar: "Confirmar liberación", mensaje: "La cancha volverá a estar disponible en este horario.", exito: "Horario liberado." },
};

type Confirmacion = keyof typeof textos;

export function DetalleAgenda({ id, dueno, liberar, cerrar, completar, actualizar }: {
  id: string;
  dueno: boolean;
  liberar: boolean;
  cerrar: () => void;
  completar: (mensaje: string) => void;
  actualizar: () => void;
}) {
  const [reserva, setReserva] = useState<ReservaOperativaDetalle>();
  const [errorLectura, setErrorLectura] = useState("");
  const [avisoCobro, setAvisoCobro] = useState("");
  const [revision, setRevision] = useState(0);
  const [confirmacion, setConfirmacion] = useState<Confirmacion>();
  const [metodo, setMetodo] = useState<MetodoPagoSaldo>();
  const [evidencia, setEvidencia] = useState<string>();
  const [ahora, setAhora] = useState(Date.now);
  const { ejecutar, ocupado, error, setError } = useMutacionAgenda();

  useEffect(() => {
    const controller = new AbortController();
    obtenerDetalleAgenda(id, controller.signal).then((detalle) => {
      if (!controller.signal.aborted) setReserva(detalle);
    }).catch((err: unknown) => {
      if (!controller.signal.aborted && !isAbortError(err)) {
        setErrorLectura(errorOperacion(err, "No se pudo cargar el turno."));
      }
    });
    return () => controller.abort();
  }, [id, revision]);

  useEffect(() => {
    const reloj = window.setInterval(() => setAhora(Date.now()), 15_000);
    return () => window.clearInterval(reloj);
  }, []);

  const bloqueo = reserva?.origen === "BLOQUEO_MANTENIMIENTO";
  const saldo = reserva?.saldo_por_cobrar ?? 0;
  const comprobante = reserva?.comprobantes.find((item) => item.estado_revision === "PENDIENTE");
  const confirmada = reserva?.estado === "CONFIRMADA";
  const validacion = !bloqueo && reserva?.estado === "POR_VALIDAR";
  const mostrarLiberar = dueno && bloqueo && confirmada;
  const opcion = confirmacion ?? (liberar && mostrarLiberar ? "liberar" : undefined);
  const puedeCancelar = dueno && !bloqueo && (confirmada || validacion || reserva?.estado === "PENDIENTE_PAGO");
  const desdeCheckin = reserva ? Date.parse(reserva.inicio) - 30 * 60_000 : Infinity;
  const fin = reserva ? Date.parse(reserva.fin) : Infinity;
  const puedeCheckin = confirmada && !bloqueo && ahora >= desdeCheckin;
  const puedeCobrar = reserva?.estado === "COMPLETADA" && !!reserva.checkin_at && saldo > 0;
  const puedeNoShow = confirmada && !bloqueo && ahora >= fin && ahora <= fin + 48 * 60 * 60_000;
  const mostrarConfirmacion = (opcion === "liberar" && mostrarLiberar) || (opcion === "cancelar" && puedeCancelar)
    || (opcion === "rechazar" && validacion) || (opcion === "no-show" && puedeNoShow);

  function enviar(accion: AccionReserva, mensaje: string) {
    void ejecutar(
      (signal) => actualizarReservaOperativa(id, accion, signal),
      (actual) => {
        if (accion.tipo === "cobrar-saldo") {
          setReserva(actual);
          setAvisoCobro(mensaje);
          actualizar();
        } else {
          completar(mensaje);
        }
      },
      (err) => {
        if (err instanceof ApiClientError && (err.status === 409 || err.status === 404 ||
          (accion.tipo === "cobrar-saldo" && (err.status >= 500 || err.isNetworkError)))) {
          actualizar();
          setReserva(undefined);
          setRevision((valor) => valor + 1);
        }
      },
    );
  }

  return (
    <DialogoOperativo lateral titulo={bloqueo ? "Detalle del bloqueo" : "Detalle del turno"} cerrar={cerrar} ocupado={ocupado}>
      <div className="space-y-4 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6">
        {errorLectura ? (
          <div className="space-y-2">
            <p role="alert" className="text-sm text-red-800">{errorLectura}</p>
            <button type="button" className={secundario} onClick={() => { setErrorLectura(""); setRevision((valor) => valor + 1); }}>Reintentar</button>
          </div>
        ) : !reserva && <p role="status" className="text-sm text-slate-700">Cargando detalle…</p>}
        {reserva && (
          <>
            <div>
              <p className="text-sm font-semibold text-slate-700">
                {bloqueo ? (confirmada ? "Bloqueo activo" : "Bloqueo liberado") : `${reserva.origen === "EXTERNA" ? "Externa" : "App"} · ${labelsEstadoReserva[reserva.estado]}`}
              </p>
              <h3 className="break-words text-xl font-extrabold">{reserva.cancha.nombre}</h3>
              <p className="text-sm font-semibold tabular-nums">{formatearHorarioReserva(reserva.inicio, reserva.fin)}</p>
            </div>
            {bloqueo ? <p className="break-words rounded-xl bg-slate-100 p-3">{reserva.motivo_bloqueo}</p> : (
              <>
                <ContactoReserva reserva={reserva} />
                <p className="break-all text-xs text-slate-600">Reserva {reserva.id}</p>
                {reserva.checkin_at && <p className="text-sm">Llegada confirmada · {formatDateTimeLima(reserva.checkin_at)} {reserva.responsable_llegada}</p>}
                <dl className="grid grid-cols-2 gap-3 rounded-xl bg-slate-100 p-3 text-sm tabular-nums sm:grid-cols-3">
                  <div><dt>Total</dt><dd className="font-extrabold">{formatSoles(reserva.monto_total)}</dd></div>
                  <div><dt>Adelanto recibido</dt><dd className="font-extrabold">{formatSoles(reserva.adelanto_recibido)}</dd></div>
                  <div><dt>Saldo pactado</dt><dd className="font-extrabold">{formatSoles(reserva.saldo_pendiente)}</dd></div>
                  <div><dt>Saldo cobrado en cancha</dt><dd className="font-extrabold">{formatSoles(reserva.saldo_cobrado)}</dd></div>
                  <div className={saldo > 0 ? "rounded-lg bg-amber-100 px-2" : ""}>
                    <dt>Saldo por cobrar</dt>
                    <dd className="font-extrabold">{formatSoles(saldo)}</dd>
                  </div>
                </dl>
                {reserva.saldo_pagado_at && (
                  <p className="text-sm tabular-nums text-slate-700">
                    Cobrado el {formatDateTimeLima(reserva.saldo_pagado_at)}{reserva.metodo_pago_saldo && ` · ${reserva.metodo_pago_saldo}`} {reserva.responsable_cobro}
                  </p>
                )}
                {reserva.codigo_qr && <p className="break-all text-sm font-bold tabular-nums">Código QR <code>{reserva.codigo_qr}</code></p>}
                {reserva.notas_internas && <p className="break-words text-sm text-slate-700">{reserva.notas_internas}</p>}
              </>
            )}
            {validacion && (
              <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3">
                <p className="break-words text-sm font-semibold tabular-nums">
                  {comprobante
                    ? `Abono declarado ${formatSoles(comprobante.monto_declarado)} · ${comprobante.metodo_pago_tipo}${comprobante.codigo_operacion ? ` · Operación ${comprobante.codigo_operacion}` : ""}`
                    : reserva.monto_adelanto > 0 ? "Comprobante pendiente sin registrar." : "Solicitud sin adelanto."}
                </p>
                {comprobante?.evidencia_endpoint
                  ? <button type="button" className={secundario} disabled={ocupado} onClick={() => setEvidencia(comprobante.id)}>Ver comprobante</button>
                  : comprobante && <p className="text-sm text-amber-900">Captura no disponible.</p>}
              </div>
            )}
            {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-800">{error}</p>}
            {avisoCobro && <p role="status" className="rounded-xl bg-green-100 p-3 text-sm font-bold">{avisoCobro}</p>}
            {mostrarConfirmacion && opcion ? (
              <form className="space-y-3 border-t border-slate-200 pt-4" onSubmit={(event) => {
                event.preventDefault();
                const motivo = String(new FormData(event.currentTarget).get("motivo") ?? "").trim();
                if (opcion === "liberar") enviar({ tipo: "cancelar", motivo: "Liberación de bloqueo de horario" }, textos.liberar.exito);
                else if (opcion === "no-show") enviar({ tipo: opcion, motivo: motivo || undefined }, textos[opcion].exito);
                else if (motivo) enviar({ tipo: opcion, motivo }, textos[opcion].exito);
                else setError("Ingresa el motivo para confirmar.");
              }}>
                <p className="text-sm font-semibold">{textos[opcion].mensaje}</p>
                {opcion !== "liberar" && (
                  <label className="block space-y-1 text-sm font-bold">
                    <span>Motivo {opcion === "no-show" && "(opcional)"}</span>
                    <textarea key={opcion} name="motivo" className={campo} rows={2}
                      required={opcion !== "no-show"} maxLength={opcion === "rechazar" ? 255 : 500} disabled={ocupado} />
                  </label>
                )}
                <div className="flex flex-wrap gap-2">
                  <button type="submit" className={peligro} disabled={ocupado}>{ocupado ? "Guardando…" : textos[opcion].confirmar}</button>
                  <button type="button" className={secundario} disabled={ocupado}
                    onClick={() => { if (liberar) cerrar(); else setConfirmacion(undefined); }}>Volver</button>
                </div>
              </form>
            ) : (
              <div className="space-y-3">
                {validacion && (
                  <button type="button" className={verde} disabled={ocupado || (reserva.monto_adelanto > 0 && !comprobante)}
                    onClick={() => enviar({ tipo: "aprobar" }, "Reserva confirmada.")}>
                    {ocupado ? "Guardando…" : reserva.monto_adelanto > 0 ? "Confirmar pago" : "Confirmar reserva"}
                  </button>
                )}
                {confirmada && !bloqueo && !puedeCheckin && (
                  <p className={aviso}>Check-in disponible desde {formatDateTimeLima(new Date(desdeCheckin).toISOString())}.</p>
                )}
                {(puedeCheckin || puedeCobrar) && (
                  <div className="space-y-2">
                    {saldo > 0 && (
                      <label className="block space-y-1 text-sm font-bold">
                        <span>Método de cobro en puerta</span>
                        <select className={campo} value={metodo ?? ""} disabled={ocupado}
                          onChange={(event) => setMetodo(METODOS_PAGO_SALDO.find((medio) => medio === event.target.value))}>
                          <option value="">{puedeCobrar ? "Selecciona un método" : "Dejar saldo pendiente"}</option>
                          {METODOS_PAGO_SALDO.map((medio) => <option key={medio}>{medio}</option>)}
                        </select>
                      </label>
                    )}
                    <button type="button" className={primario} disabled={ocupado || (puedeCobrar && !metodo)}
                      onClick={() => {
                        if (puedeCobrar && metodo) enviar({ tipo: "cobrar-saldo", metodoPago: metodo }, "Saldo cobrado en cancha.");
                        else if (puedeCheckin) enviar({ tipo: "checkin", metodoPago: saldo > 0 ? metodo : undefined }, "Llegada registrada.");
                      }}>
                      {ocupado ? "Guardando…" : puedeCobrar ? `Confirmar cobro de ${formatSoles(saldo)}` : saldo > 0 && metodo ? `Confirmar llegada y cobro de ${formatSoles(saldo)}` : "Confirmar solo la llegada"}
                    </button>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  {validacion && <button type="button" className={peligro} disabled={ocupado} onClick={() => setConfirmacion("rechazar")}>{textos.rechazar.accion}</button>}
                  {puedeNoShow && <button type="button" className={peligro} disabled={ocupado} onClick={() => setConfirmacion("no-show")}>{textos["no-show"].accion}</button>}
                  {puedeCancelar && <button type="button" className={peligro} disabled={ocupado} onClick={() => setConfirmacion("cancelar")}>{textos.cancelar.accion}</button>}
                  {mostrarLiberar && <button type="button" className={secundario} disabled={ocupado} onClick={() => setConfirmacion("liberar")}>{textos.liberar.accion}</button>}
                </div>
              </div>
            )}
          </>
        )}
      </div>
      {evidencia && <VisorComprobante id={evidencia} cerrar={() => setEvidencia(undefined)} />}
    </DialogoOperativo>
  );
}
