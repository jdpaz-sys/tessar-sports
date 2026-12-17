"use client";

import {
  ArrowRight,
  Camera,
  Check,
  ChevronDown,
  CircleCheck,
  CircleHelp,
  Keyboard,
  QrCode,
  RefreshCw,
  ScanLine,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { esUuidValido } from "@/webapp/api/jugador";
import {
  actualizarReservaOperativa,
  buscarReservaPorQR,
  guardarTurnoRecepcionActivo,
  leerTurnoRecepcionActivo,
  limpiarTurnoRecepcionActivo,
  listarAgendaDiaria,
  obtenerDetalleAgenda,
  type AccionReserva,
} from "@/webapp/api/reservasOperacion";
import { AGENDA_ROUTE } from "@/webapp/components/BottomNav";
import { VALIDAR_ROUTE } from "@/webapp/features/auth/loginRedirect";
import {
  formatDateTimeLima,
  formatSoles,
  formatTimeLima,
  getTodayIsoDateLima,
} from "@/webapp/lib/peruFormat";
import { ApiClientError, isAbortError } from "@/webapp/types/api";
import type {
  MetodoPagoSaldo,
  ReservaOperativaDetalle,
  ReservaOperativaItem,
} from "@/webapp/types/reservasOperacion";
import { formatModalidadLabel } from "../config/configTabs";
import { CamaraQR } from "./CamaraQR";
import {
  aviso,
  campo,
  claseEstadoReserva,
  ContactoReserva,
  errorOperacion,
  formatearHorarioReserva,
  labelsEstadoReserva,
  peligro,
  primario,
  ResumenEconomicoReserva,
  saldoPorCobrar,
  secundario,
  SelectorMetodoPagoCancha,
  verde,
} from "./reservasUI";

const MEDIA_HORA = 30 * 60_000;
const CUARENTA_Y_OCHO_HORAS = 48 * 60 * 60_000;

function editarUrlRecepcion(editar: (params: URLSearchParams) => void) {
  const url = new URL(window.location.href);
  editar(url.searchParams);
  if (url.href !== window.location.href) window.history.replaceState(null, "", url);
}

function FichaReserva({
  reserva,
  bloqueo,
  consultar,
  ocupado,
  operar,
  error,
  avisoExito,
}: {
  reserva: ReservaOperativaDetalle;
  bloqueo: boolean;
  consultar: () => void;
  ocupado: boolean;
  operar: (accion: AccionReserva) => void;
  error: string;
  avisoExito: string;
}) {
  const [ahora, setAhora] = useState(Date.now);
  const [paso, setPaso] = useState<"cobro" | "no-show">();
  const [metodo, setMetodo] = useState<MetodoPagoSaldo | "">("");
  const [ayudaAbierta, setAyudaAbierta] = useState(false);
  const idAyuda = useId();
  const saldo = reserva.saldo_por_cobrar;
  const esBloqueoHorario = reserva.origen === "BLOQUEO_MANTENIMIENTO";
  const activa = reserva.estado === "CONFIRMADA" && !esBloqueoHorario;
  const puedeCobrarPosterior =
    reserva.estado === "COMPLETADA" && Boolean(reserva.checkin_at || reserva.correccion_inasistencia) && saldo > 0 && !esBloqueoHorario;
  const desdeCheckin = Date.parse(reserva.inicio) - MEDIA_HORA;
  const fin = Date.parse(reserva.fin);
  const enVentanaCheckin = ahora >= desdeCheckin;
  const enVentanaNoShow = ahora >= fin && ahora <= fin + CUARENTA_Y_OCHO_HORAS;
  const fechaTurno = getTodayIsoDateLima(new Date(reserva.inicio));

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
    <article className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
      <div className="space-y-4 p-4 sm:p-6">
        {/* Cabecera clara de estado, cancha y horario */}
        <header className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`rounded-full border px-2.5 py-0.5 text-xs font-extrabold ${claseEstadoReserva(
                  reserva.estado,
                  esBloqueoHorario
                )}`}
              >
                {esBloqueoHorario ? "Bloqueo de horario" : labelsEstadoReserva[reserva.estado]}
              </span>
              {!esBloqueoHorario && (
                <span className="rounded-full bg-[#F7FAFC] px-2.5 py-0.5 text-xs font-semibold text-slate-600 ring-1 ring-slate-200">
                  {reserva.origen === "EXTERNA" ? "Reserva externa" : "Reserva por app"}
                </span>
              )}
            </div>
            <Link
              href={`${AGENDA_ROUTE}?fecha=${encodeURIComponent(fechaTurno)}&reserva=${encodeURIComponent(reserva.id)}`}
              className="text-xs font-bold text-[#124696] hover:underline focus-visible:outline-2 focus-visible:outline-[#124696]"
            >
              Ver en Agenda
            </Link>
          </div>

          <h2 className="break-words text-xl font-extrabold tracking-tight text-[#0B2239] sm:text-2xl">
            {reserva.cancha.nombre}{" "}
            <span className="text-base font-semibold text-slate-600">
              · {formatModalidadLabel(reserva.cancha.modalidad)}
            </span>
          </h2>
          <p className="text-sm font-semibold tabular-nums text-slate-700 sm:text-base">
            {formatearHorarioReserva(reserva.inicio, reserva.fin)}
          </p>
        </header>

        {!esBloqueoHorario && (
          <div className="rounded-xl border border-slate-200/80 bg-[#F7FAFC] px-3.5 py-2.5">
            <ContactoReserva reserva={reserva} />
          </div>
        )}

        {/* Estado de llegada */}
        {reserva.checkin_at && (
          <p
            role="status"
            className="flex flex-wrap items-center gap-2 rounded-xl border border-[#16A34A]/30 bg-green-50/85 px-3.5 py-2.5 text-sm font-bold text-[#0B2239] tabular-nums"
          >
            <CircleCheck className="size-4 shrink-0 text-[#16A34A]" aria-hidden="true" />
            <span>
              Llegada confirmada · {formatDateTimeLima(reserva.checkin_at)}
              {reserva.responsable_llegada ? ` · ${reserva.responsable_llegada}` : ""}
            </span>
          </p>
        )}

        {avisoExito && (
          <p
            role="status"
            className="flex items-center gap-2 rounded-xl border border-[#16A34A]/35 bg-green-50 px-3.5 py-2.5 text-sm font-bold text-[#0B2239]"
          >
            <CircleCheck className="size-4 shrink-0 text-[#16A34A]" aria-hidden="true" />
            <span>{avisoExito}</span>
          </p>
        )}

        {/* Resumen económico unificado */}
        {reserva.correccion_inasistencia && (
          <p className="text-sm font-semibold text-[#0B2239]">Asistencia confirmada por corrección en Agenda.</p>
        )}
        {!esBloqueoHorario && <ResumenEconomicoReserva reserva={reserva} destacado />}

        {reserva.estado === "NO_SHOW" && (
          <p
            role="status"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-900"
          >
            Inasistencia registrada. La reserva quedó cerrada.
          </p>
        )}

        {/* Desvío contextual si la reserva aún está pendiente de validación */}
        {reserva.estado === "POR_VALIDAR" && (
          <div className="space-y-2.5 rounded-xl border border-amber-300 bg-amber-50/85 p-3.5">
            <p className="text-sm font-semibold text-[#0B2239]">
              Esta reserva aún requiere validar su comprobante antes de habilitar el ingreso en puerta.
            </p>
            <Link
              href={`${VALIDAR_ROUTE}?reserva=${encodeURIComponent(reserva.id)}`}
              className={`${primario} w-full sm:w-auto`}
            >
              <span>Ir a Validar pagos</span>
              <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
            </Link>
          </div>
        )}

        {ocupado && (
          <p role="status" className="text-sm font-bold text-[#124696]">
            Procesando operación…
          </p>
        )}

        {error && (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-800">
            {error}
          </p>
        )}

        {/* Bloqueo de seguridad ante respuesta incierta de red o conflicto */}
        {bloqueo ? (
          <div className="space-y-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5">
            <p className="text-sm font-semibold text-[#0B2239]">
              Consulta el estado actualizado de la reserva antes de repetir una acción para evitar registros duplicados.
            </p>
            <button
              type="button"
              className={`${primario} w-full sm:w-auto`}
              disabled={ocupado}
              onClick={() => {
                setPaso(undefined);
                setMetodo("");
                consultar();
              }}
            >
              <RefreshCw className={`size-4 shrink-0 ${ocupado ? "animate-spin" : ""}`} aria-hidden="true" />
              <span>Consultar estado actualizado</span>
            </button>
          </div>
        ) : paso === "cobro" && (activa || puedeCobrarPosterior) && saldo > 0 ? (
          /* Paso progresivo: solicita el método de pago únicamente cuando se va a registrar un cobro */
          <form
            className="space-y-3.5 rounded-2xl border border-slate-200 bg-[#F7FAFC] p-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!metodo) return;
              operar({
                tipo: activa ? "checkin" : "cobrar-saldo",
                metodoPago: metodo,
              });
            }}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm font-extrabold text-[#0B2239]">
                {activa ? "Registrar cobro en cancha y llegada" : "Registrar cobro pendiente en cancha"}
              </p>
              <span className="text-base font-extrabold text-[#124696] tabular-nums">
                {formatSoles(saldo)}
              </span>
            </div>

            <SelectorMetodoPagoCancha
              valor={metodo}
              onChange={setMetodo}
              disabled={ocupado}
            />

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="submit"
                className={`${verde} flex-1`}
                disabled={ocupado || !metodo}
              >
                <Check className="size-4 shrink-0" aria-hidden="true" />
                <span>
                  {activa
                    ? `Confirmar cobro y llegada · ${formatSoles(saldo)}`
                    : `Confirmar cobro · ${formatSoles(saldo)}`}
                </span>
              </button>
              <button
                type="button"
                className={secundario}
                disabled={ocupado}
                onClick={() => {
                  setPaso(undefined);
                  setMetodo("");
                }}
              >
                Volver
              </button>
            </div>
          </form>
        ) : paso === "no-show" && activa && enVentanaNoShow ? (
          <form
            className="space-y-3 rounded-2xl border border-red-200 bg-red-50/60 p-4"
            onSubmit={(event) => {
              event.preventDefault();
              operar({ tipo: "no-show" });
            }}
          >
            <p className="text-sm font-semibold text-[#0B2239]">
              La reserva se cerrará como inasistencia. El adelanto recibido, si lo hubo, se conservará según la política del complejo.
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="submit" className={peligro} disabled={ocupado}>
                Confirmar inasistencia
              </button>
              <button
                type="button"
                className={secundario}
                disabled={ocupado}
                onClick={() => setPaso(undefined)}
              >
                Volver
              </button>
            </div>
          </form>
        ) : (
          <>
            {/* Cobro pendiente posterior a la llegada */}
            {puedeCobrarPosterior && (
              <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  className={`${primario} flex-1 sm:flex-none`}
                  disabled={ocupado}
                  onClick={() => setPaso("cobro")}
                >
                  <Wallet className="size-4 shrink-0" aria-hidden="true" />
                  <span>Registrar cobro en cancha ({formatSoles(saldo)})</span>
                </button>
              </div>
            )}

            {/* Reserva confirmada por atender en puerta */}
            {activa && (
              <div className="space-y-3 border-t border-slate-100 pt-3.5">
                {!enVentanaCheckin && (
                  <p className={aviso}>
                    La llegada se habilita desde{" "}
                    <strong className="tabular-nums">
                      {formatDateTimeLima(new Date(desdeCheckin).toISOString())}
                    </strong>{" "}
                    (30 minutos antes del inicio).
                  </p>
                )}
                {ahora >= fin && !enVentanaNoShow && (
                  <p className={aviso}>
                    Venció el plazo de 48 horas posteriores al turno para registrar inasistencia.
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {saldo > 0 ? (
                    <>
                      <button
                        type="button"
                        className={verde}
                        disabled={ocupado || !enVentanaCheckin}
                        onClick={() => setPaso("cobro")}
                      >
                        <Check className="size-4 shrink-0" aria-hidden="true" />
                        <span>Registrar cobro y llegada</span>
                      </button>
                      <button
                        type="button"
                        className={secundario}
                        disabled={ocupado || !enVentanaCheckin}
                        onClick={() => operar({ tipo: "checkin" })}
                      >
                        Confirmar solo la llegada
                      </button>
                      <button
                        type="button"
                        className={`${secundario} min-w-11 shrink-0 rounded-full px-0`}
                        aria-label="Diferencia entre confirmar solo la llegada y registrar cobro"
                        aria-expanded={ayudaAbierta}
                        aria-controls={idAyuda}
                        onClick={() => setAyudaAbierta((abierta) => !abierta)}
                      >
                        <CircleHelp className="size-5 text-[#124696]" aria-hidden="true" />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className={verde}
                      disabled={ocupado || !enVentanaCheckin}
                      onClick={() => operar({ tipo: "checkin" })}
                    >
                      <Check className="size-4 shrink-0" aria-hidden="true" />
                      <span>Confirmar llegada</span>
                    </button>
                  )}

                  {enVentanaNoShow && (
                    <button
                      type="button"
                      className={peligro}
                      disabled={ocupado}
                      onClick={() => setPaso("no-show")}
                    >
                      Marcar inasistencia
                    </button>
                  )}
                </div>

                {saldo > 0 && (
                  <div
                    id={idAyuda}
                    hidden={!ayudaAbierta}
                    className="rounded-xl border border-slate-200 bg-[#F7FAFC] p-3.5 text-sm leading-relaxed text-[#0B2239]"
                  >
                    <dl className="space-y-2.5">
                      <div>
                        <dt className="font-extrabold text-[#0B2239]">Registrar cobro y llegada</dt>
                        <dd className="text-slate-700">
                          Úsalo cuando el equipo ya pagó los {formatSoles(saldo)} restantes en puerta. Te pedirá el método de pago recibido.
                        </dd>
                      </div>
                      <div>
                        <dt className="font-extrabold text-[#0B2239]">Confirmar solo la llegada</dt>
                        <dd className="text-slate-700">
                          Registra que el equipo ingresó a cancha y conserva {formatSoles(saldo)} pendientes de pago en cancha para cobrarlos más tarde sin volver a escanear el QR.
                        </dd>
                      </div>
                    </dl>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* Código QR de referencia discreto */}
        {reserva.codigo_qr && (
          <p className="border-t border-slate-100 pt-2.5 font-mono text-xs font-semibold text-slate-500 break-all">
            Código QR: {reserva.codigo_qr}
          </p>
        )}
      </div>
    </article>
  );
}

function PanelRecuperacionHoy({
  items,
  cargando,
  error,
  bloqueado,
  onRecargar,
  onSeleccionar,
}: {
  items: readonly ReservaOperativaItem[];
  cargando: boolean;
  error: string;
  bloqueado: boolean;
  onRecargar: () => void;
  onSeleccionar: (id: string) => void;
}) {
  const cobrosTrasLlegada = items.filter(
    (item) =>
      item.origen !== "BLOQUEO_MANTENIMIENTO" &&
      item.estado === "COMPLETADA" &&
      Boolean(item.checkin_at || item.asistencia_corregida) &&
      saldoPorCobrar(item) > 0
  );
  const llegadasPorAtender = items.filter(
    (item) => item.origen !== "BLOQUEO_MANTENIMIENTO" && item.estado === "CONFIRMADA"
  );

  if (!cargando && !error && cobrosTrasLlegada.length === 0 && llegadasPorAtender.length === 0) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/85 bg-white px-4 py-3 text-sm">
        <span className="font-medium text-slate-600">
          Sin cobros pendientes tras llegada ni turnos confirmados por recibir hoy.
        </span>
        <Link
          href={AGENDA_ROUTE}
          className="inline-flex min-h-9 items-center gap-1 font-bold text-[#124696] hover:underline focus-visible:outline-2 focus-visible:outline-[#124696]"
        >
          <span>Consultar Agenda</span>
          <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
        </Link>
      </div>
    );
  }

  return (
    <section
      aria-labelledby="recepcion-pendientes-titulo"
      className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="recepcion-pendientes-titulo" className="text-base font-extrabold text-[#0B2239]">
            Recuperar operación sin QR
          </h2>
          <p className="text-xs font-medium text-slate-600">
            Retoma cobros pendientes tras la llegada o abre turnos confirmados de hoy.
          </p>
        </div>
        <button
          type="button"
          className={`${secundario} px-3`}
          disabled={cargando || bloqueado}
          onClick={onRecargar}
        >
          <RefreshCw className={`size-3.5 ${cargando ? "animate-spin" : ""}`} aria-hidden="true" />
          <span>Actualizar</span>
        </button>
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">
          {error}
        </p>
      )}

      {cobrosTrasLlegada.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-extrabold tracking-wide text-amber-950 uppercase">
            Cobros pendientes tras llegada ({cobrosTrasLlegada.length})
          </p>
          <ul className="divide-y divide-amber-200/60 overflow-hidden rounded-xl border border-amber-200 bg-amber-50/55">
            {cobrosTrasLlegada.map((item) => {
              const nombre =
                item.cliente_externo_nombre || item.jugador_nombre || "Nombre sin registrar";
              const pendiente = saldoPorCobrar(item);
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    disabled={bloqueado}
                    onClick={() => onSeleccionar(item.id)}
                    className="flex min-h-14 w-full touch-manipulation items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-amber-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#124696] disabled:opacity-50"
                  >
                    <span className="min-w-0">
                      <span className="block break-words text-sm font-bold text-[#0B2239]">
                        {nombre} · {item.cancha_nombre}
                      </span>
                      <span className="mt-0.5 block text-xs font-semibold text-slate-700 tabular-nums">
                        {formatTimeLima(item.inicio)}–{formatTimeLima(item.fin)} · Llegada confirmada
                      </span>
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-extrabold text-[#124696] ring-1 ring-amber-300 tabular-nums">
                      <span>Cobrar {formatSoles(pendiente)}</span>
                      <ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {llegadasPorAtender.length > 0 && (
        <details className="group rounded-xl border border-slate-200 bg-[#F7FAFC]" open={cobrosTrasLlegada.length === 0}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 text-sm font-bold text-[#0B2239] hover:bg-slate-100/70 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#124696] [&::-webkit-details-marker]:hidden">
            <span>Turnos confirmados de hoy ({llegadasPorAtender.length})</span>
            <ChevronDown
              className="size-4 shrink-0 text-slate-500 transition-transform group-open:rotate-180"
              aria-hidden="true"
            />
          </summary>
          <ul className="divide-y divide-slate-200/75 border-t border-slate-200 bg-white">
            {llegadasPorAtender.map((item) => {
              const nombre =
                item.cliente_externo_nombre || item.jugador_nombre || "Nombre sin registrar";
              const pendiente = saldoPorCobrar(item);
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    disabled={bloqueado}
                    onClick={() => onSeleccionar(item.id)}
                    className="flex min-h-13 w-full touch-manipulation items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-[#F7FAFC] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#124696] disabled:opacity-50"
                  >
                    <span className="min-w-0">
                      <span className="block break-words text-sm font-bold text-[#0B2239]">
                        <span className="tabular-nums">{formatTimeLima(item.inicio)}</span> · {nombre}
                      </span>
                      <span className="mt-0.5 block text-xs font-medium text-slate-600">
                        {item.cancha_nombre}
                        {pendiente > 0
                          ? ` · Pendiente en cancha ${formatSoles(pendiente)}`
                          : " · Sin pago pendiente"}
                      </span>
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-[#124696]">
                      <span>Abrir</span>
                      <ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </section>
  );
}

export function EscanearReservaView() {
  const search = useSearchParams();
  const reservaParam = search.get("reserva");
  const [modo, setModo] = useState<"camara" | "manual">("camara");
  const [codigo, setCodigo] = useState("");
  const [reserva, setReserva] = useState<ReservaOperativaDetalle>();
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [avisoExito, setAvisoExito] = useState("");
  const [requiereValidacion, setRequiereValidacion] = useState(false);
  const [bloqueo, setBloqueo] = useState(false);
  const [restaurando, setRestaurando] = useState(true);
  const [pendientesHoy, setPendientesHoy] = useState<ReservaOperativaItem[]>([]);
  const [cargandoHoy, setCargandoHoy] = useState(false);
  const [errorHoy, setErrorHoy] = useState("");
  const [revisionHoy, setRevisionHoy] = useState(0);

  const solicitud = useRef<AbortController | null>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const restauradoInicial = useRef(false);

  useEffect(() => () => solicitud.current?.abort(), []);

  const fijarReservaActiva = useCallback((detalle: ReservaOperativaDetalle) => {
    setReserva(detalle);
    guardarTurnoRecepcionActivo(detalle.id);
    editarUrlRecepcion((params) => params.set("reserva", detalle.id));
  }, []);

  const abrirPorId = useCallback(
    async (reservaId: string, opciones?: { silenciosoSiNoExiste?: boolean; mantenerEnError?: boolean }) => {
      if (!esUuidValido(reservaId) || solicitud.current) return;
      const controller = new AbortController();
      solicitud.current = controller;
      setOcupado(true);
      setError("");
      setAvisoExito("");
      setRequiereValidacion(false);
      if (!opciones?.mantenerEnError) {
        setBloqueo(false);
      }

      try {
        const detalle = await obtenerDetalleAgenda(reservaId, controller.signal);
        if (!controller.signal.aborted) {
          setBloqueo(false);
          fijarReservaActiva(detalle);
        }
      } catch (err) {
        if (controller.signal.aborted || isAbortError(err)) return;
        const noDisponible =
          err instanceof ApiClientError && (err.status === 404 || err.status === 403);
        if (noDisponible) {
          limpiarTurnoRecepcionActivo();
          editarUrlRecepcion((params) => params.delete("reserva"));
          if (!opciones?.mantenerEnError) setReserva(undefined);
        }
        if (!opciones?.silenciosoSiNoExiste || !noDisponible) {
          setError(errorOperacion(err, "No se pudo consultar el estado de la reserva."));
        }
      } finally {
        if (solicitud.current === controller) {
          solicitud.current = null;
          if (!controller.signal.aborted) setOcupado(false);
        }
      }
    },
    [fijarReservaActiva]
  );

  // Restaura el turno desde ?reserva=<uuid> o desde el identificador no sensible de la sesión activa.
  useEffect(() => {
    if (esUuidValido(reservaParam)) {
      restauradoInicial.current = true;
      if (reserva?.id !== reservaParam) {
        queueMicrotask(() => {
          // El cierre de la ficha puede haber actualizado la URL antes que el router.
          if (new URLSearchParams(window.location.search).get("reserva") === reservaParam) {
            void abrirPorId(reservaParam).finally(() => setRestaurando(false));
          }
        });
      }
      return;
    }
    if (!restauradoInicial.current) {
      restauradoInicial.current = true;
      const guardado = leerTurnoRecepcionActivo();
      queueMicrotask(() => {
        if (guardado) {
          void abrirPorId(guardado, { silenciosoSiNoExiste: true }).finally(() => setRestaurando(false));
        } else {
          setRestaurando(false);
        }
      });
    }
  }, [abrirPorId, reserva?.id, reservaParam]);

  // Carga las operaciones recuperables de hoy cuando el escáner está visible.
  useEffect(() => {
    if (reserva || esUuidValido(reservaParam)) return;
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) {
        setCargandoHoy(true);
        setErrorHoy("");
      }
    });
    listarAgendaDiaria(getTodayIsoDateLima(), controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setPendientesHoy(items);
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted && !isAbortError(err)) {
          setErrorHoy(errorOperacion(err, "No se pudieron cargar los turnos pendientes de hoy."));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setCargandoHoy(false);
      });
    return () => controller.abort();
  }, [reserva, reservaParam, revisionHoy]);

  const buscar = useCallback(
    async (valor: string) => {
      if (solicitud.current) return;
      const limpio = valor.trim();
      const normalizado = /^fdp-[0-9a-f]{32}$/i.test(limpio) ? limpio.toUpperCase() : limpio;
      if (
        !normalizado ||
        Array.from(normalizado).length > 120 ||
        /[\u0000-\u001f\u007f/\\]/.test(normalizado) ||
        normalizado === "." ||
        normalizado === ".."
      ) {
        setError("Ingresa el código de reserva tal como aparece debajo del QR.");
        setRequiereValidacion(false);
        return;
      }

      const controller = new AbortController();
      solicitud.current = controller;
      setCodigo(normalizado);
      setOcupado(true);
      setError("");
      setAvisoExito("");
      setRequiereValidacion(false);
      setReserva(undefined);
      setBloqueo(false);
      try {
        const detalle = await buscarReservaPorQR(normalizado, controller.signal);
        if (!controller.signal.aborted) {
          fijarReservaActiva(detalle);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        const noEncontrada = err instanceof ApiClientError && err.code === "RESERVA_NOT_FOUND";
        setError(
          noEncontrada
            ? "Código no disponible en esta sede. Comprueba si el QR pertenece a este complejo y si el pago ya fue validado."
            : errorOperacion(err, "No se pudo verificar el código. Intenta nuevamente.")
        );
        setRequiereValidacion(noEncontrada);
      } finally {
        if (solicitud.current === controller) {
          solicitud.current = null;
          if (!controller.signal.aborted) setOcupado(false);
        }
      }
    },
    [fijarReservaActiva]
  );

  async function operar(accion: AccionReserva) {
    if (!reserva || solicitud.current || bloqueo) return;
    const controller = new AbortController();
    solicitud.current = controller;
    setOcupado(true);
    setError("");
    setAvisoExito("");
    try {
      const actual = await actualizarReservaOperativa(reserva.id, accion, controller.signal);
      if (!controller.signal.aborted) {
        fijarReservaActiva(actual);
        const mensaje =
          accion.tipo === "cobrar-saldo"
            ? "Cobro en cancha registrado."
            : accion.tipo === "no-show"
              ? "Inasistencia registrada."
              : accion.tipo === "checkin" && accion.metodoPago
                ? "Llegada y cobro en cancha registrados."
                : actual.saldo_por_cobrar > 0
                  ? `Llegada confirmada. Quedan ${formatSoles(actual.saldo_por_cobrar)} pendientes de pago en cancha.`
                  : "Llegada confirmada.";
        setAvisoExito(mensaje);
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      const verificar =
        err instanceof ApiClientError &&
        (err.status === 409 || err.status === 404 || err.status >= 500 || err.isNetworkError);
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
    limpiarTurnoRecepcionActivo();
    editarUrlRecepcion((params) => params.delete("reserva"));
    setReserva(undefined);
    setCodigo("");
    setError("");
    setAvisoExito("");
    setBloqueo(false);
    setRevisionHoy((valor) => valor + 1);
    if (modo === "manual") requestAnimationFrame(() => entrada.current?.focus());
  }

  return (
    <section aria-labelledby="recepcion-titulo" className="mx-auto max-w-3xl space-y-4 text-[#0B2239]">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/85 bg-white p-4 sm:p-5">
        <div>
          <h1
            id="recepcion-titulo"
            className="flex items-center gap-2.5 text-2xl font-extrabold tracking-tight text-[#0B2239] sm:text-3xl"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#EFF6FF] text-[#124696]">
              <QrCode className="size-5" aria-hidden="true" />
            </span>
            <span>Recepción QR</span>
          </h1>
          <p className="mt-1 text-sm font-medium text-slate-600">
            Atiende la llegada del jugador y registra cobros en cancha cuando corresponda.
          </p>
        </div>
        {reserva && (
          <button
            type="button"
            className={secundario}
            disabled={ocupado}
            onClick={siguiente}
          >
            <ScanLine className="size-4 shrink-0" aria-hidden="true" />
            <span>Atender otra reserva</span>
          </button>
        )}
      </header>

      {reserva ? (
        <>
          <FichaReserva
            key={`${reserva.id}:${reserva.estado}:${reserva.saldo_pagado_at ?? ""}`}
            reserva={reserva}
            error={error}
            avisoExito={avisoExito}
            bloqueo={bloqueo}
            ocupado={ocupado}
            consultar={() => void abrirPorId(reserva.id, { mantenerEnError: true })}
            operar={(accion) => void operar(accion)}
          />
          <button
            type="button"
            className={`${primario} w-full sm:w-auto`}
            disabled={ocupado}
            onClick={siguiente}
          >
            <ScanLine className="size-5 shrink-0" aria-hidden="true" />
            <span>Escanear siguiente reserva</span>
          </button>
        </>
      ) : (
        <>
          <div className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-6">
            <div
              role="group"
              aria-label="Modo de verificación"
              className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#F7FAFC] p-1 ring-1 ring-slate-200/80"
            >
              <button
                type="button"
                className={
                  modo === "camara"
                    ? "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-white px-3 text-sm font-extrabold text-[#0B2239] shadow-xs ring-1 ring-slate-200 focus-visible:outline-2 focus-visible:outline-[#124696]"
                    : "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold text-slate-600 hover:text-[#0B2239] focus-visible:outline-2 focus-visible:outline-[#124696]"
                }
                aria-pressed={modo === "camara"}
                onClick={() => setModo("camara")}
              >
                <Camera className="size-4 shrink-0" aria-hidden="true" />
                <span>Cámara QR</span>
              </button>
              <button
                type="button"
                className={
                  modo === "manual"
                    ? "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-white px-3 text-sm font-extrabold text-[#0B2239] shadow-xs ring-1 ring-slate-200 focus-visible:outline-2 focus-visible:outline-[#124696]"
                    : "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold text-slate-600 hover:text-[#0B2239] focus-visible:outline-2 focus-visible:outline-[#124696]"
                }
                aria-pressed={modo === "manual"}
                onClick={() => {
                  setModo("manual");
                  requestAnimationFrame(() => entrada.current?.focus());
                }}
              >
                <Keyboard className="size-4 shrink-0" aria-hidden="true" />
                <span>Código manual</span>
              </button>
            </div>

            {modo === "camara" ? (
              <CamaraQR bloqueada={restaurando || ocupado || esUuidValido(reservaParam)} detectar={buscar} />
            ) : (
              <form
                className="space-y-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void buscar(codigo);
                }}
              >
                <label className="block space-y-1 text-sm font-bold">
                  <span>Código de reserva</span>
                  <input
                    ref={entrada}
                    type="text"
                    placeholder="Ej. FDP-..."
                    className={`${campo} font-mono`}
                    required
                    maxLength={120}
                    autoCorrect="off"
                    autoCapitalize="characters"
                    autoComplete="off"
                    spellCheck={false}
                    value={codigo}
                    onChange={(event) => setCodigo(event.target.value)}
                  />
                </label>
                <button
                  type="submit"
                  className={`${primario} w-full sm:w-auto`}
                  disabled={ocupado || !codigo.trim()}
                >
                  Buscar reserva
                </button>
              </form>
            )}

            {ocupado && (
              <p role="status" className="text-sm font-bold text-[#124696]">
                Consultando reserva…
              </p>
            )}

            {error && (
              <div className={aviso}>
                <p role="alert">{error}</p>
                {requiereValidacion && (
                  <Link
                    href={VALIDAR_ROUTE}
                    className="mt-1 inline-flex min-h-10 items-center gap-1 font-extrabold text-[#124696] hover:underline focus-visible:outline-2 focus-visible:outline-[#124696]"
                  >
                    <span>Revisar pagos por validar</span>
                    <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                  </Link>
                )}
              </div>
            )}
          </div>

          <PanelRecuperacionHoy
            items={pendientesHoy}
            cargando={cargandoHoy}
            error={errorHoy}
            bloqueado={ocupado}
            onRecargar={() => setRevisionHoy((valor) => valor + 1)}
            onSeleccionar={(id) => void abrirPorId(id)}
          />
        </>
      )}
    </section>
  );
}
