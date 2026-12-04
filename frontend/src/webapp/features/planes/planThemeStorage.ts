import type { Plan, PlanPeriodicidad } from "@/webapp/types/admin";

export type PlanPastelThemeId =
  | "blanco_nube"
  | "azul_cielo"
  | "menta_suave"
  | "azul_hielo"
  | "turquesa_claro"
  | "arena_crema"
  | "durazno_suave"
  | "gris_perla"
  | "lima_pastel"
  | "acero"
  | "marino"
  | "corporativo";

export interface PlanPastelTheme {
  id: PlanPastelThemeId;
  name: string;
  bg: string;
  border: string;
  swatch: string;
  textPrimary: "#0B2239";
  textSecondary: "#334155";
}

export const PLAN_PASTEL_THEMES: readonly PlanPastelTheme[] = [
  {
    id: "blanco_nube",
    name: "Blanco Nube",
    bg: "#FFFFFF",
    border: "#E2E8F0",
    swatch: "#F8FAFC",
    textPrimary: "#0B2239",
    textSecondary: "#334155",
  },
  {
    id: "azul_cielo",
    name: "Azul Cielo",
    bg: "#F0F9FF",
    border: "#BAE6FD",
    swatch: "#BAE6FD",
    textPrimary: "#0B2239",
    textSecondary: "#334155",
  },
  {
    id: "menta_suave",
    name: "Menta Suave",
    bg: "#ECFDF5",
    border: "#A7F3D0",
    swatch: "#A7F3D0",
    textPrimary: "#0B2239",
    textSecondary: "#334155",
  },
  {
    id: "azul_hielo",
    name: "Azul Hielo",
    bg: "#EFF6FF",
    border: "#BFDBFE",
    swatch: "#BFDBFE",
    textPrimary: "#0B2239",
    textSecondary: "#334155",
  },
  {
    id: "turquesa_claro",
    name: "Turquesa Claro",
    bg: "#F0FDFA",
    border: "#99F6E4",
    swatch: "#99F6E4",
    textPrimary: "#0B2239",
    textSecondary: "#334155",
  },
  {
    id: "arena_crema",
    name: "Arena",
    bg: "#F5F5F4",
    border: "#D6D3D1",
    swatch: "#D6D3D1",
    textPrimary: "#0B2239",
    textSecondary: "#334155",
  },
  {
    id: "durazno_suave",
    name: "Bronce Suave",
    bg: "#F8EFE8",
    border: "#B98365",
    swatch: "#DFC2AF",
    textPrimary: "#0B2239",
    textSecondary: "#334155",
  },
  {
    id: "gris_perla",
    name: "Gris Perla",
    bg: "#F8FAFC",
    border: "#CBD5E1",
    swatch: "#CBD5E1",
    textPrimary: "#0B2239",
    textSecondary: "#334155",
  },
  {
    id: "lima_pastel",
    name: "Esmeralda Suave",
    bg: "#F0FDF4",
    border: "#86EFAC",
    swatch: "#86EFAC",
    textPrimary: "#0B2239",
    textSecondary: "#334155",
  },
  {
    id: "acero",
    name: "Acero",
    bg: "#F1F5F9",
    border: "#94A3B8",
    swatch: "#CBD5E1",
    textPrimary: "#0B2239",
    textSecondary: "#334155",
  },
  {
    id: "marino",
    name: "Azul Marino",
    bg: "#EDF2F7",
    border: "#0B2239",
    swatch: "#0B2239",
    textPrimary: "#0B2239",
    textSecondary: "#334155",
  },
  {
    id: "corporativo",
    name: "Azul Corporativo",
    bg: "#EAF4FF",
    border: "#124696",
    swatch: "#124696",
    textPrimary: "#0B2239",
    textSecondary: "#334155",
  },
] as const;

const THEME_BY_ID = new Map<PlanPastelThemeId, PlanPastelTheme>(
  PLAN_PASTEL_THEMES.map((theme) => [theme.id, theme])
);

const STORAGE_KEY = "fdp_admin_plan_themes_v1";
const EMPTY_THEMES: Record<string, PlanPastelThemeId> = {};

let cachedThemesSnapshot: Record<string, PlanPastelThemeId> | null = null;
const themeListeners = new Set<() => void>();

function notifyThemeListeners(): void {
  for (const listener of themeListeners) {
    listener();
  }
}

export function getDefaultThemeIdForPeriodicidad(
  periodicidad: PlanPeriodicidad
): PlanPastelThemeId {
  switch (periodicidad) {
    case "PRUEBA":
      return "acero";
    case "MENSUAL":
      return "menta_suave";
    case "ANUAL":
      return "azul_cielo";
  }
}

export function getThemeById(id: PlanPastelThemeId): PlanPastelTheme {
  return THEME_BY_ID.get(id) ?? PLAN_PASTEL_THEMES[0];
}

export function getServerPlanThemesSnapshot(): Record<
  string,
  PlanPastelThemeId
> {
  return EMPTY_THEMES;
}

export function readStoredPlanThemes(): Record<string, PlanPastelThemeId> {
  if (typeof window === "undefined") {
    return EMPTY_THEMES;
  }
  if (cachedThemesSnapshot !== null) {
    return cachedThemesSnapshot;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      cachedThemesSnapshot = EMPTY_THEMES;
      return cachedThemesSnapshot;
    }
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") {
      cachedThemesSnapshot = EMPTY_THEMES;
      return cachedThemesSnapshot;
    }
    const sanitized: Record<string, PlanPastelThemeId> = {};
    for (const [planId, value] of Object.entries(parsed)) {
      const normalized = value === "rosa_palido" ? "gris_perla" : value;
      if (
        typeof normalized === "string" &&
        THEME_BY_ID.has(normalized as PlanPastelThemeId)
      ) {
        sanitized[planId] = normalized as PlanPastelThemeId;
      }
    }
    cachedThemesSnapshot = sanitized;
    return cachedThemesSnapshot;
  } catch {
    cachedThemesSnapshot = EMPTY_THEMES;
    return cachedThemesSnapshot;
  }
}

export function subscribePlanThemes(listener: () => void): () => void {
  themeListeners.add(listener);
  return () => {
    themeListeners.delete(listener);
  };
}

function persistThemes(next: Record<string, PlanPastelThemeId>): void {
  cachedThemesSnapshot = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignorado si localStorage está restringido
    }
  }
  notifyThemeListeners();
}

export function savePlanTheme(
  planId: string,
  themeId: PlanPastelThemeId
): Record<string, PlanPastelThemeId> {
  const current = readStoredPlanThemes();
  const next: Record<string, PlanPastelThemeId> = {
    ...current,
    [planId]: themeId,
  };
  persistThemes(next);
  return next;
}

export function clearPlanTheme(
  planId: string
): Record<string, PlanPastelThemeId> {
  const current = readStoredPlanThemes();
  if (!Object.hasOwn(current, planId)) {
    return current;
  }
  const rest = { ...current };
  delete rest[planId];
  persistThemes(rest);
  return rest;
}

const COMMERCIAL_THEMES: Record<string, PlanPastelThemeId> = {
  COBRE: "durazno_suave",
  PLATA: "acero",
  ORO: "marino",
  DIAMANTE: "corporativo",
};

export function resolvePlanTheme(
  plan: Pick<Plan, "id" | "periodicidad" | "codigo" | "nombre">,
  overrides: Record<string, PlanPastelThemeId>
): PlanPastelTheme {
  const tier = [plan.codigo, plan.nombre]
    .flatMap((value) =>
      value
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toUpperCase()
        .split(/[^A-Z]+/)
    )
    .find((word) => Object.hasOwn(COMMERCIAL_THEMES, word));
  const defaultTheme = tier
    ? COMMERCIAL_THEMES[tier]
    : getDefaultThemeIdForPeriodicidad(plan.periodicidad);
  return getThemeById(overrides[plan.id] ?? defaultTheme);
}
