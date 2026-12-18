"use client";

import {
  ArrowLeft,
  BadgeCheck,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  Eye,
  MapPin,
  Maximize2,
  MessageCircle,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Star,
  X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  cancelarReservaJugador,
  mensajeErrorJugador,
  obtenerDetalleMiReserva,
} from "@/webapp/api/jugador";
import { rutaComplejoPublico } from "@/webapp/api/publico";
import { formatModalidadLabel } from "@/webapp/features/dueno/config/configTabs";
import { useSubmitLock } from "@/webapp/hooks/useSubmitLock";
import {
  formatDateLima,
  formatDateTimeLima,
  formatSoles,
  formatTimeLima,
} from "@/webapp/lib/peruFormat";
import type {
  EstadoReservaJugador,
  JugadorReservaDetail,
} from "@/webapp/types/jugador";
import { CelebracionDeportiva, MICRO_CLICK } from "./CelebracionDeportiva";
import { etiquetaSuperficie, pagoLabels } from "./fichaHelpers";
import { PagoDirectoComprobanteForm } from "./PagoDirectoComprobanteForm";
import { QrCodeSvg } from "./QrCodeSvg";
import { ReprogramarReservaForm } from "./ReprogramarReservaForm";
import { ResenaVerificadaForm } from "./ResenaVerificadaForm";
import { VisorEvidenciaJugador } from "./VisorEvidenciaJugador";

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696]";

export const CONFIG_ESTADO_RESERVA: Record<
  EstadoReservaJugador,
  { etiqueta: string; resumen: string; badgeClass: string }
> = {
  PENDIENTE_PAGO: {
    etiqueta: "Falta comprobante",
    resumen: "Adjunta tu comprobante antes de que termine el bloqueo temporal.",
    badgeClass: "border-amber-300 bg-amber-50 text-[#0B2239]",
  },
  POR_VALIDAR: {
    etiqueta: "En validación",
    resumen: "El complejo está revisando tu solicitud.",
    badgeClass: "border-amber-300 bg-amber-50 text-[#0B2239]",
  },
  CONFIRMADA: {
    etiqueta: "Confirmada · QR activo",
    resumen: "Reserva confirmada por el complejo. Muestra tu Ticket QR en puerta.",
    badgeClass: "border-[#16A34A]/35 bg-[#16A34A]/10 text-[#16A34A]",
  },
  COMPLETADA: {
    etiqueta: "Completada",
    resumen: "Asistencia registrada en el complejo deportivo.",
    badgeClass: "border-[#124696]/25 bg-[#124696]/10 text-[#124696]",
  },
  RECHAZADA: {
    etiqueta: "Reserva rechazada",
    resumen: "El complejo rechazó la solicitud y liberó el horario.",
    badgeClass: "border-red-200 bg-red-50 text-red-600",
  },
  EXPIRADA: {
    etiqueta: "Tiempo vencido",
    resumen: "El bloqueo temporal finalizó sin comprobante validado.",
    badgeClass: "border-slate-200 bg-slate-100 text-slate-700",
  },
  CANCELADA: {
    etiqueta: "Cancelada",
    resumen: "Esta reserva fue cancelada y el horario quedó liberado.",
    badgeClass: "border-slate-200 bg-slate-100 text-slate-700",
  },
  NO_SHOW: {
    etiqueta: "Inasistencia",
    resumen: "El complejo registró inasistencia al finalizar el turno.",
    badgeClass: "border-red-200 bg-red-50 text-red-600",
  },
};

const REVISION_LABELS: Record<string, string> = {
  PENDIENTE: "En revisión",
  APROBADO: "Validado",
  RECHAZADO: "Observado",
};

function formatearFechaTurnoLarga(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return formatDateLima(iso);
  return new Intl.DateTimeFormat("es-PE", {
    timeZone: "America/Lima",
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  })
    .format(d)
    .replaceAll(".", "");
}

function urlMapaRuta(lat: number | null, lng: number | null): string | null {
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${lat},${lng}`)}`;
}

function urlWhatsappComplejo(telefonoRaw?: string): string | null {
  const digitos = telefonoRaw?.replace(/\D/g, "");
  if (!digitos) return null;
  const base = digitos.startsWith("00") ? digitos.slice(2) : digitos;
  const numero = /^9\d{8}$/.test(base) ? `51${base}` : base;
  return numero.length >= 9 ? `https://wa.me/${numero}` : null;
}

function PaseQrAmpliadoDialog({
  codigoQr,
  complejoNombre,
  canchaNombre,
  fechaTexto,
  horarioTexto,
  resumenPago,
  haySaldoPendiente,
  onClose,
}: {
  codigoQr: string;
  complejoNombre: string;
  canchaNombre: string;
  fechaTexto: string;
  horarioTexto: string;
  resumenPago: string;
  haySaldoPendiente: boolean;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 m-auto w-[calc(100%-1.5rem)] max-w-sm rounded-[28px] bg-white p-5 text-[#0B2239] shadow-2xl backdrop:bg-[#0B2239]/75"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 id={titleId} className="text-base font-extrabold tracking-tight">
          Pase QR de ingreso
        </h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar pase QR ampliado"
          className={`grid size-10 place-items-center rounded-full hover:bg-slate-100 ${focus}`}
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      </div>

      <div className="mt-3 flex flex-col items-center rounded-2xl border border-slate-200 bg-[#F8FAFC] p-4 text-center">
        <p className="text-xs font-bold text-[#124696]">{complejoNombre}</p>
        <p className="mt-0.5 text-sm font-extrabold">{canchaNombre}</p>
        <p className="mt-0.5 text-xs font-semibold text-slate-600 capitalize tabular-nums">
          {fechaTexto} · {horarioTexto}
        </p>

        <div className="mt-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          <QrCodeSvg value={codigoQr} size={244} />
        </div>

        <p className="mt-3 font-mono text-xs font-extrabold tracking-wide text-[#0B2239] break-all">
          {codigoQr}
        </p>

        <div
          className={`mt-3 w-full rounded-xl px-3 py-2 text-xs font-extrabold tabular-nums ${
            haySaldoPendiente
              ? "border border-amber-300 bg-amber-50 text-[#0B2239]"
              : "border border-[#16A34A]/30 bg-[#16A34A]/10 text-[#16A34A]"
          }`}
        >
          {resumenPago}
        </div>
      </div>
    </dialog>
  );
}

export function ReservaDetallePanel({
  reservaId,
  modoPagina = false,
  onActualizada,
  onCerrarMovil,
}: {
  reservaId: string;
  modoPagina?: boolean;
  onActualizada?: (actualizada?: JugadorReservaDetail) => void;
  onCerrarMovil?: () => void;
}) {
  const acquire = useSubmitLock();
  const [intento, setIntento] = useState(0);
  const claveDetalle = `${reservaId}:${intento}`;
  const [consultaDetalle, setConsultaDetalle] = useState<{
    clave: string;
    data?: JugadorReservaDetail;
    error?: string;
  }>();
  const detalle = consultaDetalle?.data?.id === reservaId.toLowerCase() ? consultaDetalle.data : null;
  const cargando = consultaDetalle?.clave !== claveDetalle;
  const detalleConsultadoRef = useRef<JugadorReservaDetail | undefined>(undefined);
  const error =
    consultaDetalle?.clave === claveDetalle
      ? (consultaDetalle.error ?? "")
      : "";

  const setDetalle = useCallback(
    (
      updater:
        | JugadorReservaDetail
        | ((prev: JugadorReservaDetail | null) => JugadorReservaDetail | null)
    ) => {
      setConsultaDetalle((prev) => {
        const next =
          typeof updater === "function" ? updater(prev?.data ?? null) : updater;
        if (!next) return prev;
        return { clave: claveDetalle, data: next };
      });
    },
    [claveDetalle]
  );

  const [celebracionComprobante, setCelebracionComprobante] = useState(false);
  const [copiadoQr, setCopiadoQr] = useState(false);
  const [qrAmpliado, setQrAmpliado] = useState(false);
  const [comprobanteVisorId, setComprobanteVisorId] = useState<string | null>(
    null
  );

  const [motivoCancelacion, setMotivoCancelacion] = useState("");
  const [cancelando, setCancelando] = useState(false);
  const [reprogramando, setReprogramando] = useState(false);
  const [confirmarCancelacion, setConfirmarCancelacion] = useState(false);
  const [mensajeGestion, setMensajeGestion] = useState("");
  const [enviandoComprobante, setEnviandoComprobante] = useState(false);
  const [errorCancelacion, setErrorCancelacion] = useState("");
  const [ahoraVistaMs, setAhoraVistaMs] = useState(() => Date.now());
  const copyTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(copyTimerRef.current), []);

  useEffect(() => {
    const idTimer = window.setInterval(() => setAhoraVistaMs(Date.now()), 30_000);
    return () => window.clearInterval(idTimer);
  }, []);

  const recargar = useCallback(() => {
    setIntento((n) => n + 1);
  }, []);

  useEffect(() => {
    if (cancelando || enviandoComprobante || reprogramando) return;
    const controller = new AbortController();

    void obtenerDetalleMiReserva(reservaId, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          const anterior = detalleConsultadoRef.current;
          detalleConsultadoRef.current = res;
          setConsultaDetalle({ clave: claveDetalle, data: res });
          if (anterior && (anterior.estado !== res.estado || anterior.reprogramaciones_count !== res.reprogramaciones_count || anterior.saldo_pagado_at !== res.saldo_pagado_at)) onActualizada?.(res);
        }
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setConsultaDetalle((prev) => ({
            clave: claveDetalle,
            data: prev?.data,
            error: mensajeErrorJugador(
              err,
              "No pudimos cargar el detalle de esta reserva."
            ),
          }));
        }
      });

    return () => controller.abort();
  }, [reservaId, claveDetalle, onActualizada, cancelando, enviandoComprobante, reprogramando]);

  useEffect(() => {
    if (detalle?.estado !== "POR_VALIDAR" && detalle?.estado !== "PENDIENTE_PAGO" && detalle?.estado !== "CONFIRMADA") return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        setIntento((n) => n + 1);
      }
    }, 20_000);
    const actualizarAlVolver = () => {
      if (document.visibilityState === "visible") setIntento((n) => n + 1);
    };
    document.addEventListener("visibilitychange", actualizarAlVolver);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", actualizarAlVolver);
    };
  }, [detalle?.estado]);

  async function copiarCodigoQr(valor: string) {
    try {
      await navigator.clipboard.writeText(valor);
      setCopiadoQr(true);
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopiadoQr(false), 2000);
    } catch {
      setCopiadoQr(false);
    }
  }

  function ejecutarCancelacion(avisoFueraDeVentana: boolean) {
    if (!detalle || enviandoComprobante || reprogramando) return;
    const release = acquire();
    if (!release) return;

    setCancelando(true);
    setErrorCancelacion("");

    void cancelarReservaJugador(detalle.id, {
      motivo: motivoCancelacion.trim() || undefined,
      avisoFueraDeVentana,
    })
      .then((actualizada) => {
        detalleConsultadoRef.current = actualizada;
        setConfirmarCancelacion(false);
        setMensajeGestion("Reserva cancelada. El horario ha quedado liberado.");
        setDetalle(actualizada);
        onActualizada?.(actualizada);
      })
      .catch((err: unknown) => {
        recargar();
        setConfirmarCancelacion(false);
        setErrorCancelacion(
          mensajeErrorJugador(
            err,
            "No pudimos procesar la cancelación de esta reserva."
          )
        );
      })
      .finally(() => {
        release();
        setCancelando(false);
      });
  }

  if (cargando && !detalle) {
    return (
      <div
        role="status"
        className="space-y-4 rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm"
      >
        <span className="sr-only">Cargando detalle de la reserva…</span>
        <div
          aria-hidden="true"
          className="space-y-3 motion-safe:animate-pulse"
        >
          <div className="h-6 w-40 rounded-full bg-slate-200" />
          <div className="h-8 w-3/4 rounded-xl bg-slate-200" />
          <div className="h-52 rounded-2xl bg-slate-100" />
          <div className="h-24 rounded-2xl bg-slate-100" />
        </div>
      </div>
    );
  }

  if (error && !detalle) {
    return (
      <div
        role="alert"
        className="space-y-3 rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm"
      >
        {modoPagina && (
          <Link
            href="/mis-reservas"
            prefetch={false}
            className={`inline-flex min-h-10 items-center gap-1.5 text-sm font-bold text-[#124696] hover:underline ${focus}`}
          >
            <ArrowLeft aria-hidden="true" className="size-4" /> Volver a Mis
            reservas
          </Link>
        )}
        <p className="text-sm font-semibold text-red-600">{error}</p>
        <button
          type="button"
          onClick={recargar}
          className={`inline-flex min-h-11 items-center rounded-full bg-[#0B2239] px-4 text-sm font-bold text-white hover:bg-[#124696] ${focus} ${MICRO_CLICK}`}
        >
          Reintentar
        </button>
      </div>
    );
  }

  if (!detalle) return null;

  const estadoCfg = CONFIG_ESTADO_RESERVA[detalle.estado];
  const fechaTexto = formatearFechaTurnoLarga(detalle.inicio);
  const horarioTexto = `${formatTimeLima(detalle.inicio)} – ${formatTimeLima(detalle.fin)}`;
  const modalidadTexto = formatModalidadLabel(detalle.cancha.modalidad);
  const superficieTexto = etiquetaSuperficie(detalle.cancha.superficie);
  const saldoPactado = detalle.saldo_pendiente;
  const saldoCobrado = detalle.saldo_pagado_at ? saldoPactado : 0;
  const saldoPorPagar = detalle.saldo_pagado_at ? 0 : saldoPactado;
  const codigoTicket = detalle.estado === "CONFIRMADA" || detalle.estado === "COMPLETADA"
    ? detalle.codigo_qr
    : undefined;
  const adelantoValidado = detalle.comprobantes.some(
    (comprobante) => comprobante.estado_revision === "APROBADO"
  );
  const adelantoRecibido = detalle.comprobantes
    .filter((comprobante) => comprobante.estado_revision === "APROBADO")
    .reduce((total, comprobante) => total + (comprobante.monto_conciliado ?? comprobante.monto_declarado), 0);
  const solicitudTerminada = ["RECHAZADA", "EXPIRADA", "CANCELADA"].includes(detalle.estado);
  const etiquetaSaldo = detalle.saldo_pagado_at
    ? "Pago en cancha registrado"
    : solicitudTerminada
      ? "Saldo pactado originalmente"
      : saldoPorPagar > 0
      ? codigoTicket ? "Pendiente de pago en cancha" : "Pago previsto en cancha"
      : codigoTicket && detalle.monto_adelanto > 0 && adelantoValidado
        ? "Pago completo"
        : "Sin pago pendiente en cancha";
  const saldoMostrado = detalle.saldo_pagado_at ? saldoCobrado : saldoPorPagar;
  const importeSaldo = saldoMostrado > 0
    ? formatSoles(saldoMostrado)
    : null;
  const mapaUrl = urlMapaRuta(detalle.complejo.lat, detalle.complejo.lng);
  const whatsappUrl = urlWhatsappComplejo(detalle.complejo.telefono_contacto);
  const fichaComplejoHref = rutaComplejoPublico(detalle.complejo.slug);

  const msInicio = Date.parse(detalle.inicio);
  const aunNoInicia =
    !Number.isNaN(msInicio) && msInicio > ahoraVistaMs;
  const puedeGestionarCancelacion =
    aunNoInicia &&
    (detalle.estado === "PENDIENTE_PAGO" ||
      detalle.estado === "POR_VALIDAR" ||
      detalle.estado === "CONFIRMADA");
  const msLimiteCancelacion =
    msInicio - detalle.complejo.horas_min_cancelacion * 3_600_000;
  const fueraDeVentanaDirecta =
    detalle.estado !== "PENDIENTE_PAGO" &&
    ahoraVistaMs > msLimiteCancelacion;

  const ultimoRechazo = detalle.motivo_rechazo ?? detalle.comprobantes.find(
    (c) => c.estado_revision === "RECHAZADO" && c.motivo_rechazo
  )?.motivo_rechazo;

  return (
    <article className="space-y-4 rounded-[24px] border border-slate-200 bg-white p-4 shadow-[0_12px_28px_-18px_#0B223933] sm:p-5">
      {/* Barra superior de navegación / refresco */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {modoPagina ? (
          <Link
            href="/mis-reservas"
            prefetch={false}
            className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border border-slate-200 px-3 text-xs font-bold text-[#0B2239] hover:bg-slate-50 ${focus} ${MICRO_CLICK}`}
          >
            <ArrowLeft aria-hidden="true" className="size-4" /> Mis reservas
          </Link>
        ) : (
          <span
            className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-extrabold ${estadoCfg.badgeClass}`}
          >
            {estadoCfg.etiqueta}
          </span>
        )}

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={recargar}
            disabled={cargando}
            aria-label="Actualizar estado de la reserva"
            className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 ${focus} ${MICRO_CLICK}`}
          >
            <RefreshCw
              aria-hidden="true"
              className={`size-3.5 ${cargando ? "motion-safe:animate-spin" : ""}`}
            />
            <span>Actualizar</span>
          </button>
          {onCerrarMovil && (
            <button
              type="button"
              onClick={onCerrarMovil}
              aria-label="Cerrar detalle"
              className={`grid size-10 place-items-center rounded-full border border-slate-200 hover:bg-slate-100 lg:hidden ${focus}`}
            >
              <X aria-hidden="true" className="size-4.5" />
            </button>
          )}
        </div>
      </div>

      {mensajeGestion && <p role="status" className="rounded-xl bg-[#16A34A]/10 p-3 text-sm font-semibold text-[#0B2239]">{mensajeGestion}</p>}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error} Se muestra el último estado consultado.</p>}

      <div role="status">
        <span className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-extrabold ${estadoCfg.badgeClass}`}>
          {estadoCfg.etiqueta}
        </span>
      </div>

      {/* Encabezado de complejo, cancha y horario en America/Lima */}
      <header className="space-y-1.5">
        <Link
          href={fichaComplejoHref}
          prefetch={false}
          className={`inline-block text-xs font-extrabold text-[#124696] hover:underline ${focus}`}
        >
          {detalle.complejo.nombre}
        </Link>
        <h2 className="text-xl leading-tight font-extrabold tracking-tight text-[#0B2239] wrap-anywhere sm:text-2xl">
          {detalle.cancha.nombre}{" "}
          <span className="text-base font-bold text-slate-600">
            · {modalidadTexto}
          </span>
        </h2>
        <p className="text-xs font-semibold text-slate-600">
          {superficieTexto}
          {detalle.cancha.techada ? " · Techada" : ""}
          {detalle.cancha.iluminacion ? " · Iluminación nocturna" : ""}
        </p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-sm font-bold text-[#0B2239]">
          <span className="inline-flex items-center gap-1.5 capitalize">
            <CalendarDays
              aria-hidden="true"
              className="size-4 shrink-0 text-[#124696]"
            />
            {fechaTexto}
          </span>
          <span className="inline-flex items-center gap-1.5 tabular-nums">
            <Clock
              aria-hidden="true"
              className="size-4 shrink-0 text-[#124696]"
            />
            {horarioTexto} ({detalle.duracion_min} min)
          </span>
        </div>
      </header>

      {celebracionComprobante && (
        <CelebracionDeportiva etiqueta="Comprobante recibido · En validación" />
      )}

      {/* BLOQUE PRINCIPAL SEGÚN ESTADO: TICKET QR / POR VALIDAR / PENDIENTE DE PAGO */}
      {codigoTicket && (
          <section
            aria-label="Ticket QR de ingreso"
            className="overflow-hidden rounded-2xl border border-slate-200 bg-[#F8FAFC]"
          >
            <div className="flex items-center justify-between gap-2 bg-[#0B2239] px-4 py-3 text-white">
              <span className="inline-flex items-center gap-2 text-xs font-extrabold tracking-wide uppercase">
                <QrCode aria-hidden="true" className="size-4 text-[#16A34A]" />
                Ticket QR de ingreso
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold">
                <CheckCircle2 aria-hidden="true" className="size-3.5 text-[#16A34A]" />
                {detalle.checkin_at ? "Llegada confirmada" : "Reserva confirmada"}
              </span>
            </div>

            <div className="flex flex-col items-center p-4 text-center">
              <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
                <QrCodeSvg value={codigoTicket} size={196} />
              </div>

              <p className="mt-2.5 text-[11px] font-bold tracking-wide text-slate-500 uppercase">
                Código para control en puerta
              </p>
              <p className="mt-0.5 font-mono text-xs font-extrabold text-[#0B2239] break-all sm:text-sm">
                {codigoTicket}
              </p>

              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void copiarCodigoQr(codigoTicket)}
                  className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold ${
                    copiadoQr
                      ? "border-[#16A34A]/40 bg-[#16A34A]/10 text-[#16A34A]"
                      : "border-slate-300 bg-white text-[#0B2239] hover:border-[#124696]"
                  } ${focus} ${MICRO_CLICK}`}
                >
                  {copiadoQr ? (
                    <>
                      <Check aria-hidden="true" className="size-3.5" /> ¡Código
                      copiado!
                    </>
                  ) : (
                    <>
                      <Copy aria-hidden="true" className="size-3.5" /> Copiar
                      código
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setQrAmpliado(true)}
                  className={`inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#0B2239] px-3.5 text-xs font-bold text-white hover:bg-[#124696] ${focus} ${MICRO_CLICK}`}
                >
                  <Maximize2 aria-hidden="true" className="size-3.5" />
                  Ampliar para puerta
                </button>
              </div>
            </div>

            {/* Divisor perforado de ticket + Saldo pendiente en puerta */}
            <div className="border-t border-dashed border-slate-300 px-4 py-3.5">
              {saldoPorPagar > 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50/90 px-3.5 py-2.5 text-[#0B2239] tabular-nums">
                  <div>
                    <p className="text-xs font-extrabold">
                      {etiquetaSaldo}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-700">
                      {adelantoValidado ? "Adelanto recibido" : "Adelanto previsto"}: {formatSoles(adelantoValidado ? adelantoRecibido : detalle.monto_adelanto)}
                    </p>
                  </div>
                  <strong className="text-lg font-extrabold text-[#0B2239]">
                    {formatSoles(saldoPorPagar)}
                  </strong>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#16A34A]/30 bg-[#16A34A]/10 px-3.5 py-2.5 text-[#0B2239] tabular-nums">
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#16A34A]">
                    <CheckCircle2 aria-hidden="true" className="size-4 shrink-0" />
                    {etiquetaSaldo}
                  </span>
                  {importeSaldo && <strong className="text-sm font-extrabold">{importeSaldo}</strong>}
                  {detalle.saldo_pagado_at && (
                    <p className="basis-full text-[11px] font-semibold text-slate-700">
                      Pendiente de pago en cancha: {formatSoles(saldoPorPagar)}
                    </p>
                  )}
                </div>
              )}

              {detalle.checkin_at && (
                <p className="mt-2 text-center text-xs font-semibold text-slate-600 tabular-nums">
                  Ingreso registrado el {formatDateTimeLima(detalle.checkin_at)}
                </p>
              )}
            </div>
          </section>
        )}

      {detalle.estado === "POR_VALIDAR" && (
        <section className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50/70 p-4 text-[#0B2239]">
          <div className="flex items-start gap-2.5">
            <QrCode
              aria-hidden="true"
              className="mt-0.5 size-5 shrink-0 text-[#F59E0B]"
            />
            <div className="space-y-1">
              <h3 className="text-sm font-extrabold">
                {detalle.monto_adelanto > 0 ? "Comprobante recibido · En revisión" : "Solicitud recibida · En revisión"}
              </h3>
              <p className="text-xs leading-relaxed text-slate-700">
                El complejo recibió tu solicitud
                {detalle.por_validar_desde
                  ? ` (${formatDateTimeLima(detalle.por_validar_desde)})`
                  : ""}{" "}
                {detalle.monto_adelanto > 0 ? "y está revisando tu comprobante." : "sin adelanto."} Espera la respuesta del complejo. Te avisaremos cuando se resuelva la solicitud y, si se confirma, podrás abrir tu QR de ingreso.
              </p>
              {detalle.monto_adelanto > 0 && <p className="text-xs font-semibold text-slate-700">El adelanto está pendiente de validación.</p>}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-white/90 p-3 text-xs tabular-nums ring-1 ring-amber-200">
            <div>
              <span className="font-semibold text-slate-600">
                {detalle.monto_adelanto > 0 ? "Adelanto por validar" : "Sin adelanto"}
              </span>
              <p className="text-sm font-extrabold text-[#0B2239]">
                {formatSoles(detalle.monto_adelanto)}
              </p>
            </div>
            <div>
              <span className="font-semibold text-slate-600">
                Pago previsto en cancha
              </span>
              <p className="text-sm font-extrabold text-[#0B2239]">
                {formatSoles(detalle.saldo_pendiente)}
              </p>
            </div>
          </div>
        </section>
      )}

      {detalle.estado === "PENDIENTE_PAGO" && (
        <PagoDirectoComprobanteForm
          reservaId={detalle.id}
          complejoNombre={detalle.complejo.nombre}
          montoAdelanto={detalle.monto_adelanto}
          saldoPendiente={detalle.saldo_pendiente}
          holdExpiraAt={detalle.hold_expira_at}
          holdSegundosIniciales={detalle.hold_segundos_restantes}
          metodosPago={detalle.metodos_pago ?? []}
          requiereCasillaPolitica
          onEnviandoCambio={setEnviandoComprobante}
          onEstadoActualizado={(actualizada) => {
            detalleConsultadoRef.current = actualizada;
            setDetalle(actualizada);
            onActualizada?.();
          }}
          operacionBloqueada={cancelando || reprogramando}
          onComprobanteEnviado={(respuesta) => {
            detalleConsultadoRef.current = { ...detalle, estado: respuesta.estado_reserva };
            setDetalle((actual) => actual && {
              ...actual,
              estado: respuesta.estado_reserva,
              por_validar_desde: respuesta.por_validar_desde,
              comprobantes: [respuesta.comprobante, ...actual.comprobantes.filter((c) => c.id !== respuesta.comprobante.id)],
            });
            setCelebracionComprobante(true);
            recargar();
            onActualizada?.();
          }}
        />
      )}

      {(detalle.estado === "RECHAZADA" ||
        detalle.estado === "EXPIRADA" ||
        detalle.estado === "CANCELADA" ||
        detalle.estado === "NO_SHOW") && (
        <section className="space-y-2.5 rounded-2xl border border-slate-200 bg-[#F8FAFC] p-4">
          <p className="text-sm font-bold text-[#0B2239]">{estadoCfg.resumen}</p>
          {ultimoRechazo && (
            <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-600 wrap-anywhere">
              Motivo informado por el complejo: {ultimoRechazo}
            </p>
          )}
          {detalle.estado === "RECHAZADA" && (
            <p className="text-xs leading-relaxed text-slate-700">
              Esta solicitud terminó. Puedes solicitar otro horario disponible.
              {detalle.monto_adelanto > 0 && " Si ya realizaste una transferencia, consulta al complejo antes de efectuar otro pago."}
            </p>
          )}
          {detalle.motivo_cancelacion && (
            <p className="text-xs text-slate-600 wrap-anywhere">
              Detalle: {detalle.motivo_cancelacion}
            </p>
          )}
          <Link
            href={fichaComplejoHref}
            prefetch={false}
            className={`inline-flex min-h-10 items-center justify-center rounded-full bg-[#0B2239] px-4 text-xs font-bold text-white hover:bg-[#124696] ${focus} ${MICRO_CLICK}`}
          >
            Buscar nuevo horario en {detalle.complejo.nombre}
          </Link>
        </section>
      )}

      {/* RESEÑA VERIFICADA (COMPLETADA) */}
      {detalle.puede_calificar && (
        <ResenaVerificadaForm
          reservaId={detalle.id}
          canchaNombre={detalle.cancha.nombre}
          complejoNombre={detalle.complejo.nombre}
          onPublicada={(creada) => {
            setDetalle((prev) =>
              prev
                ? {
                    ...prev,
                    puede_calificar: false,
                    resena: {
                      id: creada.id,
                      estrellas: creada.estrellas,
                      comentario: creada.comentario,
                      created_at: creada.created_at,
                    },
                  }
                : prev
            );
            onActualizada?.();
          }}
        />
      )}

      {detalle.resena && (
        <section className="space-y-2 rounded-2xl border border-slate-200 bg-[#F8FAFC] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#124696]">
              <BadgeCheck aria-hidden="true" className="size-4 shrink-0" />
              Tu reseña verificada
            </p>
            <span
              className="flex items-center gap-0.5"
              aria-label={`${detalle.resena.estrellas} de 5 estrellas`}
            >
              {Array.from({ length: 5 }, (_, idx) => (
                <Star
                  key={idx}
                  aria-hidden="true"
                  className={`size-4 ${
                    idx < (detalle.resena?.estrellas ?? 0)
                      ? "fill-[#F59E0B] text-[#F59E0B]"
                      : "text-slate-300"
                  }`}
                />
              ))}
            </span>
          </div>
          {detalle.resena.comentario && (
            <p className="text-sm text-[#0B2239] whitespace-pre-line wrap-anywhere">
              {detalle.resena.comentario}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>Publicada el {formatDateLima(detalle.resena.created_at)}</span>
            <Link
              href={`${fichaComplejoHref}#resenas`}
              prefetch={false}
              className={`font-bold text-[#124696] hover:underline ${focus}`}
            >
              Ver en la ficha del complejo
            </Link>
          </div>
        </section>
      )}

      {/* RESUMEN DE IMPORTES Y COMPROBANTES ENVIADOS */}
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4">
        <h3 className="text-xs font-extrabold tracking-wide text-slate-500 uppercase">
          Resumen de pago directo
        </h3>
        <dl className="space-y-1.5 text-xs tabular-nums sm:text-sm">
          {detalle.monto_descuento > 0 && (
            <>
              <div className="flex justify-between text-slate-600">
                <dt>Precio base</dt>
                <dd>{formatSoles(detalle.precio_base)}</dd>
              </div>
              <div className="flex justify-between font-semibold text-[#16A34A]">
                <dt>Descuento aplicado</dt>
                <dd>-{formatSoles(detalle.monto_descuento)}</dd>
              </div>
            </>
          )}
          <div className="flex justify-between font-bold text-[#0B2239]">
            <dt>Total del turno</dt>
            <dd>{formatSoles(detalle.monto_total)}</dd>
          </div>
          <div className="flex justify-between text-slate-700">
            <dt>{adelantoValidado ? "Adelanto validado" : "Adelanto pactado"}</dt>
            <dd className="font-semibold">{formatSoles(adelantoValidado ? adelantoRecibido : detalle.monto_adelanto)}</dd>
          </div>
          {adelantoValidado && adelantoRecibido > detalle.monto_adelanto && (
            <div className="flex justify-between text-slate-700">
              <dt>Adelanto aplicado al turno vigente</dt>
              <dd className="font-semibold">{formatSoles(detalle.monto_adelanto)}</dd>
            </div>
          )}
          {importeSaldo && (
            <div className="flex justify-between border-t border-slate-100 pt-1.5 font-bold text-[#0B2239]">
              <dt>{etiquetaSaldo}</dt>
              <dd>{importeSaldo}</dd>
            </div>
          )}
        </dl>

        {detalle.comprobantes.length > 0 && (
          <div className="space-y-2 border-t border-slate-200 pt-3">
            <p className="text-xs font-bold text-[#0B2239]">
              Comprobantes enviados
            </p>
            {detalle.comprobantes.map((comp) => (
              <div
                key={comp.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F8FAFC] px-3 py-2.5 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="font-bold text-[#0B2239] capitalize">
                    {pagoLabels[comp.metodo_pago_tipo] ?? comp.metodo_pago_tipo}{" "}
                    ·{" "}
                    <span className="tabular-nums">
                      {formatSoles(comp.monto_declarado)}
                    </span>
                  </p>
                  <p className="text-slate-600 tabular-nums">
                    {comp.codigo_operacion ? `Op. ${comp.codigo_operacion} · ` : ""}
                    {REVISION_LABELS[comp.estado_revision] ?? comp.estado_revision}
                  </p>
                </div>

                {comp.evidencia_endpoint && !comp.imagen_purgada_at && (
                  <button
                    type="button"
                    onClick={() => setComprobanteVisorId(comp.id)}
                    className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 text-xs font-bold text-[#0B2239] hover:border-[#124696] hover:text-[#124696] ${focus} ${MICRO_CLICK}`}
                  >
                    <Eye aria-hidden="true" className="size-3.5" /> Ver captura
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* UBICACIÓN Y CONTACTO DEL COMPLEJO */}
      <section className="space-y-2.5 rounded-2xl border border-slate-200 bg-[#F8FAFC] p-3.5 sm:p-4">
        <h3 className="text-xs font-extrabold tracking-wide text-slate-500 uppercase">
          Llegada y contacto del complejo
        </h3>
        <p className="text-xs font-semibold text-[#0B2239] wrap-anywhere sm:text-sm">
          {[
            detalle.complejo.direccion_escrita,
            detalle.complejo.distrito,
            detalle.complejo.provincia,
          ]
            .filter(Boolean)
            .join(", ")}
        </p>
        {detalle.complejo.referencias && (
          <p className="text-xs text-slate-600 wrap-anywhere">
            Referencia: {detalle.complejo.referencias}
          </p>
        )}
        <div className="flex flex-wrap gap-2 pt-1">
          {mapaUrl && (
            <a
              href={mapaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-full border border-slate-300 bg-white px-3.5 text-xs font-bold text-[#0B2239] hover:border-[#124696] ${focus} ${MICRO_CLICK}`}
            >
              <MapPin aria-hidden="true" className="size-4 text-[#124696]" />
              Cómo llegar
            </a>
          )}
          {whatsappUrl && (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-full border border-slate-300 bg-white px-3.5 text-xs font-bold text-[#0B2239] hover:border-[#16A34A] ${focus} ${MICRO_CLICK}`}
            >
              <MessageCircle
                aria-hidden="true"
                className="size-4 text-[#16A34A]"
              />
              WhatsApp
            </a>
          )}
        </div>
      </section>

      {detalle.estado === "CONFIRMADA" && aunNoInicia && (
        <>
          {!fueraDeVentanaDirecta && detalle.reprogramaciones_count < 2 ? (
            <ReprogramarReservaForm
              key={`${detalle.id}:${detalle.reprogramaciones_count}`}
              detalle={detalle}
              bloqueado={cancelando || enviandoComprobante || Boolean(error)}
              acquire={acquire}
              onBusy={setReprogramando}
              onError={recargar}
              onActualizada={(actualizada) => {
                detalleConsultadoRef.current = actualizada;
                setDetalle(actualizada);
                setQrAmpliado(false);
                setConfirmarCancelacion(false);
                setMensajeGestion("Reserva reprogramada. Tu ticket muestra el horario vigente.");
                onActualizada?.(actualizada);
              }}
            />
          ) : (
            <p className="rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-700">
              {detalle.reprogramaciones_count >= 2
                ? "Has utilizado las dos reprogramaciones permitidas."
                : "Venció el plazo para reprogramar esta reserva."}
            </p>
          )}
        </>
      )}
      {!aunNoInicia && ["PENDIENTE_PAGO", "POR_VALIDAR", "CONFIRMADA"].includes(detalle.estado) && (
        <p className="rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-700">
          El turno ya inició. Consulta al complejo si necesitas gestionar esta reserva.
        </p>
      )}
      {/* POLÍTICA DE NO DEVOLUCIÓN Y CANCELACIÓN / AVISO DE INASISTENCIA */}
      {puedeGestionarCancelacion && (
        <details className="group rounded-2xl border border-slate-200 bg-white px-3.5 py-1">
          <summary
            className={`flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-xs font-bold text-slate-700 hover:text-[#0B2239] [&::-webkit-details-marker]:hidden ${focus}`}
          >
            <span>¿No podrás asistir? Liberar horario</span>
            <ChevronDown
              aria-hidden="true"
              className="size-4 motion-safe:transition-transform group-open:rotate-180"
            />
          </summary>
          <div className="space-y-2.5 pb-3.5 text-xs leading-relaxed text-slate-700">
            <p className="flex items-start gap-2 rounded-xl border border-amber-300/80 bg-amber-50/70 p-2.5 text-[#0B2239]">
              <ShieldAlert
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-[#F59E0B]"
              />
              <span>
                <strong>Política de no devolución:</strong> recuerda que los
                adelantos abonados al complejo no son reembolsables. Avisar a
                tiempo libera la cancha y cuida tu historial como jugador.
              </span>
            </p>
            <p>
              {detalle.estado === "PENDIENTE_PAGO"
                ? "Cancelar libera el bloqueo temporal."
                : fueraDeVentanaDirecta
                  ? "Venció el plazo de cancelación directa. Puedes avisar que no asistirás y liberar el horario antes del inicio."
                  : `Puedes cancelar directamente hasta el ${formatDateTimeLima(new Date(msLimiteCancelacion).toISOString())}.`}
              {" "}Tu ticket se desactiva y la reserva queda en el historial.
            </p>
            <input
              aria-label="Motivo opcional de cancelación"
              disabled={cancelando || reprogramando}
              type="text"
              maxLength={240}
              placeholder="Motivo opcional para el complejo"
              value={motivoCancelacion}
              onChange={(event) =>
                setMotivoCancelacion(event.currentTarget.value)
              }
              className="min-h-10 w-full rounded-xl border border-slate-300 px-3 text-xs text-[#0B2239] focus-visible:border-[#124696] focus-visible:outline-none"
            />
            {errorCancelacion && (
              <p role="alert" className="font-semibold text-red-600">
                {errorCancelacion}
              </p>
            )}
            <button
              type="button"
              disabled={cancelando || enviandoComprobante || reprogramando || Boolean(error)}
              onClick={() => setConfirmarCancelacion(true)}
              className={`inline-flex min-h-10 items-center justify-center rounded-full border border-red-200 bg-red-50 px-4 text-xs font-bold text-red-600 hover:bg-red-100 disabled:opacity-50 ${focus} ${MICRO_CLICK}`}
            >
              {cancelando
                ? "Procesando…"
                : fueraDeVentanaDirecta
                  ? "Avisar que no podré asistir y liberar cancha"
                  : "Cancelar mi reserva"}
            </button>
            {confirmarCancelacion && (
              <div className="space-y-2 rounded-xl border border-red-200 p-3">
                <p className="font-semibold">¿Confirmas liberar este horario? La reserva quedará cancelada.</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={cancelando || enviandoComprobante || reprogramando || Boolean(error)}
                    onClick={() => ejecutarCancelacion(fueraDeVentanaDirecta)}
                    className="min-h-11 rounded-full bg-red-600 px-4 font-bold text-white disabled:opacity-50">
                    {cancelando ? "Procesando…" : "Confirmar cancelación"}
                  </button>
                  <button type="button" disabled={cancelando} onClick={() => setConfirmarCancelacion(false)}
                    className="min-h-11 rounded-full border border-slate-300 px-4 font-bold">Conservar reserva</button>
                </div>
              </div>
            )}
          </div>
        </details>
      )}

      {qrAmpliado && codigoTicket && (
        <PaseQrAmpliadoDialog
          codigoQr={codigoTicket}
          complejoNombre={detalle.complejo.nombre}
          canchaNombre={detalle.cancha.nombre}
          fechaTexto={fechaTexto}
          horarioTexto={horarioTexto}
          resumenPago={importeSaldo ? `${etiquetaSaldo}: ${importeSaldo}` : etiquetaSaldo}
          haySaldoPendiente={saldoPorPagar > 0}
          onClose={() => setQrAmpliado(false)}
        />
      )}

      {comprobanteVisorId && (
        <VisorEvidenciaJugador
          comprobanteId={comprobanteVisorId}
          onClose={() => setComprobanteVisorId(null)}
        />
      )}
    </article>
  );
}
