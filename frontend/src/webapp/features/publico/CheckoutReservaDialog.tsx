"use client";

import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Clock,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Tag,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  cotizarTurnoJugador,
  crearReservaJugador,
  mensajeErrorJugador,
  rutaMisReservas,
} from "@/webapp/api/jugador";
import { useSubmitLock } from "@/webapp/hooks/useSubmitLock";
import { formatSoles, formatTimeLima } from "@/webapp/lib/peruFormat";
import { ApiClientError } from "@/webapp/types/api";
import type {
  CotizacionJugadorResponse,
  CrearReservaJugadorResponse,
  SubirComprobanteJugadorResponse,
} from "@/webapp/types/jugador";
import type { CanchaPublica, ComplejoFichaPublica } from "@/webapp/types/publico";
import { CelebracionDeportiva, MICRO_CLICK } from "./CelebracionDeportiva";
import { etiquetaFecha, pagoLabels, tituloCancha } from "./fichaHelpers";
import { PagoDirectoComprobanteForm } from "./PagoDirectoComprobanteForm";
import {
  limpiarRangoSeleccionTurno,
  type CotizacionTurnoFicha,
  type HandoffReservaF4B,
} from "./seleccionTurno";
import { PublicLegalLink } from "./PublicLegalLink";

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696]";

type EtapaCheckout = "resumen" | "pago" | "exito";

export function CheckoutReservaDialog({
  ficha,
  cancha,
  handoff,
  cotizacionInicial,
  onClose,
  onConflictoTurno,
  onReservaCreada,
}: {
  ficha: ComplejoFichaPublica;
  cancha: CanchaPublica;
  handoff: HandoffReservaF4B;
  cotizacionInicial?: CotizacionTurnoFicha;
  onClose: () => void;
  onConflictoTurno: () => void;
  onReservaCreada: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const acquire = useSubmitLock();

  const [etapa, setEtapa] = useState<EtapaCheckout>("resumen");
  const [inputCupon, setInputCupon] = useState("");
  const [cuponActivo, setCuponActivo] = useState<string | undefined>(undefined);
  const [errorCupon, setErrorCupon] = useState("");

  const claveCotizacion = `${handoff.slug}:${handoff.cancha_id}:${handoff.inicio}:${handoff.fin}:${cuponActivo ?? ""}`;
  const [estadoCotizacion, setEstadoCotizacion] = useState<{
    clave: string;
    data?: CotizacionJugadorResponse;
    error?: string;
    conflicto?: boolean;
  }>();

  const cotizacionActual =
    estadoCotizacion?.clave === claveCotizacion ? estadoCotizacion : undefined;
  const cotizacion = cotizacionActual?.data ?? estadoCotizacion?.data ?? null;
  const cargandoCotizacion = etapa === "resumen" && !cotizacionActual;
  const errorCotizacion = cotizacionActual?.error ?? "";
  const [conflictoCreacion, setConflictoCreacion] = useState(false);
  const conflictoHorario =
    conflictoCreacion || Boolean(cotizacionActual?.conflicto);

  const [aceptaTerminos, setAceptaTerminos] = useState(false);
  const [errorTerminos, setErrorTerminos] = useState("");
  const [creandoReserva, setCreandoReserva] = useState(false);
  const [errorCreacion, setErrorCreacion] = useState("");

  const [reservaCreada, setReservaCreada] =
    useState<CrearReservaJugadorResponse | null>(null);
  const [comprobanteEnviado, setComprobanteEnviado] =
    useState<SubirComprobanteJugadorResponse | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  useEffect(() => {
    if (etapa !== "resumen") return;
    const controller = new AbortController();

    void cotizarTurnoJugador(
      handoff.slug,
      {
        cancha_id: handoff.cancha_id,
        inicio: handoff.inicio,
        fin: handoff.fin,
        codigo_cupon: cuponActivo,
      },
      controller.signal
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        setEstadoCotizacion({
          clave: claveCotizacion,
          data: res,
          conflicto: !res.disponible,
        });
        setErrorCupon("");
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (
          err instanceof ApiClientError &&
          err.code.startsWith("COUPON_") &&
          cuponActivo
        ) {
          setErrorCupon(
            mensajeErrorJugador(err, "No se pudo aplicar este cupón.")
          );
          setCuponActivo(undefined);
          return;
        }
        setEstadoCotizacion({
          clave: claveCotizacion,
          conflicto:
            err instanceof ApiClientError && err.code === "SLOT_NOT_AVAILABLE",
          error: mensajeErrorJugador(
            err,
            "No pudimos verificar el importe actualizado del turno."
          ),
        });
      });

    return () => controller.abort();
  }, [
    etapa,
    claveCotizacion,
    handoff.slug,
    handoff.cancha_id,
    handoff.inicio,
    handoff.fin,
    cuponActivo,
  ]);

  const horarioTexto = `${formatTimeLima(handoff.inicio)} – ${formatTimeLima(handoff.fin)}`;
  const montoTotal =
    cotizacion?.monto_total ?? cotizacionInicial?.monto_total ?? 0;
  const montoAdelanto =
    cotizacion?.monto_adelanto ?? cotizacionInicial?.monto_adelanto ?? 0;
  const saldoPendiente =
    cotizacion?.saldo_pendiente ?? cotizacionInicial?.saldo_pendiente ?? 0;
  const precioBase = cotizacion?.precio_base ?? montoTotal;
  const montoDescuento = cotizacion?.monto_descuento ?? 0;
  const holdDuracionMin =
    cotizacion?.hold_duracion_min ??
    cotizacionInicial?.hold_duracion_min ??
    ficha.reglas_reserva?.hold_duracion_min ??
    10;
  const horasMinCancelacion =
    cotizacion?.horas_min_cancelacion ??
    ficha.reglas_reserva?.horas_min_cancelacion ??
    24;
  const terminosTexto =
    cotizacion?.terminos_reserva?.trim() ||
    ficha.reglas_reserva?.terminos_reserva?.trim() ||
    "";
  const mediosDisponibles = ficha.tipos_metodos_pago.map(
    (tipo) => pagoLabels[tipo] ?? tipo
  );

  function aplicarCupon(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const limpio = inputCupon.trim().toUpperCase();
    if (!limpio) return;
    setErrorCupon("");
    setCuponActivo(limpio);
  }

  function confirmarReserva() {
    if (conflictoHorario) return;
    if (!aceptaTerminos) {
      setErrorTerminos(
        "Marca la casilla para confirmar que aceptas las reglas y la política de no devolución."
      );
      return;
    }

    const release = acquire();
    if (!release) return;

    setCreandoReserva(true);
    setErrorCreacion("");
    setErrorTerminos("");

    void crearReservaJugador({
      complejo_id: handoff.complejo_id,
      cancha_id: handoff.cancha_id,
      inicio: handoff.inicio,
      fin: handoff.fin,
      codigo_cupon: cotizacion?.cupon_aplicado?.codigo,
      acepta_terminos: true,
    })
      .then((res) => {
        limpiarRangoSeleccionTurno(handoff.slug);
        setReservaCreada(res);
        onReservaCreada();
        if (
          res.reserva.estado === "PENDIENTE_PAGO" &&
          res.reserva.monto_adelanto > 0
        ) {
          setEtapa("pago");
        } else {
          setEtapa("exito");
        }
      })
      .catch((err: unknown) => {
        if (err instanceof ApiClientError && err.code === "SLOT_NOT_AVAILABLE") {
          setConflictoCreacion(true);
          return;
        }
        setErrorCreacion(
          mensajeErrorJugador(
            err,
            "No pudimos reservar este horario. Inténtalo nuevamente."
          )
        );
      })
      .finally(() => {
        release();
        setCreandoReserva(false);
      });
  }

  const tituloEtapa =
    etapa === "resumen"
      ? "Confirmar turno y pago directo"
      : etapa === "pago"
        ? "Pago directo al complejo"
        : "¡Reserva registrada!";

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!creandoReserva) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !creandoReserva) onClose();
      }}
      className="fixed inset-x-0 top-auto bottom-0 m-0 mx-auto max-h-[94dvh] w-full max-w-2xl overflow-y-auto overscroll-contain rounded-t-[28px] bg-white p-0 text-[#0B2239] shadow-2xl backdrop:bg-[#0B2239]/65 md:inset-y-0 md:my-auto md:w-[calc(100%-2rem)] md:rounded-[28px]"
    >
      {/* Cabecera fija ergonómica */}
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 py-3.5 backdrop-blur-md sm:px-6">
        <div className="min-w-0">
          <p className="truncate text-xs font-bold text-[#124696]">
            {ficha.nombre}
          </p>
          <h2
            id={titleId}
            className="truncate text-lg font-extrabold tracking-tight sm:text-xl"
          >
            {tituloEtapa}
          </h2>
        </div>
        <button
          type="button"
          disabled={creandoReserva}
          onClick={onClose}
          aria-label="Cerrar ventana de reserva"
          className={`grid size-11 shrink-0 place-items-center rounded-full hover:bg-slate-100 disabled:opacity-50 ${focus}`}
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      </div>

      <div className="space-y-4 px-4 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-6 sm:pt-5">
        {/* Ficha sintética del turno siempre visible */}
        <div className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-3.5 sm:p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <p className="text-base font-extrabold text-[#0B2239] wrap-anywhere">
                {tituloCancha(cancha)}
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-slate-700 sm:text-sm">
                <span className="inline-flex items-center gap-1.5 capitalize">
                  <CalendarDays
                    aria-hidden="true"
                    className="size-4 shrink-0 text-[#124696]"
                  />
                  {etiquetaFecha(handoff.fecha, true)}
                </span>
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Clock
                    aria-hidden="true"
                    className="size-4 shrink-0 text-[#124696]"
                  />
                  {horarioTexto}
                </span>
              </div>
            </div>
            <span className="rounded-full border border-slate-200 bg-white px-3 py-1 text-sm font-extrabold text-[#0B2239] tabular-nums">
              Total {formatSoles(reservaCreada?.reserva.monto_total ?? montoTotal)}
            </span>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-200/80 pt-3 tabular-nums">
            <div className="rounded-xl bg-white p-2.5 ring-1 ring-slate-200/70">
              <p className="text-[11px] font-bold text-slate-600">
                Adelanto ahora
              </p>
              <p className="mt-0.5 text-base font-extrabold text-[#124696] sm:text-lg">
                {formatSoles(
                  reservaCreada?.reserva.monto_adelanto ?? montoAdelanto
                )}
              </p>
            </div>
            <div className="rounded-xl bg-white p-2.5 ring-1 ring-slate-200/70">
              <p className="text-[11px] font-bold text-slate-600">
                Saldo en cancha al llegar
              </p>
              <p className="mt-0.5 text-base font-extrabold text-[#0B2239] sm:text-lg">
                {formatSoles(
                  reservaCreada?.reserva.saldo_pendiente ?? saldoPendiente
                )}
              </p>
            </div>
          </div>
        </div>

        {/* ETAPA 1: RESUMEN, CUPÓN Y ACEPTACIÓN EXPLÍCITA */}
        {etapa === "resumen" && (
          <>
            {conflictoHorario ? (
              <div
                role="alert"
                className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50/80 p-4"
              >
                <p className="text-sm font-extrabold text-[#0B2239]">
                  Este horario acaba de ocuparse
                </p>
                <p className="text-xs leading-relaxed text-slate-700">
                  Otro jugador reservó este bloque hace unos instantes. Tu cancha
                  y fecha seleccionadas se mantienen listas para que elijas otro
                  turno libre.
                </p>
                <button
                  type="button"
                  onClick={onConflictoTurno}
                  className={`inline-flex min-h-11 items-center justify-center rounded-full bg-[#0B2239] px-5 text-sm font-bold text-white hover:bg-[#124696] ${focus} ${MICRO_CLICK}`}
                >
                  Elegir otro turno libre
                </button>
              </div>
            ) : (
              <>
                {montoDescuento > 0 && cotizacion?.cupon_aplicado && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#16A34A]/30 bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-semibold tabular-nums">
                    <span className="inline-flex items-center gap-1.5 text-[#16A34A]">
                      <Tag aria-hidden="true" className="size-4 shrink-0" />
                      Cupón <strong>{cotizacion.cupon_aplicado.codigo}</strong>{" "}
                      aplicado (antes {formatSoles(precioBase)}, ahorro{" "}
                      {formatSoles(montoDescuento)})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setCuponActivo(undefined);
                        setInputCupon("");
                      }}
                      className={`text-xs font-bold text-slate-600 underline hover:text-[#0B2239] ${focus}`}
                    >
                      Quitar
                    </button>
                  </div>
                )}

                {!cotizacion?.cupon_aplicado && (
                  <details className="group rounded-2xl border border-slate-200 bg-white px-3.5 py-1">
                    <summary
                      className={`flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 text-xs font-bold text-[#124696] [&::-webkit-details-marker]:hidden ${focus}`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Tag aria-hidden="true" className="size-3.5" />
                        ¿Tienes un cupón promocional del complejo?
                      </span>
                      <ChevronDown
                        aria-hidden="true"
                        className="size-4 motion-safe:transition-transform group-open:rotate-180"
                      />
                    </summary>
                    <form
                      onSubmit={aplicarCupon}
                      className="flex flex-wrap items-center gap-2 pt-1 pb-3"
                    >
                      <input
                        type="text"
                        maxLength={40}
                        placeholder="Código del cupón"
                        value={inputCupon}
                        onChange={(event) =>
                          setInputCupon(event.currentTarget.value.toUpperCase())
                        }
                        className="min-h-10 flex-1 rounded-xl border border-slate-300 px-3 text-sm font-semibold uppercase focus-visible:border-[#124696] focus-visible:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!inputCupon.trim() || cargandoCotizacion}
                        className={`inline-flex min-h-10 items-center rounded-full border border-[#124696] px-4 text-xs font-bold text-[#124696] hover:bg-[#124696]/5 disabled:opacity-50 ${focus} ${MICRO_CLICK}`}
                      >
                        Aplicar
                      </button>
                    </form>
                    {errorCupon && (
                      <p
                        role="alert"
                        className="pb-2.5 text-xs font-semibold text-red-600"
                      >
                        {errorCupon}
                      </p>
                    )}
                  </details>
                )}

                {/* Claridad de pago directo, validación de admin y no devolución */}
                <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4">
                  <div className="flex items-start gap-2.5">
                    <ShieldCheck
                      aria-hidden="true"
                      className="mt-0.5 size-5 shrink-0 text-[#124696]"
                    />
                    <div className="space-y-1 text-xs leading-relaxed text-slate-700 sm:text-sm">
                      <p className="font-bold text-[#0B2239]">
                        Pago directo al complejo y confirmación del administrador
                      </p>
                      <p>
                        {montoAdelanto > 0 ? (
                          <>
                            Al continuar bloquearemos tu horario por{" "}
                            <strong className="tabular-nums">
                              {holdDuracionMin} min
                            </strong>{" "}
                            para que abones{" "}
                            <strong className="tabular-nums">
                              {formatSoles(montoAdelanto)}
                            </strong>{" "}
                            directo al complejo
                            {mediosDisponibles.length > 0
                              ? ` (${mediosDisponibles.join(", ")})`
                              : ""}{" "}
                            y adjuntes tu comprobante.
                          </>
                        ) : (
                          <>
                            Tu solicitud se enviará directo al complejo y abonarás{" "}
                            <strong className="tabular-nums">
                              {formatSoles(saldoPendiente)}
                            </strong>{" "}
                            en cancha al llegar.
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-2 rounded-xl border border-amber-300/80 bg-amber-50/70 px-3 py-2.5 text-xs leading-relaxed text-[#0B2239]">
                    <ShieldAlert
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0 text-[#F59E0B]"
                    />
                    <p>
                      <strong>Política de no devolución:</strong> el complejo no
                      realiza devoluciones automáticas de adelantos. La reserva
                      queda confirmada únicamente tras la validación del
                      administrador (anticipación mínima para cambios:{" "}
                      {horasMinCancelacion} h).
                    </p>
                  </div>

                  {terminosTexto && (
                    <details className="group pt-0.5">
                      <summary
                        className={`flex min-h-9 cursor-pointer list-none items-center gap-1.5 text-xs font-bold text-[#124696] [&::-webkit-details-marker]:hidden ${focus}`}
                      >
                        <span>Ver reglas específicas del complejo</span>
                        <ChevronDown
                          aria-hidden="true"
                          className="size-3.5 motion-safe:transition-transform group-open:rotate-180"
                        />
                      </summary>
                      <p className="mt-1.5 rounded-xl bg-[#F8FAFC] p-3 text-xs leading-relaxed text-slate-700 whitespace-pre-wrap wrap-anywhere">
                        {terminosTexto}
                      </p>
                    </details>
                  )}

                  <label className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2.5 text-xs font-semibold text-[#0B2239] sm:text-sm">
                    <input
                      type="checkbox"
                      checked={aceptaTerminos}
                      onChange={(event) => {
                        setAceptaTerminos(event.currentTarget.checked);
                        if (errorTerminos) setErrorTerminos("");
                      }}
                      className={`mt-0.5 size-4 shrink-0 accent-[#124696] ${focus}`}
                    />
                    <span>
                      Acepto las reglas del complejo, la política de no devolución
                      y que la confirmación final depende de la validación del
                      administrador.
                    </span>
                  </label>
                  {errorTerminos && (
                    <p role="alert" className="text-xs font-semibold text-red-600">
                      {errorTerminos}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-xs text-slate-600">
                    <span>Marco legal:</span>
                    <PublicLegalLink
                      href="/terminos"
                      target="_blank"
                      rel="noopener"
                      prefetch={false}
                      className={`font-bold text-[#124696] underline underline-offset-4 hover:text-[#0B2239] ${focus}`}
                    >
                      Términos y política de no devolución
                    </PublicLegalLink>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <PublicLegalLink
                      href="/privacidad"
                      target="_blank"
                      rel="noopener"
                      prefetch={false}
                      className={`font-bold text-[#124696] underline underline-offset-4 hover:text-[#0B2239] ${focus}`}
                    >
                      Política de privacidad (Ley N.° 29733)
                    </PublicLegalLink>
                  </div>
                </div>

                {(errorCotizacion || errorCreacion) && (
                  <p role="alert" className="text-xs font-semibold text-red-600">
                    {errorCreacion || errorCotizacion}
                  </p>
                )}

                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    disabled={creandoReserva}
                    onClick={onClose}
                    className={`inline-flex min-h-12 items-center justify-center rounded-full border border-slate-300 bg-white px-5 text-sm font-bold text-slate-700 hover:bg-slate-50 ${focus} ${MICRO_CLICK}`}
                  >
                    Volver a horarios
                  </button>
                  <button
                    type="button"
                    disabled={creandoReserva || cargandoCotizacion}
                    onClick={confirmarReserva}
                    className={`inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-[#16A34A] px-5 text-sm font-extrabold text-white shadow-[0_12px_24px_-10px_rgba(22,163,74,0.55)] hover:bg-[#16A34A]/92 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600 disabled:shadow-none sm:flex-none ${focus} ${MICRO_CLICK}`}
                  >
                    <span>
                      {creandoReserva
                        ? "Bloqueando horario…"
                        : montoAdelanto > 0
                          ? "Bloquear turno y ver datos de pago"
                          : "Confirmar solicitud de reserva"}
                    </span>
                    <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
                  </button>
                </div>
              </>
            )}
          </>
        )}

        {/* ETAPA 2: MEDIOS DE PAGO DIRECTOS Y ENVÍO DE COMPROBANTE */}
        {etapa === "pago" && reservaCreada && (
          <>
            <PagoDirectoComprobanteForm
              reservaId={reservaCreada.reserva.id}
              complejoNombre={ficha.nombre}
              montoAdelanto={reservaCreada.reserva.monto_adelanto}
              saldoPendiente={reservaCreada.reserva.saldo_pendiente}
              holdExpiraAt={reservaCreada.reserva.hold_expira_at}
              holdSegundosIniciales={reservaCreada.hold_segundos_restantes}
              metodosPago={reservaCreada.metodos_pago}
              requiereCasillaPolitica
              onComprobanteEnviado={(respuesta) => {
                setComprobanteEnviado(respuesta);
                setEtapa("exito");
              }}
              onElegirOtroTurno={onConflictoTurno}
            />
            <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-2.5 text-xs text-slate-600">
              <span>¿Tomarás la captura desde otro dispositivo?</span>
              <Link
                href={rutaMisReservas(reservaCreada.reserva.id)}
                prefetch={false}
                className={`font-bold text-[#124696] underline ${focus}`}
              >
                Continuar en Mis reservas
              </Link>
            </div>
          </>
        )}

        {/* ETAPA 3: CELEBRACIÓN DEPORTIVA Y ACCESO A MIS RESERVAS / TICKET QR */}
        {etapa === "exito" && reservaCreada && (
          <div className="space-y-4 rounded-2xl border border-[#16A34A]/30 bg-white p-4 sm:p-5">
            <CelebracionDeportiva
              etiqueta={
                comprobanteEnviado
                  ? "Comprobante enviado al complejo"
                  : "Solicitud enviada al complejo"
              }
            />

            <div className="space-y-2">
              <h3 className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-[#0B2239]">
                <CheckCircle2
                  aria-hidden="true"
                  className="size-6 shrink-0 text-[#16A34A]"
                />
                {comprobanteEnviado
                  ? "¡Recibimos tu comprobante de pago!"
                  : "¡Tu solicitud de turno fue registrada!"}
              </h3>
              <p className="text-sm leading-relaxed text-slate-700">
                Tu reserva se encuentra en estado{" "}
                <strong className="text-[#0B2239]">
                  En validación por el administrador
                </strong>
                . En cuanto el complejo verifique la operación, se activará tu{" "}
                <strong className="text-[#0B2239]">Ticket QR de ingreso</strong>{" "}
                para mostrarlo en puerta.
              </p>
            </div>

            {comprobanteEnviado?.comprobante.codigo_operacion && (
              <div className="rounded-xl bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-semibold text-slate-700 tabular-nums">
                Operación declarada:{" "}
                <strong className="font-mono text-[#0B2239]">
                  {comprobanteEnviado.comprobante.codigo_operacion}
                </strong>{" "}
                · Adelanto{" "}
                <strong className="text-[#0B2239]">
                  {formatSoles(comprobanteEnviado.comprobante.monto_declarado)}
                </strong>
              </div>
            )}

            <div className="flex flex-col gap-2.5 pt-1 sm:flex-row">
              <Link
                href={rutaMisReservas(reservaCreada.reserva.id)}
                prefetch={false}
                className={`inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-[#0B2239] px-5 text-sm font-extrabold text-white hover:bg-[#124696] ${focus} ${MICRO_CLICK}`}
              >
                <QrCode aria-hidden="true" className="size-4.5 shrink-0" />
                <span>Ver mi reserva y Ticket QR</span>
              </Link>
              <button
                type="button"
                onClick={onClose}
                className={`inline-flex min-h-12 items-center justify-center rounded-full border border-slate-300 bg-white px-5 text-sm font-bold text-[#0B2239] hover:bg-slate-50 ${focus} ${MICRO_CLICK}`}
              >
                Seguir en el complejo
              </button>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
