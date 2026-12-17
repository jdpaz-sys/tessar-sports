"use client";

import {
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Clock3,
  Lock,
  Plus,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { esUuidValido } from "@/webapp/api/jugador";
import { listarAgendaDiaria, listarCanchasAgenda } from "@/webapp/api/reservasOperacion";
import { useAuth } from "@/webapp/features/auth/AuthContext";
import { VALIDAR_ROUTE } from "@/webapp/features/auth/loginRedirect";
import { formatSoles, formatTimeLima, getTodayIsoDateLima } from "@/webapp/lib/peruFormat";
import { isAbortError } from "@/webapp/types/api";
import type { EstadoReservaDueno } from "@/webapp/types/dueno";
import type { CanchaAgenda, ReservaOperativaItem } from "@/webapp/types/reservasOperacion";
import { formatModalidadLabel } from "../config/configTabs";
import { AltaAgenda } from "./AltaAgenda";
import { CalendarioAgenda } from "./CalendarioAgenda";
import { DetalleAgenda } from "./DetalleAgenda";
import {
  desplazarDiaAgenda,
  esFechaAgenda,
  etiquetaFechaAgenda,
  FECHA_MAXIMA_AGENDA,
  FECHA_MINIMA_AGENDA,
} from "./agendaFechas";
import {
  campo,
  claseEstadoReserva,
  errorOperacion,
  labelsEstadoReserva,
  primario,
  saldoPorCobrar,
  secundario,
} from "./reservasUI";

type TurnoSeleccionado = { id: string; liberar: boolean };
type Carga<T> = { revision: number; data?: T; error?: string };

const ESTADOS_RECEPCION: readonly EstadoReservaDueno[] = [
  "POR_VALIDAR",
  "CONFIRMADA",
  "COMPLETADA",
  "PENDIENTE_PAGO",
  "NO_SHOW",
];

function TurnoAgenda({
  turno,
  dueno,
  abrir,
}: {
  turno: ReservaOperativaItem;
  dueno: boolean;
  abrir: (turno: TurnoSeleccionado) => void;
}) {
  const bloqueo = turno.origen === "BLOQUEO_MANTENIMIENTO";
  const validar = !bloqueo && turno.estado === "POR_VALIDAR";
  const confirmada = turno.estado === "CONFIRMADA";
  const completada = turno.estado === "COMPLETADA";
  const saldo = saldoOperativo(turno);
  const sinPendienteActivo = !bloqueo && (confirmada || completada) && saldo === 0;
  const estado = bloqueo
    ? confirmada
      ? "Bloqueo activo"
      : "Bloqueo liberado"
    : labelsEstadoReserva[turno.estado];
  const titulo = bloqueo
    ? turno.motivo_bloqueo || "Horario bloqueado"
    : turno.cliente_externo_nombre || turno.jugador_nombre || "Nombre sin registrar";
  const marcado = bloqueo
    ? "border-l-slate-500 bg-[#F7FAFC]"
    : validar
      ? "border-l-amber-500 bg-amber-50/45"
      : completada
        ? "border-l-[#16A34A] bg-white"
        : confirmada
          ? "border-l-[#124696] bg-white"
          : ["CANCELADA", "NO_SHOW", "RECHAZADA"].includes(turno.estado)
            ? "border-l-red-500 bg-red-50/35"
            : "border-l-slate-300 bg-white";
  const Icono = bloqueo ? Lock : completada ? CircleCheck : Clock3;
  const fin =
    getTodayIsoDateLima(new Date(turno.inicio)) !== getTodayIsoDateLima(new Date(turno.fin)) &&
    formatTimeLima(turno.fin) === "00:00"
      ? "24:00"
      : formatTimeLima(turno.fin);

  return (
    <li className={`min-w-0 overflow-hidden rounded-xl border border-slate-200 border-l-4 transition-colors ${marcado}`}>
      <button
        type="button"
        onClick={() => abrir({ id: turno.id, liberar: false })}
        className="grid min-h-11 w-full gap-x-4 gap-y-1.5 px-3.5 py-3 text-left hover:bg-[#F7FAFC]/80 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#124696] min-[460px]:grid-cols-[auto_minmax(0,1fr)]"
      >
        <span className="flex items-center gap-2 self-start whitespace-nowrap text-sm font-extrabold text-[#0B2239] tabular-nums">
          <Icono
            aria-hidden="true"
            className={`size-4 shrink-0 ${completada ? "text-[#16A34A]" : confirmada ? "text-[#124696]" : "text-slate-500"}`}
          />
          {formatTimeLima(turno.inicio)}–{fin}
        </span>
        <span className="min-w-0 space-y-1.5">
          <span className="block break-words text-sm font-bold text-[#0B2239]">{titulo}</span>
          <span className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
            <span className={`rounded-full border px-2 py-0.5 ${claseEstadoReserva(turno.estado, bloqueo)}`}>
              {estado}
            </span>
            {!bloqueo && (turno.checkin_at || turno.asistencia_corregida) && (
              <span className="rounded-full border border-[#16A34A]/30 bg-green-50 px-2 py-0.5 text-[#0B2239]">
                {turno.asistencia_corregida ? "Asistencia corregida" : "Llegada confirmada"}
              </span>
            )}
            {!bloqueo && turno.origen === "EXTERNA" && (
              <span className="rounded-full bg-[#F7FAFC] px-2 py-0.5 text-slate-600 ring-1 ring-slate-200">
                Externa
              </span>
            )}
          </span>
          {saldo > 0 && (
            <span className="inline-block rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-bold tabular-nums text-amber-950">
              {(turno.checkin_at || turno.asistencia_corregida) ? "Registrar cobro pendiente:" : "Pendiente de pago en cancha:"}{" "}
              {formatSoles(saldo)}
            </span>
          )}
          {sinPendienteActivo && (
            <span className="inline-block text-xs font-semibold text-slate-600">
              {turno.saldo_pagado_at ? "Cobrado en cancha" : "Sin pago pendiente en cancha"}
            </span>
          )}
        </span>
      </button>

      {validar && (
        <div className="flex items-center justify-between gap-2 border-t border-amber-200/70 bg-amber-50/70 px-3.5 py-2">
          <span className="text-xs font-semibold text-amber-950">
            {turno.monto_adelanto > 0
              ? `Adelanto esperado: ${formatSoles(turno.monto_adelanto)}`
              : "Solicitud pendiente de confirmación"}
          </span>
          <Link
            href={`${VALIDAR_ROUTE}?reserva=${encodeURIComponent(turno.id)}`}
            className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-extrabold text-[#124696] hover:underline focus-visible:outline-2 focus-visible:outline-[#124696]"
          >
            <span>Validar pago</span>
            <ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
          </Link>
        </div>
      )}

      {dueno && bloqueo && confirmada && (
        <div className="border-t border-slate-200/70 px-3.5 py-2.5">
          <button
            type="button"
            className={secundario}
            onClick={() => abrir({ id: turno.id, liberar: true })}
          >
            Liberar horario
          </button>
        </div>
      )}
    </li>
  );
}

function saldoOperativo(turno: ReservaOperativaItem) {
  const recuperable =
    turno.estado === "CONFIRMADA" || (turno.estado === "COMPLETADA" && Boolean(turno.checkin_at || turno.asistencia_corregida));
  return turno.origen !== "BLOQUEO_MANTENIMIENTO" && recuperable ? saldoPorCobrar(turno) : 0;
}

function editarUrlAgenda(editar: (params: URLSearchParams) => void) {
  const url = new URL(window.location.href);
  editar(url.searchParams);
  if (url.href !== window.location.href) window.history.replaceState(null, "", url);
}

export function AgendaView() {
  const { user } = useAuth();
  const dueno = user?.rol === "DUENO";
  const search = useSearchParams();
  const [hoy, setHoy] = useState(getTodayIsoDateLima);
  const fechaUrl = search.get("fecha");
  const fecha = esFechaAgenda(fechaUrl) ? fechaUrl : hoy;
  const mesUrl = search.get("mes");
  const mes = mesUrl && esFechaAgenda(`${mesUrl}-01`) ? mesUrl : fecha.slice(0, 7);
  const [cancha, setCancha] = useState("");
  const [canchaHistorica, setCanchaHistorica] = useState<{ id: string; nombre: string }>();
  const [estado, setEstado] = useState("");
  const [revision, setRevision] = useState(0);
  const [revisionCatalogo, setRevisionCatalogo] = useState(0);
  const [catalogo, setCatalogo] = useState<Carga<CanchaAgenda[]>>();
  const [dia, setDia] = useState<Carga<ReservaOperativaItem[]> & { fecha: string }>();
  const [bloquear, setBloquear] = useState(false);
  const [seleccionLocal, setSeleccion] = useState<TurnoSeleccionado>();
  const reservaUrl = search.get("reserva");
  const seleccion = esUuidValido(reservaUrl) ? { id: reservaUrl, liberar: false } : seleccionLocal;
  const [mensaje, setMensaje] = useState("");
  const externa = search.get("nueva") === "externa";

  useEffect(() => {
    const actualizarHoy = () => setHoy(getTodayIsoDateLima());
    const timer = window.setInterval(actualizarHoy, 60_000);
    window.addEventListener("focus", actualizarHoy);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", actualizarHoy);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    listarCanchasAgenda(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setCatalogo({
            data: (data ?? []).filter((item) => item.activa),
            revision: revisionCatalogo,
          });
        }
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted && !isAbortError(err)) {
          setCatalogo({
            error: errorOperacion(err, "No se pudieron cargar las canchas."),
            revision: revisionCatalogo,
          });
        }
      });
    return () => controller.abort();
  }, [revisionCatalogo]);

  useEffect(() => {
    const controller = new AbortController();
    listarAgendaDiaria(fecha, controller.signal, true)
      .then((data) => {
        if (!controller.signal.aborted) setDia({ data, fecha, revision });
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted && !isAbortError(err)) {
          setDia({
            error: errorOperacion(err, "No se pudo cargar la agenda de esta fecha."),
            fecha,
            revision,
          });
        }
      });
    return () => controller.abort();
  }, [fecha, revision]);

  function cambiarExterna(abrir: boolean) {
    editarUrlAgenda((params) => {
      if (abrir) params.set("nueva", "externa");
      else params.delete("nueva");
    });
  }

  function navegar(diaNuevo: string) {
    if (!esFechaAgenda(diaNuevo)) return;
    editarUrlAgenda((params) => {
      if (diaNuevo === hoy) params.delete("fecha");
      else params.set("fecha", diaNuevo);
      params.delete("mes");
    });
    setMensaje("");
  }

  function verMes(mesNuevo: string) {
    editarUrlAgenda((params) => {
      if (mesNuevo === fecha.slice(0, 7)) params.delete("mes");
      else params.set("mes", mesNuevo);
    });
  }

  function cerrarDetalle() {
    setSeleccion(undefined);
    if (reservaUrl) editarUrlAgenda((params) => params.delete("reserva"));
  }

  function alternarFiltroEstado(siguiente: string) {
    setEstado((actual) => (actual === siguiente ? "" : siguiente));
  }

  const actualizar = () => setRevision((valor) => valor + 1);
  function actualizarAgenda() {
    actualizar();
    setRevisionCatalogo((valor) => valor + 1);
  }

  const canchas = catalogo?.data ?? [];
  const agendaActual = dia?.fecha === fecha && dia.revision === revision ? dia : undefined;
  const grupos = new Map(
    canchas.map(({ id, nombre }) => [id, { nombre, modalidad: "", turnos: [] as ReservaOperativaItem[] }])
  );
  for (const turno of agendaActual?.data ?? []) {
    const grupo = grupos.get(turno.cancha_id);
    if (grupo) {
      grupo.modalidad = turno.cancha_modalidad;
      grupo.turnos.push(turno);
    } else {
      grupos.set(turno.cancha_id, {
        nombre: turno.cancha_nombre,
        modalidad: turno.cancha_modalidad,
        turnos: [turno],
      });
    }
  }

  const filtro = cancha;
  const opciones = [...grupos].map(([id, grupo]) => ({ id, nombre: grupo.nombre }));
  if (canchaHistorica?.id === filtro && !grupos.has(filtro)) opciones.push(canchaHistorica);

  const turnos = (agendaActual?.data ?? []).filter((turno) => !filtro || turno.cancha_id === filtro);
  const reservas = turnos.filter((turno) => turno.origen !== "BLOQUEO_MANTENIMIENTO");
  const pendientes = reservas.filter((turno) => turno.estado === "POR_VALIDAR").length;
  const saldos = reservas.filter((turno) => saldoOperativo(turno) > 0).length;
  const inasistencias = reservas.filter((turno) => turno.estado === "NO_SHOW").length;
  const bloqueos = turnos.filter((turno) => turno.origen === "BLOQUEO_MANTENIMIENTO").length;

  const coincideEstado = (turno: ReservaOperativaItem) => {
    if (!estado) return true;
    if (estado === "bloqueos") return turno.origen === "BLOQUEO_MANTENIMIENTO";
    if (estado === "por_cobrar") return saldoOperativo(turno) > 0;
    return turno.origen !== "BLOQUEO_MANTENIMIENTO" && turno.estado === estado;
  };

  const lista = [...grupos]
    .filter(([id]) => !filtro || id === filtro)
    .map(([id, grupo]) => ({
      id,
      nombre: grupo.nombre,
      modalidad: grupo.modalidad,
      turnos: grupo.turnos.filter(coincideEstado),
    }))
    .filter((grupo) => grupo.turnos.length > 0);

  const cargandoCatalogo = catalogo?.revision !== revisionCatalogo;
  const errorCatalogo = !cargandoCatalogo && catalogo.error;
  const sinCanchas = !cargandoCatalogo && catalogo.data && !canchas.length;
  const estadosDisponibles = dueno
    ? (Object.keys(labelsEstadoReserva) as EstadoReservaDueno[])
    : ESTADOS_RECEPCION;

  return (
    <section aria-labelledby="agenda-titulo" className="space-y-4 text-[#0B2239]">
      <header className="flex flex-col gap-3 rounded-2xl border border-slate-200/85 bg-white p-4 sm:p-5 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <h1
            id="agenda-titulo"
            className="flex items-center gap-2.5 text-2xl font-extrabold tracking-tight text-[#0B2239] sm:text-3xl"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#EFF6FF] text-[#124696]">
              <CalendarDays className="size-5" aria-hidden="true" />
            </span>
            <span>{dueno ? "Agenda de la sede" : "Agenda diaria"}</span>
          </h1>
          <p className="mt-1 text-sm font-medium text-slate-600">
            Consulta turnos, llegadas y bloqueos · Hora de Lima (UTC−5)
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <button
            type="button"
            className={`${primario} px-2.5 sm:px-4`}
            disabled={!canchas.length || cargandoCatalogo}
            onClick={() => cambiarExterna(true)}
          >
            <Plus className="size-4 shrink-0" aria-hidden="true" />
            <span>Reserva externa</span>
          </button>
          <button
            type="button"
            className={`${secundario} px-2.5 sm:px-4`}
            disabled={!canchas.length || cargandoCatalogo}
            onClick={() => setBloquear(true)}
          >
            <Lock className="size-4 shrink-0" aria-hidden="true" />
            <span>Bloquear horario</span>
          </button>
        </div>
      </header>

      {mensaje && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-xl border border-[#16A34A]/35 bg-green-50 px-4 py-3 text-sm font-bold text-[#0B2239]"
        >
          <CircleCheck className="size-4 shrink-0 text-[#16A34A]" aria-hidden="true" />
          <span>{mensaje}</span>
        </p>
      )}
      {errorCatalogo && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-3">
          <p role="alert" className="text-sm font-semibold text-red-800">
            {errorCatalogo}
          </p>
          <button
            type="button"
            className={secundario}
            onClick={() => setRevisionCatalogo((valor) => valor + 1)}
          >
            Reintentar canchas
          </button>
        </div>
      )}

      <div
        className={`grid min-w-0 gap-4 ${
          dueno
            ? "md:grid-cols-[minmax(18.5rem,0.85fr)_minmax(0,1fr)] xl:grid-cols-[minmax(22rem,25rem)_minmax(0,1fr)]"
            : ""
        }`}
      >
        {dueno ? (
          <CalendarioAgenda
            mes={mes}
            hoy={hoy}
            fecha={fecha}
            cancha={filtro}
            revision={revision}
            elegirFecha={navegar}
            elegirMes={verMes}
          />
        ) : (
          <div className="space-y-1.5 rounded-2xl border border-slate-200 bg-white p-3.5">
            <label htmlFor="agenda-fecha" className="block text-sm font-bold">
              Fecha de consulta
            </label>
            <div className="grid grid-cols-[44px_auto_minmax(0,1fr)_44px] gap-1.5 sm:max-w-md">
              <button
                type="button"
                aria-label="Día anterior"
                className={`${secundario} px-0`}
                disabled={fecha === FECHA_MINIMA_AGENDA}
                onClick={() => navegar(desplazarDiaAgenda(fecha, -1))}
              >
                <ChevronLeft className="size-5" aria-hidden="true" />
              </button>
              <button type="button" className={`${secundario} px-3`} onClick={() => navegar(hoy)}>
                Hoy
              </button>
              <input
                id="agenda-fecha"
                type="date"
                min={FECHA_MINIMA_AGENDA}
                max={FECHA_MAXIMA_AGENDA}
                value={fecha}
                onChange={(event) => navegar(event.target.value)}
                className={`${campo} min-w-0 px-2 tabular-nums`}
              />
              <button
                type="button"
                aria-label="Día siguiente"
                className={`${secundario} px-0`}
                disabled={fecha === FECHA_MAXIMA_AGENDA}
                onClick={() => navegar(desplazarDiaAgenda(fecha, 1))}
              >
                <ChevronRight className="size-5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        <section
          id="agenda-turnos"
          tabIndex={-1}
          aria-labelledby="agenda-fecha-seleccionada"
          className="min-w-0 scroll-mt-20 self-start rounded-2xl border border-slate-200 bg-white focus-visible:outline-2 focus-visible:outline-[#124696] lg:scroll-mt-4"
        >
          <div className="space-y-3 border-b border-slate-200 p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <h2
                id="agenda-fecha-seleccionada"
                aria-live="polite"
                className="text-lg font-extrabold first-letter:uppercase sm:text-xl"
              >
                {etiquetaFechaAgenda(fecha)}
              </h2>
              <button
                type="button"
                className={`${secundario} px-3`}
                onClick={actualizarAgenda}
                disabled={!agendaActual}
              >
                <RefreshCw className="size-4" aria-hidden="true" />
                <span>Actualizar</span>
              </button>
            </div>

            {pendientes > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50/85 px-3.5 py-2.5 text-sm">
                <p className="font-bold text-amber-950">
                  {pendientes === 1
                    ? "1 solicitud pendiente de validación en esta fecha"
                    : `${pendientes} solicitudes pendientes de validación en esta fecha`}
                </p>
                <Link
                  href={`${VALIDAR_ROUTE}?fecha=${encodeURIComponent(fecha)}`}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 font-extrabold text-[#124696] hover:underline focus-visible:outline-2 focus-visible:outline-[#124696]"
                >
                  <span>Ir a Validar pagos</span>
                  <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                </Link>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div className="min-w-0 space-y-1">
                <label htmlFor="agenda-cancha" className="block text-xs font-bold text-slate-600">
                  Cancha
                </label>
                <select
                  id="agenda-cancha"
                  value={filtro}
                  className={campo}
                  onChange={(event) => {
                    const id = event.target.value;
                    setCancha(id);
                    setCanchaHistorica(opciones.find((opcion) => opcion.id === id));
                  }}
                >
                  <option value="">Todas las canchas</option>
                  {opciones.map(({ id, nombre }) => (
                    <option key={id} value={id}>
                      {nombre}
                    </option>
                  ))}
                </select>
              </div>
              <div className="min-w-0 space-y-1">
                <label htmlFor="agenda-estado" className="block text-xs font-bold text-slate-600">
                  Filtro
                </label>
                <select
                  id="agenda-estado"
                  value={estado}
                  className={campo}
                  onChange={(event) => setEstado(event.target.value)}
                >
                  <option value="">Todos los turnos</option>
                  <option value="por_cobrar">Con pago pendiente en cancha</option>
                  {estadosDisponibles.map((id) => (
                    <option key={id} value={id}>
                      {id === "NO_SHOW" ? "Inasistencias" : labelsEstadoReserva[id]}
                    </option>
                  ))}
                  <option value="bloqueos">Bloqueos</option>
                </select>
              </div>
            </div>

            {agendaActual?.data && (
              <div
                role="group"
                aria-label="Resumen rápido del día"
                className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 xl:grid-cols-5"
              >
                {[
                  { clave: "", etiqueta: "Reservas", valor: reservas.length, alerta: false },
                  { clave: "POR_VALIDAR", etiqueta: "Por validar", valor: pendientes, alerta: pendientes > 0 },
                  { clave: "por_cobrar", etiqueta: "Por cobrar", valor: saldos, alerta: saldos > 0 },
                  { clave: "NO_SHOW", etiqueta: "Inasistencias", valor: inasistencias, alerta: false },
                  { clave: "bloqueos", etiqueta: "Bloqueos", valor: bloqueos, alerta: false },
                ].map((item) => {
                  const activo = estado === item.clave;
                  return (
                    <button
                      key={item.etiqueta}
                      type="button"
                      aria-pressed={activo}
                      onClick={() => (item.clave === "" ? setEstado("") : alternarFiltroEstado(item.clave))}
                      className={`min-h-12 touch-manipulation rounded-xl border px-2 py-1.5 text-center tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-[#124696] ${
                        activo
                          ? "border-[#124696] bg-[#EFF6FF] text-[#0B2239]"
                          : "border-slate-200/80 bg-[#F7FAFC] text-[#0B2239] hover:border-slate-300"
                      }`}
                    >
                      <span className="block text-[11px] font-semibold text-slate-600">{item.etiqueta}</span>
                      <span className={`block text-base font-extrabold ${item.alerta ? "text-amber-900" : ""}`}>
                        {item.valor}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="space-y-4 p-3.5 sm:p-4">
            {!agendaActual && (
              <p role="status" className="text-sm font-semibold text-slate-600">
                Cargando turnos del día…
              </p>
            )}
            {agendaActual?.error && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3">
                <p role="alert" className="mb-2 text-sm font-semibold text-red-800">
                  {agendaActual.error}
                </p>
                <button type="button" className={secundario} onClick={actualizar}>
                  Reintentar turnos
                </button>
              </div>
            )}
            {agendaActual?.data && lista.length === 0 && (
              <div className="space-y-2.5 rounded-xl border border-dashed border-slate-300 bg-[#F7FAFC]/60 px-4 py-7 text-center">
                <CalendarDays aria-hidden="true" className="mx-auto size-6 text-slate-500" />
                <p className="text-sm font-bold text-[#0B2239]">
                  {sinCanchas && !turnos.length
                    ? "La sede no tiene canchas activas."
                    : filtro || estado
                      ? "No hay turnos que coincidan con el filtro seleccionado."
                      : "No hay reservas ni bloqueos para esta fecha."}
                </p>
                {(filtro || estado) && (
                  <button
                    type="button"
                    className={secundario}
                    onClick={() => {
                      setCancha("");
                      setEstado("");
                    }}
                  >
                    Limpiar filtros
                  </button>
                )}
                {dueno && sinCanchas && (
                  <Link href="/dueno/config" className={secundario}>
                    Configurar canchas
                  </Link>
                )}
              </div>
            )}
            {lista.map(({ id, nombre, modalidad, turnos }) => (
              <section key={id} aria-labelledby={`cancha-${id}`} className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-baseline gap-x-2 border-b border-slate-200 pb-1.5">
                  <h3 id={`cancha-${id}`} className="break-words font-extrabold text-[#0B2239]">
                    {nombre}
                  </h3>
                  {modalidad && (
                    <span className="text-xs font-semibold text-slate-600">
                      {formatModalidadLabel(modalidad)}
                    </span>
                  )}
                </div>
                <ul className="space-y-2">
                  {turnos.map((turno) => (
                    <TurnoAgenda key={turno.id} turno={turno} dueno={dueno} abrir={setSeleccion} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </section>
      </div>

      {(externa || bloquear) && catalogo && (
        <AltaAgenda
          key={externa ? "externa" : "bloqueo"}
          tipo={externa ? "externa" : "bloqueo"}
          canchas={canchas}
          cancha={filtro}
          fecha={fecha}
          actualizar={actualizar}
          cerrar={() => {
            cambiarExterna(false);
            setBloquear(false);
          }}
          completar={(diaCreado, canchaCreada, avisoTexto) => {
            navegar(diaCreado);
            if (filtro) {
              setCancha(canchaCreada);
              setCanchaHistorica(canchas.find(({ id }) => id === canchaCreada));
            }
            setEstado("");
            cambiarExterna(false);
            setBloquear(false);
            setMensaje(avisoTexto);
            actualizar();
          }}
        />
      )}
      {seleccion && (
        <DetalleAgenda
          key={seleccion.id}
          id={seleccion.id}
          dueno={dueno}
          liberar={seleccion.liberar}
          cerrar={cerrarDetalle}
          actualizar={actualizar}
          completar={(avisoTexto) => {
            cerrarDetalle();
            setMensaje(avisoTexto);
            actualizar();
          }}
        />
      )}
    </section>
  );
}
