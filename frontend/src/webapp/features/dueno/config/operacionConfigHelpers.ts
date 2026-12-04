import type {
  DuenoCuponItem,
  DuenoMetodoPagoItem,
  TipoDescuentoCupon,
  TipoMetodoPagoDueno,
} from "@/webapp/types/duenoOperacionConfig";

export const ENTIDADES_BANCARIAS_PRESET = [
  "BCP",
  "BBVA",
  "Interbank",
  "Scotiabank",
] as const;

export type EntidadBancariaPreset =
  | (typeof ENTIDADES_BANCARIAS_PRESET)[number]
  | "OTRO";

export interface MetodoPagoBrandBadge {
  label: string;
  badgeClassName: string;
  dotClassName: string | null;
}

/**
 * Resuelve el badge de marca en Cobros usando exclusivamente los colores
 * autorizados por excepción de marca externa (Yape, Plin, BCP, BBVA, Interbank, Scotiabank u Otro).
 */
export function getMetodoPagoBrandBadge(
  metodo: Pick<DuenoMetodoPagoItem, "tipo" | "entidad_financiera">
): MetodoPagoBrandBadge {
  if (metodo.tipo === "YAPE") {
    return {
      label: "Yape",
      badgeClassName: "bg-[#742284] text-[#FFFFFF]",
      dotClassName: "bg-white/90",
    };
  }

  if (metodo.tipo === "PLIN") {
    return {
      label: "Plin",
      badgeClassName: "border border-[#00C4B4]/40 bg-[#E6FAF8] text-[#007A70]",
      dotClassName: "bg-[#00C4B4]",
    };
  }

  const rawBank = (metodo.entidad_financiera ?? "").trim();
  const normalized = rawBank.toUpperCase();

  if (normalized === "BCP" || normalized.includes("CREDITO") || normalized.includes("CRÉDITO")) {
    return {
      label: "Transferencia BCP",
      badgeClassName: "bg-[#002A8D] text-[#FFFFFF]",
      dotClassName: null,
    };
  }
  if (normalized === "BBVA") {
    return {
      label: "Transferencia BBVA",
      badgeClassName: "bg-[#004481] text-[#FFFFFF]",
      dotClassName: null,
    };
  }
  if (normalized === "INTERBANK") {
    return {
      label: "Transferencia Interbank",
      badgeClassName: "bg-[#009B3A] text-[#FFFFFF]",
      dotClassName: null,
    };
  }
  if (normalized === "SCOTIABANK") {
    return {
      label: "Transferencia Scotiabank",
      badgeClassName: "bg-[#EC111A] text-[#FFFFFF]",
      dotClassName: null,
    };
  }

  return {
    label: rawBank ? `Transferencia · ${rawBank}` : "Transferencia bancaria",
    badgeClassName: "bg-[#374151] text-[#FFFFFF]",
    dotClassName: null,
  };
}

export function resolveBankPresetSelection(
  entidadFinanciera: string | null | undefined
): { preset: EntidadBancariaPreset; customName: string } {
  const clean = (entidadFinanciera ?? "").trim();
  if (!clean) {
    return { preset: "BCP", customName: "" };
  }
  const matched = ENTIDADES_BANCARIAS_PRESET.find(
    (b) => b.toUpperCase() === clean.toUpperCase()
  );
  if (matched) {
    return { preset: matched, customName: "" };
  }
  return { preset: "OTRO", customName: clean };
}

export function getMetodoPagoTipoTitle(tipo: TipoMetodoPagoDueno): string {
  if (tipo === "YAPE") return "Yape";
  if (tipo === "PLIN") return "Plin";
  return "Transferencia bancaria";
}

// ---------- Cupones Helpers ----------

export function normalizeCuponCodigoInput(raw: string): string {
  return raw.toUpperCase().replace(/\s+/g, "");
}

export function validateCuponCodigoClient(codigo: string): string | null {
  if (codigo.length < 2 || codigo.length > 40) {
    return "El código debe tener entre 2 y 40 caracteres.";
  }
  if (!/^[A-Z0-9_-]+$/.test(codigo)) {
    return "Solo se permiten letras mayúsculas (A-Z), números, guion (-) y guion bajo (_).";
  }
  return null;
}

export function formatCuponDiscountLabel(
  tipo: TipoDescuentoCupon,
  valor: number
): string {
  if (tipo === "PORCENTAJE") {
    const formatted = Number.isInteger(valor) ? String(valor) : valor.toFixed(2);
    return `${formatted}% de descuento`;
  }
  return `S/ ${valor.toFixed(2)} de descuento`;
}

export function isCuponAgotado(cupon: Pick<DuenoCuponItem, "max_usos" | "usos_actuales">): boolean {
  return cupon.max_usos !== null && cupon.usos_actuales >= cupon.max_usos;
}

export function isCuponVencido(
  cupon: Pick<DuenoCuponItem, "valido_hasta">,
  nowMs = Date.now()
): boolean {
  if (!cupon.valido_hasta) return false;
  const ts = Date.parse(cupon.valido_hasta);
  return Number.isFinite(ts) && ts < nowMs;
}

const MONTHS_SHORT_ES = [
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

export function formatShortLimaDate(isoString: string | null): string | null {
  if (!isoString) return null;
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Lima",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value;
  const monthIdx = Number(parts.find((p) => p.type === "month")?.value) - 1;
  const day = Number(parts.find((p) => p.type === "day")?.value);
  if (!year || monthIdx < 0 || monthIdx > 11 || !day) return null;
  return `${day} ${MONTHS_SHORT_ES[monthIdx]} ${year}`;
}

export function toLimaDateInputValue(isoString?: string | null): string {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Lima",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function getTodayLimaDateInput(): string {
  return toLimaDateInputValue(new Date().toISOString());
}

export function limaStartOfDayRfc3339(yyyyMmDd: string): string {
  return `${yyyyMmDd}T00:00:00-05:00`;
}

export function limaEndOfDayRfc3339(yyyyMmDd: string): string {
  return `${yyyyMmDd}T23:59:59-05:00`;
}

// ---------- Recepcionistas Helpers (ValidatePhone / ValidatePassword / CSPRNG) ----------

/**
 * Espejo exacto de auth.ValidatePhone en Go:
 * - Longitud recortada 7..20
 * - Entre 7 y 15 dígitos
 * - Solo dígitos, '+' opcional en índice 0, espacios o '-'
 */
export function validatePhoneGoCompatible(phone: string): boolean {
  const trimmed = phone.trim();
  const byteLength = textEncoder.encode(trimmed).length;
  if (byteLength < 7 || byteLength > 20) {
    return false;
  }
  let digits = 0;
  const number = trimmed.startsWith("+") ? trimmed.slice(1) : trimmed;
  for (const ch of number) {
    if (/^\p{Decimal_Number}$/u.test(ch)) {
      digits += 1;
    } else if (ch === " " || ch === "-") {
      continue;
    } else {
      return false;
    }
  }
  return digits >= 7 && digits <= 15;
}

export function validateEmailGoCompatible(rawEmail: string): boolean {
  const trimmed = rawEmail.trim().toLowerCase();
  if (trimmed.length < 5 || trimmed.length > 180 || trimmed.includes(" ")) {
    return false;
  }
  const atIdx = trimmed.indexOf("@");
  if (atIdx <= 0 || atIdx !== trimmed.lastIndexOf("@")) {
    return false;
  }
  const domain = trimmed.slice(atIdx + 1);
  return (
    domain.length >= 3 &&
    domain.includes(".") &&
    !domain.startsWith(".") &&
    !domain.endsWith(".")
  );
}

const textEncoder = new TextEncoder();

/**
 * Espejo exacto de auth.ValidatePassword en Go:
 * - Longitud en bytes UTF-8 entre 8 y 128
 * - No puede contener únicamente espacios
 */
export function validatePasswordGoCompatible(password: string): string | null {
  const byteLen = textEncoder.encode(password).length;
  if (byteLen < 8) {
    return "La contraseña debe tener al menos 8 caracteres.";
  }
  if (byteLen > 128) {
    return "La contraseña no debe exceder 128 caracteres.";
  }
  if (password.trim() === "") {
    return "La contraseña no puede contener solo espacios.";
  }
  return null;
}

function secureRandomIndex(maxExclusive: number): number {
  const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
  const buf = new Uint32Array(1);
  do {
    crypto.getRandomValues(buf);
  } while (buf[0] >= limit);
  return buf[0] % maxExclusive;
}

/**
 * Genera una contraseña temporal criptográficamente segura (12 caracteres)
 * usando exclusivamente crypto.getRandomValues y cumpliendo ValidatePassword de Go.
 */
export function generateSecureTempPassword(length = 12): string {
  const safeLen = Math.min(32, Math.max(10, length));
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const symbols = "!@#$%&*";
  const all = upper + lower + digits + symbols;

  const chars: string[] = [
    upper[secureRandomIndex(upper.length)],
    lower[secureRandomIndex(lower.length)],
    digits[secureRandomIndex(digits.length)],
    symbols[secureRandomIndex(symbols.length)],
  ];

  while (chars.length < safeLen) {
    chars.push(all[secureRandomIndex(all.length)]);
  }

  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = secureRandomIndex(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join("");
}
