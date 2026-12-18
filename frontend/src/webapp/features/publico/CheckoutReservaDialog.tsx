"use client";

import {
  ArrowRight,
  CalendarDays,
  Check,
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
  cancelarReservaJugador,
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
  JugadorReservaDetail,
  SubirComprobanteJugadorResponse,
} from "@/webapp/types/jugador";
import type { CanchaPublica, ComplejoFichaPublica } from "@/webapp/types/publico";
import { CelebracionDeportiva, MICRO_CLICK } from "./CelebracionDeportiva";
import { etiquetaFecha, pagoLabels, tituloCancha } from "./fichaHelpers";
import { PagoDirectoComprobanteForm } from "./PagoDirectoComprobanteForm";
import {
  limpiarRangoSeleccionTurno,
  type HandoffReservaF4B,
} from "./seleccionTurno";
import { PublicLegalLink } from "./PublicLegalLink";

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696]";

type EtapaCheckout = "resumen" | "pago" | "exito";

const PASOS_CHECKOUT: { id: EtapaCheckout; label: string }[] = [
  { id: "resumen", label: "Turno" },
  { id: "pago", label: "Pago" },
  { id: "exito", label: "Listo" },
];

/** Reconstruye la respuesta de creación desde el detalle autenticado del servidor (reanudación). */
function reservaDesdeDetalle(detalle: JugadorReservaDetail, ficha: ComplejoFichaPublica): CrearReservaJugadorResponse {
  return {
    reserva: {
      modalidad_pago: detalle.monto_adelanto > 0 ? "CON_ADELANTO" : "SIN_ADELANTO",
      id: detalle.id,
      complejo_id: detalle.complejo.id,
      complejo_nombre: ficha.nombre,
      cancha_id: detalle.cancha.id,
      cancha_nombre: detalle.cancha.nombre,
      jugador_id: detalle.jugador_id,
      origen: detalle.origen,
      estado: detalle.estado,
      inicio: detalle.inicio,
      fin: detalle.fin,
      duracion_min: detalle.duracion_min,
      precio_base: detalle.precio_base,
      monto_descuento: detalle.monto_descuento,
      monto_total: detalle.monto_total,
      monto_adelanto: detalle.monto_adelanto,
      saldo_pendiente: detalle.saldo_pendiente,
      terminos_aceptados_at: detalle.terminos_aceptados_at ?? "",
      terminos_globales_version: detalle.terminos_globales_version,
      hold_expira_at: detalle.hold_expira_at,
      created_at: detalle.created_at,
    },
    hold_segundos_restantes: detalle.hold_segundos_restantes ?? 0,
    desglose: [],
    metodos_pago: detalle.metodos_pago ?? [],
  };
}

function PasosCheckout({ etapa, requiereAdelanto }: { etapa: EtapaCheckout; requiereAdelanto: boolean }) {
  const pasos = requiereAdelanto ? PASOS_CHECKOUT : PASOS_CHECKOUT.filter((paso) => paso.id !== "pago");
  const actual = pasos.findIndex((paso) => paso.id === etapa);
  return (
    <ol aria-label="Progreso de la reserva" className="mt-3 flex items-center gap-2">
      {pasos.map((paso, indice) => {
        const hecho = indice < actual || etapa === "exito";
        const activo = indice === actual && etapa !== "exito";
        return (
          <li
            key={paso.id}
            aria-current={activo ? "step" : undefined}
            className="flex min-w-0 flex-1 items-center gap-2 last:flex-none"
          >
            <span
              className={`grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold tabular-nums motion-safe:transition-colors ${
                hecho
                  ? "bg-[#16A34A] text-white"
                  : activo
                    ? "bg-[#124696] text-white"
                    : "bg-black/[0.08] text-slate-500"
              }`}
            >
              {hecho ? <Check aria-hidden="true" className="size-3.5" strokeWidth={3} /> : indice + 1}
            </span>
            <span
              className={`text-xs font-medium ${activo ? "text-[#1D1D1F]" : "text-slate-500"}`}
            >
              {paso.label}
              <span className="sr-only">{hecho ? " (completado)" : activo ? " (paso actual)" : ""}</span>
            </span>
            {indice < pasos.length - 1 && (
              <span
                aria-hidden="true"
                className={`h-px min-w-3 flex-1 rounded-full ${hecho ? "bg-[#16A34A]" : "bg-black/10"}`}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function CheckoutReservaDialog({
  ficha,
  cancha,
  handoff,
  reservaRecuperada,
  onClose,
  onConflictoTurno,
  onReservaCreada,
  onPagoEnviado,
  onReservaCancelada,
}: {
  ficha: ComplejoFichaPublica;
  cancha: CanchaPublica;
  handoff: HandoffReservaF4B;
  onClose: () => void;
  onConflictoTurno: () => void;
  /** Reserva en PENDIENTE_PAGO recuperada del servidor para retomar el pago sin perder el bloqueo. */
  reservaRecuperada?: JugadorReservaDetail;
  onReservaCreada: (respuesta: CrearReservaJugadorResponse) => void;
  onPagoEnviado?: () => void;
  /** El jugador canceló el bloqueo antes de pagar: el turno vuelve a quedar libre. */
  onReservaCancelada?: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const acquire = useSubmitLock();

  const [etapa, setEtapa] = useState<EtapaCheckout>(reservaRecuperada ? "pago" : "resumen");
  const [inputCupon, setInputCupon] = useState("");
  const [cuponActivo, setCuponActivo] = useState<string | undefined>(undefined);
  const [errorCupon, setErrorCupon] = useState("");

  const [intentoCotizacion, setIntentoCotizacion] = useState(0);
  const claveCotizacion = `${handoff.slug}:${handoff.cancha_id}:${handoff.inicio}:${handoff.fin}:${cuponActivo ?? ""}:${intentoCotizacion}`;
  const [estadoCotizacion, setEstadoCotizacion] = useState<{
    clave: string;
    data?: CotizacionJugadorResponse;
    error?: string;
    conflicto?: boolean;
  }>();

  const cotizacionActual =
    estadoCotizacion?.clave === claveCotizacion ? estadoCotizacion : undefined;
  const cotizacion = cotizacionActual?.data ?? null;
  const cargandoCotizacion = etapa === "resumen" && !cotizacionActual;
  const errorCotizacion = cotizacionActual?.error ?? "";
  const [conflictoCreacion, setConflictoCreacion] = useState(false);
  const conflictoHorario =
    conflictoCreacion || Boolean(cotizacionActual?.conflicto);

  const [aceptaTerminos, setAceptaTerminos] = useState(false);
  const [errorTerminos, setErrorTerminos] = useState("");
  const [creandoReserva, setCreandoReserva] = useState(false);
  const [errorCreacion, setErrorCreacion] = useState("");
  const [resultadoIncierto, setResultadoIncierto] = useState(false);
  const [enviandoComprobante, setEnviandoComprobante] = useState(false);
  const [confirmandoCancelacion, setConfirmandoCancelacion] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [errorCancelacion, setErrorCancelacion] = useState("");

  const [reservaCreada, setReservaCreada] =
    useState<CrearReservaJugadorResponse | null>(() =>
      reservaRecuperada ? reservaDesdeDetalle(reservaRecuperada, ficha) : null
    );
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
        if (cuponActivo) setErrorCupon("");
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
  const montoTotal = cotizacion?.monto_total ?? 0;
  const montoAdelanto = cotizacion?.monto_adelanto ?? 0;
  const saldoPendiente = cotizacion?.saldo_pendiente ?? 0;
  const precioBase = cotizacion?.precio_base ?? montoTotal;
  const montoDescuento = cotizacion?.monto_descuento ?? 0;
  const holdDuracionMin =
    cotizacion?.hold_duracion_min ??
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
    setAceptaTerminos(false);
    setCuponActivo(limpio);
  }

  function actualizarCotizacion() {
    setAceptaTerminos(false);
    setErrorTerminos("");
    setErrorCreacion("");
    setIntentoCotizacion((n) => n + 1);
  }

  function confirmarReserva() {
    if (conflictoHorario || !cotizacion?.disponible || resultadoIncierto) return;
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
      codigo_cupon: cotizacion.cupon_aplicado?.codigo,
      acepta_terminos: true,
      importes_esperados: {
        monto_total: cotizacion.monto_total,
        monto_adelanto: cotizacion.monto_adelanto,
      },
    })
      .then((res) => {
        limpiarRangoSeleccionTurno(handoff.slug);
        setReservaCreada(res);
        onReservaCreada(res);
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
        if (err instanceof ApiClientError && (err.code === "PRICE_CHANGED" || err.code.startsWith("COUPON_"))) {
          actualizarCotizacion();
          setErrorCreacion(mensajeErrorJugador(err, "El importe cambió. Revisa la nueva cotización."));
          return;
        }
        if (err instanceof ApiClientError && (err.isNetworkError || err.status >= 500)) {
          setResultadoIncierto(true);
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

  function cancelarBloqueo() {
    if (!reservaCreada || cancelando || enviandoComprobante) return;
    const release = acquire();
    if (!release) return;
    setCancelando(true);
    setErrorCancelacion("");
    void cancelarReservaJugador(reservaCreada.reserva.id, {})
      .then(() => onReservaCancelada?.())
      .catch((err: unknown) => {
        setErrorCancelacion(
          mensajeErrorJugador(err, "No pudimos cancelar la reserva. Inténtalo nuevamente.")
        );
      })
      .finally(() => {
        release();
        setCancelando(false);
      });
  }

  const operacionEnCurso = creandoReserva || cancelando || enviandoComprobante;
  const importesVerificados = Boolean(reservaCreada || cotizacion);
  const totalTexto = importesVerificados
    ? `Total ${formatSoles(reservaCreada?.reserva.monto_total ?? montoTotal)}`
    : cargandoCotizacion ? "Calculando total…" : "Total por verificar";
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
        if (!operacionEnCurso) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !operacionEnCurso) onClose();
      }}
      className="fixed inset-x-0 top-auto bottom-0 m-0 mx-auto max-h-[94dvh] w-full max-w-2xl overflow-y-auto overscroll-contain rounded-t-[32px] bg-[#F5F5F7] p-0 text-[#1D1D1F] antialiased shadow-[0_30px_80px_-20px_rgba(0,0,0,0.45)] backdrop:bg-black/40 backdrop:backdrop-blur-sm md:inset-y-0 md:my-auto md:w-[calc(100%-2rem)] md:rounded-[32px]"
    >
      {/* Cabecera fija ergonómica */}
      <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-black/5 bg-[#F5F5F7]/80 px-5 py-4 backdrop-blur-xl backdrop-saturate-150 sm:px-7">
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-medium text-slate-500">
            {ficha.nombre}
          </p>
          <h2
            id={titleId}
            className="text-xl leading-tight font-semibold tracking-[-0.02em] sm:text-2xl"
          >
            {tituloEtapa}
          </h2>
          <PasosCheckout
            etapa={etapa}
            requiereAdelanto={(reservaCreada?.reserva.monto_adelanto ?? montoAdelanto) > 0}
          />
        </div>
        <button
          type="button"
          disabled={operacionEnCurso}
          onClick={onClose}
          aria-label="Cerrar ventana de reserva"
          className={`grid size-9 shrink-0 place-items-center rounded-full bg-black/[0.06] text-slate-600 hover:bg-black/10 disabled:opacity-50 ${focus}`}
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>

      <div className="space-y-3 px-5 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:space-y-4 sm:px-7 sm:pt-5">
        {/* Ficha sintética del turno siempre visible */}
        <div className="rounded-3xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/5 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <p className="text-lg font-semibold tracking-tight text-[#1D1D1F] wrap-anywhere">
                {tituloCancha(cancha)}
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-slate-500 sm:text-sm">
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
            <span className="rounded-full bg-[#F5F5F7] px-3 py-1 text-sm font-semibold text-[#1D1D1F] tabular-nums">
              {totalTexto}
            </span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-black/5 pt-4 tabular-nums">
            <div className="rounded-2xl bg-[#F5F5F7] p-3.5">
              <p className="text-xs font-medium text-slate-500">
                {etapa === "exito" && comprobanteEnviado ? "Adelanto por validar" : "Adelanto requerido"}
              </p>
              <p className="mt-1 text-xl font-semibold tracking-tight text-[#124696] sm:text-2xl">
                {importesVerificados ? formatSoles(reservaCreada?.reserva.monto_adelanto ?? montoAdelanto) : "—"}
              </p>
            </div>
            <div className="rounded-2xl bg-[#F5F5F7] p-3.5">
              <p className="text-xs font-medium text-slate-500">
                Saldo en cancha al llegar
              </p>
              <p className="mt-1 text-xl font-semibold tracking-tight text-[#1D1D1F] sm:text-2xl">
                {importesVerificados ? formatSoles(reservaCreada?.reserva.saldo_pendiente ?? saldoPendiente) : "—"}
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
                className="space-y-3 rounded-3xl bg-amber-50 p-5"
              >
                <p className="text-sm font-extrabold text-[#0B2239]">
                  El horario ya no está disponible
                </p>
                <p className="text-xs leading-relaxed text-slate-700">
                  Tu cancha y fecha seleccionadas se mantienen para elegir otro turno o consultar tus reservas.
                </p>
                <button
                  type="button"
                  onClick={onConflictoTurno}
                  className={`inline-flex min-h-12 items-center justify-center rounded-full bg-[#1D1D1F] px-6 text-[15px] font-semibold text-white hover:bg-black ${focus} ${MICRO_CLICK}`}
                >
                  Elegir otro turno libre
                </button>
                <Link
                  href="/mis-reservas"
                  prefetch={false}
                  className={`block min-h-10 py-2 text-sm font-semibold text-[#124696] underline ${focus}`}
                >
                  Consultar Mis reservas
                </Link>
              </div>
            ) : !cotizacion ? (
              <div
                role={errorCotizacion ? "alert" : "status"}
                className="space-y-2 rounded-3xl bg-white p-5 text-sm ring-1 ring-black/5"
              >
                <p className={errorCotizacion ? "font-semibold text-red-700" : "text-slate-600"}>
                  {errorCotizacion || "Consultando la disponibilidad y el importe actualizado de tu turno…"}
                </p>
                {errorCotizacion && (
                  <button
                    type="button"
                    onClick={actualizarCotizacion}
                    className={`inline-flex min-h-12 items-center justify-center rounded-full bg-[#124696] px-5 font-semibold text-white hover:bg-[#0E3A7D] ${focus} ${MICRO_CLICK}`}
                  >
                    Reintentar cotización
                  </button>
                )}
              </div>
            ) : (
              <>
                {montoDescuento > 0 && cotizacion.cupon_aplicado && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#16A34A]/30 bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-semibold tabular-nums">
                    <span className="inline-flex items-center gap-1.5 text-[#16A34A]">
                      <Tag aria-hidden="true" className="size-4 shrink-0" />
                      Cupón <strong>{cotizacion.cupon_aplicado.codigo}</strong>{" "}
                      aplicado (antes {formatSoles(precioBase)}, ahorro{" "}
                      {formatSoles(montoDescuento)})
                    </span>
                    <button
                      type="button"
                      disabled={creandoReserva || resultadoIncierto}
                      onClick={() => {
                        setAceptaTerminos(false);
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
                  <details className="group rounded-3xl bg-white px-4 py-1.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/5">
                    <summary
                      className={`flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium text-[#124696] [&::-webkit-details-marker]:hidden ${focus}`}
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
                        aria-label="Código del cupón"
                        disabled={creandoReserva || resultadoIncierto}
                        value={inputCupon}
                        onChange={(event) =>
                          setInputCupon(event.currentTarget.value.toUpperCase())
                        }
                        className="min-h-11 flex-1 rounded-xl border-0 bg-[#F5F5F7] px-3.5 text-sm font-medium uppercase placeholder:text-slate-400 focus-visible:ring-2 focus-visible:ring-[#124696]/40 focus-visible:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!inputCupon.trim() || cargandoCotizacion || creandoReserva || resultadoIncierto}
                        className={`inline-flex min-h-11 items-center rounded-full bg-[#124696]/10 px-5 text-sm font-semibold text-[#124696] hover:bg-[#124696]/15 disabled:opacity-40 ${focus} ${MICRO_CLICK}`}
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
                <div className="space-y-3 rounded-3xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/5 sm:p-5">
                  <div className="flex items-start gap-2.5">
                    <ShieldCheck
                      aria-hidden="true"
                      className="mt-0.5 size-5 shrink-0 text-[#16A34A]"
                    />
                    <div className="space-y-1 text-[13px] leading-relaxed text-slate-600 sm:text-sm">
                      <p className="font-semibold text-[#1D1D1F]">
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

                  <div className="flex items-start gap-2 rounded-2xl bg-amber-50 px-3.5 py-3 text-xs leading-relaxed text-amber-950/80">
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
                        className={`flex min-h-9 cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-[#124696] [&::-webkit-details-marker]:hidden ${focus}`}
                      >
                        <span>Ver reglas específicas del complejo</span>
                        <ChevronDown
                          aria-hidden="true"
                          className="size-3.5 motion-safe:transition-transform group-open:rotate-180"
                        />
                      </summary>
                      <p className="mt-1.5 rounded-2xl bg-[#F5F5F7] p-3.5 text-xs leading-relaxed text-slate-700 whitespace-pre-wrap wrap-anywhere">
                        {terminosTexto}
                      </p>
                    </details>
                  )}

                  <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-2xl bg-[#F5F5F7] px-3.5 py-3 text-[13px] font-medium leading-snug text-[#1D1D1F] sm:text-sm">
                    <input
                      type="checkbox"
                      checked={aceptaTerminos}
                      disabled={!cotizacion?.disponible || creandoReserva || resultadoIncierto}
                      onChange={(event) => {
                        setAceptaTerminos(event.currentTarget.checked);
                        if (errorTerminos) setErrorTerminos("");
                      }}
                      className={`mt-0.5 size-[18px] shrink-0 accent-[#124696] ${focus}`}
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

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-slate-500">
                    <span>Marco legal:</span>
                    <PublicLegalLink
                      href="/terminos"
                      target="_blank"
                      rel="noopener"
                      prefetch={false}
                      className={`font-medium text-[#124696] hover:underline underline-offset-4 ${focus}`}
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
                      className={`font-medium text-[#124696] hover:underline underline-offset-4 ${focus}`}
                    >
                      Política de privacidad (Ley N.° 29733)
                    </PublicLegalLink>
                  </div>
                </div>

                {errorCreacion && (
                  <div role="alert" className="space-y-2 rounded-2xl bg-red-50 p-3 text-sm text-red-700">
                    <p>{resultadoIncierto ? "No hemos podido confirmar si se registró la solicitud. Consulta Mis reservas antes de intentarlo nuevamente." : errorCreacion}</p>
                    {resultadoIncierto && (
                      <Link href="/mis-reservas" prefetch={false} className={`inline-flex min-h-11 items-center font-semibold underline ${focus}`}>
                        Consultar Mis reservas
                      </Link>
                    )}
                  </div>
                )}

                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    disabled={creandoReserva}
                    onClick={onClose}
                    className={`inline-flex min-h-12 items-center justify-center rounded-full bg-black/[0.06] px-6 text-[15px] font-semibold text-[#1D1D1F] hover:bg-black/10 ${focus} ${MICRO_CLICK}`}
                  >
                    Volver a horarios
                  </button>
                  <button
                    type="button"
                    disabled={creandoReserva || !cotizacion?.disponible || resultadoIncierto}
                    onClick={confirmarReserva}
                    className={`inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-[#16A34A] px-6 text-[15px] font-semibold text-white shadow-[0_6px_16px_-6px_rgba(22,163,74,0.5)] hover:bg-[#15803D] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 disabled:shadow-none sm:flex-none ${focus} ${MICRO_CLICK}`}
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
              onEnviandoCambio={setEnviandoComprobante}
              operacionBloqueada={cancelando || confirmandoCancelacion}
              onComprobanteEnviado={(respuesta) => {
                setComprobanteEnviado(respuesta);
                setEtapa("exito");
                onPagoEnviado?.();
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
            <div className="rounded-3xl bg-white p-4 text-center ring-1 ring-black/5">
              {confirmandoCancelacion ? (
                <div role="alertdialog" aria-label="Confirmar cancelación" className="space-y-3">
                  <p className="text-sm font-medium text-[#1D1D1F]">
                    ¿Cancelar esta reserva? El turno quedará libre para otros jugadores.
                  </p>
                  <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-center">
                    <button
                      type="button"
                      disabled={cancelando}
                      onClick={() => setConfirmandoCancelacion(false)}
                      className={`inline-flex min-h-11 items-center justify-center rounded-full bg-black/[0.06] px-5 text-sm font-semibold text-[#1D1D1F] hover:bg-black/10 ${focus} ${MICRO_CLICK}`}
                    >
                      No, mantener
                    </button>
                    <button
                      type="button"
                      disabled={cancelando || enviandoComprobante}
                      onClick={cancelarBloqueo}
                      className={`inline-flex min-h-11 items-center justify-center rounded-full bg-red-600 px-5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60 ${focus} ${MICRO_CLICK}`}
                    >
                      {cancelando ? "Cancelando…" : "Sí, cancelar reserva"}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={enviandoComprobante}
                  onClick={() => setConfirmandoCancelacion(true)}
                  className={`min-h-10 rounded-full px-4 text-sm font-medium text-red-600 hover:bg-red-50 ${focus}`}
                >
                  Me equivoqué, cancelar esta reserva
                </button>
              )}
              {errorCancelacion && (
                <p role="alert" className="mt-2 text-xs font-medium text-red-600">
                  {errorCancelacion}
                </p>
              )}
            </div>
          </>
        )}

        {/* ETAPA 3: CELEBRACIÓN DEPORTIVA Y ACCESO A MIS RESERVAS / TICKET QR */}
        {etapa === "exito" && reservaCreada && (
          <div className="space-y-5 rounded-3xl bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/5 sm:p-6">
            <CelebracionDeportiva
              etiqueta={
                comprobanteEnviado
                  ? "Comprobante enviado al complejo"
                  : "Solicitud enviada al complejo"
              }
            />

            <div className="space-y-2">
              <h3 className="flex items-center gap-2 text-xl font-semibold tracking-tight text-[#1D1D1F]">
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
              <div className="rounded-2xl bg-[#F5F5F7] px-4 py-3 text-xs font-medium text-slate-600 tabular-nums">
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
                className={`inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-[#1D1D1F] px-6 text-[15px] font-semibold text-white hover:bg-black ${focus} ${MICRO_CLICK}`}
              >
                <QrCode aria-hidden="true" className="size-4.5 shrink-0" />
                <span>Ver mi reserva y Ticket QR</span>
              </Link>
              <button
                type="button"
                onClick={onClose}
                className={`inline-flex min-h-12 items-center justify-center rounded-full bg-black/[0.06] px-6 text-[15px] font-semibold text-[#1D1D1F] hover:bg-black/10 ${focus} ${MICRO_CLICK}`}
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
