import type {
  DuenoConfigTabId,
  ModalidadCancha,
  SuperficieCancha,
} from "@/webapp/types/dueno";

export interface DuenoConfigTabMeta {
  id: DuenoConfigTabId;
  label: string;
  round: 1 | 2;
}

export const DUENO_CONFIG_TABS: readonly DuenoConfigTabMeta[] = [
  { id: "perfil", label: "Perfil y Reglas", round: 1 },
  { id: "ubicacion", label: "Ubicación", round: 1 },
  { id: "fotos", label: "Fotos", round: 1 },
  { id: "canchas", label: "Canchas", round: 1 },
  { id: "horarios", label: "Horarios", round: 2 },
  { id: "tarifas", label: "Tarifas", round: 2 },
  { id: "cobros", label: "Cobros", round: 2 },
  { id: "cupones", label: "Cupones", round: 2 },
  { id: "recepcionistas", label: "Recepcionistas", round: 2 },
] as const;

const VALID_TAB_IDS = new Set<string>(DUENO_CONFIG_TABS.map((t) => t.id));

/**
 * Valida estrictamente contra la lista blanca `VALID_TAB_IDS` (inmune a prototype pollution).
 * Devuelve `null` cuando no hay parámetro explícito `?tab=` válido, habilitando el Hub móvil en `< md`.
 */
export function parseExplicitDuenoConfigTab(
  raw: string | null
): DuenoConfigTabId | null {
  if (!raw) {
    return null;
  }
  const normalized = raw.trim().toLowerCase();
  if (VALID_TAB_IDS.has(normalized)) {
    return normalized as DuenoConfigTabId;
  }
  return null;
}

export function parseDuenoConfigTab(raw: string | null): DuenoConfigTabId {
  return parseExplicitDuenoConfigTab(raw) ?? "perfil";
}

export interface ProximamenteTabDetail {
  title: string;
  summary: string;
  bullets: readonly string[];
  prevTab: DuenoConfigTabId;
  prevTabLabel: string;
}

export const RONDA2_TAB_DETAILS: Record<
  "horarios" | "tarifas" | "cobros" | "cupones" | "recepcionistas",
  ProximamenteTabDetail
> = {
  horarios: {
    title: "Horarios semanales de atención",
    summary:
      "Configura la hora de apertura y cierre de lunes a domingo, o marca días cerrados por mantenimiento.",
    bullets: [
      "Apertura y cierre diario independiente (Lunes a Domingo)",
      "Sincronización inmediata con la agenda y el buscador de jugadores",
    ],
    prevTab: "canchas",
    prevTabLabel: "Revisar Canchas",
  },
  tarifas: {
    title: "Tarifas dinámicas por horario (S/)",
    summary:
      "Define precios por hora en Soles (S/) para turnos de día, noche o promociones de hora muerta.",
    bullets: [
      "Tarifas generales del complejo o diferenciadas por cancha",
      "Validación automática sin cruces ni solapamientos de franjas",
    ],
    prevTab: "canchas",
    prevTabLabel: "Revisar Canchas",
  },
  cobros: {
    title: "Medios de cobro directo (Yape, Plin y Transferencia)",
    summary:
      "Registra tus números de destino, cuentas bancarias y códigos QR propios para recibir adelantos sin intermediarios.",
    bullets: [
      "Carga optimizada de código QR de Yape o Plin",
      "Opcional mientras operes con cobro 100% en recinto",
    ],
    prevTab: "perfil",
    prevTabLabel: "Ver Reglas de Cobro",
  },
  cupones: {
    title: "Cupones promocionales del complejo",
    summary:
      "Crea códigos de descuento en porcentaje (%) o monto fijo (S/) con límite de usos y vigencia.",
    bullets: [
      "Control de tope máximo de canjes y fechas de validez",
      "Opción acumulable o exclusiva frente a tarifas de hora muerta",
    ],
    prevTab: "canchas",
    prevTabLabel: "Revisar Canchas",
  },
  recepcionistas: {
    title: "Cuentas de recepcionistas en puerta",
    summary:
      "Habilita accesos operativos para tu personal encargado de validar pases QR y cobrar saldos en cancha.",
    bullets: [
      "Permisos acotados a control de ingreso y operación diaria",
      "Activación o desactivación inmediata cuando cambie tu equipo",
    ],
    prevTab: "perfil",
    prevTabLabel: "Ir a Perfil y Reglas",
  },
};

export const MODALIDAD_GROUPS: readonly {
  label: string;
  options: readonly { value: ModalidadCancha; label: string }[];
}[] = [
  {
    label: "Fútbol",
    options: [
      { value: "5v5", label: "Fútbol 5" },
      { value: "6v6", label: "Fútbol 6" },
      { value: "7v7", label: "Fútbol 7" },
      { value: "8v8", label: "Fútbol 8" },
      { value: "9v9", label: "Fútbol 9" },
      { value: "11v11", label: "Fútbol 11" },
      { value: "FUTSAL", label: "Futsal" },
    ],
  },
  {
    label: "Otros deportes",
    options: [
      { value: "VOLEY", label: "Vóley" },
      { value: "VOLEY_PLAYA", label: "Vóley Playa" },
      { value: "BASQUET", label: "Básquet" },
      { value: "TENIS", label: "Tenis" },
      { value: "PADEL", label: "Pádel" },
      { value: "MULTIDEPORTIVA", label: "Multideportiva" },
    ],
  },
];

export const SUPERFICIE_OPTIONS: readonly {
  value: SuperficieCancha;
  label: string;
}[] = [
  { value: "SINTETICO", label: "Grass sintético" },
  { value: "GRASS_NATURAL", label: "Grass natural" },
  { value: "LOZA", label: "Losa" },
  { value: "PARQUET", label: "Parquet" },
  { value: "ARENA", label: "Arena" },
] as const;

export function formatModalidadLabel(modalidad: string): string {
  const found = MODALIDAD_GROUPS.flatMap((group) => group.options).find((item) => item.value === modalidad);
  return found?.label ?? modalidad;
}

export function formatSuperficieLabel(superficie: string): string {
  const found = SUPERFICIE_OPTIONS.find((item) => item.value === superficie);
  return found ? found.label : superficie;
}
