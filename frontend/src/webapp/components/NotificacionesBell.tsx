"use client";

import {
  Archive, ArrowRight, Bell, CalendarDays, Check, CheckCheck, ChevronDown,
  CircleAlert, ClipboardCheck, CreditCard, Ellipsis, RefreshCw, Undo2,
  Volume2, VolumeX,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { esUuidValido } from "@/webapp/api/jugador";
import { getCachedData, setCachedData, subscribeCache } from "@/webapp/api/cache";
import {
  actualizarBandeja, actualizarNotificacion, actualizarNotificacionesSeleccionadas, invalidarBandeja, listarNotificaciones,
  resolverDestinoNotificacion,
} from "@/webapp/api/notificaciones";
import { getSessionScope } from "@/webapp/api/storage";
import { seguirNotificaciones, type ContadorBandeja, type EstadoBandeja } from "@/webapp/api/seguimientoNotificaciones";
import { useSwrResource } from "@/webapp/api/useSwrResource";
import { MobileSheet } from "@/webapp/components/MobileSheet";
import { useAuth } from "@/webapp/features/auth/AuthContext";
import { formatTimeLima, getTodayIsoDateLima } from "@/webapp/lib/peruFormat";
import { cambiarPreferenciaSonido, estadoSonido, probarSonido, suscribirSonido } from "@/webapp/lib/sonidoNotificaciones";
import { ApiClientError, isAbortError } from "@/webapp/types/api";
import type { UserRole } from "@/webapp/types/auth";
import type { AccionBandeja, AccionNotificacion, NotificacionItem, VistaNotificaciones } from "@/webapp/types/notificaciones";

interface NotificacionesBellProps {
  variant?: "light" | "dark";
  onlyRoles?: readonly UserRole[];
  activeComplejoId?: string;
  sedeNombre?: string;
}

const vistas: Record<VistaNotificaciones, string> = {
  sin_leer: "Sin leer",
  todas: "Todas",
  archivadas: "Archivadas",
};

const acciones = {
  leer: { texto: "Marcar como leída", exito: "Marcada como leída.", Icon: Check },
  archivar: { texto: "Archivar", exito: "Notificación archivada.", Icon: Archive },
  restaurar: { texto: "Restaurar a la bandeja", exito: "Notificación restaurada.", Icon: Undo2 },
};

const vacios = {
  sin_leer: ["Estás al día", "Los avisos nuevos aparecerán aquí."],
  todas: ["Tu bandeja está vacía", "Aquí verás los avisos de tu actividad."],
  archivadas: ["Aún no hay avisos archivados", "Puedes recuperar los avisos que archives desde esta vista."],
};

const fechaGrupo = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima", day: "numeric", month: "long", year: "numeric",
});
const foco = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696]";
const boton = `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold text-[#124696] hover:bg-blue-50 disabled:opacity-50 ${foco}`;

function iconoNotificacion(tipo: string) {
  switch (tipo) {
    case "COMPROBANTE_POR_VALIDAR":
    case "RESERVA_POR_VALIDAR":
    case "RESERVA_SLA_VALIDACION":
      return ClipboardCheck;
    case "RESERVA_CONFIRMADA":
    case "LLEGADA_REGISTRADA":
      return Check;
    case "COBRO_EN_CANCHA_REGISTRADO":
    case "COBRO_EN_CANCHA_PENDIENTE":
    case "SUSCRIPCION_VENCIDA":
    case "SUSCRIPCION_POR_VENCER":
      return CreditCard;
    default:
      return CalendarDays;
  }
}

function agruparPorDia(items: NotificacionItem[]) {
  const hoy = getTodayIsoDateLima();
  const ayer = getTodayIsoDateLima(new Date(Date.now() - 86_400_000));
  const grupos = new Map<string, { titulo: string; items: NotificacionItem[] }>();
  for (const item of items) {
    const fecha = new Date(item.created_at);
    const dia = getTodayIsoDateLima(fecha);
    const grupo = grupos.get(dia);
    if (grupo) grupo.items.push(item);
    else grupos.set(dia, { titulo: dia === hoy ? "Hoy" : dia === ayer ? "Ayer" : fechaGrupo.format(fecha), items: [item] });
  }
  return grupos;
}

export function NotificacionesBell({ variant = "light", onlyRoles, activeComplejoId, sedeNombre }: NotificacionesBellProps) {
  const { user, status } = useAuth();
  if (status !== "authenticated" || !user?.activo || (onlyRoles && !onlyRoles.includes(user.rol))) return null;

  const recepcion = user.rol === "RECEPCIONISTA";
  const complejoId = recepcion ? user.complejo_id ?? undefined : activeComplejoId;
  if ((recepcion || user.rol === "DUENO") && !esUuidValido(complejoId)) return null;

  const scope = getSessionScope();
  const baseKey = `notificaciones:bandeja:${scope}:${user.id}:${user.rol}:${complejoId ?? "cuenta"}:`;
  return (
    <Bandeja key={baseKey} baseKey={baseKey} scope={scope} cuentaId={user.id} rol={user.rol}
      complejoId={complejoId} sedeNombre={recepcion ? user.complejo_nombre || "Recepción" : sedeNombre} variant={variant} />
  );
}

function PreferenciaSonora({ cuentaId }: { cuentaId: string }) {
  const suscribir = useCallback((listener: () => void) => suscribirSonido(cuentaId, listener), [cuentaId]);
  const leer = useCallback(() => estadoSonido(cuentaId), [cuentaId]);
  const estado = useSyncExternalStore(suscribir, leer, () => "silenciado" as const);
  const [prueba, setPrueba] = useState("");
  const activo = estado !== "silenciado";
  const Icono = activo ? Volume2 : VolumeX;
  const texto = {
    silenciado: "Silenciado",
    pendiente: "Activa el audio con Probar",
    activado: "Activado",
    "no-disponible": "Alertas sonoras no disponibles",
  }[estado];

  return (
    <div className="border-b border-slate-200 px-4 py-2 sm:px-5">
      <div className="flex items-center justify-between gap-2">
        <button type="button" role="switch" aria-label="Alertas sonoras" aria-checked={activo}
          className={`${boton} justify-start px-2 text-left`}
          onClick={() => {
            setPrueba("");
            cambiarPreferenciaSonido(cuentaId, !activo);
          }}>
          <Icono size={18} className="shrink-0" aria-hidden="true" />
          <span>
            <span className="block text-[#0B2239]">Alertas sonoras</span>
            <span className="block text-xs font-medium text-slate-600">{texto}</span>
          </span>
        </button>
        <button type="button" aria-label="Probar sonido" className={boton} onClick={async () => {
          setPrueba("");
          const resultado = await probarSonido(cuentaId);
          setPrueba(resultado ? "Sonido de prueba reproducido." : "No se pudo reproducir el sonido.");
        }}>Probar</button>
      </div>
      <p role="status" className={prueba && prueba !== "Sonido de prueba reproducido." ? "px-2 text-xs text-slate-600" : "sr-only"}>
        {prueba}
      </p>
    </div>
  );
}

function Bandeja({ baseKey, scope, cuentaId, rol, complejoId, sedeNombre, variant }: {
  baseKey: string;
  scope: number;
  cuentaId: string;
  rol: UserRole;
  complejoId?: string;
  sedeNombre?: string;
  variant: "light" | "dark";
}) {
  const [open, setOpen] = useState(false);
  const [vista, setVista] = useState<VistaNotificaciones>("sin_leer");
  const [menu, setMenu] = useState<string>();
  const [confirmarArchivo, setConfirmarArchivo] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [seleccion, setSeleccion] = useState<ReadonlySet<string>>(() => new Set());
  const [mensaje, setMensaje] = useState("");
  const [errorAccion, setErrorAccion] = useState("");
  const [extras, setExtras] = useState<{ key: string; items: NotificacionItem[]; siguiente?: string }>();
  const [cargandoMas, setCargandoMas] = useState(false);
  const accionRef = useRef<AbortController | null>(null);
  const paginaRef = useRef<AbortController | null>(null);
  const controlVista = useRef<HTMLButtonElement>(null);
  const revisionVista = useRef<string | undefined>(undefined);

  const contadorKey = `${baseKey}contador`;
  const suscribir = useCallback((listener: () => void) => subscribeCache(contadorKey, listener), [contadorKey]);
  const leerContador = useCallback(() => getCachedData<ContadorBandeja>(contadorKey)?.total ?? 0, [contadorKey]);
  const contador = useSyncExternalStore(suscribir, leerContador, () => 0);
  const estadoKey = `${baseKey}estado`;
  const suscribirEstado = useCallback((listener: () => void) => subscribeCache(estadoKey, listener), [estadoKey]);
  const leerEstado = useCallback(() => getCachedData<EstadoBandeja>(estadoKey), [estadoKey]);
  const estado = useSyncExternalStore(suscribirEstado, leerEstado, () => undefined);
  const pageKey = `${baseKey}lista:${vista}`;
  const fetcher = useCallback(async (signal: AbortSignal) => {
    const res = await listarNotificaciones({ vista, complejoId }, signal);
    signal.throwIfAborted();
    if (scope === getSessionScope()) {
      const actual = getCachedData<{ corte: string }>(contadorKey);
      if (!actual || Date.parse(res.corte) >= Date.parse(actual.corte)) {
        setCachedData(contadorKey, { total: res.total_no_leidas, corte: res.corte });
      }
    }
    return res;
  }, [complejoId, contadorKey, scope, vista]);
  const { data, error, isLoading, isValidating, revalidate } = useSwrResource(pageKey, fetcher, { enabled: open });

  useEffect(() => () => {
    accionRef.current?.abort();
    paginaRef.current?.abort();
  }, []);

  useEffect(() => seguirNotificaciones(baseKey, scope, cuentaId, complejoId), [baseKey, scope, cuentaId, complejoId]);

  useEffect(() => {
    if (!open || !estado || estado.revision === revisionVista.current || isLoading || isValidating
      || ocupado || seleccion.size || confirmarArchivo || cargandoMas || menu) return;
    revisionVista.current = estado.revision;
    if (!data || Date.parse(estado.corte) > Date.parse(data.corte)) void revalidate();
  }, [open, estado, data, isLoading, isValidating, ocupado, seleccion, confirmarArchivo, cargandoMas, menu, revalidate]);

  // Comparte la preferencia y el contexto de audio aunque la bandeja esté cerrada.
  useEffect(() => suscribirSonido(cuentaId, () => undefined), [cuentaId]);

  const extraKey = `${pageKey}:${data?.corte}`;
  const paginaExtra = extras?.key === extraKey ? extras : undefined;
  const apiAnterior = error?.code === "NOTIFICACIONES_API_ANTERIOR";
  const accesoDenegado = rol === "RECEPCIONISTA" && (error?.status === 401 || error?.status === 403);
  const bandejaNoDisponible = apiAnterior || accesoDenegado;
  const items = bandejaNoDisponible ? [] : paginaExtra ? [...(data?.items ?? []), ...paginaExtra.items] : (data?.items ?? []);
  const siguiente = bandejaNoDisponible ? undefined : paginaExtra ? paginaExtra.siguiente : data?.siguiente;
  const cargadasSeleccionadas = items.filter(({ id }) => seleccion.has(id)).length;
  const todasCargadas = items.length > 0 && cargadasSeleccionadas === items.length;
  const seleccionando = seleccion.size > 0;

  function marcarSeleccion(ids: string[], marcar: boolean) {
    setSeleccion((anterior) => {
      const siguiente = new Set(anterior);
      for (const id of ids) {
        if (marcar) siguiente.add(id);
        else siguiente.delete(id);
      }
      return siguiente;
    });
    setMenu(undefined);
    setConfirmarArchivo(false);
    setErrorAccion("");
    setMensaje("");
  }

  function reiniciarVista() {
    paginaRef.current?.abort();
    paginaRef.current = null;
    setCargandoMas(false);
    setExtras(undefined);
    setMenu(undefined);
    setConfirmarArchivo(false);
    setErrorAccion("");
    setMensaje("");
  }

  function abrir() {
    reiniciarVista();
    revisionVista.current = estado?.revision;
    setVista("sin_leer");
    setSeleccion(new Set());
    setOpen(true);
  }

  function cerrar() {
    if (accionRef.current) return;
    reiniciarVista();
    setSeleccion(new Set());
    setOpen(false);
  }

  async function cargarMas() {
    if (!siguiente || paginaRef.current || accionRef.current) return;
    const controller = new AbortController();
    paginaRef.current = controller;
    setCargandoMas(true);
    setErrorAccion("");
    try {
      const res = await listarNotificaciones({ vista, complejoId, antes: siguiente }, controller.signal);
      if (controller.signal.aborted || scope !== getSessionScope()) return;
      const conocidos = new Set(items.map((item) => item.id));
      setExtras({
        key: extraKey,
        items: [...(paginaExtra?.items ?? []), ...res.items.filter((item) => !conocidos.has(item.id))],
        siguiente: res.siguiente,
      });
    } catch (err) {
      if (!controller.signal.aborted && !isAbortError(err)) setErrorAccion("No pudimos cargar más avisos. Inténtalo de nuevo.");
    } finally {
      if (paginaRef.current === controller) {
        paginaRef.current = null;
        setCargandoMas(false);
      }
    }
  }

  async function ejecutar(tarea: (signal: AbortSignal) => Promise<string>) {
    if (accionRef.current || scope !== getSessionScope()) return;
    paginaRef.current?.abort();
    paginaRef.current = null;
    setCargandoMas(false);
    setMenu(undefined);
    setConfirmarArchivo(false);
    setErrorAccion("");
    setMensaje("");
    const controller = new AbortController();
    accionRef.current = controller;
    setOcupado(true);
    controlVista.current?.focus({ preventScroll: true });
    try {
      const exito = await tarea(controller.signal);
      if (!controller.signal.aborted && scope === getSessionScope()) setMensaje(exito);
    } catch (err) {
      if (!controller.signal.aborted && !isAbortError(err)) {
        if (err instanceof ApiClientError && err.code === "NOT_FOUND") {
          setErrorAccion("No pudimos guardar el cambio. La API no ofrece esta acción. Actualiza la API e inténtalo de nuevo.");
        } else if (err instanceof ApiClientError && err.code === "NOTIFICACION_NOT_FOUND") {
          setErrorAccion("Ese aviso ya no está disponible en esta bandeja.");
        } else {
          setErrorAccion("No pudimos guardar el cambio. Inténtalo de nuevo.");
        }
      }
    } finally {
      if (!controller.signal.aborted && scope === getSessionScope()) {
        invalidarBandeja(baseKey);
        accionRef.current = null;
        setOcupado(false);
      }
    }
  }

  function cambiarSeleccion(accion: AccionNotificacion) {
    const ids = [...seleccion];
    if (ids.length === 0 || bandejaNoDisponible) return;
    void ejecutar(async (signal) => {
      const { procesadas, omitidas } = await actualizarNotificacionesSeleccionadas(ids, accion, complejoId, signal);
      if (signal.aborted || scope !== getSessionScope()) return "";
      setSeleccion(new Set());
      if (omitidas > 0) {
        setErrorAccion(omitidas === 1 ? "1 aviso ya no está disponible en esta bandeja." : `${omitidas} avisos ya no están disponibles en esta bandeja.`);
      }
      if (procesadas === 0) return "";
      if (procesadas === 1) return acciones[accion].exito;
      if (accion === "leer") return `${procesadas} avisos marcados como leídos.`;
      return accion === "archivar" ? `${procesadas} avisos archivados.` : `${procesadas} avisos restaurados.`;
    });
  }

  function cambiarItem(item: NotificacionItem, accion: AccionNotificacion) {
    void ejecutar(async (signal) => {
      await actualizarNotificacion(item.id, accion, complejoId, signal);
      return acciones[accion].exito;
    });
  }

  function leerAlNavegar(item: NotificacionItem) {
    if (item.leida || scope !== getSessionScope()) return;
    // El destino se abre de inmediato. Una lectura fallida sigue pendiente en el servidor.
    void actualizarNotificacion(item.id, "leer", complejoId, AbortSignal.timeout(5_000))
      .catch(() => undefined)
      .finally(() => {
        if (scope === getSessionScope()) invalidarBandeja(baseKey);
      });
  }

  function cambiarBandeja(accion: AccionBandeja) {
    if (!data?.corte || isValidating) return;
    void ejecutar(async (signal) => {
      const res = await actualizarBandeja(accion, data.corte, complejoId, signal);
      const total = res.marcadas_leidas ?? res.archivadas ?? 0;
      if (total === 0) return "La bandeja ya está al día.";
      if (accion === "leer-todas") return total === 1 ? "1 notificación marcada como leída." : `${total} notificaciones marcadas como leídas.`;
      return total === 1 ? "1 notificación archivada." : `${total} notificaciones archivadas.`;
    });
  }

  const ariaBell = contador ? `Notificaciones, ${contador} sin leer` : "Notificaciones";
  const limite = complejoId ? "de esta sede" : "de tu cuenta";
  const [tituloVacio, textoVacio] = vacios[vista];
  const puedeLeer = !bandejaNoDisponible && vista !== "archivadas" && contador > 0;
  const puedeArchivar = !bandejaNoDisponible && vista === "todas" && Boolean(data?.total_leidas_activas);
  const accionArchivo = vista === "archivadas" ? "restaurar" : "archivar";
  const IconoArchivo = acciones[accionArchivo].Icon;

  return (
    <>
      <button type="button" onClick={abrir} aria-label={ariaBell} title={ariaBell} aria-haspopup="dialog" aria-expanded={open}
        className={`relative inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl border transition-colors ${foco} ${variant === "dark"
          ? "border-white/15 bg-white/5 text-slate-100 hover:bg-white/15"
          : "border-slate-200 bg-white text-[#0B2239] hover:bg-slate-50"}`}>
        <Bell className="size-[18px]" aria-hidden="true" />
        {contador > 0 && (
          <span aria-hidden="true" className={`absolute -top-1 -right-1 min-w-5 rounded-full bg-[#124696] px-1 py-0.5 text-center text-[11px] leading-none font-bold text-white ring-2 ${variant === "dark" ? "ring-[#0B2239]" : "ring-white"}`}>
            {contador > 99 ? "99+" : contador}
          </span>
        )}
      </button>

      <MobileSheet open={open} onClose={cerrar} busy={ocupado} trapFocus title="Notificaciones"
        subtitle={complejoId ? (sedeNombre || "Sede activa") : undefined}
        desktopMaxWidthClass="md:max-w-[29rem]"
        headerExtra={contador > 0 ? <span className="rounded-full bg-blue-50 px-2 py-1 text-xs font-semibold text-[#124696]">{contador} sin leer</span> : undefined}>
        <PreferenciaSonora cuentaId={cuentaId} />
        <div className="sticky top-0 z-10 space-y-2 border-b border-slate-200 bg-white px-4 pt-3 pb-2 sm:px-5">
          <div role="group" aria-label="Vista de notificaciones" className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
            {(Object.keys(vistas) as VistaNotificaciones[]).map((opcion) => (
              <button key={opcion} ref={opcion === vista ? controlVista : undefined} type="button"
                aria-pressed={vista === opcion} aria-label={opcion === "todas" ? "Todas las activas" : undefined}
                disabled={ocupado} onClick={() => {
                  if (vista === opcion) return;
                  reiniciarVista();
                  revisionVista.current = estado?.revision;
                  setSeleccion(new Set());
                  setVista(opcion);
                }}
                className={`min-h-11 rounded-lg px-1 text-sm transition-colors ${foco} ${opcion === vista
                  ? "bg-white font-bold text-[#0B2239] shadow-sm ring-1 ring-slate-200"
                  : "font-medium text-slate-600 hover:text-[#0B2239]"}`}>
                {vistas[opcion]}
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between gap-1">
            {items.length > 0 ? (
              <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-1 text-xs font-semibold text-slate-700 has-[:disabled]:cursor-default has-[:disabled]:opacity-50 sm:text-sm">
                <input type="checkbox" checked={todasCargadas} disabled={ocupado}
                  ref={(input) => { if (input) input.indeterminate = !todasCargadas && cargadasSeleccionadas > 0; }}
                  aria-label={`Seleccionar avisos cargados (${items.length})`}
                  className={`size-[18px] shrink-0 accent-[#124696] ${foco}`}
                  onChange={(event) => marcarSeleccion(items.map(({ id }) => id), event.currentTarget.checked)} />
                Seleccionar cargadas ({items.length})
              </label>
            ) : <span />}
            <div className="flex shrink-0 items-center">
              {!seleccionando && (puedeLeer || puedeArchivar) && (
                <button type="button" className={boton} aria-expanded={menu === "bandeja"}
                  disabled={ocupado || isValidating} onClick={() => { setConfirmarArchivo(false); setMenu(menu === "bandeja" ? undefined : "bandeja"); }}>
                  Organizar <ChevronDown size={15} aria-hidden="true" />
                </button>
              )}
              <button type="button" className={`${boton} min-w-11 px-0`} disabled={isValidating || ocupado}
                aria-label="Actualizar notificaciones" title="Actualizar"
                onClick={() => { reiniciarVista(); void revalidate(); }}>
                <RefreshCw size={17} aria-hidden="true" className={isValidating ? "motion-safe:animate-spin" : undefined} />
              </button>
            </div>
          </div>
          {seleccionando && !bandejaNoDisponible && (
            <div role="group" aria-label="Acciones para avisos seleccionados"
              className="rounded-xl border border-blue-100 bg-blue-50 px-2">
              <div className="flex items-center justify-between gap-2 pl-2">
                <p className="text-sm font-semibold text-[#0B2239]" role="status">
                  {seleccion.size === 1 ? "1 aviso seleccionado" : `${seleccion.size} avisos seleccionados`}
                </p>
                <button type="button" className={boton} disabled={ocupado} onClick={() => marcarSeleccion([...seleccion], false)}>
                  Limpiar
                </button>
              </div>
              <div className="flex flex-wrap gap-1 border-t border-blue-100">
                <button type="button" className={`${boton} hover:bg-white`} disabled={ocupado} onClick={() => cambiarSeleccion("leer")}>
                  <CheckCheck size={17} aria-hidden="true" /> Marcar como leídas
                </button>
                <button type="button" className={`${boton} hover:bg-white`} disabled={ocupado} onClick={() => cambiarSeleccion(accionArchivo)}>
                  <IconoArchivo size={17} aria-hidden="true" /> {accionArchivo === "archivar" ? "Archivar" : "Restaurar"}
                </button>
              </div>
            </div>
          )}
          {menu === "bandeja" && (
            <div className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-2">
              {confirmarArchivo ? (
                <>
                  <p className="px-2 py-1 text-sm text-slate-700">Mueve los avisos leídos {limite} a Archivadas. Puedes recuperarlos allí.</p>
                  <div className="flex flex-wrap gap-1">
                    <button type="button" className={boton} onClick={() => cambiarBandeja("archivar-leidas")}>Confirmar archivo</button>
                    <button type="button" className={boton} onClick={() => setConfirmarArchivo(false)}>Volver</button>
                  </div>
                </>
              ) : (
                <>
                  {puedeLeer && <button type="button" className={boton} onClick={() => cambiarBandeja("leer-todas")}><CheckCheck size={17} aria-hidden="true" /> Marcar todas como leídas</button>}
                  {puedeArchivar && <button type="button" className={boton} onClick={() => setConfirmarArchivo(true)}><Archive size={17} aria-hidden="true" /> Archivar leídas</button>}
                  <p className="px-3 pb-1 text-xs text-slate-600">Se aplica a los avisos activos {limite}.</p>
                </>
              )}
            </div>
          )}
        </div>

        <p className={mensaje ? "px-5 py-2 text-sm text-[#124696]" : "sr-only"} role="status">{mensaje}</p>
        {errorAccion && <p className="mx-4 my-3 rounded-xl bg-red-50 p-3 text-sm text-red-800" role="alert">{errorAccion}</p>}
        {error && (
          <div className="mx-4 my-3 rounded-xl border border-slate-200 p-3">
            <p className="flex items-center gap-2 text-sm text-slate-700" role="alert">
              <CircleAlert size={16} className="shrink-0" aria-hidden="true" />
              {apiAnterior ? "La API está desactualizada. Actualízala para gestionar tus avisos." : "No pudimos actualizar la bandeja."}
            </p>
            <button type="button" className={boton} onClick={() => { reiniciarVista(); void revalidate(); }} disabled={isValidating}>Reintentar</button>
          </div>
        )}
        {isLoading ? (
          <p role="status" className="px-5 py-10 text-center text-sm text-slate-600">Cargando notificaciones…</p>
        ) : !items.length && data && !error ? (
          <div className="grid min-h-56 place-content-center justify-items-center gap-2 px-6 py-8 text-center">
            <span className="mb-1 grid size-12 place-items-center rounded-2xl bg-slate-100 text-slate-600">
              {vista === "archivadas" ? <Archive size={22} aria-hidden="true" /> : <Bell size={22} aria-hidden="true" />}
            </span>
            <p className="text-base font-bold">{tituloVacio}</p>
            <p className="max-w-64 text-sm text-slate-600">{textoVacio}</p>
          </div>
        ) : (
          Array.from(agruparPorDia(items), ([dia, grupo]) => (
            <section key={dia} aria-label={grupo.titulo} className="px-4 pt-4 sm:px-5">
              <h3 className="pb-2 text-xs font-bold text-slate-600">{grupo.titulo}</h3>
              <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200">
                {grupo.items.map((item) => {
                  const Icon = iconoNotificacion(item.tipo);
                  const destino = resolverDestinoNotificacion(item, rol, complejoId);
                  const opciones: AccionNotificacion[] = [];
                  if (!item.leida) opciones.push("leer");
                  opciones.push(item.archivada_at ? "restaurar" : "archivar");
                  return (
                    <li key={item.id} className={seleccion.has(item.id) ? "bg-blue-100/70" : item.leida ? "bg-white" : "bg-blue-50/65"}>
                      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-1 py-3 pr-1 pl-1 sm:gap-2">
                        <label className="grid size-11 cursor-pointer place-items-center rounded-lg hover:bg-blue-100/70 has-[:disabled]:cursor-default">
                          <input type="checkbox" checked={seleccion.has(item.id)} disabled={ocupado}
                            aria-label={`Seleccionar aviso: ${item.titulo}`}
                            className={`size-[18px] accent-[#124696] ${foco}`}
                            onChange={(event) => marcarSeleccion([item.id], event.currentTarget.checked)} />
                        </label>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <Icon size={14} className="text-[#124696]" aria-hidden="true" />
                            {!item.leida && <span className="size-2 rounded-full bg-[#124696]" role="img" aria-label="Sin leer" />}
                            <time className="text-xs text-slate-600 tabular-nums" dateTime={item.created_at}>{formatTimeLima(item.created_at)}</time>
                          </div>
                          <p className="mt-1 text-sm leading-snug font-bold wrap-anywhere">{item.titulo}</p>
                          <p className="mt-1 text-sm leading-snug text-slate-700 wrap-anywhere">{item.mensaje}</p>
                          {destino && (
                            <Link href={destino.href} prefetch={false} className={`-ml-2 mt-0.5 ${boton} px-2`}
                              aria-label={`${destino.label}: ${item.titulo}`}
                              onNavigate={(event) => {
                                if (accionRef.current) {
                                  event.preventDefault();
                                  return;
                                }
                                leerAlNavegar(item);
                                cerrar();
                              }}>
                              {destino.label} <ArrowRight size={15} aria-hidden="true" />
                            </Link>
                          )}
                        </div>
                        <button type="button" aria-label={`Opciones de ${item.titulo}`} aria-expanded={menu === item.id}
                          className={`${boton} min-w-11 px-0 !text-slate-600`} disabled={ocupado}
                          onClick={() => { setConfirmarArchivo(false); setMenu(menu === item.id ? undefined : item.id); }}>
                          <Ellipsis size={19} aria-hidden="true" />
                        </button>
                      </div>
                      {menu === item.id && (
                        <div className="flex flex-wrap gap-1 border-t border-slate-200 bg-white p-2 pl-3">
                          {opciones.map((accion) => {
                            const { Icon, texto } = acciones[accion];
                            return <button type="button" key={accion} className={boton} onClick={() => cambiarItem(item, accion)}>
                              <Icon size={17} aria-hidden="true" /> {texto}
                            </button>;
                          })}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
        {siguiente && (
          <div className="px-4 pt-4 sm:px-5">
            <button type="button" className={`${boton} w-full border border-slate-200`} disabled={cargandoMas || ocupado || isValidating} onClick={() => void cargarMas()}>
              {cargandoMas ? "Cargando…" : "Cargar anteriores"}
            </button>
          </div>
        )}
      </MobileSheet>
    </>
  );
}
