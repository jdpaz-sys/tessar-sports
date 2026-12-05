"use client";

import { ArrowRight, CalendarDays, Check, ChevronDown, CircleX, Clock, Info, ShieldCheck, Star } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { resolvePublicMediaUrl } from "@/webapp/api/duenoConfig";
import { cotizarTurnoPublico, obtenerDisponibilidad } from "@/webapp/api/publico";
import { useAuth } from "@/webapp/features/auth/AuthContext";
import { formatModalidadLabel, formatSuperficieLabel } from "@/webapp/features/dueno/config/configTabs";
import { formatSoles, getTodayIsoDateLima } from "@/webapp/lib/peruFormat";
import type {
  CanchaPublica, ComplejoFichaPublica, CotizacionPublica, DisponibilidadPublica, RangoReservaPublica, TurnoPublico,
} from "@/webapp/types/publico";
import { FotoCancha } from "./FichaGaleria";
import { irAResenas } from "./FichaResenas";
import { usePublicAuthGate } from "./PublicShell";

const panel = "rounded-[24px] border border-slate-200 bg-white shadow-[0_12px_28px_-18px_#0B223933]";
const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696]";
const pill = `inline-flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-sm font-semibold sm:px-3 ${focus}`;
const pagoLabels: Record<string, string> = { YAPE: "Yape", PLIN: "Plin", TRANSFERENCIA: "transferencia bancaria" };
const slotLabels = { PASADO: "Pasado", OCUPADO: "Ocupado", SIN_TARIFA: "Sin tarifa" };

function importeCorto(valor: number) {
  return formatSoles(valor).replace(/\.00$/, "");
}

function fechaRapida(hoy: string, dias: number) {
  const fecha = new Date(`${hoy}T12:00:00-05:00`);
  fecha.setUTCDate(fecha.getUTCDate() + dias);
  return getTodayIsoDateLima(fecha);
}

function etiquetaFecha(fecha: string, larga = false) {
  return new Intl.DateTimeFormat("es-PE", {
    timeZone: "America/Lima",
    weekday: larga ? "long" : "short",
    day: "numeric",
    month: larga ? "short" : undefined,
  }).format(new Date(`${fecha}T12:00:00-05:00`)).replaceAll(".", "");
}

function tituloCancha(cancha: CanchaPublica) {
  const modalidad = formatModalidadLabel(cancha.modalidad);
  return cancha.nombre.toLocaleLowerCase("es-PE").includes(modalidad.toLocaleLowerCase("es-PE"))
    ? cancha.nombre : `${cancha.nombre} · ${modalidad}`;
}

function tarifaDesde(ficha: ComplejoFichaPublica, canchaId: string) {
  const tarifas = ficha.tarifas.filter((tarifa) => tarifa.cancha_id === canchaId || tarifa.cancha_id === null);
  const propias = tarifas.filter((tarifa) => tarifa.cancha_id === canchaId);
  let minimo = Infinity;
  for (const horario of ficha.horarios) {
    if (horario.cerrado) continue;
    for (const tarifa of tarifas) {
      if (tarifa.dia_semana !== horario.dia_semana) continue;
      let inicio = Math.max(tarifa.minuto_inicio, horario.minuto_apertura);
      const fin = Math.min(tarifa.minuto_fin, horario.minuto_cierre);
      if (tarifa.cancha_id === null) {
        for (const propia of propias) {
          if (propia.dia_semana !== tarifa.dia_semana || propia.minuto_fin <= inicio) continue;
          if (propia.minuto_inicio > inicio) break;
          inicio = propia.minuto_fin;
          if (inicio >= fin) break;
        }
      }
      if (inicio < fin) minimo = Math.min(minimo, tarifa.precio_hora);
    }
  }
  return Number.isFinite(minimo) ? minimo : null;
}

function Paso({ numero, titulo, children }: { numero: number; titulo: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="min-w-0">
      <h2 id={id} className="mb-2 flex items-center gap-2.5 text-lg leading-tight font-extrabold tracking-tight lg:text-xl">
        <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-[#0B2239] text-base text-white">{numero}</span>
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
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open:rotate-180" />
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
type Handoff = RangoReservaPublica & { fecha: string };
type Cotizacion = { clave: string; data?: CotizacionPublica };

function seleccionConsecutiva(turnos: TurnoPublico[], seleccion: Seleccion | null, indice: number): Seleccion | null {
  if (!seleccion) return { primero: indice, ultimo: indice };
  if (indice === seleccion.primero && indice === seleccion.ultimo) return null;
  if (indice === seleccion.primero) return { ...seleccion, primero: indice + 1 };
  if (indice > seleccion.primero && indice <= seleccion.ultimo) return { ...seleccion, ultimo: indice - 1 };

  const primero = Math.min(seleccion.primero, indice);
  const ultimo = Math.max(seleccion.ultimo, indice);
  const rango = turnos.slice(primero, ultimo + 1);
  const consecutivo = rango.every((turno, i) => turno.disponible && (i === 0 || rango[i - 1].fin === turno.inicio));
  return consecutivo ? { primero, ultimo } : { primero: indice, ultimo: indice };
}

export function FichaReserva({ ficha }: { ficha: ComplejoFichaPublica }) {
  const canchas = [...ficha.canchas].sort((a, b) => a.orden - b.orden);
  const [canchaId, setCanchaId] = useState<string | undefined>(canchas[0]?.id);
  const cancha = canchas.find((item) => item.id === canchaId);
  const hoy = getTodayIsoDateLima();
  const [fechaElegida, setFecha] = useState(hoy);
  const fecha = fechaElegida >= hoy ? fechaElegida : hoy;
  const fechas = Array.from({ length: 4 }, (_, dias) => fechaRapida(hoy, dias));
  const medios = ficha.tipos_metodos_pago.map((tipo) => pagoLabels[tipo] ?? tipo);
  const mediosTexto = new Intl.ListFormat("es-PE", { type: "disjunction" }).format(medios);
  const [intento, setIntento] = useState(0);
  const [intentoCotizacion, setIntentoCotizacion] = useState(0);
  const [disponibilidad, setDisponibilidad] = useState<{ clave: string; data?: DisponibilidadPublica }>();
  const [seleccion, setSeleccion] = useState<Seleccion | null>(null);
  const [cotizacion, setCotizacion] = useState<Cotizacion>();
  const [handoff, setHandoff] = useState<Handoff | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const { user } = useAuth();
  const { requireJugador } = usePublicAuthGate();
  const clave = `${canchaId}/${fecha}/${intento}`;
  const resultado = disponibilidad?.clave === clave ? disponibilidad : undefined;
  const turnos = resultado?.data?.slots ?? [];
  const inicio = seleccion ? turnos[seleccion.primero] : undefined;
  const fin = seleccion ? turnos[seleccion.ultimo] : undefined;
  const inicioIso = inicio?.inicio;
  const finIso = fin?.fin;
  const claveCotizacion = `${clave}/${inicioIso}/${finIso}/${intentoCotizacion}`;
  const cotizacionActual = cotizacion?.clave === claveCotizacion ? cotizacion : undefined;
  const precio = cotizacionActual?.data;
  const hora = inicio && fin ? `${inicio.hora_inicio} – ${fin.hora_fin}` : "";
  const foto = resolvePublicMediaUrl(cancha?.foto_url);
  const panelAbierto = Boolean(handoff && user?.rol === "JUGADOR" && user.activo);

  useEffect(() => {
    if (!canchaId) return;
    const controller = new AbortController();
    void obtenerDisponibilidad(ficha.slug, canchaId, fecha, controller.signal).then((data) => {
      if (!controller.signal.aborted) setDisponibilidad({ clave, data });
    }).catch(() => {
      if (!controller.signal.aborted) setDisponibilidad({ clave });
    });
    return () => controller.abort();
  }, [canchaId, ficha.slug, fecha, clave]);

  useEffect(() => {
    if (!canchaId || !inicioIso || !finIso) return;
    const controller = new AbortController();
    void cotizarTurnoPublico(ficha.slug, {
      cancha_id: canchaId, inicio: inicioIso, fin: finIso,
    }, controller.signal).then((data) => {
      if (!controller.signal.aborted) setCotizacion({ clave: claveCotizacion, data });
    }).catch(() => {
      if (!controller.signal.aborted) setCotizacion({ clave: claveCotizacion });
    });
    return () => controller.abort();
  }, [canchaId, ficha.slug, inicioIso, finIso, claveCotizacion]);

  useEffect(() => {
    if (!panelAbierto) return;
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, [panelAbierto]);

  function cambiarConsulta(siguienteCancha: string | undefined, siguienteFecha: string) {
    if (canchaId === siguienteCancha && fecha === siguienteFecha) return;
    setCanchaId(siguienteCancha);
    setFecha(siguienteFecha);
    setSeleccion(null);
    setCotizacion(undefined);
    setHandoff(null);
    setIntento(intento + 1);
  }

  function refrescarTurnos() {
    setSeleccion(null);
    setCotizacion(undefined);
    setIntento(intento + 1);
  }

  function continuar() {
    if (!canchaId || !inicioIso || !finIso || !precio?.disponible) return;
    const turno = { cancha_id: canchaId, fecha, inicio: inicioIso, fin: finIso };
    requireJugador("reservar", () => setHandoff(turno));
  }

  const adelanto = precio && precio.monto_adelanto > 0;
  const pago = precio && (adelanto
    ? `Separas con ${formatSoles(precio.monto_adelanto)}${mediosTexto ? ` por ${mediosTexto}` : ""} directo al complejo.${precio.saldo_pendiente > 0 ? ` Pagas ${formatSoles(precio.saldo_pendiente)} al llegar.` : ""}`
    : `Pagas ${formatSoles(precio.saldo_pendiente)} al llegar al complejo.`);
  const errorCotizacion = hora && cotizacionActual && !cotizacionActual.data;
  const ocupado = precio && !precio.disponible;

  return (
    <div className="mt-4 grid min-w-0 items-start gap-5 lg:mt-5 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-6 xl:grid-cols-[minmax(0,1fr)_410px]">
      <div className="min-w-0 space-y-3 lg:space-y-4 lg:p-5 lg:rounded-[24px] lg:border lg:border-slate-200 lg:bg-white lg:shadow-[0_12px_28px_-18px_#0B223933]">
        <Paso numero={1} titulo="Elige tu cancha">
          {canchas.length === 0 ? <p className="text-sm text-slate-600">Este complejo aún no tiene canchas disponibles.</p> : (
            <div className="grid grid-cols-2 gap-2.5 lg:gap-3">
              {canchas.map((item) => {
                const activa = item.id === canchaId;
                const tarifa = tarifaDesde(ficha, item.id);
                const superficie = item.superficie === "SINTETICO" ? "Sintético" : item.superficie === "LOZA" ? "Loza" : formatSuperficieLabel(item.superficie);
                return (
                  <button key={item.id} type="button" aria-pressed={activa} onClick={() => cambiarConsulta(item.id, fecha)}
                    className={`relative flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-white text-left hover:border-[#124696] lg:flex-row lg:items-stretch lg:p-1.5 ${activa ? "border-[#124696] ring-1 ring-[#124696]" : "border-slate-200"} ${focus}`}>
                    <FotoCancha src={resolvePublicMediaUrl(item.foto_url)}
                      className="aspect-[2.5] w-full lg:aspect-auto lg:min-h-20 lg:w-[31%] lg:max-w-36 lg:shrink-0 lg:rounded-xl" />
                    {activa && <span className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-full bg-[#124696] text-white ring-2 ring-white">
                      <Check aria-hidden="true" className="size-4" />
                    </span>}
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5 p-2.5 pt-2 lg:px-2.5 lg:py-1.5">
                      <span className={`text-[13px] leading-tight font-bold wrap-anywhere sm:text-base ${activa ? "lg:pr-6" : ""}`}>{tituloCancha(item)}</span>
                      <span className="text-xs leading-tight text-slate-700 lg:text-sm">{superficie}{item.techada && " · Techada"}{item.iluminacion && (
                        <> · <span className="lg:hidden">Luz</span><span className="hidden lg:inline">Iluminada</span></>
                      )}</span>
                      <span className="mt-auto pt-1 text-xs font-semibold tabular-nums">
                        {tarifa === null ? "Tarifa por consultar" : <>Desde <strong className="text-base leading-none font-extrabold lg:text-xl">{importeCorto(tarifa)}</strong> / h</>}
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
                    <button key={dia} type="button" aria-pressed={elegido} onClick={() => cambiarConsulta(canchaId, dia)}
                      className={`${pill} flex-1 capitalize ${elegido ? "border-[#0B2239] bg-[#0B2239] text-white" : "border-slate-200 bg-slate-100 hover:border-[#124696]"}`}>
                      {indice === 0 ? `Hoy · ${etiquetaFecha(dia)}` : indice === 1 ? "Mañana" : etiquetaFecha(dia)}
                    </button>
                  );
                })}
                <label title="Otra fecha" className={`${pill} relative min-w-11 cursor-pointer focus-within:outline-2 focus-within:outline-[#124696] lg:flex-1 ${!fechas.includes(fecha) ? "border-[#0B2239] bg-[#0B2239] text-white" : "border-slate-200 bg-slate-100 hover:border-[#124696]"}`}>
                  <CalendarDays aria-hidden="true" className="size-4 shrink-0" />
                  {!fechas.includes(fecha) ? etiquetaFecha(fecha) : <span className="hidden sm:inline">Otra fecha</span>}
                  <input type="date" aria-label="Otra fecha" min={hoy} value={fecha}
                    onChange={(event) => {
                      const nueva = event.currentTarget.value;
                      if (nueva && nueva >= hoy) cambiarConsulta(canchaId, nueva);
                    }}
                    className="absolute inset-0 size-full cursor-pointer text-base opacity-0 md:text-sm [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:size-full" />
                </label>
              </div>
            </Paso>

            <Paso numero={3} titulo="Elige tu hora disponible">
              {!resultado ? (
                <div role="status" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                  <span className="sr-only">Consultando horarios en Lima…</span>
                  {Array.from({ length: 4 }, (_, i) => <div key={i} aria-hidden="true" className="h-16 rounded-2xl bg-slate-100 motion-safe:animate-pulse" />)}
                </div>
              ) : !resultado.data ? (
                <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
                  <p className="text-red-600">No pudimos consultar los horarios.</p>
                  <button type="button" onClick={refrescarTurnos} className={`${pill} border-slate-200`}>Reintentar</button>
                </div>
              ) : turnos.length === 0 ? (
                <p role="status" className="rounded-2xl bg-slate-100 p-4 text-sm text-slate-700">
                  {resultado.data.cerrado ? "El complejo está cerrado este día. Prueba con otra fecha." : "No hay turnos para este día. Prueba con otra fecha."}
                </p>
              ) : (
                <>
                  {!turnos.some((turno) => turno.disponible) && (
                    <p role="status" className="mb-2 text-sm text-slate-600">Todos los horarios de este día están fuera de disponibilidad.</p>
                  )}
                  <div className="grid max-h-[13.25rem] grid-cols-2 gap-2 overflow-y-auto p-0.5 sm:grid-cols-3 lg:max-h-[10.25rem] lg:grid-cols-4 lg:gap-2.5">
                    {turnos.map((turno, indice) => {
                      const activo = seleccion !== null && indice >= seleccion.primero && indice <= seleccion.ultimo;
                      return (
                        <button key={turno.inicio} type="button" disabled={!turno.disponible || turno.precio === null}
                          aria-pressed={activo}
                          onClick={() => {
                            setSeleccion(seleccionConsecutiva(turnos, seleccion, indice));
                            setCotizacion(undefined);
                          }}
                          className={`relative grid min-h-14 content-center lg:min-h-16 gap-0.5 rounded-2xl border px-1.5 py-2 text-center text-sm leading-tight font-bold tabular-nums ${activo ? "border-[#124696] bg-[#124696] text-white" : "border-slate-300 bg-white hover:border-[#124696]"} disabled:border-transparent disabled:bg-slate-200 disabled:text-slate-600 ${focus}`}>
                          <span>{turno.hora_inicio} – {turno.hora_fin}</span>
                          {turno.disponible && turno.precio !== null ? <strong className="text-lg leading-tight">{importeCorto(turno.precio)}</strong> :
                            <span className="inline-flex items-center justify-center gap-1 text-xs font-semibold">
                              <CircleX aria-hidden="true" className="size-3.5" /> {turno.motivo_no_disponible ? slotLabels[turno.motivo_no_disponible] : "No disponible"}
                            </span>}
                          {activo && <span className="absolute top-1 right-1 grid size-4 place-items-center rounded-full bg-white text-[#124696]">
                            <Check aria-hidden="true" className="size-3" />
                          </span>}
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
          <a href="#resenas" onClick={irAResenas} className={`inline-flex min-h-11 items-center gap-2 rounded-lg px-1 text-sm font-semibold hover:underline ${focus}`}>
            <Star aria-hidden="true" className="size-4 shrink-0 fill-[#F59E0B] text-[#F59E0B]" /> Reseñas verificadas
          </a>
        </div>
      </div>

      {cancha && (
        <aside aria-label="Tu turno" className={`fixed inset-x-0 bottom-0 z-20 grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t border-slate-200 bg-white px-3 pt-2.5 pb-[calc(.625rem+env(safe-area-inset-bottom))] shadow-[0_-12px_30px_-20px_#0B223966] sm:px-5 md:left-[68px] lg:sticky lg:top-[84px] lg:z-auto lg:block lg:p-5 ${panel}`}>
          <h2 className="hidden text-2xl font-extrabold tracking-tight lg:block">Tu turno</h2>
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

          <div className="min-w-0 text-xs lg:mt-3 lg:border-t lg:border-slate-200 lg:pt-3">
            <div aria-live="polite">
              <p className="font-extrabold tracking-tight tabular-nums lg:text-center lg:text-3xl">
                <span className="text-sm lg:hidden">{hora || "Elige un horario"}{precio?.disponible && " · "}</span>
                {precio?.disponible && <span className="text-sm lg:text-3xl">{formatSoles(precio.monto_total)}</span>}
                {!precio?.disponible && <span className="hidden text-lg lg:inline"> {hora ? "Total de tu turno" : "Elige un horario"}</span>}
              </p>
              {!hora && <p className="mt-0.5 text-slate-600 lg:hidden">Selecciona una hora disponible</p>}
              {hora && !cotizacionActual && <p className="mt-1 text-slate-600 lg:text-center lg:text-sm">Consultando total…</p>}
              {precio?.disponible && (
                <>
                  <p className="mt-0.5 text-slate-600 lg:hidden">
                    {adelanto ? `Separas con ${importeCorto(precio.monto_adelanto)}` : "Pagas al llegar"} · Validación directa
                  </p>
                  <div className="mt-3 hidden items-start gap-2.5 rounded-2xl bg-slate-50 p-3 text-sm leading-snug text-slate-700 lg:flex">
                    <Info aria-hidden="true" className="size-5 shrink-0 text-[#124696]" />
                    <p>{pago} Confirmación sujeta a validación del administrador. Sin devoluciones.</p>
                  </div>
                </>
              )}
            </div>
            {(errorCotizacion || ocupado) && <p role="alert" className="mt-1 text-red-600 lg:text-sm">
              {ocupado ? "El turno acaba de dejar de estar disponible." : "No pudimos calcular el total."}
              {" "}<button type="button" className={`min-h-8 font-semibold underline ${focus}`}
                onClick={() => ocupado ? refrescarTurnos() : setIntentoCotizacion(intentoCotizacion + 1)}>
                {ocupado ? "Actualizar horarios" : "Reintentar"}
              </button>
            </p>}
          </div>

          <button type="button" disabled={!precio?.disponible} onClick={continuar}
            className={`inline-flex min-h-12 items-center justify-center gap-1.5 rounded-full bg-[#16A34A] px-3 text-[19px] font-bold whitespace-nowrap text-white hover:bg-[#16A34A]/90 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600 sm:px-5 lg:mt-3 lg:w-full ${focus}`}>
            Continuar<span className="hidden lg:contents"> para reservar</span> <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
          </button>
        </aside>
      )}

      {panelAbierto && handoff && cancha && (
        <dialog ref={dialog} aria-labelledby="turno-seleccionado" onCancel={() => setHandoff(null)}
          className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md rounded-[24px] bg-white p-5 text-[#0B2239] shadow-xl backdrop:bg-[#0B2239]/65 sm:p-6">
          <h2 id="turno-seleccionado" className="text-2xl font-extrabold tracking-tight">Turno seleccionado</h2>
          <p className="mt-3 font-bold">{tituloCancha(cancha)}</p>
          <p className="mt-1 text-sm text-slate-700 capitalize tabular-nums">{etiquetaFecha(handoff.fecha, true)} · {hora}</p>
          <p className="mt-3 text-sm text-slate-700">El turno quedará reservado cuando se complete el proceso de reserva y el complejo lo confirme.</p>
          <button type="button" autoFocus onClick={() => setHandoff(null)}
            className={`mt-5 min-h-11 rounded-full bg-[#0B2239] px-4 text-sm font-bold text-white ${focus}`}>
            Volver a la ficha
          </button>
        </dialog>
      )}
    </div>
  );
}
