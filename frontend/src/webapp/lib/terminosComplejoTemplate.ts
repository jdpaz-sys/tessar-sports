import { formatSoles } from "@/webapp/lib/peruFormat";
import type { TipoAdelantoComplejo } from "@/webapp/types/dueno";

/**
 * Límite duro exacto validado en Go (`backend/internal/modules/complejos/service.go`: `utf8.RuneCountInString(*term) > 10000`).
 */
export const MAX_TERMINOS_RESERVA_RUNES = 10_000;

export type ModalidadCobroUI = "parcial" | "total" | "recinto";

export interface TerminosComplejoTemplateParams {
  nombreComplejo?: string | null;
  modalidadCobro: ModalidadCobroUI;
  tipoAdelanto: TipoAdelantoComplejo;
  valorAdelanto: number;
  holdDuracionMin?: number;
  horasMinCancelacion?: number;
  exigirAdelantoSi4Faltas?: boolean;
}

export interface PreviewTerminosBlock {
  heading: string | null;
  body: string;
}

export function countTerminosRunes(text: string): number {
  return Array.from(text).length;
}

function describeReglaPagoLegal({
  modalidadCobro,
  tipoAdelanto,
  valorAdelanto,
  exigirAdelantoSi4Faltas,
}: Pick<
  TerminosComplejoTemplateParams,
  "modalidadCobro" | "tipoAdelanto" | "valorAdelanto" | "exigirAdelantoSi4Faltas"
>): string {
  if (modalidadCobro === "total") {
    return "el pago adelantado del 100% de la tarifa del turno";
  }

  if (modalidadCobro === "recinto") {
    if (exigirAdelantoSi4Faltas) {
      return "la solicitud de turno con pago del 100% en puerta (salvo usuarios con 4 o más inasistencias registradas, a quienes el sistema exige abono previo)";
    }
    return "la confirmación de la solicitud con pago del 100% de la tarifa en recepción antes de ingresar a cancha";
  }

  const safeVal = Number.isFinite(valorAdelanto) && valorAdelanto > 0 ? valorAdelanto : 50;
  if (tipoAdelanto === "MONTO_FIJO") {
    return `el abono de separación de ${formatSoles(safeVal)} por turno`;
  }
  const pctLabel = Number.isInteger(safeVal)
    ? String(safeVal)
    : safeVal.toLocaleString("es-PE", { maximumFractionDigits: 2 });
  return `el adelanto del ${pctLabel}% del valor del turno`;
}

/**
 * Genera una plantilla de Términos y Condiciones de Reserva redactada con estándar jurídico-comercial peruano
 * (alineada al deber de información previa de la Ley N.º 29571 — Código de Protección y Defensa del Consumidor / Indecopi)
 * y lenguaje claro para cualquier jugador.
 */
export function buildTerminosLegalesPeru(
  params: TerminosComplejoTemplateParams
): string {
  const rawName = (params.nombreComplejo ?? "").trim();
  const establecimiento = rawName ? `«${rawName}»` : "el Complejo Deportivo";
  const holdMin =
    typeof params.holdDuracionMin === "number" &&
    params.holdDuracionMin >= 5 &&
    params.holdDuracionMin <= 30
      ? params.holdDuracionMin
      : 10;
  const horasReprog =
    typeof params.horasMinCancelacion === "number" &&
    params.horasMinCancelacion >= 0 &&
    params.horasMinCancelacion <= 168
      ? params.horasMinCancelacion
      : 24;
  const reglaPago = describeReglaPagoLegal(params);
  const ventanaReprog =
    horasReprog > 0
      ? `con una anticipación mínima de ${horasReprog} ${horasReprog === 1 ? "hora" : "horas"} respecto del inicio del turno`
      : "antes del inicio del turno reservado";

  return [
    `TÉRMINOS Y CONDICIONES DE RESERVA Y USO DE CANCHAS — ${establecimiento.toUpperCase()}`,
    `En cumplimiento del deber de información previa previsto en el Código de Protección y Defensa del Consumidor (Ley N.º 29571), toda reserva realizada por el usuario implica la lectura y aceptación expresa de las siguientes reglas operativas:`,
    `1. PERFECCIONAMIENTO Y CONFIRMACIÓN DE LA RESERVA: La selección de horario otorga un bloqueo temporal de ${holdMin} minutos para completar ${reglaPago} directamente a las cuentas oficiales (Yape, Plin o transferencia bancaria) de ${establecimiento}. La reserva solo queda perfeccionada y confirmada cuando la administración del complejo verifica la recepción efectiva de los fondos y emite el pase QR de confirmación. El envío de capturas adulteradas, ilegibles o sin abono real anula la solicitud de inmediato.`,
    `2. POLÍTICA ESTRICTA DE NO DEVOLUCIÓN: Una vez validada la reserva y bloqueada la cancha de forma exclusiva para el usuario, los importes abonados (adelanto o pago total) NO SON REEMBOLSABLES en efectivo, billetera digital ni transferencia por desistimiento, cancelación unilateral, tardanza, equipo incompleto, lluvia ligera o inasistencia del usuario. Únicamente procederá la devolución íntegra del monto abonado o la reprogramación sin recargo cuando ${establecimiento} no pueda habilitar la cancha por causa imputable al establecimiento o caso fortuito / fuerza mayor debidamente acreditado.`,
    `3. PUNTUALIDAD, SALDO EN PUERTA E INASISTENCIA (NO-SHOW): El titular y su grupo deben presentarse en recepción al menos 10 minutos antes del inicio del turno, exhibir su pase QR y cancelar el 100% del saldo pendiente antes de ingresar al campo de juego. La no presentación dentro de la tolerancia operativa se registrará como inasistencia («No-Show»), generando la pérdida del turno reservado sin derecho a reembolso. Acumular 4 o más inasistencias habilita la exigencia automática de pago adelantado obligatorio en futuras reservas. El turno concluye puntualmente a la hora pactada, aun cuando el grupo haya ingresado con retraso.`,
    `4. REPROGRAMACIONES (SUJETAS A APROBACIÓN DEL COMPLEJO): Cualquier solicitud excepcional de cambio de horario deberá comunicarse directamente a la administración de ${establecimiento} ${ventanaReprog}. La reprogramación no es automática: queda sujeta a evaluación del establecimiento, se admite por única vez por reserva y depende estrictamente de la disponibilidad de horarios de igual o mayor tarifa (abonando la diferencia tarifaria correspondiente).`,
    `5. USO DE INSTALACIONES, CONDUCTA Y RESPONSABILIDAD CIVIL: Es obligatorio el uso de calzado deportivo adecuado para la superficie de la cancha (queda prohibido el uso de chimpunes con toperoles metálicos o calzado que dañe el grass sintético o piso deportivo). Se prohíbe el ingreso o permanencia de personas en estado de ebriedad, bajo efectos de sustancias ilícitas o que incurran en agresiones físicas o verbales, reservándose ${establecimiento} el derecho de admisión y retiro sin devolución. El titular de la reserva asume responsabilidad civil directa y solidaria por cualquier daño material ocasionado a arcos, redes, mallas, luminarias, grass o instalaciones por los integrantes o acompañantes de su grupo.`,
    `6. INDEPENDENCIA OPERATIVA Y COMPROBANTES DE PAGO: El servicio efectivo de alquiler de cancha, la atención en el recinto, la recaudación directa del precio y la emisión del comprobante de pago correspondiente (Boleta de Venta o Factura solicitada por el usuario) son de exclusiva titularidad y responsabilidad de ${establecimiento}. La plataforma digital actúa únicamente como canal tecnológico de gestión de disponibilidad y reservas, sin captar ni intermediar dinero de los jugadores.`,
  ].join("\n\n");
}

/**
 * Estructura cualquier texto de términos en bloques legibles para la vista previa del jugador.
 */
export function parseTerminosForPlayerPreview(rawText: string): {
  title: string | null;
  blocks: PreviewTerminosBlock[];
} {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { title: null, blocks: [] };
  }

  const paragraphs = trimmed
    .split(/\n{2,}/)
    .map((chunk) => chunk.trim())
    .filter(Boolean);

  let title: string | null = null;
  let startIndex = 0;

  if (
    paragraphs.length > 1 &&
    paragraphs[0].length <= 140 &&
    !/^\d+[.)]\s/.test(paragraphs[0]) &&
    paragraphs[0] === paragraphs[0].toUpperCase()
  ) {
    title = paragraphs[0];
    startIndex = 1;
  }

  const blocks: PreviewTerminosBlock[] = [];
  for (const para of paragraphs.slice(startIndex)) {
    const clauseMatch = /^(\d+[.)]\s*[^:\n]{3,95}):\s*([\s\S]+)$/.exec(para);
    if (clauseMatch) {
      blocks.push({
        heading: clauseMatch[1].trim(),
        body: clauseMatch[2].trim(),
      });
    } else {
      blocks.push({
        heading: null,
        body: para,
      });
    }
  }

  return { title, blocks };
}
