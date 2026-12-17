export const FECHA_MINIMA_AGENDA = "0001-01-01";
export const FECHA_MAXIMA_AGENDA = "9999-12-30";

const fechaLarga = new Intl.DateTimeFormat("es-PE", {
  timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric",
});
const fechaCorta = new Intl.DateTimeFormat("es-PE", {
  timeZone: "UTC", weekday: "short", day: "numeric", month: "short",
});
const soloMes = new Intl.DateTimeFormat("es-PE", { timeZone: "UTC", month: "long" });

function fechaUTC(fecha: string) {
  return new Date(`${fecha}T12:00:00Z`);
}

function limitarFecha(fecha: Date) {
  if (fecha.getUTCFullYear() < 1) return FECHA_MINIMA_AGENDA;
  if (fecha.getUTCFullYear() > 9999) return FECHA_MAXIMA_AGENDA;
  return fecha.toISOString().slice(0, 10) > FECHA_MAXIMA_AGENDA
    ? FECHA_MAXIMA_AGENDA : fecha.toISOString().slice(0, 10);
}

export function esFechaAgenda(fecha: string | null): fecha is string {
  if (!fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha) || fecha < FECHA_MINIMA_AGENDA || fecha > FECHA_MAXIMA_AGENDA) return false;
  const date = fechaUTC(fecha);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(fecha);
}

export function diaSemanaAgenda(fecha: string) {
  return (fechaUTC(fecha).getUTCDay() + 6) % 7;
}

export function desplazarDiaAgenda(fecha: string, dias: number) {
  const date = fechaUTC(fecha);
  date.setUTCDate(date.getUTCDate() + dias);
  return limitarFecha(date);
}

export function desplazarMesAgenda(fecha: string, meses: number) {
  const date = fechaUTC(fecha);
  const dia = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() + meses, 1);
  const ultimo = new Date(date);
  ultimo.setUTCMonth(ultimo.getUTCMonth() + 1, 0);
  date.setUTCDate(Math.min(dia, ultimo.getUTCDate()));
  return limitarFecha(date);
}

export function semanasAgenda(mes: string) {
  const inicio = `${mes}-01`;
  const primerDia = diaSemanaAgenda(inicio);
  const ultimo = fechaUTC(inicio);
  ultimo.setUTCMonth(ultimo.getUTCMonth() + 1, 0);
  const total = mes === "9999-12" ? 30 : ultimo.getUTCDate();
  return Array.from({ length: Math.ceil((primerDia + total) / 7) }, (_, semana) =>
    Array.from({ length: 7 }, (_, columna) => {
      const dia = semana * 7 + columna - primerDia + 1;
      return dia >= 1 && dia <= total ? `${mes}-${String(dia).padStart(2, "0")}` : null;
    })
  );
}

export function etiquetaFechaAgenda(fecha: string, corta = false) {
  return (corta ? fechaCorta : fechaLarga).format(fechaUTC(fecha));
}

export const nombresMesesAgenda = Array.from({ length: 12 }, (_, mes) =>
  soloMes.format(new Date(Date.UTC(2024, mes, 1)))
);
