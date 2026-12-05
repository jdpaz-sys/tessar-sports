"use client";

import { Phone } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { formatDateLima, formatTimeLima, toCentimos } from "@/webapp/lib/peruFormat";
import { ApiClientError } from "@/webapp/types/api";
import type { EstadoReservaDueno } from "@/webapp/types/dueno";
import type { ReservaOperativaDetalle, ReservaOperativaItem } from "@/webapp/types/reservasOperacion";

export const boton = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2 text-center text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696] disabled:cursor-not-allowed disabled:opacity-50";
export const secundario = `${boton} border border-slate-300 bg-white text-[#0B2239] hover:bg-slate-50`;
export const primario = `${boton} bg-[#124696] text-white hover:bg-[#0B2239]`;
export const verde = `${boton} bg-[#16A34A] text-slate-950 hover:bg-green-600`;
export const peligro = `${boton} border border-red-300 bg-white text-red-800 hover:bg-red-50`;
export const campo = "min-h-11 w-full min-w-0 rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-[#0B2239] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#124696]";
export const aviso = "rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-[#0B2239]";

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

const mensajesError: Record<string, string> = {
  UNAUTHORIZED: "Tu sesión venció. Ingresa nuevamente para continuar.",
  INVALID_JSON: "Los datos enviados no son válidos. Revisa el formulario y vuelve a intentar.",
  INVALID_ID: "El identificador no es válido. Vuelve a abrir la reserva desde la lista.",
  INVALID_TENANT_ID: "La sede seleccionada no es válida. Vuelve a elegirla.",
  TENANT_REQUIRED: "Tu cuenta requiere una sede asignada. Comunícate con el administrador.",
  TENANT_MISMATCH: "La sede de esta operación cambió. Vuelve a abrir la reserva desde la sede correcta.",
  TENANT_FORBIDDEN: "Tu cuenta no tiene acceso a esta sede. Verifica la sede asignada.",
  FORBIDDEN: "Tu cuenta no puede realizar esta operación. Verifica la sede y el estado de la reserva.",
  RESERVA_NOT_FOUND: "No encontramos la reserva en esta sede. Verifica el código y que la reserva ya esté confirmada. Si el pago sigue pendiente, revisa Validar.",
  COMPROBANTE_NOT_FOUND: "El comprobante ya no está disponible. Actualiza la bandeja.",
  EVIDENCIA_NOT_FOUND: "La imagen del comprobante ya no está disponible. Verifica el abono antes de decidir.",
  HOLD_EXPIRED: "La retención del horario venció. Actualiza la bandeja y verifica el estado de la reserva.",
  INVALID_RESERVA_STATE: "La reserva cambió de estado. Consulta su estado actualizado antes de continuar.",
  INVALID_RESERVA_ORIGEN: "Esta acción solo se aplica a reservas de jugadores o reservas externas.",
  CHECKIN_TEMPRANO: "Puedes registrar la llegada desde 30 minutos antes del inicio.",
  NO_SHOW_FUERA_VENTANA: "Registra la inasistencia desde el fin del partido y hasta 48 horas después.",
  MONTO_NO_CONCILIADO: "El comprobante pendiente no coincide con el adelanto requerido. Revisa el monto y la operación antes de confirmar.",
  RATE_LIMIT_EXCEEDED: "Espera unos segundos antes de volver a intentar.",
  RATE_LIMIT_UNAVAILABLE: "El servicio está temporalmente ocupado. Intenta en unos segundos.",
  INTERNAL_ERROR: "El servidor no pudo completar la operación. Actualiza el estado antes de repetir una acción.",
};

export function errorOperacion(error: unknown, fallback: string): string {
  if (!(error instanceof ApiClientError)) return fallback;
  if (error.code === "VALIDATION_ERROR") {
    if (error.details.metodo_pago_saldo) return "Selecciona un método válido para el saldo cobrado.";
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

export function ContactoReserva({ reserva }: {
  reserva: Pick<ReservaOperativaItem, "jugador_nombre" | "jugador_telefono" | "cliente_externo_nombre" | "cliente_externo_telefono">;
}) {
  const nombre = reserva.jugador_nombre || reserva.cliente_externo_nombre || "Nombre sin registrar";
  const telefono = reserva.jugador_telefono || reserva.cliente_externo_telefono;
  const numero = telefono?.trim().replace(/[^\d+]/g, "");
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3">
      <p className="break-words text-base font-bold text-[#0B2239]">{nombre}</p>
      {numero && (
        <a href={`tel:${numero}`} aria-label={`Llamar al ${telefono}`}
          className="inline-flex min-h-11 items-center gap-2 text-sm font-bold tabular-nums text-[#124696] underline underline-offset-2">
          <Phone className="size-4" aria-hidden="true" />
          {telefono}
        </a>
      )}
    </div>
  );
}

export function DialogoOperativo({ titulo, cerrar, children, amplio = false, lateral = false, ocupado = false }: {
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
    <dialog ref={ref} aria-labelledby={id} onCancel={(event) => { event.preventDefault(); if (!ocupado) cerrar(); }}
      className={`fixed overflow-auto border border-slate-200 bg-white p-0 text-[#0B2239] shadow-2xl backdrop:bg-[#0B2239]/80 ${posicion}`}>
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-slate-200 bg-white p-4">
        <h2 id={id} className="text-lg font-extrabold">{titulo}</h2>
        <button type="button" className={secundario} onClick={cerrar} disabled={ocupado}>Cerrar</button>
      </div>
      {children}
    </dialog>
  );
}
