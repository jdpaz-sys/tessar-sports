"use client";

import {
  ArrowRight,
  ChevronDown,
  CircleCheck,
  QrCode,
  RefreshCw,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  actualizarReservaOperativa,
  obtenerDetalleAgenda,
  type AccionReserva,
} from "@/webapp/api/reservasOperacion";
import { ESCANEAR_ROUTE, VALIDAR_ROUTE } from "@/webapp/features/auth/loginRedirect";
import { formatDateTimeLima, formatSoles } from "@/webapp/lib/peruFormat";
import { ApiClientError, isAbortError } from "@/webapp/types/api";
import type { ReservaOperativaDetalle } from "@/webapp/types/reservasOperacion";
import { formatModalidadLabel } from "../config/configTabs";
import { useMutacionAgenda } from "./agendaUI";
import {
  campo,
  claseEstadoReserva,
  ContactoReserva,
  DialogoOperativo,
  errorOperacion,
  formatearHorarioReserva,
  formatearMetodoPago,
  labelsEstadoReserva,
  peligro,
  primario,
  ResumenEconomicoReserva,
  secundario,
} from "./reservasUI";

const textos = {
  cancelar: {
    accion: "Cancelar reserva",
    confirmar: "Confirmar cancelación",
    mensaje: "La reserva pasará a cancelada y el horario quedará disponible.",
    exito: "Reserva cancelada.",
  },
  "no-show": {
    accion: "Marcar inasistencia",
    confirmar: "Confirmar inasistencia",
    mensaje: "Se registrará la inasistencia del turno y se conservará el adelanto recibido.",
    exito: "Inasistencia registrada.",
  },
  "corregir-inasistencia": {
    accion: "Corregir inasistencia",
    confirmar: "Confirmar corrección",
    mensaje: "Confirma que el jugador asistió. Si queda un saldo, volverá a estar por cobrar.",
    exito: "Inasistencia corregida. Asistencia confirmada.",
  },
  liberar: {
    accion: "Liberar horario",
    confirmar: "Confirmar liberación",
    mensaje: "La cancha volverá a estar disponible en este horario.",
    exito: "Horario liberado.",
  },
} as const;

type Confirmacion = keyof typeof textos;

export function DetalleAgenda({
  id,
  dueno,
  liberar,
  cerrar,
  completar,
  actualizar,
}: {
  id: string;
  dueno: boolean;
  liberar: boolean;
  cerrar: () => void;
  completar: (mensaje: string) => void;
  actualizar: () => void;
}) {
  const [reserva, setReserva] = useState<ReservaOperativaDetalle>();
  const [errorLectura, setErrorLectura] = useState("");
  const [verificando, setVerificando] = useState(false);
  const [verificacionPendiente, setVerificacionPendiente] = useState(false);
  const [confirmacion, setConfirmacion] = useState<Confirmacion>();
  const [ahora, setAhora] = useState(Date.now);
  const { ejecutar, ocupado, error, setError } = useMutacionAgenda();

  const [revision, setRevision] = useState(0);
  const consultarRef = useRef<AbortController | null>(null);

  useEffect(() => () => consultarRef.current?.abort(), []);

  const verificarEstadoActual = useCallback(() => {
    consultarRef.current?.abort();
    const controller = new AbortController();
    consultarRef.current = controller;
    setVerificando(true);
    obtenerDetalleAgenda(id, controller.signal)
      .then((detalle) => {
        if (controller.signal.aborted) return;
        setReserva(detalle);
        setErrorLectura("");
        setVerificacionPendiente(false);
        setError("");
        actualizar();
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || isAbortError(err)) return;
        setError(errorOperacion(err, "No se pudo consultar el estado actualizado del turno."));
      })
      .finally(() => {
        if (consultarRef.current === controller) {
          consultarRef.current = null;
          if (!controller.signal.aborted) setVerificando(false);
        }
      });
  }, [actualizar, id, setError]);

  useEffect(() => {
    const controller = new AbortController();
    obtenerDetalleAgenda(id, controller.signal)
      .then((detalle) => {
        if (!controller.signal.aborted) {
          setReserva(detalle);
          setErrorLectura("");
        }
      })
      .catch((err: unknown) => {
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
  const ultimoRechazo = reserva?.comprobantes.find(
    (item) => item.estado_revision === "RECHAZADO" && item.motivo_rechazo
  )?.motivo_rechazo;
  const confirmada = reserva?.estado === "CONFIRMADA";
  const validacion = !bloqueo && reserva?.estado === "POR_VALIDAR";
  const mostrarLiberar = dueno && bloqueo && confirmada;
  const opcion = confirmacion ?? (liberar && mostrarLiberar ? "liberar" : undefined);
  const puedeCancelar =
    dueno && !bloqueo && (confirmada || validacion || reserva?.estado === "PENDIENTE_PAGO");
  const desdeCheckin = reserva ? Date.parse(reserva.inicio) - 30 * 60_000 : Infinity;
  const fin = reserva ? Date.parse(reserva.fin) : Infinity;
  const puedeCheckin = confirmada && !bloqueo && ahora >= desdeCheckin;
  const puedeCorregir = dueno && reserva?.estado === "NO_SHOW" && !bloqueo;
  const puedeCobrar = reserva?.estado === "COMPLETADA" &&
    Boolean(reserva.checkin_at || reserva.correccion_inasistencia) && saldo > 0;
  const puedeNoShow = confirmada && !bloqueo && ahora >= fin && ahora <= fin + 48 * 60 * 60_000;
  const mostrarConfirmacion =
    (opcion === "liberar" && mostrarLiberar) ||
    (opcion === "cancelar" && puedeCancelar) ||
    (opcion === "no-show" && puedeNoShow) ||
    (opcion === "corregir-inasistencia" && puedeCorregir);

  const tieneDetallesExtra = Boolean(
    !bloqueo && reserva && (reserva.codigo_qr || reserva.notas_internas || reserva.id)
  );

  function enviar(accion: AccionReserva, mensaje: string) {
    if (verificacionPendiente || verificando) return;
    void ejecutar(
      (signal) => actualizarReservaOperativa(id, accion, signal),
      () => completar(mensaje),
      (err) => {
        const incierto =
          err instanceof ApiClientError &&
          (err.status === 409 ||
            err.status === 404 ||
            err.status >= 500 ||
            err.isNetworkError);
        if (incierto) {
          setVerificacionPendiente(true);
          verificarEstadoActual();
        }
      }
    );
  }

  return (
    <DialogoOperativo
      lateral
      titulo={bloqueo ? "Detalle del bloqueo" : "Detalle de la reserva"}
      cerrar={cerrar}
      ocupado={ocupado || verificando}
    >
      <div className="space-y-4 p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-5">
        {errorLectura && !reserva ? (
          <div className="space-y-3 rounded-2xl border border-red-200 bg-red-50 p-4">
            <p role="alert" className="text-sm font-semibold text-red-800">
              {errorLectura}
            </p>
            <button
              type="button"
              className={secundario}
              onClick={() => {
                setErrorLectura("");
                setRevision((valor) => valor + 1);
              }}
            >
              Reintentar
            </button>
          </div>
        ) : !reserva ? (
          <div role="status" className="space-y-3 py-2">
            <p className="text-sm font-semibold text-slate-600">Cargando detalle del turno…</p>
            <div aria-hidden="true" className="h-24 animate-pulse rounded-2xl bg-slate-100" />
            <div aria-hidden="true" className="h-28 animate-pulse rounded-2xl bg-slate-100" />
          </div>
        ) : (
          <>
            {/* Encabezado limpio del turno */}
            <header className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-extrabold ${claseEstadoReserva(
                    reserva.estado,
                    bloqueo
                  )}`}
                >
                  {bloqueo
                    ? confirmada
                      ? "Bloqueo activo"
                      : "Bloqueo liberado"
                    : labelsEstadoReserva[reserva.estado]}
                </span>
                {!bloqueo && (
                  <span className="rounded-full bg-[#F7FAFC] px-2.5 py-0.5 text-xs font-semibold text-slate-600 ring-1 ring-slate-200">
                    {reserva.origen === "EXTERNA" ? "Reserva externa" : "Reserva por app"}
                  </span>
                )}
              </div>
              <h3 className="break-words text-xl font-extrabold tracking-tight text-[#0B2239]">
                {reserva.cancha.nombre}{" "}
                <span className="text-base font-semibold text-slate-600">
                  · {formatModalidadLabel(reserva.cancha.modalidad)}
                </span>
              </h3>
              <p className="text-sm font-semibold tabular-nums text-slate-700">
                {formatearHorarioReserva(reserva.inicio, reserva.fin)}
              </p>
            </header>

            {bloqueo ? (
              <div className="rounded-2xl border border-slate-200 bg-[#F7FAFC] p-3.5 text-sm text-[#0B2239]">
                <p className="text-xs font-semibold text-slate-600">Motivo registrado</p>
                <p className="mt-1 break-words font-semibold">
                  {reserva.motivo_bloqueo || "Horario reservado para mantenimiento."}
                </p>
              </div>
            ) : (
              <>
                <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
                  <ContactoReserva reserva={reserva} />
                  {reserva.checkin_at && (
                    <p className="mt-2 flex items-center gap-1.5 border-t border-slate-100 pt-2 text-xs font-bold text-[#0B2239] tabular-nums">
                      <CircleCheck className="size-4 shrink-0 text-[#16A34A]" aria-hidden="true" />
                      <span>
                        Llegada confirmada · {formatDateTimeLima(reserva.checkin_at)}
                        {reserva.responsable_llegada ? ` · ${reserva.responsable_llegada}` : ""}
                      </span>
                    </p>
                  )}
                </div>

                <ResumenEconomicoReserva reserva={reserva} />

                {(reserva.estado === "NO_SHOW" || reserva.inasistencia) && (
                  <section aria-label="Registro de inasistencia" className="space-y-1 rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm">
                    <h4 className="font-bold text-[#0B2239]">Registro de inasistencia</h4>
                    {reserva.inasistencia ? (
                      <>
                        {reserva.inasistencia.motivo && <p className="break-words">{reserva.inasistencia.motivo}</p>}
                        <p className="text-xs text-slate-600">
                          {reserva.inasistencia.automatica ? "Sistema" : reserva.inasistencia.responsable || "Registrada por la sede"}
                          {" · "}{formatDateTimeLima(reserva.inasistencia.registrada_at)}
                        </p>
                      </>
                    ) : <p className="text-xs text-slate-600">Sin datos de auditoría en el historial.</p>}
                  </section>
                )}
                {reserva.correccion_inasistencia && (
                  <section aria-label="Corrección de inasistencia" className="space-y-1 rounded-xl border border-green-200 bg-green-50 px-3.5 py-3 text-sm">
                    <h4 className="font-bold text-[#0B2239]">Asistencia confirmada por corrección</h4>
                    <p className="break-words">{reserva.correccion_inasistencia.motivo}</p>
                    <p className="text-xs text-slate-700">
                      {formatDateTimeLima(reserva.correccion_inasistencia.registrada_at)}
                      {reserva.correccion_inasistencia.responsable && ` · ${reserva.correccion_inasistencia.responsable}`}
                      {" · Hora de corrección"}
                    </p>
                  </section>
                )}
                {reserva.motivo_cancelacion && (
                  <p className="rounded-xl border border-slate-200 bg-[#F7FAFC] px-3.5 py-2.5 text-xs font-medium text-slate-700 break-words">
                    Motivo de cancelación: <strong className="text-[#0B2239]">{reserva.motivo_cancelacion}</strong>
                  </p>
                )}
                {ultimoRechazo && (
                  <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800 break-words">
                    Motivo de rechazo: <strong>{ultimoRechazo}</strong>
                  </p>
                )}
              </>
            )}

            {/* Resumen contextual cuando requiere validación de pago (sin duplicar el formulario de Validar) */}
            {validacion && (
              <div className="space-y-2.5 rounded-2xl border border-amber-300 bg-amber-50/85 p-3.5 text-[#0B2239]">
                <div className="space-y-1">
                  <p className="text-xs font-extrabold text-amber-950">
                    Validación de comprobante requerida
                  </p>
                  <p className="break-words text-sm font-semibold tabular-nums text-slate-800">
                    {comprobante
                      ? `Declarado ${formatSoles(comprobante.monto_declarado)} · ${formatearMetodoPago(
                          comprobante.metodo_pago_tipo
                        )}${comprobante.codigo_operacion ? ` · Op. ${comprobante.codigo_operacion}` : ""}`
                      : reserva.monto_adelanto > 0
                        ? "El jugador aún no registra un comprobante pendiente."
                        : "Solicitud sin adelanto previo."}
                  </p>
                </div>
              </div>
            )}

            {error && (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-800">
                {error}
              </p>
            )}

            {verificacionPendiente ? (
              <div className="space-y-2.5 rounded-2xl border border-amber-300 bg-amber-50 p-3.5">
                <p className="text-sm font-semibold text-[#0B2239]">
                  Verifica el estado actualizado del turno antes de repetir la operación para evitar registros duplicados.
                </p>
                <button
                  type="button"
                  className={`${primario} w-full`}
                  disabled={verificando}
                  onClick={verificarEstadoActual}
                >
                  <RefreshCw className={`size-4 shrink-0 ${verificando ? "animate-spin" : ""}`} aria-hidden="true" />
                  <span>{verificando ? "Consultando estado…" : "Consultar estado actualizado"}</span>
                </button>
              </div>
            ) : mostrarConfirmacion && opcion ? (
              <form
                className="space-y-3 rounded-2xl border border-slate-200 bg-[#F7FAFC] p-3.5"
                onSubmit={(event) => {
                  event.preventDefault();
                  const motivo = String(new FormData(event.currentTarget).get("motivo") ?? "").trim();
                  if (opcion === "liberar") {
                    enviar({ tipo: "cancelar", motivo: "Liberación de bloqueo de horario" }, textos.liberar.exito);
                  } else if (opcion === "no-show") {
                    enviar({ tipo: opcion, motivo: motivo || undefined }, textos[opcion].exito);
                  } else if (motivo) {
                    enviar({ tipo: opcion, motivo }, textos[opcion].exito);
                  } else {
                    setError("Ingresa el motivo para confirmar.");
                  }
                }}
              >
                <p className="text-sm font-semibold text-[#0B2239]">{textos[opcion].mensaje}</p>
                {opcion !== "liberar" && (
                  <label className="block space-y-1 text-sm font-bold">
                    <span>Motivo {opcion === "no-show" && "(opcional)"}</span>
                    <textarea
                      key={opcion}
                      name="motivo"
                      className={campo}
                      rows={2}
                      required={opcion !== "no-show"}
                      maxLength={500}
                      disabled={ocupado}
                    />
                  </label>
                )}
                <div className="flex flex-wrap gap-2">
                  <button type="submit" className={opcion === "corregir-inasistencia" ? primario : peligro} disabled={ocupado}>
                    {ocupado ? "Guardando…" : textos[opcion].confirmar}
                  </button>
                  <button
                    type="button"
                    className={secundario}
                    disabled={ocupado}
                    onClick={() => {
                      setError("");
                      if (liberar) cerrar();
                      else setConfirmacion(undefined);
                    }}
                  >
                    Volver
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-3">
                {/* 1. Acceso contextual a Validar pagos (sin duplicar formulario) */}
                {validacion && (
                  <Link
                    href={`${VALIDAR_ROUTE}?reserva=${encodeURIComponent(reserva.id)}`}
                    className={`${primario} w-full`}
                  >
                    <span>Ir a Validar pagos</span>
                    <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                  </Link>
                )}

                {/* 2. Acceso contextual a Recepción QR para reservas confirmadas (sin obligar a reescanear QR) */}
                {confirmada && !bloqueo && (
                  <div className="space-y-2">
                    {!puedeCheckin && (
                      <p className="rounded-xl border border-slate-200 bg-[#F7FAFC] px-3.5 py-2.5 text-xs font-semibold text-slate-700 tabular-nums">
                        El registro de llegada se habilita desde{" "}
                        <strong className="text-[#0B2239]">
                          {formatDateTimeLima(new Date(desdeCheckin).toISOString())}
                        </strong>{" "}
                        (30 min antes del inicio).
                      </p>
                    )}
                    <Link
                      href={`${ESCANEAR_ROUTE}?reserva=${encodeURIComponent(reserva.id)}`}
                      className={`${puedeCheckin ? primario : secundario} w-full`}
                    >
                      <QrCode className="size-4 shrink-0" aria-hidden="true" />
                      <span>{puedeCheckin ? "Atender llegada en Recepción" : "Abrir ficha en Recepción"}</span>
                    </Link>
                  </div>
                )}

                {puedeCobrar && (
                  <Link
                    href={`${ESCANEAR_ROUTE}?reserva=${encodeURIComponent(reserva.id)}`}
                    className={`${primario} w-full`}
                  >
                    <Wallet className="size-4 shrink-0" aria-hidden="true" />
                    <span>Registrar cobro en cancha ({formatSoles(saldo)})</span>
                  </Link>
                )}

                {puedeCorregir && (
                  <button type="button" className={secundario} onClick={() => {
                    setError("");
                    setConfirmacion("corregir-inasistencia");
                  }}>
                    {textos["corregir-inasistencia"].accion}
                  </button>
                )}

                {/* Acciones administrativas secundarias */}
                {(puedeNoShow || puedeCancelar || mostrarLiberar) && (
                  <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-2">
                    {puedeNoShow && (
                      <button
                        type="button"
                        className={peligro}
                        disabled={ocupado}
                        onClick={() => {
                          setError("");
                          setConfirmacion("no-show");
                        }}
                      >
                        {textos["no-show"].accion}
                      </button>
                    )}
                    {puedeCancelar && (
                      <button
                        type="button"
                        className={peligro}
                        disabled={ocupado}
                        onClick={() => {
                          setError("");
                          setConfirmacion("cancelar");
                        }}
                      >
                        {textos.cancelar.accion}
                      </button>
                    )}
                    {mostrarLiberar && (
                      <button
                        type="button"
                        className={secundario}
                        disabled={ocupado}
                        onClick={() => {
                          setError("");
                          setConfirmacion("liberar");
                        }}
                      >
                        {textos.liberar.accion}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Divulgación progresiva de datos secundarios */}
            {tieneDetallesExtra && (
              <details className="group rounded-2xl border border-slate-200 bg-white">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-bold text-slate-600 hover:text-[#0B2239] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#124696] [&::-webkit-details-marker]:hidden">
                  <span>Más información del turno</span>
                  <ChevronDown
                    className="size-4 shrink-0 text-slate-500 transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <div className="space-y-2 border-t border-slate-100 px-3.5 py-3 text-xs text-slate-600">
                  {reserva.notas_internas && (
                    <div>
                      <p className="font-bold text-[#0B2239]">Notas internas</p>
                      <p className="mt-0.5 break-words">{reserva.notas_internas}</p>
                    </div>
                  )}
                  {reserva.codigo_qr && (
                    <div>
                      <p className="font-bold text-[#0B2239]">Código de ingreso QR</p>
                      <p className="mt-0.5 break-all font-mono font-semibold text-slate-700">
                        {reserva.codigo_qr}
                      </p>
                    </div>
                  )}
                  <div>
                    <p className="font-bold text-[#0B2239]">Identificador de reserva</p>
                    <p className="mt-0.5 break-all font-mono text-slate-500">{reserva.id}</p>
                  </div>
                </div>
              </details>
            )}
          </>
        )}
      </div>
    </DialogoOperativo>
  );
}
