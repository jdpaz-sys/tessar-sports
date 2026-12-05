"use client";

import { AlertCircle, CheckCircle2, Clock, Info, Link2, Loader2 } from "lucide-react";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { DUENO_CACHE_KEYS } from "@/webapp/api/dueno";
import { getDuenoHorarios, upsertDuenoHorarios } from "@/webapp/api/duenoHorariosTarifas";
import { useSedeActiva } from "@/webapp/features/dueno/sedes/SedeActivaContext";
import { useSwrResource } from "@/webapp/api/useSwrResource";
import { DuenoErrorState } from "@/webapp/features/dueno/components/DuenoInicioSkeleton";
import {
  areHorariosEqual,
  buildEndMinuteOptions,
  buildHorariosDraft,
  buildStartMinuteOptions,
  copyMondayToAllDays,
  DIAS_SEMANA_ORDENADOS,
  validateAndPrepareHorarios,
} from "@/webapp/features/dueno/config/horariosTarifasHelpers";
import { useSubmitLock } from "@/webapp/hooks/useSubmitLock";
import { useTransientBanner } from "@/webapp/hooks/useTransientBanner";
import { ApiClientError, isAbortError } from "@/webapp/types/api";
import type { DuenoHorarioAtencionItem, HorarioDiaInput } from "@/webapp/types/dueno";

export function ConfigHorariosTab() {
  const horariosSwr = useSwrResource(DUENO_CACHE_KEYS.horarios, getDuenoHorarios);

  if (horariosSwr.isLoading) {
    return (
      <div aria-busy="true" className="space-y-4 rounded-2xl border border-[#E5E7EB] bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-2">
            <div className="h-6 w-56 animate-pulse rounded-lg bg-[#E5E7EB]" />
            <div className="h-4 w-80 max-w-full animate-pulse rounded bg-[#E5E7EB]/70" />
          </div>
          <div className="h-11 w-44 animate-pulse rounded-xl bg-[#E5E7EB]/70" />
        </div>
        <div className="space-y-2.5 pt-2">
          {[0, 1, 2, 3, 4, 5, 6].map((idx) => (
            <div key={idx} className="h-14 animate-pulse rounded-xl bg-[#F8FAFC]" />
          ))}
        </div>
      </div>
    );
  }

  if (!horariosSwr.data) {
    return (
      <DuenoErrorState
        message={horariosSwr.error?.message ?? "No se pudieron cargar los horarios de atención del complejo."}
        onRetry={() => {
          void horariosSwr.revalidate();
        }}
        retrying={horariosSwr.isValidating}
      />
    );
  }

  return <HorariosEditorCard serverItems={horariosSwr.data} />;
}

function HorariosEditorCard({ serverItems }: { serverItems: DuenoHorarioAtencionItem[] }) {
  const { actualizarResumen } = useSedeActiva();
  const [serverSnapshot, setServerSnapshot] = useState(serverItems);
  const [draft, setDraft] = useState<HorarioDiaInput[]>(() => buildHorariosDraft(serverItems));
  const [forceDirty, setForceDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [invalidDays, setInvalidDays] = useState<ReadonlySet<number>>(new Set());

  const { feedbackBanner, showTransientBanner } = useTransientBanner(5_000);
  const acquireSubmit = useSubmitLock();
  const abortRef = useRef<AbortController | null>(null);

  const baseline = useMemo(() => buildHorariosDraft(serverSnapshot), [serverSnapshot]);
  const hasEdits = forceDirty || !areHorariosEqual(draft, baseline);
  const hasSavedInDb = serverSnapshot.length > 0;
  const isDirty = !hasSavedInDb || hasEdits;

  if (serverSnapshot !== serverItems) {
    setServerSnapshot(serverItems);
    if (!hasEdits) {
      setDraft(buildHorariosDraft(serverItems));
    }
  }

  useEffect(() => () => abortRef.current?.abort(), []);

  const draftByDay = useMemo(() => {
    const map = new Map<number, HorarioDiaInput>();
    for (const item of draft) map.set(item.dia_semana, item);
    return map;
  }, [draft]);

  const updateDay = (diaSemana: number, patch: Partial<Omit<HorarioDiaInput, "dia_semana">>) => {
    setErrorMsg(null);
    setInvalidDays((prev) => {
      if (!prev.has(diaSemana)) return prev;
      const next = new Set(prev);
      next.delete(diaSemana);
      return next;
    });
    setDraft((prev) => prev.map((item) => (item.dia_semana === diaSemana ? { ...item, ...patch } : item)));
  };

  const handleCopyMonday = () => {
    setErrorMsg(null);
    setInvalidDays(new Set());
    setDraft((prev) => copyMondayToAllDays(prev));
    setForceDirty(true);
    showTransientBanner("Horario del lunes copiado a toda la semana. Pulsa «Guardar horarios» para confirmar.");
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const check = validateAndPrepareHorarios(draft);
    if (!check.valid) {
      setInvalidDays(check.invalidDays);
      setErrorMsg(check.message);
      return;
    }

    const release = acquireSubmit();
    if (!release) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setSaving(true);
    setErrorMsg(null);
    setInvalidDays(new Set());

    try {
      const saved = await upsertDuenoHorarios({ horarios: check.payload }, controller.signal);
      void actualizarResumen();
      if (controller.signal.aborted) return;
      setServerSnapshot(saved);
      setDraft(buildHorariosDraft(saved));
      setForceDirty(false);
      showTransientBanner("Horarios semanales guardados correctamente.");
    } catch (err: unknown) {
      if (controller.signal.aborted || isAbortError(err)) return;
      if (err instanceof ApiClientError) {
        const detail = err.requisitosFaltantes[0]?.mensaje;
        setErrorMsg(detail ? `${err.message}: ${detail}` : err.message);
      } else {
        setErrorMsg("No se pudieron guardar los horarios. Verifica tu conexión e inténtalo nuevamente.");
      }
    } finally {
      release();
      if (!controller.signal.aborted) setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="space-y-5 rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-[0_1px_3px_rgba(11,34,57,0.04)] sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E5E7EB] pb-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold text-[#111827] sm:text-xl">Horarios de atención por día</h2>
            {hasEdits && (
              <span className="inline-flex items-center rounded-full border border-[#F59E0B] bg-[#FEF3C7] px-2.5 py-0.5 text-[11px] font-bold text-[#92400E]">
                Cambios sin guardar
              </span>
            )}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-[#6B7280] sm:text-sm">
            Define apertura y cierre de tu complejo para calcular los turnos disponibles.
          </p>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={handleCopyMonday}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#124696]/25 bg-white px-3.5 py-2 text-xs font-bold text-[#124696] transition-colors hover:border-[#124696] hover:bg-[#EFF6FF] hover:text-[#0E3A7D] disabled:opacity-60 sm:text-sm"
        >
          <Link2 className="h-4 w-4 shrink-0" />
          <span>Copiar lunes a todos</span>
        </button>
      </div>

      {!hasSavedInDb && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#F59E0B] bg-[#FEF3C7] px-4 py-3 text-xs font-medium text-[#92400E] sm:text-sm">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
          <span>
            Prellenamos un horario base de <strong className="tabular-nums font-bold">08:00 a 23:00</strong>. Ajústalo si
            lo necesitas y pulsa <strong>Guardar horarios</strong> para completar este paso.
          </span>
        </div>
      )}

      {feedbackBanner && (
        <output className="flex items-center gap-2.5 rounded-xl border border-[#16A34A]/30 bg-[#DCFCE7] px-4 py-3 text-sm font-semibold text-[#16A34A]">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>{feedbackBanner}</span>
        </output>
      )}

      {errorMsg && (
        <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] p-3.5 text-xs font-medium text-[#DC2626] sm:text-sm">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="divide-y divide-[#E5E7EB] rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]/60">
        {DIAS_SEMANA_ORDENADOS.map((meta) => {
          const row = draftByDay.get(meta.diaSemana) ?? {
            dia_semana: meta.diaSemana,
            minuto_apertura: 480,
            minuto_cierre: 1380,
            cerrado: false,
          };
          const abierto = !row.cerrado;
          const hasRangeError = abierto && (invalidDays.has(meta.diaSemana) || row.minuto_cierre <= row.minuto_apertura);
          const startOptions = buildStartMinuteOptions(row.minuto_apertura);
          const endOptions = buildEndMinuteOptions(row.minuto_cierre);
          const selectStyle = !abierto
            ? "cursor-not-allowed border-[#E5E7EB] bg-[#E5E7EB]/45 text-[#6B7280]"
            : hasRangeError
              ? "border-[#DC2626] bg-white text-[#111827] focus:ring-2 focus:ring-[#DC2626]/15"
              : "border-[#E5E7EB] bg-white text-[#111827] focus:border-[#124696] focus:ring-2 focus:ring-[#124696]/15";

          return (
            <div
              key={meta.diaSemana}
              className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3 sm:flex-nowrap sm:px-4"
            >
              <div className="flex min-w-[9.5rem] items-center gap-2">
                <span className="text-sm font-bold text-[#111827]">{meta.label}</span>
                {meta.esFinDeSemana && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                    Fin de sem.
                  </span>
                )}
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={abierto}
                aria-label={`${meta.label}: ${abierto ? "Abierto" : "Cerrado"}`}
                disabled={saving}
                onClick={() => updateDay(meta.diaSemana, { cerrado: abierto })}
                className="inline-flex min-h-11 items-center gap-2.5 rounded-xl px-1 text-xs font-bold disabled:opacity-60 sm:min-w-[7.5rem]"
              >
                <span
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                    abierto ? "bg-[#16A34A]" : "bg-[#CBD5E1]"
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                      abierto ? "translate-x-5" : "translate-x-0.5"
                    }`}
                  />
                </span>
                <span className={abierto ? "text-[#16A34A]" : "text-[#6B7280]"}>
                  {abierto ? "Abierto" : "Cerrado"}
                </span>
              </button>

              <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-2 sm:w-auto sm:flex">
                <select
                  aria-label={`Hora de apertura ${meta.label}`}
                  disabled={!abierto || saving}
                  value={row.minuto_apertura}
                  onChange={(e) => updateDay(meta.diaSemana, { minuto_apertura: Number(e.target.value) })}
                  className={`tabular-nums min-h-11 w-full rounded-xl border px-3 text-base font-semibold focus:outline-none sm:w-28 md:text-sm ${selectStyle}`}
                >
                  {startOptions.map((opt) => (
                    <option key={opt.minutes} value={opt.minutes}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                <span className="text-xs font-semibold text-[#6B7280]">a</span>

                <select
                  aria-label={`Hora de cierre ${meta.label}`}
                  disabled={!abierto || saving}
                  value={row.minuto_cierre}
                  onChange={(e) => updateDay(meta.diaSemana, { minuto_cierre: Number(e.target.value) })}
                  className={`tabular-nums min-h-11 w-full rounded-xl border px-3 text-base font-semibold focus:outline-none sm:w-28 md:text-sm ${selectStyle}`}
                >
                  {endOptions.map((opt) => (
                    <option key={opt.minutes} value={opt.minutes}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-col-reverse items-stretch justify-between gap-3 pt-1 sm:flex-row sm:items-center">
        <p className="flex items-center gap-1.5 text-xs text-[#6B7280]">
          <Clock className="h-3.5 w-3.5 shrink-0 text-[#124696]" />
          <span>{isDirty ? "Revisa los horarios antes de guardar." : "Tus horarios están sincronizados con tu complejo."}</span>
        </p>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#124696] px-6 py-2.5 text-sm font-bold text-white shadow-2xs transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#0E3A7D] active:scale-[0.985] focus-visible:ring-2 focus-visible:ring-[#124696]/30 focus-visible:outline-none disabled:opacity-65 motion-reduce:transform-none motion-reduce:transition-none sm:w-auto"
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>{saving ? "Guardando horarios..." : "Guardar horarios"}</span>
        </button>
      </div>
    </form>
  );
}
