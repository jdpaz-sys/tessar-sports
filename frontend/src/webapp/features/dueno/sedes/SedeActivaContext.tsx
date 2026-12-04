"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { getDuenoComplejoId, setDuenoComplejoId } from "@/webapp/api/client";
import { getMisComplejos } from "@/webapp/api/dueno";
import { getSessionScope } from "@/webapp/api/storage";
import { ApiClientError, isAbortError } from "@/webapp/types/api";
import type { MisComplejos, SedeDueno } from "@/webapp/types/duenoPlan";
import { describeError, type FormIssue } from "../components/DuenoForms";

interface SedeActivaState {
  sedeActiva: SedeDueno | undefined;
  resumen: MisComplejos | undefined;
  actualizadoEn: number;
  cargando: boolean;
  error: FormIssue | null;
  seleccionarSede: (id: string) => Promise<void>;
  actualizarResumen: () => Promise<void>;
}

const SedeActivaContext = createContext<SedeActivaState | null>(null);

function sedeYaNoDisponible(error: unknown): boolean {
  return error instanceof ApiClientError && ["TENANT_FORBIDDEN", "COMPLEJO_NOT_FOUND"].includes(error.code);
}

function storedSelection(key: string, id?: string): string | null {
  try {
    if (id) window.localStorage.setItem(key, id);
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function useSedeActiva(): SedeActivaState {
  const context = useContext(SedeActivaContext);
  if (!context) throw new Error("La vista requiere el contexto de sede activa.");
  return context;
}

export function SedeActivaProvider({ userId, scope, children }: { userId: string; scope: number; children: ReactNode }) {
  const storageKey = `fdp:sede-activa:${userId}`;
  const request = useRef<AbortController | null>(null);
  const queuedRefresh = useRef<string | undefined>(undefined);
  const [snapshot, setSnapshot] = useState<{ resumen: MisComplejos; actualizadoEn: number }>();
  const { resumen, actualizadoEn = 0 } = snapshot ?? {};
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<FormIssue | null>(null);

  const cargar = useCallback(async function cargarSede(target?: string) {
    if (scope !== getSessionScope()) return;
    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    const { signal } = controller;
    setCargando(true);
    setError(null);

    try {
      const current = getDuenoComplejoId();
      const queriedId = target ?? current;
      let data: MisComplejos | undefined;

      if (queriedId) {
        try {
          data = await getMisComplejos(signal, queriedId);
        } catch (err) {
          if (!sedeYaNoDisponible(err)) throw err;
          if (queriedId === current) {
            signal.throwIfAborted();
            setDuenoComplejoId(undefined);
            setSnapshot(undefined);
          }
        }
      }
      if (!data?.complejos.some((sede) => sede.id === queriedId && sede.es_actual)) {
        const discovery = await getMisComplejos(signal, null);
        const saved = !queriedId ? storedSelection(storageKey) : null;
        const selected = discovery.complejos.find((sede) => sede.id === saved)
          ?? discovery.complejos.find((sede) => sede.es_actual)
          ?? discovery.complejos[0];
        data = discovery;
        if (selected && !selected.es_actual) {
          try {
            data = await getMisComplejos(signal, selected.id);
          } catch (err) {
            // La sede guardada puede haber desaparecido después de leer la lista.
            if (!sedeYaNoDisponible(err)) throw err;
          }
        }
      }

      signal.throwIfAborted();
      if (scope !== getSessionScope()) return;
      const active = data.complejos.find((sede) => sede.es_actual) ?? data.complejos[0];
      setDuenoComplejoId(active?.id);
      if (active) storedSelection(storageKey, active.id);
      setSnapshot({ resumen: data, actualizadoEn: Date.now() });
    } catch (err) {
      if (!signal.aborted && scope === getSessionScope() && !isAbortError(err)) {
        setError(describeError(err, "No se pudo actualizar la lista de sedes."));
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
        const queuedSede = queuedRefresh.current;
        queuedRefresh.current = undefined;
        if (!signal.aborted) {
          if (queuedSede && queuedSede === getDuenoComplejoId()) await cargarSede();
          else setCargando(false);
        }
      }
    }
  }, [scope, storageKey]);

  const actualizarResumen = useCallback(async () => {
    if (request.current) {
      queuedRefresh.current = getDuenoComplejoId();
      return;
    }
    await cargar();
  }, [cargar]);

  useEffect(() => {
    let mounted = true;
    queueMicrotask(() => { if (mounted) void actualizarResumen(); });
    const onFocus = () => void actualizarResumen();
    window.addEventListener("focus", onFocus);
    return () => {
      mounted = false;
      window.removeEventListener("focus", onFocus);
      request.current?.abort();
      request.current = null;
      queuedRefresh.current = undefined;
    };
  }, [actualizarResumen]);

  const sedeActiva = resumen?.complejos.find((sede) => sede.es_actual) ?? resumen?.complejos[0];

  return (
    <SedeActivaContext.Provider value={{
      sedeActiva, resumen, actualizadoEn, cargando, error, seleccionarSede: cargar, actualizarResumen,
    }}>
      {children}
    </SedeActivaContext.Provider>
  );
}
