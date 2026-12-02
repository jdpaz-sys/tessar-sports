import type {
  DuenoOperativoHoyBundle,
  DuenoReservaItem,
  DuenoReservasListResponse,
} from "@/webapp/types/dueno";

export interface SlaPorValidarSummary {
  total: number;
  demoradasCount: number;
  hasSlaBreach: boolean;
  maxMinutosEspera: number;
}

export interface OperativoKpis {
  porValidar: number;
  partidosHoy: number | null;
  cobradoHoy: number | null;
  porCobrarPuerta: number | null;
}

export function evaluateSlaSolicitudes(
  porValidarList: DuenoReservasListResponse | undefined,
  nowMs: number = Date.now()
): SlaPorValidarSummary {
  if (!porValidarList) {
    return {
      total: 0,
      demoradasCount: 0,
      hasSlaBreach: false,
      maxMinutosEspera: 0,
    };
  }

  let demoradasCount = 0;
  let maxMinutosEspera = 0;

  for (const item of porValidarList.items) {
    if (item.estado !== "POR_VALIDAR") {
      continue;
    }
    const startedAt = item.por_validar_desde ? Date.parse(item.por_validar_desde) : NaN;
    const elapsedMs = Number.isFinite(startedAt) ? nowMs - startedAt : 0;
    const serverMinutes = item.minutos_espera_validacion ?? 0;
    maxMinutosEspera = Math.max(maxMinutosEspera, serverMinutes, Math.floor(elapsedMs / 60_000));
    if (item.alerta_demora || serverMinutes > 30 || elapsedMs > 30 * 60_000) {
      demoradasCount += 1;
    }
  }

  return {
    total: porValidarList.total,
    demoradasCount,
    hasSlaBreach: demoradasCount > 0,
    maxMinutosEspera,
  };
}

export function computeOperativoKpis(
  porValidarTotal: number,
  bundle: DuenoOperativoHoyBundle | undefined
): OperativoKpis {
  if (bundle?.resumenHoy) {
    const partidosConfirmadosYCompletados =
      bundle.resumenHoy.ocupacion_por_cancha.reduce(
        (acc, c) => acc + c.reservas_efectivas,
        0
      );
    return {
      porValidar: porValidarTotal,
      partidosHoy: partidosConfirmadosYCompletados,
      cobradoHoy: bundle.resumenHoy.finanzas.ingresos_confirmados_total,
      porCobrarPuerta: bundle.resumenHoy.finanzas.saldos_pendientes_por_cobrar,
    };
  }

  const agenda = bundle?.agendaHoy;
  const porCobrarPuerta = agenda && agenda.items.length >= agenda.total
    ? agenda.items.reduce((saldo, item) => (
        item.origen !== "BLOQUEO_MANTENIMIENTO" && item.estado === "CONFIRMADA"
          ? saldo + item.saldo_pendiente
          : saldo
      ), 0)
    : null;

  return {
    porValidar: porValidarTotal,
    partidosHoy: null,
    cobradoHoy: null,
    porCobrarPuerta,
  };
}

export function selectProximosPartidosHoy(
  items: readonly DuenoReservaItem[] | undefined,
  nowMs: number = Date.now()
): DuenoReservaItem[] {
  if (!items || items.length === 0) {
    return [];
  }
  return items
    .filter(
      (item) =>
        Date.parse(item.inicio) >= nowMs &&
        item.origen !== "BLOQUEO_MANTENIMIENTO" &&
        (item.estado === "CONFIRMADA" || item.estado === "POR_VALIDAR")
    )
    .sort((a, b) => {
      const tsA = new Date(a.inicio).getTime();
      const tsB = new Date(b.inicio).getTime();
      return (Number.isFinite(tsA) ? tsA : 0) - (Number.isFinite(tsB) ? tsB : 0);
    });
}

export function resolveReservaPlayerName(item: DuenoReservaItem): string {
  return (
    item.jugador_nombre?.trim() ||
    item.cliente_externo_nombre?.trim() ||
    "Jugador reservado"
  );
}
