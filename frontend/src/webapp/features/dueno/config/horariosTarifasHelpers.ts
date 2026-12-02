import type {
  DuenoHorarioAtencionItem,
  DuenoTarifaFranjaItem,
  HorarioDiaInput,
} from "@/webapp/types/dueno";

export interface DiaSemanaMeta {
  /** Convención exacta del backend Go: 0=Domingo .. 6=Sábado */
  diaSemana: number;
  label: string;
  shortLabel: string;
  esFinDeSemana: boolean;
}

export const DIAS_SEMANA_ORDENADOS: readonly DiaSemanaMeta[] = [
  { diaSemana: 1, label: "Lunes", shortLabel: "Lun", esFinDeSemana: false },
  { diaSemana: 2, label: "Martes", shortLabel: "Mar", esFinDeSemana: false },
  { diaSemana: 3, label: "Miércoles", shortLabel: "Mié", esFinDeSemana: false },
  { diaSemana: 4, label: "Jueves", shortLabel: "Jue", esFinDeSemana: false },
  { diaSemana: 5, label: "Viernes", shortLabel: "Vie", esFinDeSemana: false },
  { diaSemana: 6, label: "Sábado", shortLabel: "Sáb", esFinDeSemana: true },
  { diaSemana: 0, label: "Domingo", shortLabel: "Dom", esFinDeSemana: true },
] as const;

export const DIAS_LUNES_A_VIERNES: readonly number[] = [1, 2, 3, 4, 5];
export const DIAS_SABADO_Y_DOMINGO: readonly number[] = [6, 0];
export const DIAS_TODOS: readonly number[] = [1, 2, 3, 4, 5, 6, 0];

export const DEFAULT_MINUTO_APERTURA = 480; // 08:00
export const DEFAULT_MINUTO_CIERRE = 1380; // 23:00
export const MINUTE_STEP = 30;
export const MAX_TARIFA_PRECIO = 99_999_999.99;

export const ETIQUETAS_TARIFA_SUGERIDAS: readonly string[] = [
  "Turno Día",
  "Turno Noche",
  "Fin de semana",
  "Hora muerta",
] as const;

const DIA_BY_INDEX = new Map<number, DiaSemanaMeta>(
  DIAS_SEMANA_ORDENADOS.map((d) => [d.diaSemana, d])
);
const DIA_VISUAL_ORDER = new Map<number, number>(
  DIAS_SEMANA_ORDENADOS.map((d, idx) => [d.diaSemana, idx])
);

export function getDiaLabel(diaSemana: number): string {
  return DIA_BY_INDEX.get(diaSemana)?.label ?? `Día ${diaSemana}`;
}

export function getDiaShortLabel(diaSemana: number): string {
  return DIA_BY_INDEX.get(diaSemana)?.shortLabel ?? `${diaSemana}`;
}

export function getDiaVisualOrder(diaSemana: number): number {
  return DIA_VISUAL_ORDER.get(diaSemana) ?? 99;
}

export function minutesToHHMM(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(1440, Math.trunc(totalMinutes)));
  if (clamped === 1440) return "24:00";
  const hours = Math.floor(clamped / 60);
  const mins = clamped % 60;
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

export function hhmmToMinutes(hhmm: string): number | null {
  const clean = hhmm.trim();
  if (clean === "24:00") return 1440;
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(clean);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export function formatFranjaHoraria(minutoInicio: number, minutoFin: number): string {
  return `${minutesToHHMM(minutoInicio)} – ${minutesToHHMM(minutoFin)}`;
}

export interface TimeOption {
  minutes: number;
  label: string;
}

function buildSteppedOptions(minMinute: number, maxMinute: number, extraMinute?: number): TimeOption[] {
  const values = new Set<number>();
  for (let m = minMinute; m <= maxMinute; m += MINUTE_STEP) values.add(m);
  if (
    extraMinute !== undefined &&
    Number.isInteger(extraMinute) &&
    extraMinute >= minMinute &&
    extraMinute <= maxMinute
  ) {
    values.add(extraMinute);
  }
  return Array.from(values)
    .sort((a, b) => a - b)
    .map((minutes) => ({ minutes, label: minutesToHHMM(minutes) }));
}

export function buildStartMinuteOptions(currentMinute?: number): TimeOption[] {
  return buildSteppedOptions(0, 1410, currentMinute);
}

export function buildEndMinuteOptions(currentMinute?: number): TimeOption[] {
  return buildSteppedOptions(30, 1440, currentMinute);
}

export function buildHorariosDraft(items: readonly DuenoHorarioAtencionItem[]): HorarioDiaInput[] {
  const byDay = new Map<number, DuenoHorarioAtencionItem>();
  for (const item of items) byDay.set(item.dia_semana, item);

  return DIAS_SEMANA_ORDENADOS.map(({ diaSemana }) => {
    const existing = byDay.get(diaSemana);
    return existing
      ? {
          dia_semana: diaSemana,
          minuto_apertura: existing.minuto_apertura,
          minuto_cierre: existing.minuto_cierre,
          cerrado: existing.cerrado,
        }
      : {
          dia_semana: diaSemana,
          minuto_apertura: DEFAULT_MINUTO_APERTURA,
          minuto_cierre: DEFAULT_MINUTO_CIERRE,
          cerrado: false,
        };
  });
}

export function areHorariosEqual(a: readonly HorarioDiaInput[], b: readonly HorarioDiaInput[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (
      a[i].dia_semana !== b[i].dia_semana ||
      a[i].minuto_apertura !== b[i].minuto_apertura ||
      a[i].minuto_cierre !== b[i].minuto_cierre ||
      a[i].cerrado !== b[i].cerrado
    ) {
      return false;
    }
  }
  return true;
}

export function copyMondayToAllDays(draft: readonly HorarioDiaInput[]): HorarioDiaInput[] {
  const monday = draft.find((item) => item.dia_semana === 1);
  if (!monday) return [...draft];
  return draft.map((item) => ({
    dia_semana: item.dia_semana,
    minuto_apertura: monday.minuto_apertura,
    minuto_cierre: monday.minuto_cierre,
    cerrado: monday.cerrado,
  }));
}

export type HorariosValidationResult =
  | { valid: true; payload: HorarioDiaInput[] }
  | { valid: false; message: string; invalidDays: ReadonlySet<number> };

export function validateAndPrepareHorarios(draft: readonly HorarioDiaInput[]): HorariosValidationResult {
  const invalidDays = new Set<number>();
  let openCount = 0;

  const payload: HorarioDiaInput[] = draft.map((item) => {
    if (!item.cerrado) {
      openCount += 1;
      if (
        item.minuto_apertura < 0 ||
        item.minuto_apertura > 1440 ||
        item.minuto_cierre < 0 ||
        item.minuto_cierre > 1440 ||
        item.minuto_cierre <= item.minuto_apertura
      ) {
        invalidDays.add(item.dia_semana);
      }
      return { ...item };
    }

    const safeApertura =
      item.minuto_apertura >= 0 && item.minuto_apertura < 1440
        ? item.minuto_apertura
        : DEFAULT_MINUTO_APERTURA;
    const safeCierre =
      item.minuto_cierre > safeApertura && item.minuto_cierre <= 1440
        ? item.minuto_cierre
        : Math.min(1440, Math.max(DEFAULT_MINUTO_CIERRE, safeApertura + 60));

    return {
      dia_semana: item.dia_semana,
      minuto_apertura: safeApertura,
      minuto_cierre: safeCierre,
      cerrado: true,
    };
  });

  if (openCount < 1) {
    return {
      valid: false,
      message: "Debes mantener al menos 1 día de atención abierto para habilitar turnos y publicar tu complejo.",
      invalidDays,
    };
  }
  if (invalidDays.size > 0) {
    const names = DIAS_SEMANA_ORDENADOS.filter((d) => invalidDays.has(d.diaSemana))
      .map((d) => d.label)
      .join(", ");
    return {
      valid: false,
      message: `La hora de cierre debe ser mayor que la hora de apertura en: ${names}.`,
      invalidDays,
    };
  }
  return { valid: true, payload };
}

export interface TarifaOverlapCandidate {
  canchaId: string | null;
  diaSemana: number;
  minutoInicio: number;
  minutoFin: number;
  activa: boolean;
  excludeId?: string;
}

export function findOverlappingTarifas(
  existing: readonly DuenoTarifaFranjaItem[],
  candidate: TarifaOverlapCandidate
): DuenoTarifaFranjaItem[] {
  if (!candidate.activa || candidate.minutoFin <= candidate.minutoInicio) return [];
  const targetCancha = candidate.canchaId ?? null;
  return existing.filter(
    (item) =>
      item.activa &&
      item.id !== candidate.excludeId &&
      item.dia_semana === candidate.diaSemana &&
      (item.cancha_id ?? null) === targetCancha &&
      candidate.minutoInicio < item.minuto_fin &&
      item.minuto_inicio < candidate.minutoFin
  );
}

export function sortTarifasVisual(items: readonly DuenoTarifaFranjaItem[]): DuenoTarifaFranjaItem[] {
  return [...items].sort((a, b) => {
    const scopeA = a.cancha_id ?? "";
    const scopeB = b.cancha_id ?? "";
    if (scopeA !== scopeB) {
      if (scopeA === "") return -1;
      if (scopeB === "") return 1;
      return scopeA.localeCompare(scopeB);
    }
    const dayDiff = getDiaVisualOrder(a.dia_semana) - getDiaVisualOrder(b.dia_semana);
    return dayDiff !== 0 ? dayDiff : a.minuto_inicio - b.minuto_inicio;
  });
}

export type TarifaBadgeTone = "green" | "blue" | "amber";

export function getTarifaBadgeMeta(tarifa: DuenoTarifaFranjaItem): {
  label: string;
  tone: TarifaBadgeTone;
} {
  const rawLabel = tarifa.etiqueta?.trim() ?? "";
  const normalized = rawLabel.toLowerCase();

  if (rawLabel) {
    if (normalized.includes("noche") || normalized.includes("nocturn") || normalized.includes("estelar")) {
      return { label: rawLabel, tone: "blue" };
    }
    if (
      tarifa.es_hora_muerta ||
      normalized.includes("semana") ||
      normalized.includes("muerta") ||
      normalized.includes("promo") ||
      normalized.includes("feriado")
    ) {
      return { label: rawLabel, tone: "amber" };
    }
    return { label: rawLabel, tone: "green" };
  }
  if (tarifa.es_hora_muerta) return { label: "Hora muerta", tone: "amber" };
  if (tarifa.dia_semana === 0 || tarifa.dia_semana === 6) return { label: "Fin de semana", tone: "amber" };
  if (tarifa.minuto_inicio >= 1080) return { label: "Turno Noche", tone: "blue" };
  return { label: "Turno Día", tone: "green" };
}

export function parsePrecioSolesInput(raw: string): number {
  const clean = raw.trim().replace(",", ".");
  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(clean)) return Number.NaN;
  return Math.round(Number(clean) * 100) / 100;
}
