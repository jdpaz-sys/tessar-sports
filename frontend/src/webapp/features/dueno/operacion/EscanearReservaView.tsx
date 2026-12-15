"use client";

import { Camera, Check, CircleHelp, Keyboard, ScanLine } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { actualizarReservaOperativa, buscarReservaPorQR, type AccionReserva } from "@/webapp/api/reservasOperacion";
import { AGENDA_ROUTE } from "@/webapp/components/BottomNav";
import { VALIDAR_ROUTE } from "@/webapp/features/auth/loginRedirect";
import { formatDateTimeLima, formatSoles } from "@/webapp/lib/peruFormat";
import { ApiClientError } from "@/webapp/types/api";
import { METODOS_PAGO_SALDO, type MetodoPagoSaldo, type ReservaOperativaDetalle } from "@/webapp/types/reservasOperacion";
import { CamaraQR } from "./CamaraQR";
import { aviso, campo, ContactoReserva, DialogoOperativo, errorOperacion, formatearHorarioReserva, labelsEstadoReserva, peligro, primario, secundario, verde } from "./reservasUI";

const etiquetasPago: Record<MetodoPagoSaldo, string> = {
  EFECTIVO: "Efectivo", YAPE: "Yape", PLIN: "Plin", TRANSFERENCIA: "Transferencia", TARJETA: "Tarjeta", OTRO: "Otro",
};
const MEDIA_HORA = 30 * 60_000;
const CUARENTA_Y_OCHO_HORAS = 48 * 60 * 60_000;

function FichaReserva({ reserva, bloqueo, consultar, ocupado, operar, error }: {
  reserva: ReservaOperativaDetalle;
  bloqueo: boolean;
  consultar: () => void;
  ocupado: boolean;
  operar: (accion: AccionReserva) => void;
  error: string;
}) {
  const [ahora, setAhora] = useState(Date.now);
  const [metodo, setMetodo] = useState<MetodoPagoSaldo | "">("");
  const [confirmacion, setConfirmacion] = useState<"checkin" | "no-show">();
  const [ayudaAbierta, setAyudaAbierta] = useState(false);
  const idAyuda = useId();
  const saldo = reserva.saldo_por_cobrar;
  const activa = reserva.estado === "CONFIRMADA" && reserva.origen !== "BLOQUEO_MANTENIMIENTO";
  const desdeCheckin = Date.parse(reserva.inicio) - MEDIA_HORA;
  const fin = Date.parse(reserva.fin);
  const enVentanaNoShow = ahora >= fin && ahora <= fin + CUARENTA_Y_OCHO_HORAS;

  useEffect(() => {
    if (!activa) return;
    const timer = window.setInterval(() => setAhora(Date.now()), 5_000);
    const refrescar = () => setAhora(Date.now());
    window.addEventListener("focus", refrescar);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refrescar);
    };
  }, [activa]);

  return (
    <article className="overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-sm">
      {(activa || reserva.estado === "COMPLETADA") && (
        <div className={`space-y-2 p-4 tabular-nums sm:p-6 ${saldo > 0 ? "bg-[#F59E0B] text-[#0B2239]" : "bg-[#16A34A] text-slate-950"}`}>
          {saldo > 0 ? (
            <p className="text-xl font-extrabold sm:text-2xl">COBRAR EN PUERTA: <span className="whitespace-nowrap">{formatSoles(saldo)}</span></p>
          ) : (
            <p className="text-xl font-extrabold sm:text-2xl">
              {reserva.saldo_pagado_at ? "SALDO COBRADO" : "SIN SALDO EN PUERTA"}
            </p>
          )}
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-bold">
            <span>Total {formatSoles(reserva.monto_total)}</span>
            <span>Adelanto validado {formatSoles(reserva.adelanto_recibido)}</span>
            <span>Saldo pactado {formatSoles(reserva.saldo_pendiente)}</span>
            <span>Saldo cobrado {formatSoles(reserva.saldo_cobrado)}</span>
            {saldo === 0 && <span>Por cobrar {formatSoles(saldo)}</span>}
          </p>
        </div>
      )}
      <div className="space-y-3 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className={`rounded-full px-3 py-1 text-sm font-extrabold ${reserva.estado === "POR_VALIDAR" ? "bg-amber-100" : "bg-slate-100"}`}>{labelsEstadoReserva[reserva.estado]}</p>
          {reserva.codigo_qr && <p className="break-all font-mono text-xs font-semibold text-slate-700">{reserva.codigo_qr}</p>}
        </div>
        <h2 className="text-2xl font-extrabold">{reserva.cancha.nombre} <span className="text-base font-semibold text-slate-600">· {reserva.cancha.modalidad}</span></h2>
        <p className="text-base font-semibold tabular-nums text-slate-700">{formatearHorarioReserva(reserva.inicio, reserva.fin)}</p>
        <ContactoReserva reserva={reserva} />

        {reserva.checkin_at && (
          <p role="status" className="rounded-xl bg-green-100 px-4 py-3 text-sm font-bold">
            Llegada confirmada {reserva.checkin_at && `· ${formatDateTimeLima(reserva.checkin_at)}`}
          </p>
        )}
        {reserva.estado === "NO_SHOW" && (
          <p role="status" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-900">
            Inasistencia registrada. La reserva quedó cerrada.
          </p>
        )}
        {reserva.estado === "POR_VALIDAR" && (
          <Link href={VALIDAR_ROUTE} className={primario}>Ir a Validar</Link>
        )}
        {ocupado && !confirmacion && <p role="status" className="text-sm font-bold">Registrando llegada…</p>}
        {error && (!confirmacion || bloqueo) && <p role="alert" className={aviso}>{error}</p>}
        {!activa && reserva.checkin_at && saldo > 0 && (
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primario} disabled={ocupado} onClick={() => bloqueo ? consultar() : setConfirmacion("checkin")}>
              {bloqueo ? "Volver a consultar el estado" : "Registrar saldo cobrado"}
            </button>
            {!ocupado && <Link href={AGENDA_ROUTE} className={secundario}>Buscar reserva en Agenda</Link>}
          </div>
        )}
        {activa && (bloqueo ? (
          <button type="button" className={secundario} disabled={ocupado} onClick={consultar}>Volver a consultar el estado</button>
        ) : (
          <div className="space-y-3 border-t border-slate-200 pt-4">
            {ahora < desdeCheckin && <p className={aviso}>La llegada se puede registrar desde {formatDateTimeLima(new Date(desdeCheckin).toISOString())}.</p>}
            {ahora >= fin && !enVentanaNoShow && <p className={aviso}>Venció el plazo de 48 horas para registrar la inasistencia.</p>}
            <div className="flex flex-wrap gap-2">
              <button type="button" className={verde} disabled={ocupado || ahora < desdeCheckin} onClick={() => {
                if (saldo > 0) setConfirmacion("checkin");
                else operar({ tipo: "checkin" });
              }}>
                <Check className="size-4" aria-hidden="true" /> {saldo > 0 ? "Registrar cobro y llegada" : "Registrar llegada"}
              </button>
              {saldo > 0 && (
                <>
                  <button type="button" className={secundario} disabled={ocupado || ahora < desdeCheckin} onClick={() => operar({ tipo: "checkin" })}>Confirmar solo la llegada</button>
                  <button type="button" className={`${secundario} min-w-11 shrink-0 rounded-full px-0`}
                    aria-label="Ayuda sobre llegada y cobro" aria-expanded={ayudaAbierta} aria-controls={idAyuda}
                    onClick={() => setAyudaAbierta((abierta) => !abierta)}>
                    <CircleHelp className="size-5" aria-hidden="true" />
                  </button>
                </>
              )}
              {enVentanaNoShow && <button type="button" className={peligro} disabled={ocupado} onClick={() => setConfirmacion("no-show")}>Marcar inasistencia</button>}
            </div>
            {saldo > 0 && (
              <div id={idAyuda} hidden={!ayudaAbierta} className="rounded-xl border border-slate-300 bg-slate-50 p-3 text-sm leading-relaxed">
                <dl className="space-y-3">
                  <div>
                    <dt className="font-extrabold">Confirmar solo la llegada</dt>
                    <dd>Registra que el jugador llegó al complejo. El saldo pendiente se mantiene y podrás registrar su cobro posteriormente.</dd>
                  </div>
                  <div>
                    <dt className="font-extrabold">Registrar cobro y llegada</dt>
                    <dd>Confirma la llegada y registra que el complejo recibió el saldo restante. Selecciona esta opción únicamente cuando el dinero haya sido recibido.</dd>
                  </div>
                </dl>
              </div>
            )}
          </div>
        ))}
      </div>
      {confirmacion && !bloqueo && (
        <DialogoOperativo titulo={confirmacion === "checkin" ? "Confirmar cobro en puerta" : "Confirmar inasistencia"}
          cerrar={() => setConfirmacion(undefined)} ocupado={ocupado}>
          <form className="space-y-4 p-4 sm:p-5" onSubmit={(event) => {
            event.preventDefault();
            if (confirmacion === "no-show") operar({ tipo: "no-show" });
            else if (metodo) operar({ tipo: activa ? "checkin" : "cobrar-saldo", metodoPago: metodo });
          }}>
            {confirmacion === "checkin" ? (
              <>
                <p className="rounded-xl bg-[#F59E0B] p-3 font-extrabold tabular-nums">Confirma que recibiste {formatSoles(saldo)}.</p>
                <label className="block space-y-1 text-sm font-bold">
                  <span>Método de pago del saldo</span>
                  <select className={campo} value={metodo} disabled={ocupado} required onChange={(event) => setMetodo(event.target.value as MetodoPagoSaldo | "")}>
                    <option value="">Selecciona un método</option>
                    {METODOS_PAGO_SALDO.map((opcion) => <option key={opcion} value={opcion}>{etiquetasPago[opcion]}</option>)}
                  </select>
                </label>
              </>
            ) : (
              <p className="font-medium">La reserva se cerrará como inasistencia. El adelanto, si lo hubo, quedará retenido.</p>
            )}
            {ocupado && <p role="status" className="text-sm font-bold">Guardando la operación…</p>}
            {error && <p role="alert" className={aviso}>{error}</p>}
            <button type="submit" className={confirmacion === "checkin" ? verde : peligro}
              disabled={ocupado || (confirmacion === "checkin" && !metodo)}>
              {confirmacion === "checkin" ? activa ? "Confirmar cobro y llegada" : "Confirmar saldo recibido" : "Confirmar inasistencia"}
            </button>
          </form>
        </DialogoOperativo>
      )}
    </article>
  );
}

export function EscanearReservaView() {
  const [modo, setModo] = useState<"camara" | "manual">("camara");
  const [codigo, setCodigo] = useState("");
  const [reserva, setReserva] = useState<ReservaOperativaDetalle>();
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [requiereValidacion, setRequiereValidacion] = useState(false);
  const [bloqueo, setBloqueo] = useState(false);
  const [camaraAutomatica, setCamaraAutomatica] = useState(false);
  const solicitud = useRef<AbortController | null>(null);
  const entrada = useRef<HTMLInputElement>(null);

  useEffect(() => () => solicitud.current?.abort(), []);

  const buscar = useCallback(async (valor: string) => {
    if (solicitud.current) return;
    const limpio = valor.trim();
    const normalizado = /^fdp-[0-9a-f]{32}$/i.test(limpio) ? limpio.toUpperCase() : limpio;
    if (!normalizado || Array.from(normalizado).length > 120 || /[\u0000-\u001f\u007f/\\]/.test(normalizado) || normalizado === "." || normalizado === "..") {
      setError("Ingresa el código de reserva tal como aparece debajo del QR.");
      setRequiereValidacion(false);
      return;
    }

    const controller = new AbortController();
    solicitud.current = controller;
    setCodigo(normalizado);
    setOcupado(true);
    setError("");
    setRequiereValidacion(false);
    setReserva(undefined);
    setBloqueo(false);
    setCamaraAutomatica(false);
    try {
      const detalle = await buscarReservaPorQR(normalizado, controller.signal);
      if (!controller.signal.aborted) setReserva(detalle);
    } catch (err) {
      if (controller.signal.aborted) return;
      const noEncontrada = err instanceof ApiClientError && err.code === "RESERVA_NOT_FOUND";
      setError(noEncontrada
        ? "Código no disponible en esta sede. Comprueba si el QR es de aquí, si sigue vigente y si la reserva ya fue confirmada."
        : errorOperacion(err, "No se pudo verificar el código. Intenta nuevamente."));
      setRequiereValidacion(noEncontrada);
    } finally {
      if (solicitud.current === controller) {
        solicitud.current = null;
        if (!controller.signal.aborted) setOcupado(false);
      }
    }
  }, []);

  async function operar(accion: AccionReserva) {
    if (!reserva || solicitud.current || bloqueo) return;
    const controller = new AbortController();
    solicitud.current = controller;
    setOcupado(true);
    setError("");
    try {
      const actual = await actualizarReservaOperativa(reserva.id, accion, controller.signal);
      if (!controller.signal.aborted) setReserva(actual);
    } catch (err) {
      if (controller.signal.aborted) return;
      const verificar = err instanceof ApiClientError && (err.status === 409 || err.status === 404 || err.status >= 500 || err.isNetworkError);
      setBloqueo(verificar);
      setError(errorOperacion(err, "No se pudo registrar la acción. Verifica el estado de la reserva."));
    } finally {
      if (solicitud.current === controller) {
        solicitud.current = null;
        if (!controller.signal.aborted) setOcupado(false);
      }
    }
  }

  function siguiente() {
    setReserva(undefined);
    setCodigo("");
    setError("");
    setBloqueo(false);
    setCamaraAutomatica(modo === "camara");
    if (modo === "manual") requestAnimationFrame(() => entrada.current?.focus());
  }

  return (
    <section className="mx-auto max-w-3xl space-y-5 text-[#0B2239]">
      <header>
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Escáner QR</h1>
        <p className="mt-2 text-base font-semibold text-slate-700">Verifica la reserva y registra la llegada del equipo.</p>
      </header>

      {reserva ? (
        <>
          <FichaReserva key={`${reserva.id}:${reserva.estado}:${reserva.saldo_pagado_at ?? ""}`} reserva={reserva} error={error} bloqueo={bloqueo} ocupado={ocupado}
            consultar={() => void buscar(reserva.codigo_qr || codigo)} operar={(accion) => void operar(accion)} />
          <button type="button" className={primario} disabled={ocupado} onClick={siguiente}>
            <ScanLine className="size-5" aria-hidden="true" /> Escanear siguiente reserva
          </button>
        </>
      ) : (
        <div className="space-y-4 rounded-2xl border border-slate-300 bg-white p-4 shadow-sm sm:p-6">
          <div className="grid grid-cols-2 gap-2" aria-label="Modo de búsqueda">
            <button type="button" className={modo === "camara" ? primario : secundario} aria-pressed={modo === "camara"} onClick={() => { setModo("camara"); setCamaraAutomatica(false); }}>
              <Camera className="size-4 shrink-0" aria-hidden="true" /> Cámara
            </button>
            <button type="button" className={modo === "manual" ? primario : secundario} aria-pressed={modo === "manual"} onClick={() => { setModo("manual"); setCamaraAutomatica(false); requestAnimationFrame(() => entrada.current?.focus()); }}>
              <Keyboard className="size-4 shrink-0" aria-hidden="true" /> Código manual
            </button>
          </div>
          {modo === "camara" ? (
            <CamaraQR autoIniciar={camaraAutomatica} bloqueada={ocupado} detectar={buscar} />
          ) : (
            <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void buscar(codigo); }}>
              <label className="block space-y-1 text-sm font-bold">
                <span>Código de reserva</span>
                <input ref={entrada} type="text" className={`${campo} font-mono`} required maxLength={120} autoCorrect="off"
                  autoCapitalize="characters" autoComplete="off" spellCheck={false} value={codigo} onChange={(event) => setCodigo(event.target.value)} />
              </label>
              <button type="submit" className={primario} disabled={ocupado || !codigo.trim()}>Buscar reserva</button>
            </form>
          )}
          {ocupado && <p role="status" className="text-sm font-bold">Verificando reserva…</p>}
          {error && (
            <div className={aviso}>
              <p role="alert">{error}</p>
              {requiereValidacion && <Link href={VALIDAR_ROUTE} className="inline-flex min-h-11 items-center font-extrabold text-[#124696] underline underline-offset-2">Revisar pagos por validar</Link>}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
