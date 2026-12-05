export const PERU_MOBILE_LENGTH = 9;
export const PERU_MOBILE_REGEX = /^9\d{8}$/;

export const PERU_PHONE_ERROR_MESSAGE =
  "Ingresa un celular peruano de 9 dígitos (ej. 987 654 321).";

/**
 * Extrae y normaliza hasta 9 dígitos de un celular peruano.
 * Soporta pegado o autocompletado con prefijos +51, 51 o 0051, espacios y guiones.
 */
export function normalizePeruPhone(raw: string | null | undefined): string {
  if (!raw) {
    return "";
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return "";
  }

  const withoutExplicitPrefix = trimmed.replace(/^\+?0051[\s-]*|^\+51[\s-]*/, "");
  const digits = withoutExplicitPrefix.replace(/\D+/g, "");

  if (digits.startsWith("0051") && digits.length >= 13 && digits[4] === "9") {
    return digits.slice(4, 13);
  }
  if (digits.startsWith("51") && digits.length >= 11 && digits[2] === "9") {
    return digits.slice(2, 11);
  }

  return digits.slice(0, PERU_MOBILE_LENGTH);
}

/**
 * Formatea visualmente hasta 9 dígitos como `9XX XXX XXX` para lectura rápida.
 */
export function formatPeruPhoneDisplay(raw: string | null | undefined): string {
  const digits = normalizePeruPhone(raw);
  if (digits.length <= 3) {
    return digits;
  }
  if (digits.length <= 6) {
    return `${digits.slice(0, 3)} ${digits.slice(3)}`;
  }
  return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 9)}`;
}

/**
 * Formatea un número válido con prefijo internacional `+51 9XX XXX XXX` para tarjetas y vistas previas.
 */
export function formatPeruPhoneWithPrefix(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) {
    return "";
  }
  const clean = normalizePeruPhone(trimmed);
  if (PERU_MOBILE_REGEX.test(clean)) {
    return `+51 ${formatPeruPhoneDisplay(clean)}`;
  }
  return trimmed;
}

export function isValidPeruMobile(raw: string | null | undefined): boolean {
  return PERU_MOBILE_REGEX.test(normalizePeruPhone(raw));
}

/**
 * Verifica compatibilidad con registros históricos ya persistidos en Go (`auth.ValidatePhone`: 7..20 chars, 7..15 dígitos).
 */
export function isLegacyGoPhoneCompatible(raw: string | null | undefined): boolean {
  const trimmed = (raw ?? "").trim();
  if (trimmed.length < 7 || trimmed.length > 20) {
    return false;
  }
  let digits = 0;
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch >= "0" && ch <= "9") {
      digits += 1;
    } else if (ch === "+" && i === 0) {
      continue;
    } else if (ch === " " || ch === "-") {
      continue;
    } else {
      return false;
    }
  }
  return digits >= 7 && digits <= 15;
}

export interface ValidatePeruPhoneOptions {
  required?: boolean;
  /**
   * Valor original cargado desde base de datos. Si el registro histórico tenía otro formato válido en Go
   * y el usuario no modificó el campo, permite guardar otros datos sin bloquear el formulario.
   */
  legacyOriginal?: string | null;
}

/**
 * Devuelve el valor limpio listo para enviar al backend Go:
 * - Si es un celular peruano válido (o fue editado), envía los 9 dígitos limpios (`987654321`).
 * - Si proviene intacto de un registro histórico compatible con Go, preserva su valor recortado.
 */
export function resolvePhoneForPayload(
  currentDigits: string,
  legacyOriginal?: string | null
): string {
  const clean = normalizePeruPhone(currentDigits);
  if (!clean) {
    return "";
  }
  if (PERU_MOBILE_REGEX.test(clean)) {
    return clean;
  }
  const legacyTrimmed = (legacyOriginal ?? "").trim();
  if (
    legacyTrimmed &&
    clean === normalizePeruPhone(legacyTrimmed) &&
    isLegacyGoPhoneCompatible(legacyTrimmed)
  ) {
    return legacyTrimmed;
  }
  return clean;
}

export function validatePeruPhoneField(
  currentValue: string,
  options: ValidatePeruPhoneOptions = {}
): string | null {
  const clean = normalizePeruPhone(currentValue);
  if (!clean) {
    return options.required ? PERU_PHONE_ERROR_MESSAGE : null;
  }
  if (PERU_MOBILE_REGEX.test(clean)) {
    return null;
  }
  const legacyTrimmed = (options.legacyOriginal ?? "").trim();
  if (
    legacyTrimmed &&
    clean === normalizePeruPhone(legacyTrimmed) &&
    isLegacyGoPhoneCompatible(legacyTrimmed)
  ) {
    return null;
  }
  return PERU_PHONE_ERROR_MESSAGE;
}
