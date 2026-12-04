"use client";

import { useEffect, useRef, useState } from "react";
import type { ReservaOperativaDetalle } from "@/webapp/types/reservasOperacion";
import { ApiClientError, isAbortError } from "@/webapp/types/api";
import { errorOperacion } from "./reservasUI";

export function moverFechaAgenda(fecha: string, dias: number) {
  const calendario = new Date(`${fecha}T12:00:00Z`);
  calendario.setUTCDate(calendario.getUTCDate() + dias);
  return calendario.toISOString().slice(0, 10);
}

function errorAgenda(error: unknown, fallback: string) {
  if (error instanceof ApiClientError) {
    if (error.code === "SLOT_NOT_AVAILABLE") {
      return "Ese horario coincide con una reserva o un bloqueo. Elige otro rango o revisa la agenda actualizada.";
    }
    if (error.code === "TARIFA_NO_CONFIGURADA") {
      return "Falta una tarifa para este rango. Ingresa el total acordado o elige otro horario.";
    }
    if (error.code === "CANCHA_NOT_FOUND") return "La cancha ya no está activa. Actualiza la agenda y elige otra.";
    if (error.code === "RESERVA_NOT_FOUND") return "El turno ya no está disponible en esta sede. Actualiza la agenda.";
    if (["VALIDATION_ERROR", "SLOT_IN_PAST", "OUT_OF_OPERATING_HOURS", "INVALID_RESERVATION_UNIT", "COMPLEJO_CERRADO"].includes(error.code)) {
      return Object.values(error.details)[0] ?? error.message;
    }
  }
  return errorOperacion(error, fallback);
}

export function useMutacionAgenda() {
  const solicitud = useRef<AbortController | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => () => solicitud.current?.abort(), []);

  async function ejecutar(
    operacion: (signal: AbortSignal) => Promise<ReservaOperativaDetalle>,
    completar: (reserva: ReservaOperativaDetalle) => void,
    alFallar: (error: unknown) => void,
  ) {
    if (solicitud.current) return;
    const controller = new AbortController();
    solicitud.current = controller;
    setError("");
    setOcupado(true);
    try {
      const reserva = await operacion(controller.signal);
      if (!controller.signal.aborted) completar(reserva);
    } catch (err) {
      if (!controller.signal.aborted && !isAbortError(err)) {
        setError(errorAgenda(err, "No se pudo guardar el cambio. Revisa la agenda antes de reintentar."));
        alFallar(err);
      }
    } finally {
      solicitud.current = null;
      if (!controller.signal.aborted) setOcupado(false);
    }
  }

  return { ejecutar, ocupado, error, setError };
}
