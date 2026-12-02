const MESES_CORTOS_ES = [
  "Ene",
  "Feb",
  "Mar",
  "Abr",
  "May",
  "Jun",
  "Jul",
  "Ago",
  "Sep",
  "Oct",
  "Nov",
  "Dic",
] as const;

export function formatSoles(amount: number, nonFiniteFallback = amount): string {
  const safe = Number.isFinite(amount) ? amount : nonFiniteFallback;
  return `S/ ${safe.toLocaleString("es-PE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDateLima(iso: string | null | undefined): string {
  if (!iso) {
    return "Sin vencimiento";
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "Sin vencimiento";
  }
  const parts = new Intl.DateTimeFormat("es-PE", {
    timeZone: "America/Lima",
    day: "2-digit",
    month: "numeric",
    year: "numeric",
  }).formatToParts(date);

  const day = parts.find((p) => p.type === "day")?.value ?? "";
  const monthNum = Number(parts.find((p) => p.type === "month")?.value ?? "1");
  const year = parts.find((p) => p.type === "year")?.value ?? "";
  const monthLabel = MESES_CORTOS_ES[monthNum - 1] ?? "";
  return `${day} ${monthLabel} ${year}`.trim();
}

export function formatDateTimeLima(iso: string | null | undefined): string {
  if (!iso) {
    return "";
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const datePart = formatDateLima(iso);
  const timePart = formatTimeLima(iso);
  return timePart ? `${datePart} · ${timePart}` : datePart;
}

export function formatTimeLima(iso: string | null | undefined): string {
  if (!iso) {
    return "";
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const parts = new Intl.DateTimeFormat("es-PE", {
    timeZone: "America/Lima",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const hour = parts.find((p) => p.type === "hour")?.value ?? "00";
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  return `${hour.padStart(2, "0")}:${minute.padStart(2, "0")}`;
}

export function getTodayIsoDateLima(now: Date = new Date()): string {
  const safeNow = Number.isNaN(now.getTime()) ? new Date() : now;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Lima",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(safeNow);

  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export function getDaysRemainingLima(
  iso: string | null | undefined,
  now: Date = new Date()
): number | null {
  if (!iso) {
    return null;
  }
  const target = new Date(iso);
  if (Number.isNaN(target.getTime())) {
    return null;
  }
  const diffMs = target.getTime() - now.getTime();
  if (diffMs < 0) {
    return Math.floor(diffMs / 86_400_000);
  }
  return Math.ceil(diffMs / 86_400_000);
}

export function toCentimos(amount: number): number {
  return Math.round(amount * 100);
}
