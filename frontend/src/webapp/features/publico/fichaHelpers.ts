import { formatModalidadLabel, formatSuperficieLabel } from "@/webapp/features/dueno/config/configTabs";
import { formatSoles, getTodayIsoDateLima } from "@/webapp/lib/peruFormat";
import type { SuperficieCancha } from "@/webapp/types/dueno";
import type { CanchaPublica, ComplejoFichaPublica } from "@/webapp/types/publico";

export const pagoLabels: Record<string, string> = {
  YAPE: "Yape",
  PLIN: "Plin",
  TRANSFERENCIA: "transferencia bancaria",
};

const etiquetasSuperficie: Record<SuperficieCancha, string> = {
  SINTETICO: "Sintético",
  GRASS_NATURAL: "Grass natural",
  LOZA: "Loza",
  PARQUET: "Parquet",
  ARENA: "Arena",
};

const diasCortos: Record<number, string> = {
  0: "Dom",
  1: "Lun",
  2: "Mar",
  3: "Mié",
  4: "Jue",
  5: "Vie",
  6: "Sáb",
};

const ordenSemana = [1, 2, 3, 4, 5, 6, 0] as const;

export function etiquetaSuperficie(superficie: SuperficieCancha): string {
  return etiquetasSuperficie[superficie] ?? formatSuperficieLabel(superficie);
}

export function importeCorto(valor: number): string {
  return formatSoles(valor).replace(/\.00$/, "");
}

export function fechaRapida(baseIso: string, dias: number): string {
  const fecha = new Date(`${baseIso}T12:00:00-05:00`);
  fecha.setUTCDate(fecha.getUTCDate() + dias);
  return getTodayIsoDateLima(fecha);
}

export function etiquetaFecha(fecha: string, larga = false): string {
  return new Intl.DateTimeFormat("es-PE", {
    timeZone: "America/Lima",
    weekday: larga ? "long" : "short",
    day: "numeric",
    month: larga ? "short" : undefined,
  })
    .format(new Date(`${fecha}T12:00:00-05:00`))
    .replaceAll(".", "");
}

export function tituloCancha(cancha: CanchaPublica): string {
  const modalidad = formatModalidadLabel(cancha.modalidad);
  return cancha.nombre.toLocaleLowerCase("es-PE").includes(modalidad.toLocaleLowerCase("es-PE"))
    ? cancha.nombre
    : `${cancha.nombre} · ${modalidad}`;
}

export function tarifaDesde(ficha: ComplejoFichaPublica, canchaId: string): number | null {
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

export function tarifaMinimaComplejo(ficha: ComplejoFichaPublica): number | null {
  let minimo = Infinity;
  for (const cancha of ficha.canchas) {
    const desde = tarifaDesde(ficha, cancha.id);
    if (desde !== null) minimo = Math.min(minimo, desde);
  }
  return Number.isFinite(minimo) ? minimo : null;
}

function formatoMinutos(minutos: number): string {
  if (minutos >= 1440) return "24:00";
  const horas = Math.floor(Math.max(0, minutos) / 60);
  const resto = Math.max(0, minutos) % 60;
  return `${String(horas).padStart(2, "0")}:${String(resto).padStart(2, "0")}`;
}

function etiquetaDiasAbiertos(dias: number[]): string {
  if (dias.length === 7) return "Lun a Dom";
  if (dias.length === 5 && dias.every((d, i) => d === i + 1)) return "Lun a Vie";
  if (dias.length === 6 && dias.every((d, i) => d === i + 1)) return "Lun a Sáb";
  if (dias.length === 2 && dias[0] === 6 && dias[1] === 0) return "Sáb y Dom";

  const indices = dias.map((d) => ordenSemana.indexOf(d as (typeof ordenSemana)[number]));
  const consecutivo = indices.length >= 3 && indices.every((pos, i) => i === 0 || pos === indices[i - 1] + 1);
  if (consecutivo) {
    return `${diasCortos[dias[0]]} a ${diasCortos[dias[dias.length - 1]]}`;
  }
  return dias.map((d) => diasCortos[d]).join(", ");
}

export function resumenHorariosComplejo(horarios: ComplejoFichaPublica["horarios"]): string | null {
  const mapa = new Map(horarios.map((item) => [item.dia_semana, item]));
  const abiertos = ordenSemana
    .map((dia) => mapa.get(dia))
    .filter((item): item is NonNullable<typeof item> => Boolean(item && !item.cerrado && item.minuto_apertura < item.minuto_cierre));

  if (abiertos.length === 0) return null;

  const base = abiertos[0];
  const uniforme = abiertos.every(
    (item) => item.minuto_apertura === base.minuto_apertura && item.minuto_cierre === base.minuto_cierre
  );
  const dias = etiquetaDiasAbiertos(abiertos.map((item) => item.dia_semana));

  if (uniforme) {
    return `${dias} · ${formatoMinutos(base.minuto_apertura)} – ${formatoMinutos(base.minuto_cierre)}`;
  }

  const hoyLima = getTodayIsoDateLima();
  const diaHoy = new Date(`${hoyLima}T12:00:00-05:00`).getUTCDay();
  const horarioHoy = mapa.get(diaHoy);
  if (horarioHoy && !horarioHoy.cerrado && horarioHoy.minuto_apertura < horarioHoy.minuto_cierre) {
    return `Hoy · ${formatoMinutos(horarioHoy.minuto_apertura)} – ${formatoMinutos(horarioHoy.minuto_cierre)}`;
  }

  const aperturaMinima = Math.min(...abiertos.map((item) => item.minuto_apertura));
  const cierreMaximo = Math.max(...abiertos.map((item) => item.minuto_cierre));
  return `${dias} · ${formatoMinutos(aperturaMinima)} – ${formatoMinutos(cierreMaximo)}`;
}

export function resumenModalidadAtencion(ficha: ComplejoFichaPublica): string {
  const medios = ficha.tipos_metodos_pago.map((tipo) => pagoLabels[tipo] ?? tipo);
  const mediosTexto = medios.length
    ? new Intl.ListFormat("es-PE", { type: "disjunction" }).format(medios)
    : "";
  const reglas = ficha.reglas_reserva;
  const unidad = reglas?.unidad_reserva_min ? `Turnos de ${reglas.unidad_reserva_min} min` : "Turnos por hora";

  if (reglas && reglas.valor_adelanto > 0 && mediosTexto) {
    const adelanto =
      reglas.tipo_adelanto === "PORCENTAJE"
        ? `Adelanto ${reglas.valor_adelanto}%`
        : `Adelanto ${importeCorto(reglas.valor_adelanto)}`;
    return `${unidad} · ${adelanto} vía ${mediosTexto} con validación del complejo`;
  }
  if (mediosTexto) {
    return `${unidad} · Cobro directo (${mediosTexto}) y confirmación del complejo`;
  }
  return `${unidad} · Confirmación directa con la administración del complejo`;
}

export function urlMapaComplejo(ficha: ComplejoFichaPublica): string | null {
  if (typeof ficha.lat !== "number" || typeof ficha.lng !== "number") return null;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${ficha.lat},${ficha.lng}`)}`;
}

export function proximaFechaConAtencion(
  ficha: ComplejoFichaPublica,
  hoy: string,
  canchaId: string | undefined,
  excluirFecha: string
): string | null {
  for (let dias = 0; dias <= 7; dias += 1) {
    const candidata = fechaRapida(hoy, dias);
    if (candidata === excluirFecha) continue;
    const diaSemana = new Date(`${candidata}T12:00:00-05:00`).getUTCDay();
    const abierto = ficha.horarios.some((h) => h.dia_semana === diaSemana && !h.cerrado && h.minuto_apertura < h.minuto_cierre);
    if (!abierto) continue;
    const tieneTarifa = ficha.tarifas.some(
      (t) => t.dia_semana === diaSemana && (t.cancha_id === null || t.cancha_id === canchaId)
    );
    if (tieneTarifa) return candidata;
  }
  return null;
}
