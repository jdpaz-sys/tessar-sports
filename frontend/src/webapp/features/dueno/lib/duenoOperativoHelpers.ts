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
  partidosHoy: number;
  cobradoHoy: number;
  porCobrarPuerta: number;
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
    let minutos = item.minutos_espera_validacion ?? 0;
    if (!minutos && item.por_validar_desde) {
      const parsed = new Date(item.por_validar_desde).getTime();
      if (Number.isFinite(parsed) && nowMs > parsed) {
        minutos = Math.floor((nowMs - parsed) / 60_000);
      }
    }
    if (minutos > maxMinutosEspera) {
      maxMinutosEspera = minutos;
    }
    if (item.alerta_demora || minutos > 30) {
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

  const items = bundle?.agendaHoy?.items ?? [];
  let partidosHoy = 0;
  let cobradoHoy = 0;
  let porCobrarPuerta = 0;

  for (const item of items) {
    if (item.origen === "BLOQUEO_MANTENIMIENTO") {
      continue;
    }
    if (item.estado === "CONFIRMADA") {
      partidosHoy += 1;
      cobradoHoy += item.monto_adelanto;
      porCobrarPuerta += item.saldo_pendiente;
    }
  }

  return {
    porValidar: porValidarTotal,
    partidosHoy,
    cobradoHoy,
    porCobrarPuerta,
  };
}

export function selectProximosPartidosHoy(
  items: readonly DuenoReservaItem[] | undefined
): DuenoReservaItem[] {
  if (!items || items.length === 0) {
    return [];
  }
  return items
    .filter(
      (item) =>
        item.origen !== "BLOQUEO_MANTENIMIENTO" &&
        (item.estado === "CONFIRMADA" || item.estado === "POR_VALIDAR")
    )
    .slice()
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
