"use client";

import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  Eye,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { esUuidValido } from "@/webapp/api/jugador";
import {
  actualizarReservaOperativa,
  detalleAReservaOperativaItem,
  invalidarPorValidarOperativo,
  listarReservasOperativas,
  obtenerDetalleAgenda,
  type AccionReserva,
} from "@/webapp/api/reservasOperacion";
import { AGENDA_ROUTE } from "@/webapp/components/BottomNav";
import { formatSoles, getTodayIsoDateLima, toCentimos } from "@/webapp/lib/peruFormat";
import { ApiClientError, isAbortError } from "@/webapp/types/api";
import type {
  ReservaOperativaDetalle,
  ReservaOperativaItem,
  ReservasOperativasList,
} from "@/webapp/types/reservasOperacion";
import { formatModalidadLabel } from "../config/configTabs";
import { esFechaAgenda } from "./agendaFechas";
import { VisorComprobante } from "./VisorComprobante";
import {
  aviso,
  campo,
  claseEstadoReserva,
  ContactoReserva,
  errorOperacion,
  formatearHorarioReserva,
  formatearMetodoPago,
  labelsEstadoReserva,
  peligro,
  primario,
  secundario,
  verde,
} from "./reservasUI";

const TAMANO_PAGINA = 24;
const MOTIVOS = ["Captura ilegible", "Monto incompleto", "Abono no recibido"] as const;

function editarUrlValidar(editar: (params: URLSearchParams) => void) {
  const url = new URL(window.location.href);
  editar(url.searchParams);
  if (url.href !== window.location.href) window.history.replaceState(null, "", url);
}

function TarjetaPago({
  reserva,
  destacada,
  revisado,
  enviar,
  abrir,
  procesando,
}: {
  reserva: ReservaOperativaItem;
  destacada: boolean;
  revisado: boolean;
  enviar: (accion: AccionReserva) => void;
  abrir: (id: string) => void;
  procesando: boolean;
}) {
  const comprobante = reserva.ultimo_comprobante_pendiente;
  const [rechazando, setRechazando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const motivoId = useId();
  const minutos = reserva.minutos_espera_validacion;
  const requiereComprobante = toCentimos(reserva.monto_adelanto) > 0;
  const montoNoCoincide =
    requiereComprobante &&
    Boolean(comprobante) &&
    toCentimos(comprobante?.monto_declarado ?? 0) !== toCentimos(reserva.monto_adelanto);
  const sinComprobanteRequerido = requiereComprobante && !comprobante;
  const bloqueoAprobacion = sinComprobanteRequerido || montoNoCoincide;
  const fechaTurno = getTodayIsoDateLima(new Date(reserva.inicio));

  return (
    <article
      className={`flex min-w-0 flex-col rounded-2xl border bg-white text-[#0B2239] transition-shadow ${
        destacada
          ? "border-[#124696] ring-2 ring-[#124696]/20"
          : reserva.alerta_demora
            ? "border-amber-300"
            : "border-slate-200/90"
      }`}
    >
      <div className="flex flex-1 flex-col gap-3.5 p-4 sm:p-5">
        {/* Encabezado: estado, espera, cancha y horario */}
        <header className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {destacada && (
                <span className="rounded-full bg-[#EFF6FF] px-2.5 py-0.5 text-xs font-extrabold text-[#124696] ring-1 ring-[#124696]/25">
                  Seleccionada
                </span>
              )}
              <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-extrabold text-amber-950">
                Por validar
              </span>
              {minutos !== undefined && (
                <span
                  className={`inline-flex items-center gap-1 text-xs font-bold tabular-nums ${
                    reserva.alerta_demora
                      ? "rounded-full bg-amber-100 px-2 py-0.5 text-amber-950"
                      : "text-slate-600"
                  }`}
                >
                  <Clock3 className="size-3.5 shrink-0" aria-hidden="true" />
                  {minutos < 1 ? "Hace < 1 min" : `En espera · ${minutos} min`}
                </span>
              )}
            </div>
            <Link
              href={`${AGENDA_ROUTE}?fecha=${encodeURIComponent(fechaTurno)}&reserva=${encodeURIComponent(reserva.id)}`}
              className="text-xs font-bold text-[#124696] hover:underline focus-visible:outline-2 focus-visible:outline-[#124696]"
            >
              Ver turno
            </Link>
          </div>

          <h2 className="break-words text-lg font-extrabold tracking-tight text-[#0B2239] sm:text-xl">
            {reserva.cancha_nombre}{" "}
            <span className="text-sm font-semibold text-slate-600 sm:text-base">
              · {formatModalidadLabel(reserva.cancha_modalidad)}
            </span>
          </h2>
          <p className="text-sm font-semibold tabular-nums text-slate-700">
            {formatearHorarioReserva(reserva.inicio, reserva.fin)}
          </p>
        </header>

        {/* Jugador y contexto de faltas */}
        <div className="space-y-2 rounded-xl border border-slate-200/80 bg-[#F7FAFC] px-3.5 py-2.5">
          <ContactoReserva reserva={reserva} />
          {reserva.alerta_faltas && reserva.faltas_complejo >= 4 && (
            <p className="flex items-center gap-1.5 text-xs font-bold text-red-700 tabular-nums">
              <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{reserva.faltas_complejo} inasistencias previas registradas en la sede</span>
            </p>
          )}
        </div>

        {/* Comparación económica: Adelanto esperado vs Declarado + Pendiente en cancha */}
        <dl className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-200 bg-white p-3 text-sm tabular-nums">
          <div>
            <dt className="text-xs font-semibold text-slate-600">Adelanto esperado</dt>
            <dd className="mt-0.5 text-base font-extrabold text-[#0B2239]">
              {formatSoles(reserva.monto_adelanto)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-slate-600">Monto declarado</dt>
            <dd
              className={`mt-0.5 text-base font-extrabold ${
                montoNoCoincide ? "text-red-700" : "text-[#0B2239]"
              }`}
            >
              {comprobante
                ? formatSoles(comprobante.monto_declarado)
                : requiereComprobante
                  ? "Sin datos"
                  : formatSoles(0)}
            </dd>
          </div>
          <div className="col-span-2 flex flex-wrap items-baseline justify-between gap-2 border-t border-slate-100 pt-2 text-xs">
            <span className="font-semibold text-slate-600">
              Total del turno: <strong className="text-[#0B2239]">{formatSoles(reserva.monto_total)}</strong>
            </span>
            <span className="font-semibold text-slate-600">
              Pendiente de pago en cancha:{" "}
              <strong className="text-[#0B2239]">{formatSoles(reserva.saldo_pendiente)}</strong>
            </span>
          </div>
        </dl>

        {/* Bloque de revisión del comprobante */}
        <div className="mt-auto space-y-2 rounded-xl border border-slate-200/80 bg-[#F7FAFC] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-extrabold tracking-wide text-slate-600 uppercase">
              Revisión del comprobante
            </span>
            {revisado && (
              <span className="inline-flex items-center gap-1 font-bold text-[#16A34A]">
                <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
                <span>Revisado</span>
              </span>
            )}
          </div>

          {comprobante ? (
            <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 break-all text-sm font-bold text-[#0B2239]">
              <span>{formatearMetodoPago(comprobante.metodo_pago_tipo)}</span>
              {comprobante.codigo_operacion && (
                <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                  · Op. {comprobante.codigo_operacion}
                </span>
              )}
            </p>
          ) : (
            <p className="text-sm font-semibold text-slate-700">
              {requiereComprobante
                ? "El jugador aún no adjuntó un comprobante pendiente."
                : "Reserva sin adelanto previo · Requiere confirmación manual."}
            </p>
          )}

          {montoNoCoincide && (
            <p role="status" className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-xs font-semibold text-red-800">
              El monto declarado no coincide con el adelanto esperado. Verifica la operación o rechaza con motivo.
            </p>
          )}

          {comprobante?.evidencia_endpoint ? (
            <button
              type="button"
              className={`${secundario} w-full`}
              disabled={procesando}
              onClick={() => abrir(comprobante.id)}
            >
              <Eye className="size-4 shrink-0" aria-hidden="true" />
              <span>{revisado ? "Volver a ver comprobante" : "Revisar comprobante"}</span>
            </button>
          ) : (
            comprobante && (
              <p className="text-xs font-semibold text-amber-900">
                Captura de imagen no disponible. Verifica el abono en tu cuenta receptora.
              </p>
            )
          )}
        </div>
      </div>

      {/* Pie de decisión: Aprobación vs Rechazo */}
      <div className="space-y-3 border-t border-slate-200 p-4 sm:p-5">
        {rechazando ? (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (motivo.trim()) enviar({ tipo: "rechazar", motivo: motivo.trim() });
            }}
          >
            <p className="text-xs font-semibold text-slate-700">
              Al rechazar, el horario quedará libre de inmediato y se informará el motivo al jugador.
            </p>
            {requiereComprobante && (
              <div className="flex flex-wrap gap-1.5">
                {MOTIVOS.map((opcion) => (
                  <button
                    type="button"
                    key={opcion}
                    disabled={procesando}
                    onClick={() => setMotivo(opcion)}
                    className={`min-h-9 rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-[#124696] ${
                      motivo === opcion
                        ? "border-[#124696] bg-[#EFF6FF] text-[#124696]"
                        : "border-slate-300 bg-white text-[#0B2239] hover:bg-[#F7FAFC]"
                    }`}
                  >
                    {opcion}
                  </button>
                ))}
              </div>
            )}
            <label htmlFor={motivoId} className="block space-y-1 text-sm font-bold">
              <span>Motivo del rechazo</span>
              <textarea
                id={motivoId}
                className={campo}
                rows={2}
                maxLength={255}
                disabled={procesando}
                required
                placeholder="Indica brevemente por qué no se pudo validar…"
                value={motivo}
                onChange={(event) => setMotivo(event.target.value)}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                className={`${peligro} flex-1`}
                disabled={procesando || !motivo.trim()}
              >
                Confirmar rechazo
              </button>
              <button
                type="button"
                className={secundario}
                disabled={procesando}
                onClick={() => setRechazando(false)}
              >
                Volver
              </button>
            </div>
          </form>
        ) : (
          <div className="grid gap-2 min-[390px]:grid-cols-[1fr_auto]">
            <button
              type="button"
              className={verde}
              disabled={procesando || bloqueoAprobacion}
              onClick={() => enviar({ tipo: "aprobar" })}
            >
              <Check className="size-4 shrink-0" aria-hidden="true" />
              <span>{requiereComprobante ? "Aprobar adelanto" : "Confirmar reserva"}</span>
            </button>
            <button
              type="button"
              className={peligro}
              disabled={procesando}
              onClick={() => {
                if (montoNoCoincide && !motivo) setMotivo("Monto incompleto");
                setRechazando(true);
              }}
            >
              Rechazar
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

export function ValidarPagosView() {
  const search = useSearchParams();
  const reservaParam = search.get("reserva");
  const reservaEnfocadaId = esUuidValido(reservaParam) ? reservaParam : undefined;
  const fechaUrl = search.get("fecha");
  const [fechaManual, setFechaManual] = useState<string>();
  const fecha = fechaManual ?? (esFechaAgenda(fechaUrl) ? fechaUrl : "");
  const [data, setData] = useState<ReservasOperativasList>();
  const [focoRemoto, setFocoRemoto] = useState<{
    id: string;
    detalle?: ReservaOperativaDetalle;
    noDisponible?: boolean;
  }>();
  const [pagina, setPagina] = useState(0);
  const [cargando, setCargando] = useState(true);
  const [errorLista, setErrorLista] = useState("");
  const [resultado, setResultado] = useState<{
    texto: string;
    error?: boolean;
    agendaHref?: string;
  }>();
  const [procesando, setProcesando] = useState<string>();
  const [evidencia, setEvidencia] = useState<string>();
  const [revisados, setRevisados] = useState<ReadonlySet<string>>(() => new Set());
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
      const actual = await listarReservasOperativas(
        {
          estado: "POR_VALIDAR",
          fecha_desde: fecha || undefined,
          fecha_hasta: fecha || undefined,
          limit: TAMANO_PAGINA,
          offset,
        },
        signal
      );
      if (signal.aborted) return;
      if (offset > 0 && offset >= actual.total) {
        setPagina(Math.max(0, Math.ceil(actual.total / TAMANO_PAGINA) - 1));
      } else {
        setData(actual);
        if (!fecha && pagina === 0) {
          invalidarPorValidarOperativo();
        }
      }
    } catch (error) {
      if (!signal.aborted && !isAbortError(error)) {
        setErrorLista(errorOperacion(error, "No se pudo cargar la bandeja. Vuelve a actualizar."));
      }
    } finally {
      if (!signal.aborted) setCargando(false);
    }
  }, [fecha, pagina]);

  useEffect(() => {
    let activo = true;
    const refrescar = () => {
      if (activo && !accionActiva.current) void cargar();
    };
    queueMicrotask(refrescar);
    window.addEventListener("focus", refrescar);
    return () => {
      activo = false;
      listado.current?.abort();
      window.removeEventListener("focus", refrescar);
    };
  }, [cargar]);

  const enListaActual = Boolean(
    reservaEnfocadaId && data?.items.some((item) => item.id === reservaEnfocadaId)
  );

  useEffect(() => {
    if (!reservaEnfocadaId || !data || enListaActual) return;
    const controller = new AbortController();
    obtenerDetalleAgenda(reservaEnfocadaId, controller.signal)
      .then((detalle) => {
        if (!controller.signal.aborted) {
          setFocoRemoto({ id: reservaEnfocadaId, detalle });
        }
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted && !isAbortError(err)) {
          setFocoRemoto({ id: reservaEnfocadaId, noDisponible: true });
        }
      });
    return () => controller.abort();
  }, [data, enListaActual, reservaEnfocadaId]);

  useEffect(() => () => accionActiva.current?.abort(), []);

  function limpiarReservaEnfocada() {
    setFocoRemoto(undefined);
    editarUrlValidar((params) => params.delete("reserva"));
  }

  function actualizarFechaFiltro(nuevaFecha: string) {
    listado.current?.abort();
    setData(undefined);
    setCargando(true);
    setFechaManual(nuevaFecha);
    setPagina(0);
    editarUrlValidar((params) => {
      if (nuevaFecha) params.set("fecha", nuevaFecha);
      else params.delete("fecha");
    });
  }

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
      setData(
        (actual) =>
          actual && {
            ...actual,
            total: Math.max(0, actual.total - 1),
            items: actual.items.filter((item) => item.id !== reserva.id),
          }
      );
      if (reservaEnfocadaId === reserva.id) {
        limpiarReservaEnfocada();
      }
      const fechaTurno = getTodayIsoDateLima(new Date(reserva.inicio));
      setResultado({
        texto:
          accion.tipo === "aprobar"
            ? reserva.monto_adelanto > 0
              ? "Adelanto validado y reserva confirmada. El pase QR del jugador ya está activo."
              : "Reserva confirmada. El pase QR del jugador ya está activo."
            : "Solicitud rechazada. El horario quedó disponible nuevamente.",
        agendaHref: `${AGENDA_ROUTE}?fecha=${encodeURIComponent(fechaTurno)}&reserva=${encodeURIComponent(reserva.id)}`,
      });
      void cargar();
    } catch (error) {
      if (controller.signal.aborted) return;
      setResultado({
        texto: errorOperacion(
          error,
          "No se pudo actualizar la solicitud. Verifica su estado en la bandeja."
        ),
        error: true,
      });
      if (
        error instanceof ApiClientError &&
        (error.status === 409 || error.status === 404 || error.isNetworkError)
      ) {
        void cargar();
      }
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

  function marcarCapturaVista(comprobanteId: string) {
    setRevisados((prev) => {
      if (prev.has(comprobanteId)) return prev;
      const next = new Set(prev);
      next.add(comprobanteId);
      return next;
    });
  }

  const focoActual = focoRemoto?.id === reservaEnfocadaId ? focoRemoto : undefined;
  const detalleEnfocado = focoActual?.detalle;

  const itemsOrdenados = useMemo(() => {
    if (!data) return [];
    const base = [...data.items];
    if (
      reservaEnfocadaId &&
      !base.some((item) => item.id === reservaEnfocadaId) &&
      detalleEnfocado?.estado === "POR_VALIDAR"
    ) {
      const coincideFecha =
        !fecha || getTodayIsoDateLima(new Date(detalleEnfocado.inicio)) === fecha;
      if (coincideFecha) {
        base.unshift(detalleAReservaOperativaItem(detalleEnfocado));
      }
    }
    return base.sort((a, b) => {
      if (reservaEnfocadaId) {
        if (a.id === reservaEnfocadaId) return -1;
        if (b.id === reservaEnfocadaId) return 1;
      }
      if (a.alerta_demora !== b.alerta_demora) return a.alerta_demora ? -1 : 1;
      return Date.parse(a.inicio) - Date.parse(b.inicio);
    });
  }, [data, detalleEnfocado, fecha, reservaEnfocadaId]);

  const comprobanteAbiertoValido = Boolean(
    evidencia &&
      (itemsOrdenados.some((item) => item.ultimo_comprobante_pendiente?.id === evidencia) ||
        detalleEnfocado?.comprobantes.some((item) => item.id === evidencia))
  );

  return (
    <section aria-labelledby="validar-titulo" className="space-y-4 text-[#0B2239]">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/85 bg-white p-4 sm:p-5">
        <div>
          <h1
            id="validar-titulo"
            className="flex items-center gap-2.5 text-2xl font-extrabold tracking-tight text-[#0B2239] sm:text-3xl"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#EFF6FF] text-[#124696]">
              <ClipboardCheck className="size-5" aria-hidden="true" />
            </span>
            <span>Validar pagos</span>
          </h1>
          <p aria-live="polite" className="mt-1.5 flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-600">
            {data ? (
              <>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold tabular-nums ${
                    data.total > 0
                      ? "border border-amber-300 bg-amber-50 text-amber-950"
                      : "border border-[#16A34A]/30 bg-green-50 text-[#0B2239]"
                  }`}
                >
                  {data.total}
                </span>
                <span>
                  {data.total === 1
                    ? "solicitud pendiente de atención"
                    : "solicitudes pendientes de atención"}
                </span>
              </>
            ) : (
              "Revisión de comprobantes y adelantos"
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-0 space-y-1 text-xs font-bold text-slate-600">
            <span>Fecha del turno</span>
            <input
              type="date"
              className={`${campo} tabular-nums`}
              value={fecha}
              disabled={Boolean(procesando)}
              onChange={(event) => actualizarFechaFiltro(event.target.value)}
            />
          </label>
          {fecha && (
            <button
              type="button"
              className={secundario}
              disabled={Boolean(procesando)}
              onClick={() => actualizarFechaFiltro("")}
            >
              Ver todas
            </button>
          )}
          <button
            type="button"
            className={secundario}
            disabled={cargando || Boolean(procesando)}
            onClick={() => void cargar()}
          >
            <RefreshCw className={`size-4 ${cargando ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>Actualizar</span>
          </button>
        </div>
      </header>

      {/* Aviso contextual si se abrió desde Agenda/Notificaciones una solicitud que ya cambió de estado */}
      {reservaEnfocadaId && !enListaActual && focoActual && detalleEnfocado?.estado !== "POR_VALIDAR" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
          <div className="space-y-1">
            <p className="text-sm font-bold text-[#0B2239]">
              {focoActual.noDisponible
                ? "La solicitud seleccionada no pertenece a esta sede o ya no está disponible."
                : "Esta solicitud ya fue atendida o cambió de estado."}
            </p>
            {detalleEnfocado && (
              <p className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-600">
                <span>
                  {detalleEnfocado.cancha.nombre} ·{" "}
                  {formatearHorarioReserva(detalleEnfocado.inicio, detalleEnfocado.fin)}
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 font-extrabold ${claseEstadoReserva(
                    detalleEnfocado.estado
                  )}`}
                >
                  {labelsEstadoReserva[detalleEnfocado.estado]}
                </span>
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {detalleEnfocado && (
              <Link
                href={`${AGENDA_ROUTE}?fecha=${encodeURIComponent(
                  getTodayIsoDateLima(new Date(detalleEnfocado.inicio))
                )}&reserva=${encodeURIComponent(detalleEnfocado.id)}`}
                className={primario}
              >
                <span>Ver en Agenda</span>
                <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
              </Link>
            )}
            <button
              type="button"
              className={secundario}
              onClick={limpiarReservaEnfocada}
              aria-label="Quitar selección de reserva"
            >
              <X className="size-4 shrink-0" aria-hidden="true" />
              <span>Cerrar aviso</span>
            </button>
          </div>
        </div>
      )}

      {procesando && (
        <p role="status" className="text-sm font-bold text-[#124696]">
          Guardando validación…
        </p>
      )}
      {resultado && (
        <div
          role={resultado.error ? "alert" : "status"}
          className={
            resultado.error
              ? aviso
              : "flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#16A34A]/35 bg-green-50 px-4 py-3 text-sm font-bold text-[#0B2239]"
          }
        >
          <span>{resultado.texto}</span>
          {resultado.agendaHref && (
            <Link
              href={resultado.agendaHref}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-extrabold text-[#124696] hover:underline focus-visible:outline-2 focus-visible:outline-[#124696]"
            >
              <span>Ver en Agenda</span>
              <ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
            </Link>
          )}
        </div>
      )}
      {errorLista && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-3">
          <p role="alert" className="text-sm font-semibold text-red-800">
            {errorLista}
          </p>
          <button type="button" className={secundario} onClick={() => void cargar()}>
            Reintentar
          </button>
        </div>
      )}

      {cargando && !data && (
        <div
          role="status"
          className="min-h-40 animate-pulse rounded-2xl border border-slate-200 bg-white p-5 text-sm font-semibold text-slate-600"
        >
          Cargando solicitudes pendientes…
        </div>
      )}

      {data && itemsOrdenados.length === 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <span className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-green-50 text-[#16A34A]">
            <ShieldCheck className="size-6" aria-hidden="true" />
          </span>
          <h2 className="text-lg font-extrabold text-[#0B2239]">
            {fecha
              ? "No hay pagos pendientes en esta fecha"
              : "Todo al día — no tienes comprobantes por validar"}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
            {fecha
              ? "Prueba quitando el filtro de fecha para revisar todas las solicitudes pendientes de la sede."
              : "Cuando un jugador envíe un comprobante de adelanto, aparecerá aquí listo para revisar."}
          </p>
          {fecha && (
            <button
              type="button"
              className={`${secundario} mt-4`}
              onClick={() => actualizarFechaFiltro("")}
            >
              Ver todas las fechas
            </button>
          )}
        </div>
      )}

      {itemsOrdenados.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {itemsOrdenados.map((reserva) => {
            const compId = reserva.ultimo_comprobante_pendiente?.id;
            return (
              <TarjetaPago
                key={reserva.id}
                reserva={reserva}
                destacada={reserva.id === reservaEnfocadaId}
                revisado={Boolean(compId && revisados.has(compId))}
                enviar={(accion) => void enviar(reserva, accion)}
                abrir={setEvidencia}
                procesando={Boolean(procesando)}
              />
            );
          })}
        </div>
      )}

      {data && (pagina > 0 || data.total > TAMANO_PAGINA) && (
        <nav
          aria-label="Páginas de solicitudes"
          className="flex flex-wrap items-center justify-center gap-3 pt-2"
        >
          <button
            type="button"
            className={secundario}
            disabled={pagina === 0 || Boolean(procesando)}
            onClick={() => cambiarPagina(pagina - 1)}
          >
            Anterior
          </button>
          <span className="text-sm font-semibold tabular-nums">Página {pagina + 1}</span>
          <button
            type="button"
            className={secundario}
            disabled={(pagina + 1) * TAMANO_PAGINA >= data.total || Boolean(procesando)}
            onClick={() => cambiarPagina(pagina + 1)}
          >
            Siguiente
          </button>
        </nav>
      )}

      {evidencia && comprobanteAbiertoValido && (
        <VisorComprobante
          id={evidencia}
          cerrar={() => setEvidencia(undefined)}
          imagenCargada={marcarCapturaVista}
        />
      )}
    </section>
  );
}
