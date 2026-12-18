"use client";

import {
  ArrowRight,
  CalendarCheck2,
  CalendarDays,
  Clock,
  Compass,
  QrCode,
  RefreshCw,
  RotateCcw,
  Star,
  Trash2,
  Upload,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  esRutaRelativaSegura,
  esUuidValido,
  limpiarHistorialReservas,
  listarMisReservas,
  mensajeErrorJugador,
  moverReservaPapelera,
} from "@/webapp/api/jugador";
import { rutaComplejoPublico } from "@/webapp/api/publico";
import { useAuth } from "@/webapp/features/auth/AuthContext";
import { formatModalidadLabel } from "@/webapp/features/dueno/config/configTabs";
import {
  formatDateLima,
  formatSoles,
  formatTimeLima,
  getTodayIsoDateLima,
} from "@/webapp/lib/peruFormat";
import type {
  EstadoReservaJugador,
  JugadorReservaItem,
  JugadorReservaDetail,
} from "@/webapp/types/jugador";
import { MICRO_CLICK } from "./CelebracionDeportiva";
import { etiquetaFecha } from "./fichaHelpers";
import {
  CONFIG_ESTADO_RESERVA,
  ReservaDetallePanel,
} from "./ReservaDetallePanel";
import {
  leerHandoffReservaF4B,
  type HandoffReservaF4B,
} from "./seleccionTurno";

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696]";

const ESTADOS_ACTIVOS = new Set<EstadoReservaJugador>([
  "PENDIENTE_PAGO",
  "POR_VALIDAR",
  "CONFIRMADA",
]);

type FiltroTab = "activas" | "historial" | "todas" | "papelera";

const LIMITE_PAPELERA = 50;

function esActiva(estado: EstadoReservaJugador): boolean {
  return ESTADOS_ACTIVOS.has(estado);
}

function etiquetaAccionTarjeta(item: JugadorReservaItem): {
  texto: string;
  icono: "qr" | "subir" | "estrella" | "ver";
} {
  if (item.estado === "PENDIENTE_PAGO") {
    return { texto: "Subir comprobante", icono: "subir" };
  }
  if (item.estado === "POR_VALIDAR") {
    return { texto: "Seguir solicitud", icono: "ver" };
  }
  if (item.estado === "RECHAZADA") {
    return { texto: "Ver motivo", icono: "ver" };
  }
  if (item.estado === "CONFIRMADA" && item.codigo_qr) {
    return { texto: "Ver Ticket QR", icono: "qr" };
  }
  if (item.estado === "COMPLETADA" && item.origen === "APP") {
    return { texto: "Ver pase / Calificar", icono: "estrella" };
  }
  return { texto: "Ver detalle", icono: "ver" };
}

function construirRutaRetomarHandoff(handoff: HandoffReservaF4B): string {
  const base = rutaComplejoPublico(handoff.slug);
  const params = new URLSearchParams({
    cancha_id: handoff.cancha_id,
    fecha: handoff.fecha,
    inicio: handoff.inicio,
    fin: handoff.fin,
  });
  const candidata = `${base}?${params.toString()}`;
  return esRutaRelativaSegura(candidata) ? candidata : "/explorar";
}

export function MisReservasView() {
  const { user } = useAuth();
  return user ? <MisReservasJugador key={user.id} /> : null;
}

function MisReservasJugador() {
  const searchParams = useSearchParams();
  const reservaQueryRaw = searchParams.get("reserva");
  const reservaInicialUrl = esUuidValido(reservaQueryRaw)
    ? reservaQueryRaw.trim().toLowerCase()
    : null;

  const [intento, setIntento] = useState(0);
  const [offsetReservas, setOffsetReservas] = useState(0);
  const [consulta, setConsulta] = useState<{
    intento: number;
    offset: number;
    total?: number;
    siguienteOffset?: number;
    items?: JugadorReservaItem[];
    error?: string;
  }>();
  const reservas = consulta?.items ?? null;
  const [paginaPapelera, setPaginaPapelera] = useState({ offset: 0 });
  const [papelera, setPapelera] = useState<{
    pagina?: typeof paginaPapelera;
    items: JugadorReservaItem[];
    total?: number;
    siguienteOffset?: number;
    error?: string;
  }>({ items: [] });
  const cargandoPapelera = papelera.pagina !== paginaPapelera;
  const errorPapelera = cargandoPapelera ? undefined : papelera.error;
  const [accionEnCurso, setAccionEnCurso] = useState(false);
  const [errorAccion, setErrorAccion] = useState("");
  const [confirmandoLimpieza, setConfirmandoLimpieza] = useState(false);
  const cargando = consulta?.intento !== intento || consulta?.offset !== offsetReservas;
  const error = consulta?.intento === intento ? (consulta.error ?? "") : "";

  const [tab, setTab] = useState<FiltroTab>("activas");
  const [seleccionadaId, setSeleccionadaId] = useState<string | null>(
    reservaInicialUrl
  );
  const [abiertaMovilId, setAbiertaMovilId] = useState<string | null>(
    reservaInicialUrl
  );
  const [esMovil, setEsMovil] = useState(false);
  const [handoffGuardado] = useState<HandoffReservaF4B | null>(() =>
    typeof window === "undefined"
      ? null
      : leerHandoffReservaF4B(undefined, getTodayIsoDateLima())
  );

  const mobileDialogRef = useRef<HTMLDialogElement>(null);
  const peticionPapeleraRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1023px)");
    const actualizar = () => setEsMovil(mq.matches);
    actualizar();
    mq.addEventListener("change", actualizar);
    return () => mq.removeEventListener("change", actualizar);
  }, []);

  const recargarReservas = useCallback(() => {
    setOffsetReservas(0);
    setIntento((n) => n + 1);
  }, []);

  const recargar = useCallback(() => {
    recargarReservas();
    peticionPapeleraRef.current?.abort();
    setPaginaPapelera({ offset: 0 });
  }, [recargarReservas]);

  useEffect(() => {
    const controller = new AbortController();
    peticionPapeleraRef.current = controller;

    void listarMisReservas(
      { limit: LIMITE_PAPELERA, offset: paginaPapelera.offset, papelera: true },
      controller.signal
    ).then((res) => {
      if (controller.signal.aborted) return;
      const siguienteOffset = res.offset + res.limit;
      setPapelera((prev) => {
        const items = new Map(
          (paginaPapelera.offset === 0 ? [] : prev.items).map((item) => [item.id, item])
        );
        for (const item of res.items) items.set(item.id, item);
        return {
          pagina: paginaPapelera,
          items: [...items.values()],
          total: res.total,
          siguienteOffset: siguienteOffset < res.total ? siguienteOffset : undefined,
        };
      });
    }).catch((err: unknown) => {
      if (controller.signal.aborted) return;
      setPapelera((prev) => ({
        ...prev,
        pagina: paginaPapelera,
        error: mensajeErrorJugador(err, "No pudimos consultar la papelera. Inténtalo de nuevo."),
      }));
    });

    return () => controller.abort();
  }, [paginaPapelera]);

  const primeraConsultaRef = useRef(true);
  const ultimaReservaUrlRef = useRef(reservaInicialUrl);
  useEffect(() => {
    const controller = new AbortController();

    void listarMisReservas({ limit: 50, offset: offsetReservas }, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setConsulta((prev) => {
          const items = new Map((offsetReservas === 0 ? [] : prev?.items ?? []).map((item) => [item.id, item]));
          for (const item of res.items) items.set(item.id, item);
          return {
            intento,
            offset: offsetReservas,
            items: [...items.values()],
            total: res.total,
            siguienteOffset: res.offset + res.limit < res.total ? res.offset + res.limit : undefined,
          };
        });

        if (!primeraConsultaRef.current && ultimaReservaUrlRef.current === reservaInicialUrl) return;
        primeraConsultaRef.current = false;
        ultimaReservaUrlRef.current = reservaInicialUrl;
        if (reservaInicialUrl) {
          setSeleccionadaId(reservaInicialUrl);
          setAbiertaMovilId(reservaInicialUrl);
          const encontrada = res.items.find((r) => r.id === reservaInicialUrl);
          if (encontrada && !esActiva(encontrada.estado)) {
            setTab((actual) => actual === "papelera" ? actual : "historial");
          } else if (encontrada && esActiva(encontrada.estado)) {
            setTab((actual) => actual === "papelera" ? actual : "activas");
          }
        } else if (
          res.items.length > 0 &&
          !res.items.some((r) => esActiva(r.estado))
        ) {
          setTab((actual) => actual === "papelera" ? actual : "historial");
        }
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setConsulta((prev) => ({
            ...prev,
            intento,
            offset: offsetReservas,
            items: prev?.items,
            error: mensajeErrorJugador(
              err,
              "No pudimos cargar tus reservas en este momento."
            ),
          }));
        }
      });

    return () => controller.abort();
  }, [intento, offsetReservas, reservaInicialUrl]);

  const reservaActualizada = useCallback((detalle?: JugadorReservaDetail) => {
    if (detalle) {
      setConsulta((actual) => actual?.items ? {
        ...actual,
        items: actual.items.map((item) => item.id === detalle.id ? {
          ...item,
          estado: detalle.estado,
          cancha_id: detalle.cancha.id,
          cancha_nombre: detalle.cancha.nombre,
          cancha_modalidad: detalle.cancha.modalidad,
          inicio: detalle.inicio,
          fin: detalle.fin,
          duracion_min: detalle.duracion_min,
          monto_total: detalle.monto_total,
          monto_adelanto: detalle.monto_adelanto,
          saldo_pendiente: detalle.saldo_pendiente,
          codigo_qr: detalle.codigo_qr,
        } : item),
      } : actual);
      if (!esActiva(detalle.estado)) {
        setSeleccionadaId(detalle.id);
        setTab((actual) => actual === "activas" ? "historial" : actual);
      }
    }
    recargar();
  }, [recargar]);

  const mostrarModalMovil = Boolean(esMovil && abiertaMovilId);

  useEffect(() => {
    if (!mostrarModalMovil) return;
    const dialog = mobileDialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, [mostrarModalMovil]);

  const conteos = useMemo(() => {
    const lista = reservas ?? [];
    let activas = 0;
    let historial = 0;
    for (const r of lista) {
      if (esActiva(r.estado)) activas += 1;
      else historial += 1;
    }
    return { activas, historial };
  }, [reservas]);

  const conteoCompletoActivas = !cargando && !error &&
    (consulta?.siguienteOffset === undefined || conteos.historial > 0);

  const filtradas = useMemo(() => {
    if (tab === "papelera") return papelera.items;
    if (!reservas) return [];
    if (tab === "activas") return reservas.filter((r) => esActiva(r.estado));
    if (tab === "historial") return reservas.filter((r) => !esActiva(r.estado));
    return reservas;
  }, [reservas, tab, papelera.items]);

  const sinReservas = tab !== "papelera" && reservas?.length === 0 &&
    !error && !cargandoPapelera && !errorPapelera && papelera.total === 0;

  const idEfectivaPc = useMemo(() => {
    if (seleccionadaId && (filtradas.some((r) => r.id === seleccionadaId) ||
      !reservas?.some((r) => r.id === seleccionadaId))) return seleccionadaId;
    return filtradas[0]?.id ?? null;
  }, [filtradas, seleccionadaId, reservas]);

  const handoffSinConfirmar = useMemo(() => {
    if (!handoffGuardado || !reservas) return null;
    const msHandoff = Date.parse(handoffGuardado.inicio);
    const yaReservado = reservas.some(
      (r) =>
        esActiva(r.estado) &&
        r.cancha_id === handoffGuardado.cancha_id &&
        Date.parse(r.inicio) === msHandoff
    );
    return yaReservado ? null : handoffGuardado;
  }, [handoffGuardado, reservas]);

  function sincronizarUrlReserva(id: string | null) {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (id) params.set("reserva", id);
    else params.delete("reserva");
    const qs = params.toString();
    const destino = `${window.location.pathname}${qs ? `?${qs}` : ""}`;
    if (esRutaRelativaSegura(destino)) {
      ultimaReservaUrlRef.current = id;
      window.history.replaceState(window.history.state, "", destino);
    }
  }

  async function ejecutarAccion(accion: () => Promise<unknown>, restauradaId?: string) {
    if (accionEnCurso) return;
    setAccionEnCurso(true);
    setErrorAccion("");
    try {
      await accion();
      if (restauradaId) {
        setPapelera((prev) => ({
          ...prev,
          items: prev.items.filter((item) => item.id !== restauradaId),
          total: undefined,
        }));
      }
      setConfirmandoLimpieza(false);
      recargar();
    } catch (err: unknown) {
      setErrorAccion(mensajeErrorJugador(err, "No pudimos completar la acción. Inténtalo nuevamente."));
    } finally {
      setAccionEnCurso(false);
    }
  }

  function seleccionarTarjeta(id: string) {
    setSeleccionadaId(id);
    sincronizarUrlReserva(id);
    if (esMovil) {
      setAbiertaMovilId(id);
    }
  }

  function cerrarDetalleMovil() {
    setAbiertaMovilId(null);
  }

  return (
    <div className="space-y-5">
      {/* Cabecera clara */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#0B2239] sm:text-3xl">
            Mis reservas
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Consulta el estado de tus pagos, abre tus tickets QR y gestiona tus horarios.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={recargar}
            disabled={cargando || cargandoPapelera || accionEnCurso}
            className={`inline-flex min-h-11 items-center gap-2 rounded-full border border-slate-300 bg-white px-4 text-xs font-bold text-[#0B2239] hover:bg-slate-50 disabled:opacity-50 sm:text-sm ${focus} ${MICRO_CLICK}`}
          >
            <RefreshCw
              aria-hidden="true"
              className={`size-4 ${cargando ? "motion-safe:animate-spin" : ""}`}
            />
            <span>Actualizar</span>
          </button>
          <Link
            href="/explorar"
            prefetch={false}
            className={`inline-flex min-h-11 items-center gap-2 rounded-full bg-[#0B2239] px-4 text-xs font-bold text-white hover:bg-[#124696] sm:text-sm ${focus} ${MICRO_CLICK}`}
          >
            <Compass aria-hidden="true" className="size-4" />
            <span>Nueva reserva</span>
          </Link>
        </div>
      </header>

      {/* Aviso de handoff preseleccionado sin confirmar */}
      {handoffSinConfirmar && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#124696]/25 bg-white px-4 py-3 shadow-xs">
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-[#124696]">
              Horario guardado sin confirmar
            </p>
            <p className="text-sm font-semibold text-[#0B2239] capitalize tabular-nums">
              {etiquetaFecha(handoffSinConfirmar.fecha, true)} ·{" "}
              {formatTimeLima(handoffSinConfirmar.inicio)} –{" "}
              {formatTimeLima(handoffSinConfirmar.fin)}
            </p>
          </div>
          <Link
            href={construirRutaRetomarHandoff(handoffSinConfirmar)}
            prefetch={false}
            className={`inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#16A34A] px-4 text-xs font-extrabold text-white hover:bg-[#16A34A]/92 ${focus} ${MICRO_CLICK}`}
          >
            <span>Retomar turno</span>
            <ArrowRight aria-hidden="true" className="size-3.5" />
          </Link>
        </div>
      )}

      {/* Estado de carga inicial */}
      {tab !== "papelera" && cargando && !reservas && (
        <div
          role="status"
          className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_440px]"
        >
          <span className="sr-only">Cargando tus reservas…</span>
          <div className="space-y-3">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                aria-hidden="true"
                className="h-32 rounded-[24px] bg-slate-200/80 motion-safe:animate-pulse"
              />
            ))}
          </div>
          <div
            aria-hidden="true"
            className="hidden h-96 rounded-[24px] bg-slate-200/80 motion-safe:animate-pulse lg:block"
          />
        </div>
      )}

      {/* Error de red */}
      {tab !== "papelera" && error && (
        <div
          role="alert"
          className="rounded-[24px] border border-slate-200 bg-white p-6 text-center shadow-xs"
        >
          <p className="text-sm font-semibold text-red-600">{error}</p>
          <button
            type="button"
            onClick={recargarReservas}
            className={`mt-3 inline-flex min-h-11 items-center rounded-full bg-[#0B2239] px-5 text-sm font-bold text-white hover:bg-[#124696] ${focus} ${MICRO_CLICK}`}
          >
            Reintentar
          </button>
        </div>
      )}

      {/* Sin reservas aún */}
      {sinReservas && (
        <section className="rounded-[24px] border border-slate-200 bg-white p-6 text-center shadow-xs sm:p-10">
          <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-[#16A34A]/10 text-[#16A34A]">
            <CalendarCheck2 aria-hidden="true" className="size-7" />
          </div>
          <h2 className="mt-4 text-xl font-extrabold tracking-tight text-[#0B2239]">
            Aún no tienes reservas registradas
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-slate-600">
            Elige tu complejo deportivo, separa tu horario con pago directo al
            local y recibe aquí tu Ticket QR de ingreso.
          </p>
          <Link
            href="/explorar"
            prefetch={false}
            className={`mt-5 inline-flex min-h-12 items-center gap-2 rounded-full bg-[#16A34A] px-6 text-sm font-extrabold text-white shadow-[0_12px_24px_-10px_rgba(22,163,74,0.5)] hover:bg-[#16A34A]/92 ${focus} ${MICRO_CLICK}`}
          >
            <Compass aria-hidden="true" className="size-4.5" />
            <span>Explorar canchas disponibles</span>
          </Link>
        </section>
      )}

      {/* Pestañas + Vista maestra-detalle en PC / Tarjetas + Sheet en móvil */}
      {(reservas || !cargandoPapelera || papelera.items.length > 0 || tab === "papelera") && (
        <>
          <div
            role="tablist"
            aria-label="Filtrar mis reservas"
            className="inline-flex max-w-full flex-wrap gap-1 rounded-full bg-black/[0.05] p-1"
          >
            {(
              [
                {
                  key: "activas",
                  label: "Activas y próximas",
                  count: conteoCompletoActivas ? conteos.activas : undefined,
                },
                {
                  key: "historial",
                  label: "Historial",
                  count: conteoCompletoActivas && consulta?.total !== undefined ? consulta.total - conteos.activas : undefined,
                },
                { key: "todas", label: "Todas", count: consulta?.total },
                { key: "papelera", label: "Papelera", count: papelera.total },
              ] as const
            ).map((opcion) => {
              const activa = tab === opcion.key;
              return (
                <button
                  key={opcion.key}
                  type="button"
                  role="tab"
                  aria-selected={activa}
                  onClick={() => { setTab(opcion.key); setSeleccionadaId(null); sincronizarUrlReserva(null); setConfirmandoLimpieza(false); }}
                  className={`inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-xs font-semibold tabular-nums sm:text-sm ${
                    activa
                      ? "bg-white text-[#1D1D1F] shadow-[0_1px_3px_rgba(0,0,0,0.12)]"
                      : "text-slate-600 hover:text-[#1D1D1F]"
                  } ${focus} ${MICRO_CLICK}`}
                >
                  <span>{opcion.label}</span>
                  {opcion.count !== undefined && (
                    <span className="rounded-full bg-black/[0.06] px-2 py-0.5 text-[11px] font-semibold">
                      {opcion.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {tab === "historial" && conteos.historial > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-white px-4 py-3 ring-1 ring-black/5">
              {confirmandoLimpieza ? (
                <>
                  <p className="text-sm text-slate-600">
                    ¿Enviar todas las reservas del historial a la papelera? Podrás restaurar su visibilidad.
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={accionEnCurso}
                      onClick={() => setConfirmandoLimpieza(false)}
                      className={`min-h-10 rounded-full bg-black/[0.06] px-4 text-sm font-semibold hover:bg-black/10 ${focus}`}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={accionEnCurso}
                      onClick={() => void ejecutarAccion(limpiarHistorialReservas)}
                      className={`min-h-10 rounded-full bg-[#1D1D1F] px-4 text-sm font-semibold text-white hover:bg-black disabled:opacity-60 ${focus}`}
                    >
                      {accionEnCurso ? "Limpiando…" : "Sí, limpiar"}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-sm text-slate-500">¿Muchas reservas pasadas? Ordena tu lista.</p>
                  <button
                    type="button"
                    onClick={() => setConfirmandoLimpieza(true)}
                    className={`inline-flex min-h-10 items-center gap-2 rounded-full bg-black/[0.06] px-4 text-sm font-semibold hover:bg-black/10 ${focus}`}
                  >
                    <Trash2 aria-hidden="true" className="size-4" />
                    Limpiar historial
                  </button>
                </>
              )}
            </div>
          )}
          {tab === "papelera" && papelera.items.length > 0 && (
            <p className="px-1 text-sm text-slate-500">
              Puedes devolver estas reservas al historial en cualquier momento. Se conserva su estado actual, incluidos los turnos cancelados.
            </p>
          )}
          {errorAccion && (
            <p role="alert" className="px-1 text-sm font-medium text-red-600">
              {errorAccion}
            </p>
          )}

          {tab === "papelera" && cargandoPapelera && (
            <p role="status" className="rounded-3xl bg-white p-5 text-sm text-slate-600 ring-1 ring-black/5">
              {paginaPapelera.offset === 0 ? "Consultando la papelera…" : "Cargando más reservas…"}
            </p>
          )}
          {tab === "papelera" && errorPapelera && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-red-200 bg-white p-4">
              <div role="alert">
                <p className="text-sm font-bold text-[#0B2239]">No se pudo cargar la papelera</p>
                <p className="mt-1 text-sm text-slate-600">{errorPapelera}</p>
              </div>
              <button
                type="button"
                disabled={accionEnCurso}
                onClick={() => setPaginaPapelera((actual) =>
                  actual === paginaPapelera ? { offset: actual.offset } : actual
                )}
                className={`inline-flex min-h-11 items-center rounded-full bg-[#0B2239] px-4 text-sm font-bold text-white hover:bg-[#124696] disabled:opacity-50 ${focus}`}
              >
                Reintentar
              </button>
            </div>
          )}
          {filtradas.length === 0 && !sinReservas && (
            tab === "papelera" ? !cargandoPapelera && !errorPapelera && papelera.total === 0 : Boolean(reservas) && !cargando && !error
          ) && (
            <p className="rounded-3xl bg-white p-6 text-center text-sm text-slate-600 ring-1 ring-black/5">
              {tab === "papelera" ? "La papelera está vacía."
                : tab === "historial" && consulta?.siguienteOffset !== undefined && !conteoCompletoActivas
                  ? "Carga más reservas para consultar el historial."
                  : "No tienes reservas en esta sección actualmente."}
            </p>
          )}
          {(filtradas.length > 0 || (tab !== "papelera" && idEfectivaPc)) && (
            <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_450px] xl:grid-cols-[minmax(0,1fr)_490px]">
              {/* Columna izquierda: tarjetas claras */}
              <ul className="space-y-3" aria-label="Listado de reservas">
                {filtradas.map((item) => {
                  const cfg = CONFIG_ESTADO_RESERVA[item.estado];
                  const accion = etiquetaAccionTarjeta(item);
                  const seleccionadaPc = !esMovil && item.id === idEfectivaPc;
                  const modalidad = formatModalidadLabel(item.cancha_modalidad);

                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => seleccionarTarjeta(item.id)}
                        aria-current={seleccionadaPc ? "true" : undefined}
                        className={`w-full rounded-3xl bg-white p-4 text-left shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 hover:ring-[#124696]/50 sm:p-5 ${
                          seleccionadaPc
                            ? "ring-2 ring-[#124696]"
                            : "ring-black/5"
                        } ${focus} ${MICRO_CLICK}`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-extrabold ${cfg.badgeClass}`}
                          >
                            {cfg.etiqueta}
                          </span>
                          <span className="text-sm font-extrabold text-[#0B2239] tabular-nums">
                            Total {formatSoles(item.monto_total)}
                          </span>
                        </div>

                        <div className="mt-2.5">
                          <p className="text-xs font-bold text-[#124696] wrap-anywhere">
                            {item.complejo_nombre}
                          </p>
                          <h2 className="mt-0.5 text-base font-extrabold text-[#0B2239] wrap-anywhere sm:text-lg">
                            {item.cancha_nombre}{" "}
                            <span className="text-sm font-semibold text-slate-600">
                              · {modalidad}
                            </span>
                          </h2>
                        </div>

                        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold text-slate-700 sm:text-sm">
                          <span className="inline-flex items-center gap-1.5">
                            <CalendarDays
                              aria-hidden="true"
                              className="size-4 shrink-0 text-[#124696]"
                            />
                            {formatDateLima(item.inicio)}
                          </span>
                          <span className="inline-flex items-center gap-1.5 tabular-nums">
                            <Clock
                              aria-hidden="true"
                              className="size-4 shrink-0 text-[#124696]"
                            />
                            {formatTimeLima(item.inicio)} –{" "}
                            {formatTimeLima(item.fin)}
                          </span>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs tabular-nums">
                          <span className="font-semibold text-slate-600">
                            {item.estado === "PENDIENTE_PAGO" ? (
                              <>
                                Adelanto requerido:{" "}
                                <strong className="text-[#0B2239]">
                                  {formatSoles(item.monto_adelanto)}
                                </strong>
                              </>
                            ) : item.saldo_pendiente > 0 &&
                              (item.estado === "POR_VALIDAR" ||
                                item.estado === "CONFIRMADA") ? (
                              <>
                                {item.estado === "POR_VALIDAR" ? "Pago previsto en cancha:" : "Saldo en puerta:"}{" "}
                                <strong className="text-[#0B2239]">
                                  {formatSoles(item.saldo_pendiente)}
                                </strong>
                              </>
                            ) : (
                              <>
                                Adelanto pactado:{" "}
                                <strong className="text-[#0B2239]">
                                  {formatSoles(item.monto_adelanto)}
                                </strong>
                              </>
                            )}
                          </span>

                          <span className="inline-flex items-center gap-1.5 font-extrabold text-[#124696]">
                            {accion.icono === "qr" && (
                              <QrCode aria-hidden="true" className="size-4" />
                            )}
                            {accion.icono === "subir" && (
                              <Upload aria-hidden="true" className="size-4" />
                            )}
                            {accion.icono === "estrella" && (
                              <Star
                                aria-hidden="true"
                                className="size-4 fill-[#F59E0B] text-[#F59E0B]"
                              />
                            )}
                            <span>{accion.texto}</span>
                            <ArrowRight
                              aria-hidden="true"
                              className="size-3.5"
                            />
                          </span>
                        </div>
                      </button>
                      {(tab === "papelera" || !esActiva(item.estado)) && (
                        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 px-2">
                          <span className="text-xs text-slate-500">
                            {tab === "papelera"
                              ? "Se conserva en el historial del complejo"
                              : ""}
                          </span>
                          <button
                            type="button"
                            disabled={accionEnCurso}
                            onClick={() =>
                              void ejecutarAccion(
                                () => moverReservaPapelera(item.id, tab !== "papelera"),
                                tab === "papelera" ? item.id : undefined
                              )
                            }
                            className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-slate-600 hover:bg-black/[0.06] hover:text-[#1D1D1F] disabled:opacity-50 ${focus}`}
                          >
                            {tab === "papelera" ? (
                              <RotateCcw aria-hidden="true" className="size-3.5" />
                            ) : (
                              <Trash2 aria-hidden="true" className="size-3.5" />
                            )}
                            {tab === "papelera" ? "Restaurar" : "Mover a papelera"}
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>

              {/* Columna derecha fija en PC */}
              {!esMovil && idEfectivaPc && (
                <div className="hidden lg:sticky lg:top-[84px] lg:block">
                  <ReservaDetallePanel
                    key={idEfectivaPc}
                    reservaId={idEfectivaPc}
                    onActualizada={reservaActualizada}
                  />
                </div>
              )}
            </div>
          )}
          {tab !== "papelera" && !error && consulta?.siguienteOffset !== undefined && (
            <button type="button" disabled={cargando || accionEnCurso}
              onClick={() => {
                if (consulta.siguienteOffset !== undefined) setOffsetReservas(consulta.siguienteOffset);
              }}
              className={`inline-flex min-h-11 items-center rounded-full border border-slate-300 bg-white px-4 text-sm font-bold text-[#0B2239] hover:bg-slate-50 disabled:opacity-50 ${focus}`}>
              {cargando ? "Cargando…" : "Cargar más reservas"}
            </button>
          )}
          {tab === "papelera" && !cargandoPapelera && !errorPapelera && papelera.siguienteOffset !== undefined && (
            <button
              type="button"
              disabled={accionEnCurso}
              onClick={() => {
                const offset = papelera.siguienteOffset;
                if (offset === undefined) return;
                setPaginaPapelera((actual) => actual === paginaPapelera ? { offset } : actual);
              }}
              className={`inline-flex min-h-11 items-center rounded-full border border-slate-300 bg-white px-4 text-sm font-bold text-[#0B2239] hover:bg-slate-50 disabled:opacity-50 ${focus}`}
            >
              Cargar más reservas
            </button>
          )}
        </>
      )}

      {/* Sheet accesible en móvil */}
      {mostrarModalMovil && abiertaMovilId && (
        <dialog
          ref={mobileDialogRef}
          aria-label="Detalle de reserva y Ticket QR"
          onCancel={(event) => {
            event.preventDefault();
            cerrarDetalleMovil();
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget) cerrarDetalleMovil();
          }}
          className="fixed inset-x-0 top-auto bottom-0 m-0 max-h-[93dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-[28px] bg-[#F8FAFC] p-3 pb-[max(1rem,env(safe-area-inset-bottom))] text-[#0B2239] shadow-2xl backdrop:bg-[#0B2239]/65 lg:hidden"
        >
          <ReservaDetallePanel
            key={abiertaMovilId}
            reservaId={abiertaMovilId}
            onActualizada={reservaActualizada}
            onCerrarMovil={cerrarDetalleMovil}
          />
        </dialog>
      )}
    </div>
  );
}
