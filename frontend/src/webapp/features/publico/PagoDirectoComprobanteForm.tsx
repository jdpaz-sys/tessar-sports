"use client";

import {
  Building2,
  Check,
  Clock,
  Copy,
  ArrowLeft,
  ArrowRight,
  ImagePlus,
  QrCode,
  ShieldAlert,
  Smartphone,
  Upload,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  MAX_EVIDENCIA_BYTES,
  mensajeErrorJugador,
  obtenerDetalleMiReserva,
  rutaDetalleReserva,
  sanitizarUrlImagenPublica,
  subirComprobanteJugador,
  TIPOS_IMAGEN_COMPROBANTE,
} from "@/webapp/api/jugador";
import { useSubmitLock } from "@/webapp/hooks/useSubmitLock";
import { formatSoles } from "@/webapp/lib/peruFormat";
import { ApiClientError } from "@/webapp/types/api";
import type {
  JugadorReservaDetail,
  MetodoPagoPublicoComplejo,
  SubirComprobanteJugadorResponse,
} from "@/webapp/types/jugador";
import { MICRO_CLICK } from "./CelebracionDeportiva";
import { PublicLegalLink } from "./PublicLegalLink";

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696]";

const ETIQUETA_METODO: Record<string, string> = {
  YAPE: "Yape",
  PLIN: "Plin",
  TRANSFERENCIA: "Transferencia",
};

function nombreMetodo(metodo: MetodoPagoPublicoComplejo): string {
  const base = ETIQUETA_METODO[metodo.tipo] ?? metodo.tipo;
  if (metodo.entidad_financiera?.trim()) {
    return `${base} · ${metodo.entidad_financiera.trim()}`;
  }
  if (metodo.etiqueta?.trim()) {
    return `${base} · ${metodo.etiqueta.trim()}`;
  }
  return base;
}

function formatearCuentaRegresiva(segundos: number): string {
  const seg = Math.max(0, Math.floor(segundos));
  const min = Math.floor(seg / 60);
  const rem = seg % 60;
  return `${String(min).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

function formatearPesoArchivo(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function BotonCopiar({
  valor,
  etiqueta,
}: {
  valor: string;
  etiqueta: string;
}) {
  const [copiado, setCopiado] = useState(false);
  const timerRef = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(valor);
      setCopiado(true);
      window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopiado(false), 2000);
    } catch {
      setCopiado(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void copiar()}
      aria-label={`${etiqueta}: ${valor}`}
      className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold ${
        copiado
          ? "bg-[#16A34A]/10 text-[#16A34A]"
          : "bg-[#124696]/10 text-[#124696] hover:bg-[#124696]/15"
      } ${focus} ${MICRO_CLICK}`}
    >
      {copiado ? (
        <>
          <Check aria-hidden="true" className="size-3.5" /> ¡Copiado!
        </>
      ) : (
        <>
          <Copy aria-hidden="true" className="size-3.5" /> Copiar
        </>
      )}
    </button>
  );
}

export function PagoDirectoComprobanteForm({
  reservaId,
  complejoNombre,
  montoAdelanto,
  saldoPendiente,
  holdExpiraAt,
  holdSegundosIniciales,
  metodosPago,
  requiereCasillaPolitica = true,
  onComprobanteEnviado,
  onEnviandoCambio,
  onEstadoActualizado,
  operacionBloqueada = false,
  onElegirOtroTurno,
}: {
  reservaId: string;
  complejoNombre: string;
  montoAdelanto: number;
  saldoPendiente: number;
  holdExpiraAt?: string;
  holdSegundosIniciales?: number;
  metodosPago: MetodoPagoPublicoComplejo[];
  requiereCasillaPolitica?: boolean;
  onComprobanteEnviado: (respuesta: SubirComprobanteJugadorResponse) => void;
  onEnviandoCambio?: (enviando: boolean) => void;
  onEstadoActualizado?: (detalle: JugadorReservaDetail) => void;
  operacionBloqueada?: boolean;
  onElegirOtroTurno?: () => void;
}) {
  const id = useId();
  const acquire = useSubmitLock();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const raizRef = useRef<HTMLDivElement>(null);
  // Un solo paso visible a la vez; ambos permanecen montados para conservar captura y datos al volver.
  const [paso, setPaso] = useState<1 | 2>(1);

  const [deadlineMs] = useState<number | null>(() => {
    if (holdExpiraAt) {
      const parsed = Date.parse(holdExpiraAt);
      if (!Number.isNaN(parsed)) return parsed;
    }
    if (typeof holdSegundosIniciales === "number" && holdSegundosIniciales > 0) {
      return Date.now() + holdSegundosIniciales * 1000;
    }
    return null;
  });

  const [ahoraMs, setAhoraMs] = useState(() => Date.now());
  const [expiradoServidor, setExpiradoServidor] = useState(false);

  useEffect(() => {
    if (!deadlineMs) return;
    const interval = window.setInterval(() => {
      setAhoraMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, [deadlineMs]);

  const segundosRestantes =
    deadlineMs !== null
      ? Math.max(0, Math.ceil((deadlineMs - ahoraMs) / 1000))
      : null;
  const bloqueoVencido =
    expiradoServidor || (segundosRestantes !== null && segundosRestantes <= 0);

  const [metodoId, setMetodoId] = useState<string>(
    () => metodosPago[0]?.id ?? ""
  );
  const metodoActivo =
    metodosPago.find((m) => m.id === metodoId) ?? metodosPago[0];
  const qrSeguro = sanitizarUrlImagenPublica(metodoActivo?.qr_url);
  const [qrAmpliado, setQrAmpliado] = useState(false);

  const [archivo, setArchivo] = useState<File | null>(null);
  const [vistaPreviaUrl, setVistaPreviaUrl] = useState<string | null>(null);
  const [codigoOperacion, setCodigoOperacion] = useState("");
  const [aceptaPolitica, setAceptaPolitica] = useState(!requiereCasillaPolitica);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [resultadoIncierto, setResultadoIncierto] = useState(false);
  const [consultandoEstado, setConsultandoEstado] = useState(false);
  const [erroresCampo, setErroresCampo] = useState<{
    evidencia?: string;
    codigo_operacion?: string;
    politica?: string;
  }>({});

  useEffect(() => {
    return () => {
      if (vistaPreviaUrl) URL.revokeObjectURL(vistaPreviaUrl);
    };
  }, [vistaPreviaUrl]);

  function irAPaso(siguiente: 1 | 2) {
    setPaso(siguiente);
    raizRef.current?.closest("dialog")?.scrollTo({ top: 0, behavior: "smooth" });
  }

  function seleccionarArchivo(event: ChangeEvent<HTMLInputElement>) {
    const seleccionado = event.currentTarget.files?.[0];
    if (!seleccionado) return;

    if (
      !(TIPOS_IMAGEN_COMPROBANTE as readonly string[]).includes(
        seleccionado.type
      )
    ) {
      setErroresCampo((prev) => ({
        ...prev,
        evidencia: "Sube una captura válida en formato JPG, PNG o WEBP.",
      }));
      event.currentTarget.value = "";
      return;
    }

    if (seleccionado.size > MAX_EVIDENCIA_BYTES) {
      setErroresCampo((prev) => ({
        ...prev,
        evidencia: "La captura supera el límite de 5 MB. Sube una imagen más ligera.",
      }));
      event.currentTarget.value = "";
      return;
    }

    if (vistaPreviaUrl) URL.revokeObjectURL(vistaPreviaUrl);
    setArchivo(seleccionado);
    setVistaPreviaUrl(URL.createObjectURL(seleccionado));
    setErroresCampo((prev) => ({ ...prev, evidencia: undefined }));
    setError("");
  }

  function enviarFormulario(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (bloqueoVencido || !metodoActivo || operacionBloqueada || resultadoIncierto) return;

    const nuevosErrores: typeof erroresCampo = {};
    const codigoLimpio = codigoOperacion.trim();

    if (!archivo) {
      nuevosErrores.evidencia =
        "Adjunta la captura o foto de tu constancia de pago.";
    }
    if (!codigoLimpio || [...codigoLimpio].length > 80) {
      nuevosErrores.codigo_operacion =
        "Ingresa el número de operación (entre 1 y 80 caracteres).";
    }
    if (requiereCasillaPolitica && !aceptaPolitica) {
      nuevosErrores.politica =
        "Confirma la aceptación de reglas y política de no devolución para enviar el comprobante.";
    }

    setErroresCampo(nuevosErrores);
    if (Object.keys(nuevosErrores).length > 0) return;
    if (!archivo) return;

    const release = acquire();
    if (!release) return;

    setEnviando(true);
    onEnviandoCambio?.(true);
    setError("");

    void subirComprobanteJugador({
      reservaId,
      metodoPagoId: metodoActivo.id,
      codigoOperacion: codigoLimpio,
      montoDeclarado: montoAdelanto,
      archivo,
    })
      .then((res) => {
        onComprobanteEnviado(res);
      })
      .catch((err: unknown) => {
        if (err instanceof ApiClientError && err.code === "HOLD_EXPIRED") {
          setExpiradoServidor(true);
        }
        if (err instanceof ApiClientError && (err.isNetworkError || err.status >= 500 || err.code === "INVALID_RESERVA_STATE")) {
          setResultadoIncierto(true);
        }
        setError(
          mensajeErrorJugador(
            err,
            "No pudimos enviar tu comprobante. Revisa tu conexión e inténtalo de nuevo."
          )
        );
      })
      .finally(() => {
        release();
        setEnviando(false);
        onEnviandoCambio?.(false);
      });
  }

  async function comprobarEstado() {
    if (!onEstadoActualizado || consultandoEstado) return;
    setConsultandoEstado(true);
    try {
      const detalle = await obtenerDetalleMiReserva(reservaId);
      onEstadoActualizado(detalle);
      if (detalle.estado === "PENDIENTE_PAGO" && (detalle.hold_segundos_restantes ?? 0) > 0) {
        setResultadoIncierto(false);
        setError("El comprobante sigue pendiente. Puedes volver a enviarlo.");
      }
    } catch (err) {
      setError(mensajeErrorJugador(err, "No pudimos consultar el estado de tu reserva."));
    } finally {
      setConsultandoEstado(false);
    }
  }

  const consultarEstado = onEstadoActualizado ? (
    <button type="button" disabled={consultandoEstado} onClick={comprobarEstado} className={`min-h-11 font-semibold text-[#124696] underline ${focus}`}>
      {consultandoEstado ? "Consultando estado…" : "Consultar estado de mi reserva"}
    </button>
  ) : (
    <Link href={rutaDetalleReserva(reservaId)} prefetch={false} className={`inline-flex min-h-11 items-center font-semibold text-[#124696] underline ${focus}`}>
      Consultar estado de mi reserva
    </Link>
  );

  if (bloqueoVencido && !enviando) {
    return (
      <div
        role="alert"
        className="space-y-3 rounded-3xl bg-amber-50 p-5 text-[#1D1D1F]"
      >
        <div className="flex items-start gap-2.5">
          <Clock aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-[#F59E0B]" />
          <div className="space-y-1">
            <p className="text-sm font-semibold">
              El tiempo de bloqueo temporal finalizó
            </p>
            <p className="text-xs leading-relaxed text-slate-700">
              Consulta el estado actualizado de tu reserva. Si ya realizaste el pago, conserva tu constancia para comunicarte con el complejo.
            </p>
          </div>
        </div>
        {consultarEstado}
        {error && <p className="text-sm text-red-700">{error}</p>}
        {onElegirOtroTurno && (
          <button
            type="button"
            onClick={onElegirOtroTurno}
            className={`inline-flex min-h-12 w-full items-center justify-center rounded-full bg-[#1D1D1F] px-6 text-[15px] font-semibold text-white hover:bg-black sm:w-auto ${focus} ${MICRO_CLICK}`}
          >
            Revisar horarios disponibles
          </button>
        )}
      </div>
    );
  }

  return (
    <div ref={raizRef} className="space-y-3 sm:space-y-4">
      {segundosRestantes !== null && (
        <div
          role="status"
          aria-live="off"
          className={`flex flex-wrap items-center justify-between gap-2 rounded-3xl px-4 py-3 text-sm font-medium tabular-nums ring-1 ${
            segundosRestantes <= 120
              ? "bg-amber-50 text-amber-950 ring-amber-200"
              : "bg-white text-[#1D1D1F] ring-black/5"
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <Clock
              aria-hidden="true"
              className={`size-4 shrink-0 ${
                segundosRestantes <= 120 ? "text-[#F59E0B]" : "text-[#16A34A]"
              }`}
            />
            Turno reservado temporalmente para ti
          </span>
          <span className="rounded-full bg-[#F5F5F7] px-3 py-1 text-sm font-semibold text-[#1D1D1F]">
            {formatearCuentaRegresiva(segundosRestantes)}
          </span>
        </div>
      )}

      {/* Paso 1: Medios de cobro directos del complejo */}
      <div hidden={paso !== 1} className="space-y-3 sm:space-y-4">
      <section
        aria-labelledby={`${id}-paso-cobro`}
        className="space-y-4 rounded-3xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/5 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p
              id={`${id}-paso-cobro`}
              className="text-base font-semibold tracking-tight text-[#1D1D1F]"
            >
              1. Paga el adelanto directo a {complejoNombre}
            </p>
            <p className="mt-1 text-[13px] text-slate-500">
              Nunca transfieras a terceros: el pago va directo a la cuenta del complejo.
            </p>
          </div>
          <div className="flex items-center gap-2 rounded-2xl bg-[#F5F5F7] py-1.5 pr-1.5 pl-3.5">
            <span className="text-xs font-medium text-slate-500">Adelanto:</span>
            <strong className="text-base font-semibold text-[#1D1D1F] tabular-nums">
              {formatSoles(montoAdelanto)}
            </strong>
            <BotonCopiar
              valor={montoAdelanto.toFixed(2)}
              etiqueta="Copiar monto del adelanto"
            />
          </div>
        </div>

        {metodosPago.length === 0 ? (
          <p role="alert" className="text-sm font-medium text-red-600">
            El complejo no tiene medios de pago directo activos en este momento.
          </p>
        ) : (
          <>
            {metodosPago.length > 1 && (
              <div
                role="tablist"
                aria-label="Medios de pago del complejo"
                className="flex flex-wrap gap-1.5"
              >
                {metodosPago.map((m) => {
                  const seleccionado = m.id === metodoActivo?.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      role="tab"
                      aria-selected={seleccionado}
                      onClick={() => {
                        setMetodoId(m.id);
                        setQrAmpliado(false);
                      }}
                      className={`inline-flex min-h-10 items-center gap-1.5 rounded-full px-4 text-xs font-semibold ${
                        seleccionado
                          ? "bg-[#1D1D1F] text-white"
                          : "bg-[#F5F5F7] text-[#1D1D1F] hover:bg-black/10"
                      } ${focus} ${MICRO_CLICK}`}
                    >
                      {m.tipo === "TRANSFERENCIA" ? (
                        <Building2 aria-hidden="true" className="size-3.5 shrink-0" />
                      ) : (
                        <Smartphone aria-hidden="true" className="size-3.5 shrink-0" />
                      )}
                      {nombreMetodo(m)}
                    </button>
                  );
                })}
              </div>
            )}

            {metodoActivo && (
              <div className="space-y-3 rounded-2xl bg-white p-1">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/5 pb-3">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#124696]/10 px-3 py-1 text-xs font-semibold text-[#124696]">
                      {metodoActivo.tipo === "TRANSFERENCIA" ? (
                        <Building2 aria-hidden="true" className="size-3.5" />
                      ) : (
                        <Smartphone aria-hidden="true" className="size-3.5" />
                      )}
                      {nombreMetodo(metodoActivo)}
                    </span>
                  </div>
                  {metodoActivo.titular && (
                    <p className="text-xs font-medium text-slate-500 wrap-anywhere">
                      Titular:{" "}
                      <strong className="font-semibold text-[#1D1D1F]">
                        {metodoActivo.titular}
                      </strong>
                    </p>
                  )}
                </div>

                <div className="grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
                  <div className="space-y-2.5">
                    {metodoActivo.numero_destino && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#F5F5F7] py-2.5 pr-2.5 pl-4">
                        <div className="min-w-0">
                          <p className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">
                            {metodoActivo.tipo === "TRANSFERENCIA"
                              ? "Número de cuenta"
                              : `Número ${ETIQUETA_METODO[metodoActivo.tipo] ?? "celular"}`}
                          </p>
                          <p className="font-mono text-lg font-semibold text-[#1D1D1F] tabular-nums break-all">
                            {metodoActivo.numero_destino}
                          </p>
                        </div>
                        <BotonCopiar
                          valor={metodoActivo.numero_destino}
                          etiqueta="Copiar número de destino"
                        />
                      </div>
                    )}

                    {metodoActivo.cci && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#F5F5F7] py-2.5 pr-2.5 pl-4">
                        <div className="min-w-0">
                          <p className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">
                            Código Interbancario (CCI)
                          </p>
                          <p className="font-mono text-sm font-semibold text-[#1D1D1F] tabular-nums break-all">
                            {metodoActivo.cci}
                          </p>
                        </div>
                        <BotonCopiar
                          valor={metodoActivo.cci}
                          etiqueta="Copiar CCI"
                        />
                      </div>
                    )}

                    {metodoActivo.instrucciones && (
                      <p className="rounded-2xl bg-[#F5F5F7] px-4 py-3 text-xs leading-relaxed text-slate-600 whitespace-pre-line wrap-anywhere">
                        {metodoActivo.instrucciones}
                      </p>
                    )}
                  </div>

                  {qrSeguro && (
                    <div className="flex flex-col items-center gap-1.5 rounded-2xl bg-[#F5F5F7] p-3">
                      {/* eslint-disable-next-line @next/next/no-img-element -- QR oficial publicado por el complejo y sanitizado contra esquemas inseguros. */}
                      <img
                        src={qrSeguro}
                        alt={`Código QR de cobro ${nombreMetodo(metodoActivo)}`}
                        className="size-28 rounded-xl bg-white object-contain p-1"
                      />
                      <button
                        type="button"
                        onClick={() => setQrAmpliado(true)}
                        className={`inline-flex min-h-9 items-center gap-1 rounded-full bg-white px-3.5 text-xs font-semibold text-[#124696] hover:bg-slate-50 ${focus} ${MICRO_CLICK}`}
                      >
                        <QrCode aria-hidden="true" className="size-3.5" /> Ampliar QR
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* Visor ampliado del QR del complejo */}
      {qrAmpliado && qrSeguro && metodoActivo && (
        <div
          role="region"
          aria-label="Código QR del complejo ampliado"
          className="rounded-3xl bg-white p-4 text-center shadow-[0_8px_30px_-10px_rgba(0,0,0,0.2)] ring-1 ring-black/5"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#1D1D1F]">
              Escanea con {nombreMetodo(metodoActivo)} · {formatSoles(montoAdelanto)}
            </p>
            <button
              type="button"
              onClick={() => setQrAmpliado(false)}
              className={`inline-flex min-h-9 items-center gap-1 rounded-full bg-black/[0.06] px-3.5 text-xs font-semibold hover:bg-black/10 ${focus}`}
            >
              <X aria-hidden="true" className="size-3.5" /> Cerrar QR
            </button>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element -- QR oficial publicado por el complejo. */}
          <img
            src={qrSeguro}
            alt={`Código QR ampliado ${nombreMetodo(metodoActivo)}`}
            className="mx-auto max-h-64 rounded-2xl bg-white p-2 object-contain ring-1 ring-black/5"
          />
          {metodoActivo.titular && (
            <p className="mt-2 text-xs font-semibold text-slate-700">
              Verifica el titular: <strong>{metodoActivo.titular}</strong>
            </p>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={() => irAPaso(2)}
        disabled={metodosPago.length === 0}
        className={`inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#124696] px-6 text-[15px] font-semibold text-white shadow-[0_6px_16px_-6px_rgba(18,70,150,0.5)] hover:bg-[#0E3A7D] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 disabled:shadow-none ${focus} ${MICRO_CLICK}`}
      >
        <span>Ya pagué, adjuntar comprobante</span>
        <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
      </button>
      </div>

      {/* Paso 2: Subida de comprobante + número de operación + aceptación explícita */}
      <form
        onSubmit={enviarFormulario}
        noValidate
        hidden={paso !== 2}
        className="space-y-4 rounded-3xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/5 sm:p-5"
      >
        <button
          type="button"
          onClick={() => irAPaso(1)}
          disabled={enviando}
          className={`-ml-1 inline-flex min-h-9 items-center gap-1 rounded-full px-2 text-sm font-medium text-[#124696] hover:bg-[#124696]/10 disabled:opacity-50 ${focus}`}
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Datos de pago
        </button>
        <div>
          <p className="text-base font-semibold tracking-tight text-[#1D1D1F]">
            2. Envía tu comprobante de pago
          </p>
          <p className="mt-1 text-[13px] text-slate-500">
            El administrador revisará la captura y el número de operación para confirmar tu reserva.
          </p>
        </div>

        <fieldset
          disabled={enviando || operacionBloqueada || metodosPago.length === 0}
          className="space-y-3.5"
        >
          <div>
            <span className="mb-2 block text-[13px] font-medium text-[#1D1D1F]">
              Captura de pantalla del pago (JPG, PNG o WEBP · máx. 5 MB)
            </span>
            <input
              ref={fileInputRef}
              id={`${id}-evidencia`}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={seleccionarArchivo}
              className="sr-only"
            />
            {archivo && vistaPreviaUrl ? (
              <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#F5F5F7] p-2.5">
                <div className="flex min-w-0 items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element -- Vista previa local de archivo seleccionado por el usuario. */}
                  <img
                    src={vistaPreviaUrl}
                    alt="Vista previa de tu captura de pago"
                    className="size-14 shrink-0 rounded-xl bg-white object-cover ring-1 ring-black/5"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#1D1D1F]">
                      {archivo.name}
                    </p>
                    <p className="text-xs text-slate-600 tabular-nums">
                      {formatearPesoArchivo(archivo.size)} · Lista para enviar
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className={`inline-flex min-h-10 shrink-0 items-center rounded-full bg-white px-4 text-xs font-semibold text-[#124696] hover:bg-slate-50 ${focus} ${MICRO_CLICK}`}
                >
                  Cambiar
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`flex min-h-20 w-full items-center justify-center gap-2.5 rounded-2xl border border-dashed bg-[#F5F5F7] px-4 py-4 text-sm font-medium text-[#124696] hover:border-[#124696] hover:bg-[#124696]/5 ${
                  erroresCampo.evidencia ? "border-red-600" : "border-slate-300"
                } ${focus} ${MICRO_CLICK}`}
              >
                <ImagePlus aria-hidden="true" className="size-5 shrink-0" />
                <span>Subir captura de Yape, Plin o transferencia</span>
              </button>
            )}
            {erroresCampo.evidencia && (
              <p role="alert" className="mt-1 text-xs font-semibold text-red-600">
                {erroresCampo.evidencia}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor={`${id}-operacion`}
              className="mb-2 block text-[13px] font-medium text-[#1D1D1F]"
            >
              Número o código de operación
            </label>
            <input
              id={`${id}-operacion`}
              type="text"
              inputMode="text"
              autoComplete="off"
              spellCheck={false}
              maxLength={80}
              placeholder="Ej. 04829173"
              value={codigoOperacion}
              aria-invalid={Boolean(erroresCampo.codigo_operacion)}
              onChange={(event) => {
                setCodigoOperacion(event.currentTarget.value);
                if (erroresCampo.codigo_operacion) {
                  setErroresCampo((prev) => ({
                    ...prev,
                    codigo_operacion: undefined,
                  }));
                }
              }}
              className="min-h-12 w-full rounded-xl border border-transparent bg-[#F5F5F7] px-4 text-base font-medium text-[#1D1D1F] tabular-nums placeholder:font-normal placeholder:text-slate-400 aria-invalid:border-red-500 focus-visible:ring-2 focus-visible:ring-[#124696]/40 focus-visible:outline-none sm:text-sm"
            />
            {erroresCampo.codigo_operacion && (
              <p role="alert" className="mt-1 text-xs font-semibold text-red-600">
                {erroresCampo.codigo_operacion}
              </p>
            )}
          </div>

          <div className="space-y-2 rounded-2xl bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-950/80">
            <p className="flex items-start gap-2 font-normal">
              <ShieldAlert
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-[#F59E0B]"
              />
              <span>
                <strong>Política de no devolución y validación:</strong> el pago
                es directo al complejo, no admite devoluciones y la reserva se
                confirma cuando el administrador valide el comprobante.
                {saldoPendiente > 0 && (
                  <>
                    {" "}
                    El saldo restante de{" "}
                    <strong className="tabular-nums">
                      {formatSoles(saldoPendiente)}
                    </strong>{" "}
                    se abona en cancha al llegar.
                  </>
                )}
              </span>
            </p>

            {requiereCasillaPolitica && (
              <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl bg-white px-3.5 py-2.5 font-medium text-[#1D1D1F]">
                <input
                  type="checkbox"
                  checked={aceptaPolitica}
                  onChange={(event) => {
                    setAceptaPolitica(event.currentTarget.checked);
                    if (erroresCampo.politica) {
                      setErroresCampo((prev) => ({
                        ...prev,
                        politica: undefined,
                      }));
                    }
                  }}
                  className={`mt-0.5 size-[18px] shrink-0 accent-[#124696] ${focus}`}
                />
                <span>
                  Confirmo que realicé el pago directo por{" "}
                  <strong className="tabular-nums">
                    {formatSoles(montoAdelanto)}
                  </strong>{" "}
                  y acepto la validación del administrador y la política de no
                  devolución.
                </span>
              </label>
            )}
            {erroresCampo.politica && (
              <p role="alert" className="text-xs font-semibold text-red-600">
                {erroresCampo.politica}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-[11px] font-medium text-[#124696] sm:text-xs">
              <PublicLegalLink
                href="/terminos"
                target="_blank"
                rel="noopener"
                prefetch={false}
                className={`underline underline-offset-4 hover:text-[#0B2239] ${focus}`}
              >
                Términos y no devolución
              </PublicLegalLink>
              <span aria-hidden="true" className="text-slate-400">
                ·
              </span>
              <PublicLegalLink
                href="/privacidad"
                target="_blank"
                rel="noopener"
                prefetch={false}
                className={`underline underline-offset-4 hover:text-[#0B2239] ${focus}`}
              >
                Política de privacidad (Ley N.° 29733)
              </PublicLegalLink>
            </div>
          </div>

          {(error || resultadoIncierto) && (
            <div role="alert" className="space-y-2 text-sm font-semibold text-red-700">
              <p>{resultadoIncierto ? "No pudimos confirmar el registro del comprobante. Consulta tu reserva antes de volver a enviarlo." : error}</p>
              {resultadoIncierto && consultarEstado}
              {resultadoIncierto && error && <p className="text-xs font-normal">{error}</p>}
            </div>
          )}

          <button
            type="submit"
            disabled={enviando || operacionBloqueada || resultadoIncierto || metodosPago.length === 0}
            className={`inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#16A34A] px-6 text-[15px] font-semibold text-white shadow-[0_6px_16px_-6px_rgba(22,163,74,0.5)] hover:bg-[#15803D] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 disabled:shadow-none ${focus} ${MICRO_CLICK}`}
          >
            <Upload aria-hidden="true" className="size-4 shrink-0" />
            <span>
              {enviando
                ? "Enviando comprobante…"
                : `Enviar comprobante (${formatSoles(montoAdelanto)})`}
            </span>
          </button>
        </fieldset>
      </form>
    </div>
  );
}
