import { apiRequest } from "@/webapp/api/client";
import { cotizarTurnoPublico } from "@/webapp/api/publico";
import type {
  ComplejoFichaPublica,
  CotizacionPublica,
  RangoReservaPublica,
  TurnoPublico,
} from "@/webapp/types/publico";

const STORAGE_KEY = "fdp_seleccion_turno_v1";
const MAX_ENTRADAS = 8;
const TTL_SELECCION_MS = 12 * 60 * 60 * 1000;
const FECHA_ISO_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export interface RangoHorarioSeleccionado {
  inicio: string;
  fin: string;
}

export interface SeleccionTurnoPersistida {
  slug: string;
  complejo_id: string;
  cancha_id: string;
  fecha: string;
  inicio?: string;
  fin?: string;
  updated_at: number;
}

interface AlmacenSeleccionTurno {
  version: 1;
  ultimo_slug?: string;
  por_slug: Record<string, SeleccionTurnoPersistida>;
}

/**
 * Contrato de handoff alineado 1:1 con POST /api/v1/jugador/reservas (CreateReservaRequest en Go)
 * y POST /api/v1/jugador/complejos/{slug}/cotizar (Fase F4-B).
 */
export interface HandoffReservaF4B {
  slug: string;
  complejo_id: string;
  cancha_id: string;
  fecha: string;
  inicio: string;
  fin: string;
}

export interface CotizacionTurnoFicha extends CotizacionPublica {
  modalidad_pago?: "SIN_ADELANTO" | "CON_ADELANTO";
  hold_duracion_min?: number;
  duracion_min?: number;
  precio_base?: number;
  monto_descuento?: number;
  horas_min_cancelacion?: number;
  terminos_reserva?: string;
}

export interface SeleccionInicialFicha {
  canchaId: string | undefined;
  fecha: string;
  rangoPendiente: RangoHorarioSeleccionado | null;
}

function esObjetoPlano(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function esFechaValida(valor: unknown, hoyLima: string): valor is string {
  return typeof valor === "string" && FECHA_ISO_REGEX.test(valor) && valor >= hoyLima;
}

function esRangoIsoValido(inicio: unknown, fin: unknown): RangoHorarioSeleccionado | null {
  if (typeof inicio !== "string" || typeof fin !== "string") return null;
  const msInicio = Date.parse(inicio);
  const msFin = Date.parse(fin);
  if (Number.isNaN(msInicio) || Number.isNaN(msFin) || msInicio >= msFin) return null;
  return { inicio, fin };
}

function leerAlmacen(ahora = Date.now()): AlmacenSeleccionTurno {
  const vacio: AlmacenSeleccionTurno = { version: 1, por_slug: Object.create(null) as Record<string, SeleccionTurnoPersistida> };
  if (typeof window === "undefined") return vacio;

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return vacio;
    const parsed: unknown = JSON.parse(raw);
    if (!esObjetoPlano(parsed) || parsed.version !== 1 || !esObjetoPlano(parsed.por_slug)) {
      return vacio;
    }

    const limpio = Object.create(null) as Record<string, SeleccionTurnoPersistida>;
    for (const [slug, item] of Object.entries(parsed.por_slug)) {
      if (!SLUG_REGEX.test(slug) || !esObjetoPlano(item)) continue;
      const updatedAt = typeof item.updated_at === "number" ? item.updated_at : 0;
      if (updatedAt <= 0 || ahora - updatedAt > TTL_SELECCION_MS) continue;
      if (
        typeof item.complejo_id !== "string" ||
        typeof item.cancha_id !== "string" ||
        typeof item.fecha !== "string" ||
        !FECHA_ISO_REGEX.test(item.fecha)
      ) {
        continue;
      }

      const rango = esRangoIsoValido(item.inicio, item.fin);
      limpio[slug] = {
        slug,
        complejo_id: item.complejo_id,
        cancha_id: item.cancha_id,
        fecha: item.fecha,
        ...(rango ? { inicio: rango.inicio, fin: rango.fin } : {}),
        updated_at: updatedAt,
      };
    }

    const ultimoSlug =
      typeof parsed.ultimo_slug === "string" && Object.hasOwn(limpio, parsed.ultimo_slug)
        ? parsed.ultimo_slug
        : undefined;

    return { version: 1, ultimo_slug: ultimoSlug, por_slug: limpio };
  } catch {
    return vacio;
  }
}

function guardarAlmacen(almacen: AlmacenSeleccionTurno): void {
  if (typeof window === "undefined") return;
  try {
    const entradas = Object.entries(almacen.por_slug)
      .sort(([, a], [, b]) => b.updated_at - a.updated_at)
      .slice(0, MAX_ENTRADAS);
    const acotado = Object.create(null) as Record<string, SeleccionTurnoPersistida>;
    for (const [slug, valor] of entradas) {
      acotado[slug] = valor;
    }
    const payload: AlmacenSeleccionTurno = {
      version: 1,
      ultimo_slug: almacen.ultimo_slug && Object.hasOwn(acotado, almacen.ultimo_slug) ? almacen.ultimo_slug : entradas[0]?.[0],
      por_slug: acotado,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // El navegador puede restringir almacenamiento en modo privado estricto.
  }
}

type SearchParamsLike = Pick<URLSearchParams, "get"> | null | undefined;

export function resolverSeleccionInicial(
  ficha: ComplejoFichaPublica,
  searchParams: SearchParamsLike,
  hoyLima: string
): SeleccionInicialFicha {
  const canchasOrdenadas = [...ficha.canchas].sort((a, b) => a.orden - b.orden);
  const idsValidos = new Set(canchasOrdenadas.map((c) => c.id));
  const canchaPorDefecto = canchasOrdenadas[0]?.id;

  const paramCancha = searchParams?.get("cancha_id")?.trim();
  const paramFecha = searchParams?.get("fecha")?.trim();
  const paramRango = esRangoIsoValido(searchParams?.get("inicio")?.trim(), searchParams?.get("fin")?.trim());

  const almacen = leerAlmacen();
  const guardada = Object.hasOwn(almacen.por_slug, ficha.slug) ? almacen.por_slug[ficha.slug] : undefined;

  const canchaUrlValida = paramCancha && idsValidos.has(paramCancha) ? paramCancha : undefined;
  const fechaUrlValida = esFechaValida(paramFecha, hoyLima) ? paramFecha : undefined;

  if (canchaUrlValida || fechaUrlValida || paramRango) {
    const canchaId = canchaUrlValida ?? (guardada && idsValidos.has(guardada.cancha_id) ? guardada.cancha_id : canchaPorDefecto);
    const fecha = fechaUrlValida ?? (guardada && esFechaValida(guardada.fecha, hoyLima) ? guardada.fecha : hoyLima);
    const rangoGuardado =
      !paramRango && guardada && guardada.cancha_id === canchaId && guardada.fecha === fecha
        ? esRangoIsoValido(guardada.inicio, guardada.fin)
        : null;
    return {
      canchaId,
      fecha,
      rangoPendiente: paramRango ?? rangoGuardado,
    };
  }

  if (guardada && idsValidos.has(guardada.cancha_id) && esFechaValida(guardada.fecha, hoyLima)) {
    return {
      canchaId: guardada.cancha_id,
      fecha: guardada.fecha,
      rangoPendiente: esRangoIsoValido(guardada.inicio, guardada.fin),
    };
  }

  return {
    canchaId: canchaPorDefecto,
    fecha: hoyLima,
    rangoPendiente: null,
  };
}

export function resolverIndicesRango(
  turnos: TurnoPublico[],
  rango: RangoHorarioSeleccionado | null | undefined
): { primero: number; ultimo: number } | null {
  if (!rango || turnos.length === 0) return null;
  const msInicio = Date.parse(rango.inicio);
  const msFin = Date.parse(rango.fin);
  if (Number.isNaN(msInicio) || Number.isNaN(msFin)) return null;

  const primero = turnos.findIndex((t) => t.inicio === rango.inicio || Date.parse(t.inicio) === msInicio);
  const ultimo = turnos.findIndex((t) => t.fin === rango.fin || Date.parse(t.fin) === msFin);
  if (primero < 0 || ultimo < primero) return null;

  const tramo = turnos.slice(primero, ultimo + 1);
  const valido = tramo.every(
    (turno, i) =>
      turno.disponible &&
      turno.precio !== null &&
      (i === 0 || tramo[i - 1].fin === turno.inicio)
  );
  return valido ? { primero, ultimo } : null;
}

export function sincronizarSeleccionTurno(entrada: {
  slug: string;
  complejoId: string;
  canchaId: string | undefined;
  fecha: string;
  inicio?: string;
  fin?: string;
}): void {
  if (typeof window === "undefined" || !entrada.canchaId) return;

  const rango = esRangoIsoValido(entrada.inicio, entrada.fin);
  const almacen = leerAlmacen();
  almacen.ultimo_slug = entrada.slug;
  almacen.por_slug[entrada.slug] = {
    slug: entrada.slug,
    complejo_id: entrada.complejoId,
    cancha_id: entrada.canchaId,
    fecha: entrada.fecha,
    ...(rango ? { inicio: rango.inicio, fin: rango.fin } : {}),
    updated_at: Date.now(),
  };
  guardarAlmacen(almacen);

  const params = new URLSearchParams(window.location.search);
  params.set("slug", entrada.slug);
  params.set("cancha_id", entrada.canchaId);
  params.set("fecha", entrada.fecha);
  if (rango) {
    params.set("inicio", rango.inicio);
    params.set("fin", rango.fin);
  } else {
    params.delete("inicio");
    params.delete("fin");
  }

  const siguienteSearch = `?${params.toString()}`;
  if (window.location.search !== siguienteSearch) {
    window.history.replaceState(
      window.history.state,
      "",
      `${window.location.pathname}${siguienteSearch}${window.location.hash}`
    );
  }
}

export function leerHandoffReservaF4B(slug?: string, hoyLima?: string): HandoffReservaF4B | null {
  const almacen = leerAlmacen();
  const clave = slug ?? almacen.ultimo_slug;
  if (!clave || !Object.hasOwn(almacen.por_slug, clave)) return null;
  const item = almacen.por_slug[clave];
  if (hoyLima && !esFechaValida(item.fecha, hoyLima)) return null;
  const rango = esRangoIsoValido(item.inicio, item.fin);
  if (!rango) return null;

  return {
    slug: item.slug,
    complejo_id: item.complejo_id,
    cancha_id: item.cancha_id,
    fecha: item.fecha,
    inicio: rango.inicio,
    fin: rango.fin,
  };
}

export function limpiarRangoSeleccionTurno(slug: string): void {
  if (typeof window === "undefined") return;
  const almacen = leerAlmacen();
  if (!Object.hasOwn(almacen.por_slug, slug)) return;
  const actual = almacen.por_slug[slug];
  almacen.por_slug[slug] = {
    slug: actual.slug,
    complejo_id: actual.complejo_id,
    cancha_id: actual.cancha_id,
    fecha: actual.fecha,
    updated_at: Date.now(),
  };
  guardarAlmacen(almacen);

  const params = new URLSearchParams(window.location.search);
  if (params.has("inicio") || params.has("fin")) {
    params.delete("inicio");
    params.delete("fin");
    const qs = params.toString();
    window.history.replaceState(
      window.history.state,
      "",
      `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`
    );
  }
}

/**
 * Cotiza contra el endpoint autenticado de JUGADOR (respaldado por sesión Valkey en Go y regla
 * ExigirAdelantoSi4Faltas) cuando el jugador tiene sesión activa, o el endpoint público en modo invitado.
 */
export async function cotizarTurnoFicha(
  slug: string,
  rango: RangoReservaPublica,
  autenticadoJugador: boolean,
  signal?: AbortSignal
): Promise<CotizacionTurnoFicha> {
  if (autenticadoJugador) {
    try {
      return await apiRequest<CotizacionTurnoFicha>(
        `/api/v1/jugador/complejos/${encodeURIComponent(slug)}/cotizar`,
        {
          method: "POST",
          body: { ...rango },
          auth: true,
          signal,
        }
      );
    } catch (err) {
      if (signal?.aborted) throw err;
    }
  }
  return cotizarTurnoPublico(slug, rango, signal);
}
