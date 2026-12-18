"use client";

import {
  ArrowRight,
  CalendarDays,
  Check,
  ChevronDown,
  CircleX,
  Clock,
  Info,
  ShieldCheck,
  Star,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { resolvePublicMediaUrl } from "@/webapp/api/duenoConfig";
import { obtenerDetalleMiReserva } from "@/webapp/api/jugador";
import { getSession } from "@/webapp/api/storage";
import { obtenerDisponibilidad } from "@/webapp/api/publico";
import { useAuth } from "@/webapp/features/auth/AuthContext";
import { formatSoles, getTodayIsoDateLima } from "@/webapp/lib/peruFormat";
import type { JugadorReservaDetail } from "@/webapp/types/jugador";
import type {
  ComplejoFichaPublica,
  DisponibilidadPublica,
  TurnoPublico,
} from "@/webapp/types/publico";
import { MICRO_CLICK, pulsoDeportivoBreve } from "./CelebracionDeportiva";
import { CheckoutReservaDialog } from "./CheckoutReservaDialog";
import { FotoCancha } from "./FichaGaleria";
import { irAResenas } from "./FichaResenas";
import {
  etiquetaFecha,
  etiquetaSuperficie,
  fechaRapida,
  importeCorto,
  pagoLabels,
  proximaFechaConAtencion,
  tarifaDesde,
  tituloCancha,
} from "./fichaHelpers";
import { usePublicAuthGate } from "./PublicShell";
import {
  guardarReservaPendiente,
  leerReservaPendiente,
  limpiarReservaPendiente,
} from "./reservaPendiente";
import {
  cotizarTurnoFicha,
  resolverIndicesRango,
  resolverSeleccionInicial,
  sincronizarSeleccionTurno,
  type CotizacionTurnoFicha,
  type HandoffReservaF4B,
  type RangoHorarioSeleccionado,
} from "./seleccionTurno";

const panel = "rounded-[24px] border border-slate-200 bg-white shadow-[0_12px_28px_-18px_#0B223933]";
const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696]";
const pill = `inline-flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-sm font-semibold sm:px-3 ${focus} ${MICRO_CLICK}`;
const slotLabels = { PASADO: "Pasado", OCUPADO: "Ocupado", SIN_TARIFA: "Sin tarifa" };

function Paso({ numero, titulo, children }: { numero: number; titulo: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="min-w-0">
      <h2 id={id} className="mb-2 flex items-center gap-2.5 text-lg leading-tight font-extrabold tracking-tight lg:text-xl">
        <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-[#0B2239] text-base text-white">
          {numero}
        </span>
        {titulo}
      </h2>
      {children}
    </section>
  );
}

function Reglas({ ficha, medios }: { ficha: ComplejoFichaPublica; medios: string[] }) {
  const reglas = ficha.reglas_reserva;
  return (
    <details className="group min-w-0">
      <summary className={`flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg px-1 text-sm font-semibold hover:text-[#124696] [&::-webkit-details-marker]:hidden ${focus}`}>
        <ShieldCheck aria-hidden="true" className="size-5 shrink-0 text-[#124696]" /> Reglas del complejo y no devolución
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 motion-safe:transition-transform motion-safe:duration-150 group-open:rotate-180" />
      </summary>
      <div className="space-y-2 px-1 pb-2 text-sm leading-relaxed text-slate-700">
        <p>Confirmación sujeta a validación del administrador. Sin devoluciones.</p>
        <p>{medios.length ? `Medios de cobro publicados: ${medios.join(", ")}.` : "El complejo aún no publica medios de cobro digital."}</p>
        {reglas?.terminos_reserva.trim() && <p className="whitespace-pre-wrap wrap-anywhere">{reglas.terminos_reserva}</p>}
      </div>
    </details>
  );
}

type Seleccion = { primero: number; ultimo: number };
type CotizacionEstado = { clave: string; data?: CotizacionTurnoFicha };

interface EstadoConsulta {
  canchaId: string | undefined;
  fecha: string;
  seleccionManual: Seleccion | null | undefined;
  rangoPendiente: RangoHorarioSeleccionado | null;
}

function seleccionConsecutiva(turnos: TurnoPublico[], seleccion: Seleccion | null, indice: number): Seleccion | null {
  if (!seleccion) return { primero: indice, ultimo: indice };
  if (indice === seleccion.primero && indice === seleccion.ultimo) return null;
  if (indice === seleccion.primero) return { ...seleccion, primero: indice + 1 };
  if (indice > seleccion.primero && indice <= seleccion.ultimo) return { ...seleccion, ultimo: indice - 1 };

  const primero = Math.min(seleccion.primero, indice);
  const ultimo = Math.max(seleccion.ultimo, indice);
  const rango = turnos.slice(primero, ultimo + 1);
  const consecutivo = rango.every(
    (turno, i) => turno.disponible && turno.precio !== null && (i === 0 || rango[i - 1].fin === turno.inicio)
  );
  return consecutivo ? { primero, ultimo } : { primero: indice, ultimo: indice };
}

export function FichaReserva({ ficha }: { ficha: ComplejoFichaPublica }) {
  const searchParams = useSearchParams();
  const canchas = [...ficha.canchas].sort((a, b) => a.orden - b.orden);
  const hoy = getTodayIsoDateLima();

  const [consulta, setConsulta] = useState<EstadoConsulta>(() => {
    const inicial = resolverSeleccionInicial(ficha, searchParams, hoy);
    return {
      canchaId: inicial.canchaId,
      fecha: inicial.fecha,
      seleccionManual: undefined,
      rangoPendiente: inicial.rangoPendiente,
    };
  });

  const canchaId = consulta.canchaId && canchas.some((c) => c.id === consulta.canchaId)
    ? consulta.canchaId
    : canchas[0]?.id;
  const cancha = canchas.find((item) => item.id === canchaId);
  const fecha = consulta.fecha >= hoy ? consulta.fecha : hoy;
  const fechas = Array.from({ length: 4 }, (_, dias) => fechaRapida(hoy, dias));
  const medios = ficha.tipos_metodos_pago.map((tipo) => pagoLabels[tipo] ?? tipo);
  const mediosTexto = new Intl.ListFormat("es-PE", { type: "disjunction" }).format(medios);

  const [intento, setIntento] = useState(0);
  const [intentoCotizacion, setIntentoCotizacion] = useState(0);
  const [disponibilidad, setDisponibilidad] = useState<{ clave: string; data?: DisponibilidadPublica }>();
  const [cotizacion, setCotizacion] = useState<CotizacionEstado>();
  const [handoff, setHandoff] = useState<HandoffReservaF4B | null>(null);
  const [handoffJugadorId, setHandoffJugadorId] = useState<string>();

  const [pendiente, setPendiente] = useState<{ id: string; expiraMs: number; jugadorId: string } | null>(null);
  const [recuperada, setRecuperada] = useState<JugadorReservaDetail | null>(null);
  const [retomando, setRetomando] = useState(false);

  const resumenRef = useRef<HTMLDivElement>(null);
  const { user } = useAuth();
  const { requireJugador } = usePublicAuthGate();
  const esJugador = Boolean(user?.rol === "JUGADOR" && user.activo);

  const clave = `${canchaId}/${fecha}/${intento}`;
  const resultado = disponibilidad?.clave === clave ? disponibilidad : undefined;
  const turnos = resultado?.data?.slots ?? [];

  const seleccionRestaurada =
    consulta.seleccionManual === undefined && resultado?.data
      ? resolverIndicesRango(turnos, consulta.rangoPendiente)
      : null;
  const seleccion: Seleccion | null =
    consulta.seleccionManual !== undefined ? consulta.seleccionManual : seleccionRestaurada;
  const rangoGuardadoNoDisponible = Boolean(
    resultado?.data &&
      consulta.seleccionManual === undefined &&
      consulta.rangoPendiente &&
      !seleccionRestaurada
  );

  const inicio = seleccion ? turnos[seleccion.primero] : undefined;
  const fin = seleccion ? turnos[seleccion.ultimo] : undefined;
  const inicioIso = inicio?.inicio;
  const finIso = fin?.fin;

  const inicioPersistido =
    inicioIso ?? (!resultado?.data && consulta.seleccionManual === undefined ? consulta.rangoPendiente?.inicio : undefined);
  const finPersistido =
    finIso ?? (!resultado?.data && consulta.seleccionManual === undefined ? consulta.rangoPendiente?.fin : undefined);

  const claveCotizacion = `${clave}/${inicioIso}/${finIso}/${esJugador ? user?.id : "guest"}/${intentoCotizacion}`;
  const cotizacionActual = cotizacion?.clave === claveCotizacion ? cotizacion : undefined;
  const precio = cotizacionActual?.data;
  const hora = inicio && fin ? `${inicio.hora_inicio} – ${fin.hora_fin}` : "";
  const foto = resolvePublicMediaUrl(cancha?.foto_url);
  const panelAbierto = Boolean(handoff && esJugador && handoffJugadorId === user?.id);
  const siguienteDiaAbierto = proximaFechaConAtencion(ficha, hoy, canchaId, fecha);

  useEffect(() => {
    sincronizarSeleccionTurno({
      slug: ficha.slug,
      complejoId: ficha.id,
      canchaId,
      fecha,
      inicio: inicioPersistido,
      fin: finPersistido,
    });
  }, [ficha.slug, ficha.id, canchaId, fecha, inicioPersistido, finPersistido]);

  useEffect(() => {
    function alNavegarHistorial() {
      const actual = resolverSeleccionInicial(ficha, new URLSearchParams(window.location.search), getTodayIsoDateLima());
      setConsulta({
        canchaId: actual.canchaId,
        fecha: actual.fecha,
        seleccionManual: undefined,
        rangoPendiente: actual.rangoPendiente,
      });
      setHandoff(null);
    }
    window.addEventListener("popstate", alNavegarHistorial);
    return () => window.removeEventListener("popstate", alNavegarHistorial);
  }, [ficha]);

  useEffect(() => {
    if (!canchaId) return;
    const controller = new AbortController();
    void obtenerDisponibilidad(ficha.slug, canchaId, fecha, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setDisponibilidad({ clave, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setDisponibilidad({ clave });
      });
    return () => controller.abort();
  }, [canchaId, ficha.slug, fecha, clave]);

  useEffect(() => {
    if (!canchaId || !inicioIso || !finIso) return;
    const controller = new AbortController();
    void cotizarTurnoFicha(
      ficha.slug,
      { cancha_id: canchaId, inicio: inicioIso, fin: finIso },
      esJugador,
      controller.signal
    )
      .then((data) => {
        if (!controller.signal.aborted) setCotizacion({ clave: claveCotizacion, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setCotizacion({ clave: claveCotizacion });
      });
    return () => controller.abort();
  }, [canchaId, ficha.slug, inicioIso, finIso, esJugador, claveCotizacion]);

  // Retoma un pago pendiente tras cerrar la ventana o el navegador. El servidor es la fuente de verdad.
  const retomarPago = useCallback(
    async (reservaId: string, signal?: AbortSignal) => {
      if (!user) return;
      try {
        const detalle = await obtenerDetalleMiReserva(reservaId, signal);
        if (signal?.aborted || getSession()?.user.id !== user.id) return;
        const vigente =
          detalle.estado === "PENDIENTE_PAGO" &&
          detalle.jugador_id === user.id &&
          detalle.complejo.id === ficha.id &&
          (detalle.hold_segundos_restantes ?? 0) > 0 &&
          (detalle.metodos_pago?.length ?? 0) > 0;
        if (!vigente) {
          limpiarReservaPendiente(reservaId, user.id);
          setPendiente(null);
          setRecuperada(null);
          return;
        }
        const fecha = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(
          new Date(detalle.inicio)
        );
        setPendiente({
          id: detalle.id,
          jugadorId: user.id,
          expiraMs: Date.now() + (detalle.hold_segundos_restantes ?? 0) * 1000,
        });
        setRecuperada(detalle);
        setHandoffJugadorId(user.id);
        setHandoff({
          slug: ficha.slug,
          complejo_id: ficha.id,
          cancha_id: detalle.cancha.id,
          fecha,
          inicio: detalle.inicio,
          fin: detalle.fin,
        });
      } catch {
        // Sin conexión o error transitorio: se conserva el recordatorio para reintentar.
      } finally {
        if (!signal?.aborted) setRetomando(false);
      }
    },
    [user, ficha.id, ficha.slug]
  );

  useEffect(() => {
    if (!esJugador || !user) return;
    const reservaId = leerReservaPendiente(ficha.slug, user.id);
    if (!reservaId) return;
    const controller = new AbortController();
    // Los setState ocurren tras la respuesta asíncrona del servidor, no de forma síncrona.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void retomarPago(reservaId, controller.signal);
    return () => controller.abort();
  }, [esJugador, user, ficha.slug, retomarPago]);

  useEffect(() => {
    if (!pendiente || pendiente.jugadorId !== user?.id) return;
    const restante = pendiente.expiraMs - Date.now();
    const timer = window.setTimeout(
      () => {
        limpiarReservaPendiente(pendiente.id, pendiente.jugadorId);
        setPendiente(null);
      },
      Math.max(0, restante)
    );
    return () => window.clearTimeout(timer);
  }, [pendiente, user?.id]);

  function cambiarConsulta(siguienteCancha: string | undefined, siguienteFecha: string) {
    if (canchaId === siguienteCancha && fecha === siguienteFecha) return;
    setConsulta({
      canchaId: siguienteCancha,
      fecha: siguienteFecha,
      seleccionManual: null,
      rangoPendiente: null,
    });
    setCotizacion(undefined);
    setHandoff(null);
    setIntento((actual) => actual + 1);
  }

  function refrescarTurnos(conservarRango = false) {
    setConsulta((actual) => ({
      ...actual,
      seleccionManual: conservarRango ? undefined : null,
      rangoPendiente: conservarRango ? actual.rangoPendiente : null,
    }));
    setCotizacion(undefined);
    setIntento((actual) => actual + 1);
  }

  function continuar() {
    if (!canchaId || !inicioIso || !finIso || !precio?.disponible) return;
    const payload: HandoffReservaF4B = {
      slug: ficha.slug,
      complejo_id: ficha.id,
      cancha_id: canchaId,
      fecha,
      inicio: inicioIso,
      fin: finIso,
    };
    sincronizarSeleccionTurno({
      slug: payload.slug,
      complejoId: payload.complejo_id,
      canchaId: payload.cancha_id,
      fecha: payload.fecha,
      inicio: payload.inicio,
      fin: payload.fin,
    });
    requireJugador("reservar", () => {
      setRecuperada(null);
      setHandoffJugadorId(getSession()?.user.id);
      setHandoff(payload);
    });
  }

  const adelanto = precio && precio.monto_adelanto > 0;
  const pago =
    precio &&
    (adelanto
      ? `Separas con ${formatSoles(precio.monto_adelanto)}${mediosTexto ? ` por ${mediosTexto}` : ""} directo al complejo.${precio.saldo_pendiente > 0 ? ` Pagas ${formatSoles(precio.saldo_pendiente)} al llegar.` : ""}`
      : `Pagas ${formatSoles(precio.saldo_pendiente)} al llegar al complejo.`);
  const errorCotizacion = hora && cotizacionActual && !cotizacionActual.data;
  const ocupado = precio && !precio.disponible;

  return (
    <div
      id="selector-reserva"
      tabIndex={-1}
      className="mt-4 scroll-mt-20 grid min-w-0 items-start gap-5 outline-none lg:mt-5 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-6 xl:grid-cols-[minmax(0,1fr)_410px]"
    >
      <div className="min-w-0 space-y-3.5 lg:space-y-4 lg:rounded-[24px] lg:border lg:border-slate-200 lg:bg-white lg:p-5 lg:shadow-[0_12px_28px_-18px_#0B223933]">
        <Paso numero={1} titulo="Elige tu cancha">
          {canchas.length === 0 ? (
            <p className="text-sm text-slate-600">Este complejo aún no tiene canchas disponibles.</p>
          ) : (
            <div className={`grid gap-2.5 lg:gap-3 ${canchas.length === 1 ? "grid-cols-1 lg:max-w-lg" : "grid-cols-2"}`}>
              {canchas.map((item) => {
                const activa = item.id === canchaId;
                const tarifa = tarifaDesde(ficha, item.id);
                const superficie = etiquetaSuperficie(item.superficie);
                const unica = canchas.length === 1;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={activa}
                    onClick={() => cambiarConsulta(item.id, fecha)}
                    className={`relative flex min-w-0 overflow-hidden rounded-2xl border bg-white text-left hover:border-[#124696] ${unica ? "flex-row items-stretch p-1.5" : "flex-col lg:flex-row lg:items-stretch lg:p-1.5"} ${activa ? "border-[#124696] ring-1 ring-[#124696]" : "border-slate-200"} ${focus} ${MICRO_CLICK}`}
                  >
                    <FotoCancha
                      src={resolvePublicMediaUrl(item.foto_url)}
                      className={unica ? "min-h-20 w-28 shrink-0 rounded-xl lg:w-[31%] lg:max-w-36" : "aspect-[2.5] w-full lg:aspect-auto lg:min-h-20 lg:w-[31%] lg:max-w-36 lg:shrink-0 lg:rounded-xl"}
                    />
                    {activa && (
                      <span className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-full bg-[#124696] text-white ring-2 ring-white">
                        <Check aria-hidden="true" className="size-4" />
                      </span>
                    )}
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5 p-2.5 pt-2 lg:px-2.5 lg:py-1.5">
                      <span className={`text-[13px] leading-tight font-bold wrap-anywhere sm:text-base ${activa ? "lg:pr-6" : ""}`}>
                        {tituloCancha(item)}
                      </span>
                      <span className="text-xs leading-tight text-slate-700 lg:text-sm">
                        {superficie}
                        {item.techada && " · Techada"}
                        {item.iluminacion && (
                          <>
                            {" "}
                            · <span className="lg:hidden">Luz</span>
                            <span className="hidden lg:inline">Iluminada</span>
                          </>
                        )}
                      </span>
                      <span className="mt-auto pt-1 text-xs font-semibold tabular-nums">
                        {tarifa === null ? (
                          "Tarifa por consultar"
                        ) : (
                          <>
                            Desde <strong className="text-base leading-none font-extrabold lg:text-xl">{importeCorto(tarifa)}</strong> / h
                          </>
                        )}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </Paso>

        {cancha && (
          <>
            <Paso numero={2} titulo="Elige el día">
              <div className="flex flex-wrap gap-1.5 lg:gap-2">
                {fechas.map((dia, indice) => {
                  const elegido = fecha === dia;
                  return (
                    <button
                      key={dia}
                      type="button"
                      aria-pressed={elegido}
                      onClick={() => cambiarConsulta(canchaId, dia)}
                      className={`${pill} flex-1 capitalize ${elegido ? "border-[#0B2239] bg-[#0B2239] text-white" : "border-slate-200 bg-slate-100 hover:border-[#124696]"}`}
                    >
                      {indice === 0 ? `Hoy · ${etiquetaFecha(dia)}` : indice === 1 ? "Mañana" : etiquetaFecha(dia)}
                    </button>
                  );
                })}
                <label
                  title="Otra fecha"
                  className={`${pill} relative min-w-11 cursor-pointer focus-within:outline-2 focus-within:outline-[#124696] lg:flex-1 ${!fechas.includes(fecha) ? "border-[#0B2239] bg-[#0B2239] text-white" : "border-slate-200 bg-slate-100 hover:border-[#124696]"}`}
                >
                  <CalendarDays aria-hidden="true" className="size-4 shrink-0" />
                  {!fechas.includes(fecha) ? etiquetaFecha(fecha) : <span className="hidden sm:inline">Otra fecha</span>}
                  <input
                    type="date"
                    aria-label="Otra fecha"
                    min={hoy}
                    value={fecha}
                    onChange={(event) => {
                      const nueva = event.currentTarget.value;
                      if (nueva && nueva >= hoy) cambiarConsulta(canchaId, nueva);
                    }}
                    className="absolute inset-0 size-full cursor-pointer text-base opacity-0 md:text-sm [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:size-full"
                  />
                </label>
              </div>
            </Paso>

            <Paso numero={3} titulo="Elige tu hora disponible">
              {rangoGuardadoNoDisponible && (
                <p role="status" className="mb-2 rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs font-medium text-slate-700">
                  El horario que habías guardado ya no está disponible. Elige otro turno libre.
                </p>
              )}
              {!resultado ? (
                <div role="status" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                  <span className="sr-only">Consultando horarios en Lima…</span>
                  {Array.from({ length: 4 }, (_, i) => (
                    <div key={i} aria-hidden="true" className="h-16 rounded-2xl bg-slate-100 motion-safe:animate-pulse" />
                  ))}
                </div>
              ) : !resultado.data ? (
                <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
                  <p className="text-red-600">No pudimos consultar los horarios.</p>
                  <button type="button" onClick={() => refrescarTurnos(true)} className={`${pill} border-slate-200`}>
                    Reintentar
                  </button>
                </div>
              ) : turnos.length === 0 ? (
                <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-[#F8FAFC] p-4 text-sm text-slate-700">
                  <p>
                    {resultado.data.cerrado
                      ? "El complejo está cerrado este día. Prueba con otra fecha."
                      : "No hay turnos para este día. Prueba con otra fecha."}
                  </p>
                  {siguienteDiaAbierto && (
                    <button
                      type="button"
                      onClick={() => cambiarConsulta(canchaId, siguienteDiaAbierto)}
                      className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#124696]/30 bg-white px-3.5 text-xs font-bold capitalize text-[#124696] hover:border-[#124696] hover:bg-[#124696]/5 ${focus} ${MICRO_CLICK}`}
                    >
                      Ver {etiquetaFecha(siguienteDiaAbierto)} <ArrowRight aria-hidden="true" className="size-3.5" />
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {!turnos.some((turno) => turno.disponible && turno.precio !== null) && (
                    <div role="status" className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-slate-700">
                      <span>Todos los horarios de este día están fuera de disponibilidad.</span>
                      {siguienteDiaAbierto && (
                        <button
                          type="button"
                          onClick={() => cambiarConsulta(canchaId, siguienteDiaAbierto)}
                          className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#124696]/30 bg-white px-3 text-xs font-bold capitalize text-[#124696] hover:border-[#124696] hover:bg-[#124696]/5 ${focus} ${MICRO_CLICK}`}
                        >
                          Probar {etiquetaFecha(siguienteDiaAbierto)} <ArrowRight aria-hidden="true" className="size-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                  <div className="grid max-h-[13.25rem] grid-cols-2 gap-2 overflow-y-auto p-0.5 sm:grid-cols-3 lg:max-h-[10.75rem] lg:grid-cols-4 lg:gap-2.5">
                    {turnos.map((turno, indice) => {
                      const activo = seleccion !== null && indice >= seleccion.primero && indice <= seleccion.ultimo;
                      return (
                        <button
                          key={turno.inicio}
                          type="button"
                          disabled={!turno.disponible || turno.precio === null}
                          aria-pressed={activo}
                          onClick={() => {
                            const siguiente = seleccionConsecutiva(turnos, seleccion, indice);
                            setConsulta((actual) => ({
                              ...actual,
                              seleccionManual: siguiente,
                              rangoPendiente:
                                siguiente !== null
                                  ? {
                                      inicio: turnos[siguiente.primero].inicio,
                                      fin: turnos[siguiente.ultimo].fin,
                                    }
                                  : null,
                            }));
                            setCotizacion(undefined);
                            if (siguiente !== null) {
                              pulsoDeportivoBreve(resumenRef.current);
                            }
                          }}
                          className={`relative grid min-h-14 content-center gap-0.5 rounded-2xl border px-1.5 py-2 text-center text-sm leading-tight font-bold tabular-nums lg:min-h-16 ${activo ? "border-[#124696] bg-[#124696] text-white shadow-sm" : "border-slate-300 bg-white hover:border-[#124696]"} disabled:border-transparent disabled:bg-slate-200/80 disabled:text-slate-600 disabled:active:scale-100 ${focus} ${MICRO_CLICK}`}
                        >
                          <span>
                            {turno.hora_inicio} – {turno.hora_fin}
                          </span>
                          {turno.disponible && turno.precio !== null ? (
                            <strong className="text-lg leading-tight">{importeCorto(turno.precio)}</strong>
                          ) : (
                            <span className="inline-flex items-center justify-center gap-1 text-xs font-semibold">
                              <CircleX aria-hidden="true" className="size-3.5" />{" "}
                              {turno.motivo_no_disponible ? slotLabels[turno.motivo_no_disponible] : "No disponible"}
                            </span>
                          )}
                          {activo && (
                            <span className="absolute top-1 right-1 grid size-4 place-items-center rounded-full bg-white text-[#124696]">
                              <Check aria-hidden="true" className="size-3" />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </Paso>
          </>
        )}

        <div className="grid gap-x-4 border-t border-slate-200 pt-1 sm:grid-cols-[minmax(0,1fr)_auto]">
          <Reglas ficha={ficha} medios={medios} />
          <a
            href="#resenas"
            onClick={irAResenas}
            className={`inline-flex min-h-11 items-center gap-2 rounded-lg px-1 text-sm font-semibold hover:underline ${focus}`}
          >
            <Star aria-hidden="true" className="size-4 shrink-0 fill-[#F59E0B] text-[#F59E0B]" /> Reseñas verificadas
          </a>
        </div>
      </div>

      {cancha && (
        <aside
          aria-label="Tu turno"
          className={`fixed inset-x-0 bottom-0 z-20 grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5 border-t border-slate-200 bg-white px-3 pt-2.5 pb-[calc(.625rem+env(safe-area-inset-bottom))] shadow-[0_-12px_30px_-20px_#0B223966] sm:px-5 md:left-[68px] lg:sticky lg:top-[84px] lg:z-auto lg:block lg:p-5 ${panel}`}
        >
          <div className="hidden items-center justify-between gap-2 lg:flex">
            <h2 className="text-2xl font-extrabold tracking-tight">Tu turno</h2>
            {hora && (
              <span className="rounded-full bg-[#16A34A]/10 px-2.5 py-0.5 text-xs font-bold text-[#16A34A]">
                Guardado
              </span>
            )}
          </div>

          <div className="mt-4 hidden items-center gap-3 lg:flex">
            <FotoCancha src={foto} className="h-24 w-26 shrink-0 rounded-xl" />
            <div className="min-w-0 space-y-1.5">
              <p className="font-bold wrap-anywhere">{tituloCancha(cancha)}</p>
              <p className="flex items-center gap-2 text-sm capitalize">
                <CalendarDays aria-hidden="true" className="size-4 shrink-0 text-[#124696]" /> {etiquetaFecha(fecha, true)}
              </p>
              <p className="flex items-center gap-2 text-sm tabular-nums">
                <Clock aria-hidden="true" className="size-4 shrink-0 text-[#124696]" /> {hora || "Elige un horario"}
              </p>
            </div>
          </div>

          <div ref={resumenRef} className="min-w-0 text-xs lg:mt-3 lg:border-t lg:border-slate-200 lg:pt-3">
            <div aria-live="polite">
              <p className="truncate font-extrabold tracking-tight tabular-nums lg:text-center lg:text-3xl">
                <span className="text-[13px] sm:text-sm lg:hidden">
                  {hora || "Elige un horario"}
                  {precio?.disponible && " · "}
                </span>
                {precio?.disponible && <span className="text-[13px] sm:text-sm lg:text-3xl">{formatSoles(precio.monto_total)}</span>}
                {!precio?.disponible && (
                  <span className="hidden text-lg lg:inline">
                    {hora ? "Total de tu turno" : "Elige un horario"}
                  </span>
                )}
              </p>
              {!hora && <p className="mt-0.5 truncate text-slate-600 lg:hidden">Paso 3: elige hora libre</p>}
              {hora && !cotizacionActual && (
                <p className="mt-1 text-slate-600 lg:text-center lg:text-sm">Consultando total…</p>
              )}
              {precio?.disponible && (
                <>
                  <p className="mt-0.5 truncate text-slate-600 lg:hidden">
                    {adelanto ? `Separas con ${importeCorto(precio.monto_adelanto)}` : "Pagas al llegar"} · Por confirmar
                  </p>
                  <div className="mt-3 hidden items-start gap-2.5 rounded-2xl bg-[#F8FAFC] p-3 text-sm leading-snug text-slate-700 lg:flex">
                    <Info aria-hidden="true" className="size-5 shrink-0 text-[#124696]" />
                    <p>{pago} Confirmación sujeta a validación del administrador. Sin devoluciones.</p>
                  </div>
                </>
              )}
            </div>
            {(errorCotizacion || ocupado) && (
              <p role="alert" className="mt-1 text-red-600 lg:text-sm">
                {ocupado ? "El turno acaba de dejar de estar disponible." : "No pudimos calcular el total."}{" "}
                <button
                  type="button"
                  className={`min-h-8 font-semibold underline ${focus}`}
                  onClick={() => (ocupado ? refrescarTurnos() : setIntentoCotizacion((n) => n + 1))}
                >
                  {ocupado ? "Actualizar horarios" : "Reintentar"}
                </button>
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={!precio?.disponible}
            onClick={continuar}
            className={`group inline-flex min-h-12 shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#16A34A] px-3.5 text-[13px] font-bold whitespace-nowrap text-white shadow-[0_12px_24px_-10px_rgba(22,163,74,0.55)] hover:bg-[#16A34A]/92 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600 disabled:shadow-none disabled:active:scale-100 sm:px-5 sm:text-base lg:mt-3 lg:w-full lg:text-[17px] ${focus} ${MICRO_CLICK}`}
          >
            <span>Continuar para reservar</span>
            <ArrowRight
              aria-hidden="true"
              className="size-4 shrink-0 motion-safe:transition-transform motion-safe:duration-150 group-hover:group-enabled:motion-safe:translate-x-0.5"
            />
          </button>
        </aside>
      )}

      {pendiente && pendiente.jugadorId === user?.id && !panelAbierto && esJugador && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-30 flex justify-center px-4 md:bottom-6">
          <button
            type="button"
            disabled={retomando}
            onClick={() => {
              setRetomando(true);
              void retomarPago(pendiente.id);
            }}
            className={`pointer-events-auto inline-flex min-h-12 items-center gap-2 rounded-full bg-[#1D1D1F] px-5 text-sm font-semibold text-white shadow-[0_12px_32px_-8px_rgba(0,0,0,0.45)] hover:bg-black disabled:opacity-60 ${MICRO_CLICK}`}
          >
            <span aria-hidden="true" className="size-2 rounded-full bg-[#16A34A] motion-safe:animate-pulse" />
            {retomando ? "Abriendo tu reserva…" : "Retomar pago de tu turno reservado"}
          </button>
        </div>
      )}

      {panelAbierto && handoff && (recuperada ? canchas.find((c) => c.id === recuperada.cancha.id) : cancha) && (
        <CheckoutReservaDialog
          key={recuperada ? `rec:${recuperada.id}` : `${handoff.cancha_id}:${handoff.inicio}:${handoff.fin}`}
          ficha={ficha}
          cancha={(recuperada ? canchas.find((c) => c.id === recuperada.cancha.id) : cancha)!}
          handoff={handoff}
          reservaRecuperada={recuperada ?? undefined}
          onClose={() => {
            setHandoff(null);
            if (!pendiente) setRecuperada(null);
          }}
          onConflictoTurno={() => {
            setHandoff(null);
            refrescarTurnos();
          }}
          onReservaCreada={(res) => {
            if (user && res.reserva.estado === "PENDIENTE_PAGO" && res.reserva.hold_expira_at) {
              const expiraMs = Date.parse(res.reserva.hold_expira_at);
              guardarReservaPendiente({
                reservaId: res.reserva.id,
                slug: ficha.slug,
                jugadorId: user.id,
                expiraAtMs: expiraMs,
              });
              setPendiente({ id: res.reserva.id, expiraMs, jugadorId: user.id });
            }
            setConsulta((actual) => ({
              ...actual,
              seleccionManual: null,
              rangoPendiente: null,
            }));
            setCotizacion(undefined);
            setIntento((n) => n + 1);
          }}
          onReservaCancelada={() => {
            if (pendiente) limpiarReservaPendiente(pendiente.id, pendiente.jugadorId);
            setPendiente(null);
            setRecuperada(null);
            setHandoff(null);
            refrescarTurnos();
          }}
          onPagoEnviado={() => {
            if (pendiente) limpiarReservaPendiente(pendiente.id, pendiente.jugadorId);
            setPendiente(null);
          }}
        />
      )}
    </div>
  );
}
