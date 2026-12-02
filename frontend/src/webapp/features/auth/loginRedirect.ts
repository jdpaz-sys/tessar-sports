import type { UserRole } from "@/webapp/types/auth";

const DISALLOWED_NEXT_PREFIXES = ["/login", "/admin/acceso"];
const EXTERNAL_SCHEME_PATTERN = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;
const CONTROL_OR_BACKSLASH_PATTERN = /[\u0000-\u001F\u007F\\]/;

/**
 * Valida estrictamente el parámetro ?next=... contra ataques de Open Redirect.
 * Solo acepta rutas internas relativas que inicien con "/" y NO inicien con "//",
 * sin esquemas externos, barras invertidas ni caracteres de control.
 */
export function sanitizeNextPath(
  rawNext: string | null | undefined
): string | null {
  if (typeof rawNext !== "string" || rawNext.length === 0 || rawNext.length > 512) {
    return null;
  }

  const candidate = rawNext.trim();
  if (
    !candidate.startsWith("/") ||
    candidate.startsWith("//") ||
    CONTROL_OR_BACKSLASH_PATTERN.test(candidate) ||
    candidate.includes("://") ||
    EXTERNAL_SCHEME_PATTERN.test(candidate.slice(1))
  ) {
    return null;
  }

  try {
    const parsed = new URL(candidate, "http://localhost");
    if (parsed.origin !== "http://localhost") {
      return null;
    }
    const normalized = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    for (const prefix of DISALLOWED_NEXT_PREFIXES) {
      if (
        parsed.pathname === prefix ||
        parsed.pathname.startsWith(`${prefix}/`)
      ) {
        return null;
      }
    }
    return normalized;
  } catch {
    return null;
  }
}

function isStaffRestrictedPath(path: string): boolean {
  return (
    path === "/admin" ||
    path.startsWith("/admin/") ||
    path === "/dueno" ||
    path.startsWith("/dueno/") ||
    path === "/recepcion" ||
    path.startsWith("/recepcion/")
  );
}

/**
 * Resuelve la ruta destino según el rol autenticado y un ?next= previamente sanitizado.
 * - SUPER_ADMIN -> /admin (o subruta propia si aplica)
 * - DUENO -> /dueno (o subruta propia si aplica)
 * - RECEPCIONISTA -> /recepcion (o subruta propia si aplica)
 * - JUGADOR -> next sanitizado (no restringido a staff) o /
 */
export function resolvePostLoginDestination(
  rol: UserRole,
  rawNext: string | null | undefined
): string {
  const safeNext = sanitizeNextPath(rawNext);

  switch (rol) {
    case "SUPER_ADMIN":
      if (
        safeNext &&
        (safeNext === "/admin" ||
          safeNext.startsWith("/admin/") ||
          safeNext === "/cuenta")
      ) {
        return safeNext;
      }
      return "/admin";

    case "DUENO":
      if (
        safeNext &&
        (safeNext === "/dueno" ||
          safeNext.startsWith("/dueno/") ||
          safeNext === "/cuenta")
      ) {
        return safeNext;
      }
      return "/dueno";

    case "RECEPCIONISTA":
      if (
        safeNext &&
        (safeNext === "/recepcion" ||
          safeNext.startsWith("/recepcion/") ||
          safeNext === "/cuenta")
      ) {
        return safeNext;
      }
      return "/recepcion";

    case "JUGADOR":
      if (safeNext && !isStaffRestrictedPath(safeNext)) {
        return safeNext;
      }
      return "/";
  }
}
