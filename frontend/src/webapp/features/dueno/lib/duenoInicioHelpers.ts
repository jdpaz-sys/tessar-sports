import {
  formatDateLima,
  formatSoles,
  getDaysRemainingLima,
} from "@/webapp/lib/peruFormat";
import { hasLocation } from "@/webapp/features/dueno/config/coordsParser";
import type { DuenoComplejoPerfil } from "@/webapp/types/dueno";

export interface ChecklistStepItem {
  id: string;
  stepNumber: number;
  title: string;
  helperText: string;
  href: string;
  ready: boolean;
}

export interface Rn03ChecklistSummary {
  steps: ChecklistStepItem[];
  completedCount: number;
  totalCount: number;
  progressPercent: number;
  showOptionalCobrosNote: boolean;
  canPublish: boolean;
}

export interface SuscripcionCardInfo {
  planLabel: string;
  daysLabel: string;
  expirationLabel: string;
  badgeLabel: "Activa" | "Prueba" | "Por vencer" | "Vencida" | "Suspendida";
  tone: "emerald" | "blue" | "amber" | "danger";
}

export function formatComplejoHeading(complejo: DuenoComplejoPerfil): {
  nombre: string;
  ubicacion: string;
  fullTitle: string;
} {
  const ubicacion =
    complejo.distrito?.trim() ||
    complejo.provincia?.trim() ||
    complejo.departamento?.trim() ||
    "";
  return {
    nombre: complejo.nombre,
    ubicacion,
    fullTitle: ubicacion ? `${complejo.nombre} · ${ubicacion}` : complejo.nombre,
  };
}

export function formatModalidadCobroPill(complejo: DuenoComplejoPerfil): string {
  if (complejo.modalidad_pago === "SIN_ADELANTO") {
    return "Cobro 100% en recinto";
  }
  if (complejo.tipo_adelanto === "PORCENTAJE") {
    const pct = complejo.valor_adelanto.toLocaleString("es-PE", { maximumFractionDigits: 2 });
    return `Adelanto ${pct}%`;
  }
  return `Adelanto ${formatSoles(complejo.valor_adelanto, 0)}`;
}

export function buildRn03Checklist(
  complejo: DuenoComplejoPerfil
): Rn03ChecklistSummary {
  const cl = complejo.checklist_publicacion;
  const missingCodes = new Set(cl.requisitos_faltantes.map((r) => r.codigo));

  const datosReady =
    Boolean(complejo.terminos_reserva?.trim()) &&
    !missingCodes.has("TERMINOS_RESERVA_REQUERIDOS") &&
    !missingCodes.has("ADELANTO_INVALIDO");

  const ubicacionReady =
    hasLocation(complejo.lat, complejo.lng) && !missingCodes.has("UBICACION_REQUERIDA");
  const direccionReady =
    Boolean(complejo.direccion_escrita?.trim()) && !missingCodes.has("DIRECCION_REQUERIDA");

  const canchasReady =
    cl.canchas_activas >= 1 && !missingCodes.has("CANCHA_ACTIVA_REQUERIDA");
  const horariosReady =
    cl.horarios_abiertos >= 1 && !missingCodes.has("HORARIO_ABIERTO_REQUERIDO");
  const tarifasReady =
    cl.tarifas_activas >= 1 && !missingCodes.has("TARIFA_ACTIVA_REQUERIDA");

  const steps: ChecklistStepItem[] = [
    {
      id: "perfil",
      stepNumber: 1,
      title: "Datos del complejo y reglas de reserva",
      helperText: datosReady
        ? "Perfil y términos configurados"
        : "Completa los términos y la regla de adelanto cuando corresponda",
      href: "/dueno/config?tab=perfil",
      ready: datosReady,
    },
    {
      id: "ubicacion",
      stepNumber: 2,
      title: "Ubicación GPS en el mapa",
      helperText: ubicacionReady ? "Coordenadas configuradas" : "Marca el ingreso en el mapa",
      href: "/dueno/config?tab=ubicacion",
      ready: ubicacionReady,
    },
    {
      id: "direccion",
      stepNumber: 3,
      title: "Dirección escrita",
      helperText: direccionReady ? complejo.direccion_escrita ?? "" : "Registra la dirección del complejo",
      href: "/dueno/config?tab=ubicacion",
      ready: direccionReady,
    },
    {
      id: "canchas",
      stepNumber: 4,
      title: "Crear al menos 1 cancha activa",
      helperText: canchasReady
        ? `${cl.canchas_activas} ${cl.canchas_activas === 1 ? "cancha activa" : "canchas activas"}`
        : "Registra modalidad (5v5, 7v7...) y tipo de grass",
      href: "/dueno/config?tab=canchas",
      ready: canchasReady,
    },
    {
      id: "horarios",
      stepNumber: 5,
      title: "Configurar horarios de atención",
      helperText: horariosReady
        ? `${cl.horarios_abiertos} ${cl.horarios_abiertos === 1 ? "día abierto" : "días abiertos"}`
        : "Define apertura y cierre por día de la semana",
      href: "/dueno/config?tab=horarios",
      ready: horariosReady,
    },
    {
      id: "tarifas",
      stepNumber: 6,
      title: "Definir tarifas por horario",
      helperText: tarifasReady
        ? `${cl.tarifas_activas} ${cl.tarifas_activas === 1 ? "franja tarifaria activa" : "franjas tarifarias activas"}`
        : "Configura precios en Soles (S/) para día y noche",
      href: "/dueno/config?tab=tarifas",
      ready: tarifasReady,
    },
  ];

  const requiresCobrosStep =
    complejo.modalidad_pago === "CON_ADELANTO" ||
    complejo.exigir_adelanto_si_4_faltas;

  if (requiresCobrosStep) {
    const cobrosReady =
      cl.metodos_pago_activos >= 1 &&
      !missingCodes.has("METODO_PAGO_ACTIVO_REQUERIDO");
    steps.push({
      id: "cobros",
      stepNumber: 7,
      title: "Configurar Yape, Plin o transferencia",
      helperText: cobrosReady
        ? `${cl.metodos_pago_activos} ${cl.metodos_pago_activos === 1 ? "medio de cobro activo" : "medios de cobro activos"}`
        : "Requerido para recibir comprobantes de adelanto",
      href: "/dueno/config?tab=cobros",
      ready: cobrosReady,
    });
  }

  const completedCount = steps.filter((s) => s.ready).length;
  const totalCount = steps.length;
  const progressPercent =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const canPublish =
    completedCount === totalCount &&
    cl.listo_para_publicar;

  return {
    steps,
    completedCount,
    totalCount,
    progressPercent,
    showOptionalCobrosNote:
      complejo.modalidad_pago === "SIN_ADELANTO" && !requiresCobrosStep,
    canPublish,
  };
}

export function deriveSuscripcionInfo(
  complejo: DuenoComplejoPerfil,
  now: Date = new Date()
): SuscripcionCardInfo {
  const days = getDaysRemainingLima(complejo.suscripcion_vence_at, now);
  const formattedDate = formatDateLima(complejo.suscripcion_vence_at);
  const planLabel =
    complejo.estado_suscripcion === "PRUEBA"
      ? "Plan Prueba"
      : "Suscripción Comercial";

  if (complejo.estado_suscripcion === "SUSPENDIDA") {
    return {
      planLabel,
      daysLabel: "Servicio pausado",
      expirationLabel: complejo.suscripcion_vence_at
        ? `Ref. ${formattedDate}`
        : "Contacta a soporte",
      badgeLabel: "Suspendida",
      tone: "danger",
    };
  }

  if (complejo.estado_suscripcion === "VENCIDA" || (days !== null && days < 0)) {
    return {
      planLabel,
      daysLabel: "Plazo vencido",
      expirationLabel: complejo.suscripcion_vence_at
        ? `Venció ${formattedDate}`
        : "Renovación requerida",
      badgeLabel: "Vencida",
      tone: "danger",
    };
  }

  const daysLabel =
    days === null
      ? "Vigencia activa"
      : days === 0
        ? "Vence hoy"
        : days === 1
          ? "1 día restante"
          : `${days} días restantes`;

  const expirationLabel = complejo.suscripcion_vence_at
    ? `Vence ${formattedDate}`
    : "Sin fecha límite";

  if (days !== null && days <= 7) {
    return {
      planLabel,
      daysLabel,
      expirationLabel,
      badgeLabel: "Por vencer",
      tone: "amber",
    };
  }

  if (complejo.estado_suscripcion === "PRUEBA") {
    return {
      planLabel,
      daysLabel,
      expirationLabel,
      badgeLabel: "Prueba",
      tone: "blue",
    };
  }

  return {
    planLabel,
    daysLabel,
    expirationLabel,
    badgeLabel: "Activa",
    tone: "emerald",
  };
}
