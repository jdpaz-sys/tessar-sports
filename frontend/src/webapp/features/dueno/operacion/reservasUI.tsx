"use client";

import { CircleCheck, Phone, Wallet, X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import {
  formatDateLima,
  formatDateTimeLima,
  formatSoles,
  formatTimeLima,
  toCentimos,
} from "@/webapp/lib/peruFormat";
import { ApiClientError } from "@/webapp/types/api";
import type { EstadoReservaDueno } from "@/webapp/types/dueno";
import {
  METODOS_PAGO_SALDO,
  type MetodoPagoSaldo,
  type ReservaOperativaDetalle,
  type ReservaOperativaItem,
} from "@/webapp/types/reservasOperacion";

export const boton =
  "inline-flex min-h-11 touch-manipulation items-center justify-center gap-2 rounded-xl px-4 py-2 text-center text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696] disabled:cursor-not-allowed disabled:opacity-50";
export const secundario = `${boton} border border-slate-300 bg-white text-[#0B2239] hover:bg-[#F7FAFC]`;
export const primario = `${boton} bg-[#124696] text-white hover:bg-[#0B2239]`;
export const verde = `${boton} bg-[#16A34A] text-[#0B2239] hover:bg-green-500`;
export const peligro = `${boton} border border-red-200 bg-white text-red-700 hover:bg-red-50`;
export const campo =
  "min-h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-[#0B2239] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#124696]";
export const aviso =
  "rounded-xl border border-amber-300 bg-amber-50/90 px-4 py-3 text-sm font-medium text-[#0B2239]";

export const labelsEstadoReserva: Record<EstadoReservaDueno, string> = {
  PENDIENTE_PAGO: "Pendiente de pago",
  POR_VALIDAR: "Por validar",
  CONFIRMADA: "Confirmada",
  COMPLETADA: "Completada",
  EXPIRADA: "Vencida",
  RECHAZADA: "Rechazada",
  CANCELADA: "Cancelada",
  NO_SHOW: "Inasistencia",
};

export const etiquetasMetodoPagoSaldo: Record<MetodoPagoSaldo, string> = {
  EFECTIVO: "Efectivo",
  YAPE: "Yape",
  PLIN: "Plin",
  TRANSFERENCIA: "Transferencia",
  TARJETA: "Tarjeta",
  OTRO: "Otro",
};

const etiquetasMetodoPagoGeneral: Record<string, string> = {
  ...etiquetasMetodoPagoSaldo,
  MERCADOPAGO: "Mercado Pago",
  CULQI: "Culqi",
};

export function formatearMetodoPago(metodo?: string | null): string {
  if (!metodo) return "";
  const clave = metodo.trim().toUpperCase();
  return etiquetasMetodoPagoGeneral[clave] ?? metodo;
}

export function claseEstadoReserva(estado: EstadoReservaDueno, bloqueo = false): string {
  if (bloqueo) return "border-slate-300 bg-slate-100 text-slate-700";
  switch (estado) {
    case "POR_VALIDAR":
    case "PENDIENTE_PAGO":
      return "border-amber-300 bg-amber-50 text-amber-950";
    case "CONFIRMADA":
      return "border-[#124696]/25 bg-blue-50 text-[#124696]";
    case "COMPLETADA":
      return "border-[#16A34A]/35 bg-green-50 text-[#0B2239]";
    case "CANCELADA":
    case "RECHAZADA":
    case "NO_SHOW":
      return "border-red-200 bg-red-50 text-red-800";
    default:
      return "border-slate-200 bg-slate-100 text-slate-700";
  }
}

const mensajesError: Record<string, string> = {
  UNAUTHORIZED: "Tu sesión venció. Ingresa nuevamente para continuar.",
  INVALID_JSON: "Los datos enviados no son válidos. Revisa el formulario y vuelve a intentar.",
  INVALID_ID: "El identificador no es válido. Vuelve a abrir la reserva desde la lista.",
  INVALID_TENANT_ID: "La sede seleccionada no es válida. Vuelve a elegirla.",
  TENANT_REQUIRED: "Tu cuenta requiere una sede asignada. Comunícate con el administrador.",
  TENANT_MISMATCH: "La sede de esta operación cambió. Vuelve a abrir la reserva desde la sede correcta.",
  TENANT_FORBIDDEN: "Tu cuenta no tiene acceso a esta sede. Verifica la sede asignada.",
  FORBIDDEN: "Tu cuenta no puede realizar esta operación. Verifica la sede y el estado de la reserva.",
  RESERVA_NOT_FOUND:
    "No encontramos la reserva en esta sede. Verifica el código y que la reserva ya esté confirmada. Si el pago sigue pendiente, revisa Validar pagos.",
  COMPROBANTE_NOT_FOUND: "El comprobante ya no está disponible. Actualiza la bandeja.",
  EVIDENCIA_NOT_FOUND: "La imagen del comprobante ya no está disponible. Verifica el abono antes de decidir.",
  HOLD_EXPIRED: "La retención del horario venció. Actualiza la bandeja y verifica el estado de la reserva.",
  INVALID_RESERVA_STATE: "La reserva cambió de estado. Consulta su estado actualizado antes de continuar.",
  INVALID_RESERVA_ORIGEN: "Esta acción solo se aplica a reservas de jugadores o reservas externas.",
  CHECKIN_TEMPRANO: "Puedes registrar la llegada desde 30 minutos antes del inicio.",
  NO_SHOW_FUERA_VENTANA: "Registra la inasistencia desde el fin del partido y hasta 48 horas después.",
  MONTO_NO_CONCILIADO:
    "El comprobante pendiente no coincide con el adelanto esperado. Revisa el importe y la operación antes de confirmar.",
  RATE_LIMIT_EXCEEDED: "Espera unos segundos antes de volver a intentar.",
  RATE_LIMIT_UNAVAILABLE: "El servicio está temporalmente ocupado. Intenta en unos segundos.",
  INTERNAL_ERROR: "El servidor no pudo completar la operación. Consulta el estado actualizado antes de repetir la acción.",
};

export function errorOperacion(error: unknown, fallback: string): string {
  if (!(error instanceof ApiClientError)) return fallback;
  if (error.code === "VALIDATION_ERROR") {
    if (error.details.metodo_pago_saldo) return "Selecciona un método de pago válido para el cobro en cancha.";
    if (error.details.motivo) return "Revisa la longitud del motivo e inténtalo nuevamente.";
    return "Revisa los filtros ingresados e inténtalo nuevamente.";
  }
  return mensajesError[error.code] ?? (error.isNetworkError ? error.message : fallback);
}

export function formatearHorarioReserva(inicio: string, fin: string) {
  const fecha = formatDateLima(inicio);
  const fechaFin = formatDateLima(fin);
  const horaFin = formatTimeLima(fin);
  return `${fecha} · ${formatTimeLima(inicio)}–${fecha === fechaFin ? horaFin : `${fechaFin} · ${horaFin}`}`;
}

export function saldoPorCobrar(reserva: Pick<ReservaOperativaDetalle, "saldo_pagado_at" | "saldo_pendiente">) {
  return !reserva.saldo_pagado_at && toCentimos(reserva.saldo_pendiente) > 0 ? reserva.saldo_pendiente : 0;
}

export function ContactoReserva({
  reserva,
}: {
  reserva: Pick<
    ReservaOperativaItem,
    "jugador_nombre" | "jugador_telefono" | "cliente_externo_nombre" | "cliente_externo_telefono"
  >;
}) {
  const nombre = reserva.jugador_nombre || reserva.cliente_externo_nombre || "Nombre sin registrar";
  const telefono = reserva.jugador_telefono || reserva.cliente_externo_telefono;
  const numero = telefono?.trim().replace(/[^\d+]/g, "");
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <p className="break-words text-base font-bold text-[#0B2239]">{nombre}</p>
      {numero && (
        <a
          href={`tel:${numero}`}
          aria-label={`Llamar al ${telefono}`}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-1 text-sm font-bold tabular-nums text-[#124696] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696]"
        >
          <Phone className="size-4 shrink-0" aria-hidden="true" />
          {telefono}
        </a>
      )}
    </div>
  );
}

export function SelectorMetodoPagoCancha({
  valor,
  onChange,
  disabled = false,
}: {
  valor: MetodoPagoSaldo | "";
  onChange: (metodo: MetodoPagoSaldo) => void;
  disabled?: boolean;
}) {
  const labelId = useId();
  return (
    <div className="space-y-2">
      <p id={labelId} className="text-sm font-bold text-[#0B2239]">
        Método recibido en cancha
      </p>
      <div role="radiogroup" aria-labelledby={labelId} className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {METODOS_PAGO_SALDO.map((opcion) => {
          const activo = valor === opcion;
          return (
            <button
              key={opcion}
              type="button"
              role="radio"
              aria-checked={activo}
              disabled={disabled}
              onClick={() => onChange(opcion)}
              className={`min-h-11 touch-manipulation rounded-xl border px-3 py-2 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696] disabled:cursor-not-allowed disabled:opacity-50 ${
                activo
                  ? "border-[#124696] bg-[#124696] text-white"
                  : "border-slate-300 bg-white text-[#0B2239] hover:border-[#124696]/45 hover:bg-[#F7FAFC]"
              }`}
            >
              {etiquetasMetodoPagoSaldo[opcion]}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ResumenEconomicoReserva({
  reserva,
  destacado = false,
}: {
  reserva: Pick<
    ReservaOperativaDetalle,
    | "estado"
    | "monto_total"
    | "monto_adelanto"
    | "adelanto_recibido"
    | "saldo_pendiente"
    | "saldo_cobrado"
    | "saldo_por_cobrar"
    | "saldo_pagado_at"
    | "metodo_pago_saldo"
    | "checkin_at"
    | "correccion_inasistencia"
    | "responsable_cobro"
  >;
  destacado?: boolean;
}) {
  const previaConfirmacion = reserva.estado === "POR_VALIDAR" || reserva.estado === "PENDIENTE_PAGO";
  const activaOCompletada = reserva.estado === "CONFIRMADA" || reserva.estado === "COMPLETADA";
  const inasistencia = reserva.estado === "NO_SHOW";
  const pendienteCancha = reserva.saldo_por_cobrar;
  const totalRecibido = reserva.adelanto_recibido + reserva.saldo_cobrado;
  const noCobrado = Math.max(0, toCentimos(reserva.monto_total) - toCentimos(totalRecibido)) / 100;
  const tienePactadoCancha = toCentimos(reserva.saldo_pendiente) > 0;
  const pagoCompleto = activaOCompletada && toCentimos(pendienteCancha) === 0;

  return (
    <section
      aria-label="Resumen económico de la reserva"
      className="overflow-hidden rounded-2xl border border-slate-200 bg-[#F7FAFC] text-[#0B2239] tabular-nums"
    >
      {activaOCompletada && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 border-b px-3.5 py-3 sm:px-4 ${
            pendienteCancha > 0
              ? "border-amber-200 bg-amber-50/90"
              : "border-[#16A34A]/25 bg-green-50/80"
          }`}
        >
          <div className="flex min-w-0 items-center gap-2">
            {pendienteCancha > 0 ? (
              <Wallet className="size-4 shrink-0 text-amber-900" aria-hidden="true" />
            ) : (
              <CircleCheck className="size-4 shrink-0 text-[#16A34A]" aria-hidden="true" />
            )}
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-700">
                {pendienteCancha > 0
                  ? reserva.correccion_inasistencia
                    ? "Asistencia corregida · Falta registrar cobro"
                    : reserva.checkin_at
                    ? "Llegada confirmada · Falta registrar cobro"
                    : "Pendiente de pago en cancha"
                  : reserva.saldo_pagado_at
                    ? "Cobrado en cancha · Pago completo"
                    : "Sin pago pendiente en cancha"}
              </p>
              {pagoCompleto && toCentimos(totalRecibido) > 0 && (
                <p className="text-xs font-semibold text-slate-600">
                  Total recibido: {formatSoles(totalRecibido)}
                </p>
              )}
            </div>
          </div>
          <p className={`${destacado ? "text-xl sm:text-2xl" : "text-lg"} font-extrabold tracking-tight text-[#0B2239]`}>
            {formatSoles(pendienteCancha)}
          </p>
        </div>
      )}

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 p-3.5 text-sm sm:grid-cols-4 sm:p-4">
        <div>
          <dt className="text-xs font-semibold text-slate-600">{inasistencia ? "Precio acordado" : "Total"}</dt>
          <dd className="mt-0.5 font-extrabold">{formatSoles(reserva.monto_total)}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-slate-600">
            {previaConfirmacion ? "Adelanto esperado" : "Adelanto recibido"}
          </dt>
          <dd className="mt-0.5 font-extrabold">
            {formatSoles(previaConfirmacion ? reserva.monto_adelanto : reserva.adelanto_recibido)}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-slate-600">Cobrado en cancha</dt>
          <dd className="mt-0.5 font-extrabold">{formatSoles(reserva.saldo_cobrado)}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-slate-600">
            {inasistencia ? "Importe no cobrado" : previaConfirmacion ? "Previsto en cancha" : "Pendiente de pago en cancha"}
          </dt>
          <dd className={`mt-0.5 font-extrabold ${pendienteCancha > 0 ? "text-amber-950" : "text-[#0B2239]"}`}>
            {formatSoles(inasistencia ? noCobrado : previaConfirmacion ? reserva.saldo_pendiente : pendienteCancha)}
          </dd>
        </div>
      </dl>

      {(reserva.saldo_pagado_at || (!activaOCompletada && !previaConfirmacion && tienePactadoCancha)) && (
        <div className="border-t border-slate-200/80 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-600 sm:px-4">
          {reserva.saldo_pagado_at ? (
            <p>
              Importe acordado para pagar en cancha: <strong className="font-bold text-[#0B2239]">{formatSoles(reserva.saldo_pendiente)}</strong>
              {" · "}Cobrado el {formatDateTimeLima(reserva.saldo_pagado_at)}
              {reserva.metodo_pago_saldo ? ` (${formatearMetodoPago(reserva.metodo_pago_saldo)})` : ""}
              {reserva.responsable_cobro ? ` · ${reserva.responsable_cobro}` : ""}
            </p>
          ) : (
            <p>
              Importe acordado para pagar en cancha:{" "}
              <strong className="font-bold text-[#0B2239]">{formatSoles(reserva.saldo_pendiente)}</strong>
            </p>
          )}
        </div>
      )}
    </section>
  );
}

export function DialogoOperativo({
  titulo,
  cerrar,
  children,
  amplio = false,
  lateral = false,
  ocupado = false,
}: {
  titulo: string;
  cerrar: () => void;
  children: ReactNode;
  amplio?: boolean;
  lateral?: boolean;
  ocupado?: boolean;
}) {
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const posicion = lateral
    ? "inset-x-0 bottom-0 mt-auto max-h-[94dvh] w-full max-w-none rounded-t-2xl sm:inset-y-0 sm:right-0 sm:left-auto sm:m-0 sm:h-dvh sm:max-h-dvh sm:max-w-lg sm:rounded-none"
    : `inset-0 m-auto max-h-[100dvh] ${amplio ? "h-dvh max-w-none w-screen" : "w-[calc(100%-2rem)] max-w-lg rounded-2xl"}`;

  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        if (!ocupado) cerrar();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !ocupado) cerrar();
      }}
      className={`fixed overflow-auto border border-slate-200 bg-white p-0 text-[#0B2239] shadow-2xl backdrop:bg-[#0B2239]/65 ${posicion}`}
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-4 py-3.5 backdrop-blur-sm sm:px-5">
        <h2 id={id} className="text-lg font-extrabold tracking-tight">
          {titulo}
        </h2>
        <button
          type="button"
          className={`${secundario} min-w-11 px-3`}
          onClick={cerrar}
          disabled={ocupado}
          aria-label="Cerrar panel"
        >
          <X className="size-4 shrink-0" aria-hidden="true" />
          <span>Cerrar</span>
        </button>
      </div>
      {children}
    </dialog>
  );
}
