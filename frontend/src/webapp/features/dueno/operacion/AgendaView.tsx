"use client";

import { CalendarDays, ChevronLeft, ChevronRight, CircleCheck, Clock3, Lock, Plus, RefreshCw } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { listarAgendaDiaria, listarCanchasAgenda } from "@/webapp/api/reservasOperacion";
import { useAuth } from "@/webapp/features/auth/AuthContext";
import { formatSoles, formatTimeLima, getTodayIsoDateLima } from "@/webapp/lib/peruFormat";
import { isAbortError } from "@/webapp/types/api";
import type { CanchaAgenda, ReservaOperativaItem } from "@/webapp/types/reservasOperacion";
import { AltaAgenda } from "./AltaAgenda";
import { DetalleAgenda } from "./DetalleAgenda";
import { moverFechaAgenda } from "./agendaUI";
import { campo, errorOperacion, labelsEstadoReserva, primario, saldoPorCobrar, secundario } from "./reservasUI";

type TurnoSeleccionado = { id: string; liberar: boolean };
type Carga<T> = { revision: number; data?: T; error?: string };

function TurnoAgenda({ turno, dueno, abrir }: {
  turno: ReservaOperativaItem;
  dueno: boolean;
  abrir: (turno: TurnoSeleccionado) => void;
}) {
  const bloqueo = turno.origen === "BLOQUEO_MANTENIMIENTO";
  const validar = turno.estado === "POR_VALIDAR";
  const confirmada = turno.estado === "CONFIRMADA";
  const completada = turno.estado === "COMPLETADA";
  const saldo = !bloqueo && (confirmada || (completada && turno.checkin_at)) ? saldoPorCobrar(turno) : 0;
  const estado = bloqueo ? (confirmada ? "Bloqueo activo" : "Bloqueo liberado") : labelsEstadoReserva[turno.estado];
  const titulo = bloqueo ? turno.motivo_bloqueo || "Horario bloqueado"
    : turno.cliente_externo_nombre || turno.jugador_nombre || "Nombre sin registrar";
  const marcado = bloqueo ? "border-l-slate-500 bg-slate-50"
    : validar ? "border-l-[#F59E0B] bg-amber-50"
      : completada ? "border-l-[#16A34A] bg-green-50"
        : confirmada ? "border-l-[#124696] bg-blue-50"
          : ["CANCELADA", "NO_SHOW", "RECHAZADA"].includes(turno.estado) ? "border-l-red-600 bg-red-50" : "border-l-slate-400 bg-white";
  const Icono = bloqueo ? Lock : completada ? CircleCheck : Clock3;
  const fin = getTodayIsoDateLima(new Date(turno.inicio)) !== getTodayIsoDateLima(new Date(turno.fin))
    && formatTimeLima(turno.fin) === "00:00" ? "24:00" : formatTimeLima(turno.fin);

  return (
    <li className={`min-w-0 overflow-hidden rounded-xl border border-slate-200 border-l-4 ${marcado}`}>
      <button type="button" onClick={() => abrir({ id: turno.id, liberar: false })}
        className="block min-h-11 w-full space-y-1.5 px-3 py-3 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#124696] hover:bg-white/65">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-base font-extrabold tabular-nums">
          <Icono aria-hidden="true" className="size-4 shrink-0" />
          {formatTimeLima(turno.inicio)}–{fin}
        </span>
        <span className="block break-words text-sm font-bold">{titulo}</span>
        <span className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
          <span className={`rounded-full border border-current px-2 py-0.5 ${validar ? "text-amber-900" : "text-slate-800"}`}>{estado}</span>
          {!bloqueo && <span className="rounded-full bg-white px-2 py-0.5 text-slate-700">{turno.origen === "EXTERNA" ? "Externa" : "App"}</span>}
        </span>
        {validar && <span className="block text-sm font-bold text-[#124696] underline">Revisar comprobante</span>}
        {saldo > 0 && <span className="inline-block rounded-md bg-amber-100 px-2 py-1 text-xs font-bold tabular-nums text-amber-950">Por cobrar {formatSoles(saldo)}</span>}
      </button>
      {dueno && bloqueo && confirmada && (
        <div className="px-3 pb-3">
          <button type="button" className={secundario} onClick={() => abrir({ id: turno.id, liberar: true })}>Liberar horario</button>
        </div>
      )}
    </li>
  );
}

export function AgendaView() {
  const { user } = useAuth();
  const dueno = user?.rol === "DUENO";
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [fecha, setFecha] = useState(getTodayIsoDateLima);
  const [cancha, setCancha] = useState("");
  const [revision, setRevision] = useState(0);
  const [catalogo, setCatalogo] = useState<Carga<CanchaAgenda[]>>();
  const [dia, setDia] = useState<Carga<ReservaOperativaItem[]> & { fecha: string }>();
  const [bloquear, setBloquear] = useState(false);
  const [seleccion, setSeleccion] = useState<TurnoSeleccionado>();
  const [mensaje, setMensaje] = useState("");
  const externa = search.get("nueva") === "externa";

  function cambiarExterna(abrir: boolean) {
    const params = new URLSearchParams(search.toString());
    if (abrir) {
      params.set("nueva", "externa");
    } else {
      params.delete("nueva");
    }
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  useEffect(() => {
    const controller = new AbortController();
    listarCanchasAgenda(controller.signal).then((data) => {
      if (!controller.signal.aborted) setCatalogo({ data: (data ?? []).filter((item) => item.activa), revision });
    }).catch((err: unknown) => {
      if (!controller.signal.aborted && !isAbortError(err)) {
        setCatalogo({ error: errorOperacion(err, "No se pudieron cargar las canchas."), revision });
      }
    });
    return () => controller.abort();
  }, [revision]);

  useEffect(() => {
    const controller = new AbortController();
    listarAgendaDiaria(fecha, controller.signal).then((data) => {
      if (!controller.signal.aborted) setDia({ data, fecha, revision });
    }).catch((err: unknown) => {
      if (!controller.signal.aborted && !isAbortError(err)) {
        setDia({ error: errorOperacion(err, "No se pudo cargar la agenda de esta fecha."), fecha, revision });
      }
    });
    return () => controller.abort();
  }, [fecha, revision]);

  const canchas = catalogo?.data ?? [];
  const agendaActual = dia?.fecha === fecha && dia.revision === revision ? dia : undefined;
  const turnos = agendaActual?.data ?? [];
  const grupos = new Map(canchas.map(({ id, nombre }) => [id, { nombre, turnos: [] as ReservaOperativaItem[] }]));
  for (const turno of turnos) {
    const grupo = grupos.get(turno.cancha_id);
    if (grupo) grupo.turnos.push(turno);
    else grupos.set(turno.cancha_id, { nombre: turno.cancha_nombre, turnos: [turno] });
  }
  const filtro = grupos.has(cancha) ? cancha : "";
  const visibles = filtro ? turnos.filter((turno) => turno.cancha_id === filtro) : turnos;
  const bloqueos = visibles.filter((turno) => turno.origen === "BLOQUEO_MANTENIMIENTO");
  const cargando = !agendaActual || catalogo?.revision !== revision;
  const actualizar = () => setRevision((valor) => valor + 1);
  const error = agendaActual?.error || (catalogo?.revision === revision && catalogo.error);
  const fechaMinima = "0001-01-01";
  const fechaMaxima = "9999-12-30";

  function navegar(diaNuevo: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(diaNuevo) || diaNuevo < fechaMinima || diaNuevo > fechaMaxima) return;
    setFecha(diaNuevo);
    setMensaje("");
  }

  return (
    <section aria-labelledby="agenda-titulo" className="space-y-5 text-[#0B2239]">
      <header className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-4 bg-[#0B2239] p-4 text-white sm:p-6 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <h1 id="agenda-titulo" className="flex items-center gap-2 text-2xl font-extrabold tracking-tight sm:text-3xl">
              <CalendarDays className="size-6" aria-hidden="true" /> Agenda diaria
            </h1>
            <p className="mt-1 text-sm font-medium text-slate-200">Hora de Lima (UTC−5)</p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <button type="button" className={`${primario} px-2 ring-1 ring-inset ring-white/35 sm:px-4`} disabled={!canchas.length}
              onClick={() => cambiarExterna(true)}><Plus className="size-4 shrink-0" aria-hidden="true" /> Reserva externa</button>
            <button type="button" className={`${secundario} px-2 sm:px-4`} disabled={!canchas.length}
              onClick={() => setBloquear(true)}><Lock className="size-4 shrink-0" aria-hidden="true" /> Bloquear horario</button>
          </div>
        </div>

        <div className="space-y-4 p-4 sm:p-6">
          <div className="grid gap-3 md:grid-cols-[minmax(19rem,1fr)_minmax(12rem,1fr)_auto] md:items-end">
            <div className="min-w-0 space-y-1">
              <label htmlFor="agenda-fecha" className="block text-sm font-bold">Fecha de la agenda</label>
              <div className="grid grid-cols-[44px_auto_minmax(0,1fr)_44px] gap-1.5 sm:max-w-md">
                <button type="button" aria-label="Día anterior" className={`${secundario} px-0`} disabled={fecha === fechaMinima}
                  onClick={() => navegar(moverFechaAgenda(fecha, -1))}><ChevronLeft className="size-5" aria-hidden="true" /></button>
                <button type="button" className={`${secundario} px-3`} onClick={() => navegar(getTodayIsoDateLima())}>Hoy</button>
                <input id="agenda-fecha" type="date" min={fechaMinima} max={fechaMaxima} value={fecha}
                  onChange={(event) => navegar(event.target.value)} className={`${campo} min-w-0 px-2 tabular-nums`} />
                <button type="button" aria-label="Día siguiente" className={`${secundario} px-0`} disabled={fecha === fechaMaxima}
                  onClick={() => navegar(moverFechaAgenda(fecha, 1))}><ChevronRight className="size-5" aria-hidden="true" /></button>
              </div>
            </div>
            <label className="block min-w-0 space-y-1 text-sm font-bold">
              <span>Cancha</span>
              <select value={filtro} className={campo} onChange={(event) => setCancha(event.target.value)}>
                <option value="">Todas las canchas</option>
                {[...grupos].map(([id, grupo]) => <option key={id} value={id}>{grupo.nombre}</option>)}
              </select>
            </label>
            <button type="button" className={`${secundario} justify-self-start`} onClick={actualizar} disabled={cargando}>
              <RefreshCw className="size-4" aria-hidden="true" /> Actualizar
            </button>
          </div>
          {agendaActual?.data && (
            <dl className="grid grid-cols-3 divide-x divide-slate-200 rounded-xl border border-slate-200 bg-slate-50 text-center tabular-nums">
              <div className="px-1 py-2"><dt className="text-xs font-semibold">Reservas</dt><dd className="text-xl font-extrabold">{visibles.length - bloqueos.length}</dd></div>
              <div className="px-1 py-2"><dt className="text-xs font-semibold">Por validar</dt><dd className="text-xl font-extrabold text-amber-900">{visibles.filter(({ estado }) => estado === "POR_VALIDAR").length}</dd></div>
              <div className="px-1 py-2"><dt className="text-xs font-semibold">Bloqueos activos</dt><dd className="text-xl font-extrabold">{bloqueos.filter(({ estado }) => estado === "CONFIRMADA").length}</dd></div>
            </dl>
          )}
          {!dueno && <p className="text-sm text-slate-700">La vista de recepción muestra reservas y bloqueos activos.</p>}
        </div>
      </header>

      {mensaje && <p role="status" className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-bold">{mensaje}</p>}
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">{error}</p>}
      {cargando && <p role="status" className="text-sm font-semibold text-slate-700">Cargando agenda…</p>}
      {!cargando && agendaActual?.data && (visibles.length === 0 || (canchas.length === 0 && catalogo?.data)) && (
        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-5">
          <p className="font-bold">{canchas.length === 0 && catalogo?.data ? "La sede no tiene canchas activas." : "No hay reservas ni bloqueos para esta fecha."}</p>
          {dueno && canchas.length === 0 && catalogo?.data && <Link href="/dueno/config" className={secundario}>Configurar canchas</Link>}
        </div>
      )}
      {visibles.length > 0 && (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 2xl:grid-cols-3">
          {[...grupos].filter(([id]) => !filtro || id === filtro).map(([id, grupo]) => (
            <section key={id} aria-labelledby={`cancha-${id}`} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4">
              <h2 id={`cancha-${id}`} className="mb-3 break-words text-lg font-extrabold">{grupo.nombre}</h2>
              {grupo.turnos.length ? (
                <ul className="space-y-2">{grupo.turnos.map((turno) => <TurnoAgenda key={turno.id} turno={turno} dueno={dueno} abrir={setSeleccion} />)}</ul>
              ) : <p className="text-sm text-slate-700">Sin turnos registrados.</p>}
            </section>
          ))}
        </div>
      )}

      {(externa || bloquear) && catalogo && (
        <AltaAgenda key={externa ? "externa" : "bloqueo"} tipo={externa ? "externa" : "bloqueo"}
          canchas={canchas} cancha={filtro} fecha={fecha} actualizar={actualizar}
          cerrar={() => { cambiarExterna(false); setBloquear(false); }}
          completar={(diaCreado, canchaCreada, aviso) => {
            setFecha(diaCreado);
            setCancha(filtro && filtro !== canchaCreada ? canchaCreada : filtro);
            cambiarExterna(false);
            setBloquear(false);
            setMensaje(aviso);
            actualizar();
          }} />
      )}
      {seleccion && (
        <DetalleAgenda key={seleccion.id} id={seleccion.id} dueno={dueno} liberar={seleccion.liberar}
          cerrar={() => setSeleccion(undefined)} actualizar={actualizar}
          completar={(aviso) => { setSeleccion(undefined); setMensaje(aviso); actualizar(); }} />
      )}
    </section>
  );
}
