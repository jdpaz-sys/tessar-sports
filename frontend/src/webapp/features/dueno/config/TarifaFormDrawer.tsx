"use client";

import { AlertCircle, CheckCircle2, Info, Loader2, X } from "lucide-react";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { createMultiDayDuenoTarifas, updateDuenoTarifa } from "@/webapp/api/duenoHorariosTarifas";
import {
  buildEndMinuteOptions,
  buildStartMinuteOptions,
  DIAS_LUNES_A_VIERNES,
  DIAS_SABADO_Y_DOMINGO,
  DIAS_SEMANA_ORDENADOS,
  DIAS_TODOS,
  ETIQUETAS_TARIFA_SUGERIDAS,
  findOverlappingTarifas,
  formatFranjaHoraria,
  getDiaLabel,
  getDiaShortLabel,
  MAX_TARIFA_PRECIO,
  parsePrecioSolesInput,
} from "@/webapp/features/dueno/config/horariosTarifasHelpers";
import { useSubmitLock } from "@/webapp/hooks/useSubmitLock";
import { ApiClientError, isAbortError } from "@/webapp/types/api";
import type { DuenoCanchaItem, DuenoTarifaFranjaItem } from "@/webapp/types/dueno";

interface TarifaFormDrawerProps {
  open: boolean;
  tarifa: DuenoTarifaFranjaItem | null;
  canchas: readonly DuenoCanchaItem[];
  existingTarifas: readonly DuenoTarifaFranjaItem[];
  defaultCanchaId?: string | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}

const DAY_PRESETS = [
  { label: "Lun–Vie", dias: DIAS_LUNES_A_VIERNES },
  { label: "Sáb–Dom", dias: DIAS_SABADO_Y_DOMINGO },
  { label: "Todos", dias: DIAS_TODOS },
] as const;

function DrawerSwitchRow({
  label,
  checked,
  disabled,
  onToggle,
  bordered = false,
}: {
  label: string;
  checked: boolean;
  disabled: boolean;
  onToggle: () => void;
  bordered?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={onToggle}
      className={`flex min-h-11 w-full items-center justify-between gap-3 px-1 text-left ${bordered ? "border-t border-[#E5E7EB] pt-2" : ""}`}
    >
      <span className="text-xs font-semibold text-[#111827] sm:text-sm">{label}</span>
      <span className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${checked ? "bg-[#16A34A]" : "bg-[#CBD5E1]"}`}>
        <span className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${checked ? "translate-x-5" : "translate-x-0.5"}`} />
      </span>
    </button>
  );
}

export function TarifaFormDrawer({
  open,
  tarifa,
  canchas,
  existingTarifas,
  defaultCanchaId = null,
  onClose,
  onSaved,
}: TarifaFormDrawerProps) {
  const isEditing = tarifa !== null;
  const [canchaId, setCanchaId] = useState<string>(tarifa ? (tarifa.cancha_id ?? "") : (defaultCanchaId ?? ""));
  const [selectedDias, setSelectedDias] = useState<ReadonlySet<number>>(() =>
    tarifa ? new Set([tarifa.dia_semana]) : new Set(DIAS_LUNES_A_VIERNES)
  );
  const [minutoInicio, setMinutoInicio] = useState<number>(tarifa?.minuto_inicio ?? 480);
  const [minutoFin, setMinutoFin] = useState<number>(tarifa?.minuto_fin ?? 1080);
  const [precioStr, setPrecioStr] = useState<string>(tarifa ? tarifa.precio_hora.toFixed(2) : "");
  const [etiqueta, setEtiqueta] = useState<string>(tarifa?.etiqueta ?? "");
  const [esHoraMuerta, setEsHoraMuerta] = useState<boolean>(tarifa?.es_hora_muerta ?? false);
  const [activa, setActiva] = useState<boolean>(tarifa?.activa ?? true);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [partialOkMsg, setPartialOkMsg] = useState<string | null>(null);

  const acquireSubmit = useSubmitLock();
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose, submitting]);

  const orderedSelectedDias = useMemo(
    () => DIAS_SEMANA_ORDENADOS.filter((d) => selectedDias.has(d.diaSemana)).map((d) => d.diaSemana),
    [selectedDias]
  );

  const clientOverlaps = useMemo(() => {
    if (!activa || minutoFin <= minutoInicio) return [];
    const targetCancha = canchaId.trim() || null;
    const conflicts: string[] = [];
    for (const dia of orderedSelectedDias) {
      const found = findOverlappingTarifas(existingTarifas, {
        canchaId: targetCancha,
        diaSemana: dia,
        minutoInicio,
        minutoFin,
        activa: true,
        excludeId: tarifa?.id,
      });
      if (found[0]) conflicts.push(`${getDiaLabel(dia)} (${formatFranjaHoraria(found[0].minuto_inicio, found[0].minuto_fin)})`);
    }
    return conflicts;
  }, [activa, canchaId, existingTarifas, minutoFin, minutoInicio, orderedSelectedDias, tarifa?.id]);

  if (!open) return null;

  const toggleDia = (dia: number) => {
    setErrorMsg(null);
    if (isEditing) return setSelectedDias(new Set([dia]));
    setSelectedDias((prev) => {
      const next = new Set(prev);
      if (next.has(dia)) next.delete(dia);
      else next.add(dia);
      return next;
    });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMsg(null);
    setPartialOkMsg(null);

    if (orderedSelectedDias.length === 0) return setErrorMsg("Selecciona al menos un día de la semana.");
    if (minutoFin <= minutoInicio) return setErrorMsg("La hora de fin debe ser mayor que la hora de inicio.");
    const precioHora = parsePrecioSolesInput(precioStr);
    if (!Number.isFinite(precioHora) || precioHora <= 0 || precioHora > MAX_TARIFA_PRECIO) {
      return setErrorMsg("Ingresa un precio por hora válido mayor a S/ 0.00.");
    }
    const cleanEtiqueta = etiqueta.trim();
    if (cleanEtiqueta.length > 80) return setErrorMsg("La etiqueta no puede exceder los 80 caracteres.");

    const release = acquireSubmit();
    if (!release) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setSubmitting(true);

    const baseFields = {
      cancha_id: canchaId.trim() || null,
      minuto_inicio: minutoInicio,
      minuto_fin: minutoFin,
      precio_hora: precioHora,
      etiqueta: cleanEtiqueta || null,
      es_hora_muerta: esHoraMuerta,
      activa,
    };

    try {
      if (isEditing && tarifa) {
        await updateDuenoTarifa(tarifa.id, { ...baseFields, dia_semana: orderedSelectedDias[0] }, controller.signal);
        if (controller.signal.aborted) return;
        onSaved("Tarifa actualizada correctamente.");
        onClose();
        return;
      }

      const { savedDias, failedDias } = await createMultiDayDuenoTarifas(
        orderedSelectedDias,
        baseFields,
        (err) => (err instanceof ApiClientError ? err.message : "No se pudo registrar la tarifa."),
        isAbortError,
        controller.signal
      );
      if (controller.signal.aborted) return;

      if (failedDias.length === 0) {
        onSaved(savedDias.length === 1 ? `Tarifa creada para ${getDiaLabel(savedDias[0])}.` : `${savedDias.length} tarifas creadas correctamente.`);
        onClose();
        return;
      }

      setSelectedDias(new Set(failedDias.map((f) => f.diaSemana)));
      if (savedDias.length > 0) {
        const summary = `Se guardaron ${savedDias.length} tarifa(s): ${savedDias.map(getDiaShortLabel).join(", ")}.`;
        setPartialOkMsg(summary);
        onSaved(summary);
      }
      setErrorMsg(`No se pudo guardar en: ${failedDias.map((f) => `${getDiaLabel(f.diaSemana)} (${f.reason})`).join(" · ")}`);
    } catch (err: unknown) {
      if (controller.signal.aborted || isAbortError(err)) return;
      setErrorMsg(err instanceof ApiClientError ? err.message : "No se pudo guardar la tarifa. Verifica tu conexión.");
    } finally {
      release();
      if (!controller.signal.aborted) setSubmitting(false);
    }
  };

  const startOptions = buildStartMinuteOptions(minutoInicio);
  const endOptions = buildEndMinuteOptions(minutoFin);

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="tarifa-drawer-title" className="fixed inset-0 z-50 flex items-end justify-center lg:items-stretch lg:justify-end">
      <div aria-hidden="true" onClick={() => !submitting && onClose()} className="fixed inset-0 bg-[#0B2239]/55 backdrop-blur-[2px]" />

      <div className="relative z-10 flex max-h-[90dvh] w-full flex-col overflow-y-auto rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:p-6 lg:h-full lg:max-h-none lg:max-w-lg lg:rounded-none lg:rounded-l-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-[#E5E7EB] pb-4">
          <h2 id="tarifa-drawer-title" className="text-lg font-bold text-[#111827]">
            {isEditing ? "Editar tarifa por franja" : "Nueva tarifa por franja"}
          </h2>
          <button type="button" onClick={onClose} disabled={submitting} aria-label="Cerrar panel" className="flex min-h-11 min-w-11 items-center justify-center rounded-xl text-[#6B7280] hover:bg-[#F8FAFC] hover:text-[#111827] disabled:opacity-50">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
          {partialOkMsg && (
            <output className="flex items-start gap-2 rounded-xl border border-[#16A34A]/30 bg-[#DCFCE7] p-3 text-xs font-semibold text-[#16A34A]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{partialOkMsg}</span>
            </output>
          )}
          {errorMsg && (
            <div role="alert" className="flex items-start gap-2 rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] p-3 text-xs font-medium text-[#DC2626]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label htmlFor="tarifa-alcance" className="mb-1.5 block text-xs font-semibold text-[#111827]">Alcance de la tarifa</label>
            <select id="tarifa-alcance" value={canchaId} disabled={submitting} onChange={(e) => setCanchaId(e.target.value)} className="min-h-11 w-full min-w-0 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 text-base md:text-sm font-medium text-[#111827] focus:border-[#124696] focus:bg-white focus:ring-2 focus:ring-[#124696]/15 focus:outline-none">
              <option value="">General (todas las canchas)</option>
              {canchas.map((c) => (
                <option key={c.id} value={c.id}>{c.nombre} ({c.modalidad.toUpperCase()}){c.activa ? "" : " · Inactiva"}</option>
              ))}
            </select>
          </div>

          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#111827]">{isEditing ? "Día de aplicación" : "Días de aplicación"}</span>
              {!isEditing && (
                <div className="flex flex-wrap gap-1.5">
                  {DAY_PRESETS.map((p) => (
                    <button key={p.label} type="button" disabled={submitting} onClick={() => { setErrorMsg(null); setSelectedDias(new Set(p.dias)); }} className="min-h-11 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 text-xs font-bold text-[#124696] hover:border-[#124696] hover:bg-[#EFF6FF]">
                      {p.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
              {DIAS_SEMANA_ORDENADOS.map((d) => {
                const selected = selectedDias.has(d.diaSemana);
                return (
                  <button key={d.diaSemana} type="button" disabled={submitting} aria-pressed={selected} onClick={() => toggleDia(d.diaSemana)} className={`min-h-11 rounded-xl border px-2 text-xs font-bold transition-colors ${selected ? "border-[#124696] bg-[#124696] text-white shadow-2xs" : "border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#F8FAFC]"}`}>
                    {d.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="tarifa-inicio" className="mb-1.5 block text-xs font-semibold text-[#111827]">Hora inicio</label>
              <select id="tarifa-inicio" disabled={submitting} value={minutoInicio} onChange={(e) => setMinutoInicio(Number(e.target.value))} className="tabular-nums min-h-11 w-full min-w-0 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 text-base md:text-sm font-semibold text-[#111827] focus:border-[#124696] focus:bg-white focus:outline-none">
                {startOptions.map((o) => <option key={o.minutes} value={o.minutes}>{o.label}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="tarifa-fin" className="mb-1.5 block text-xs font-semibold text-[#111827]">Hora fin</label>
              <select id="tarifa-fin" disabled={submitting} value={minutoFin} onChange={(e) => setMinutoFin(Number(e.target.value))} className="tabular-nums min-h-11 w-full min-w-0 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 text-base md:text-sm font-semibold text-[#111827] focus:border-[#124696] focus:bg-white focus:outline-none">
                {endOptions.map((o) => <option key={o.minutes} value={o.minutes}>{o.label}</option>)}
              </select>
            </div>
          </div>

          {clientOverlaps.length > 0 && (
            <div className="flex items-start gap-2 rounded-xl border border-[#F59E0B] bg-[#FEF3C7] p-3 text-xs font-medium text-[#92400E]">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
              <span>Cruza con otra tarifa activa del mismo alcance en: <strong className="tabular-nums">{clientOverlaps.join(", ")}</strong>.</span>
            </div>
          )}

          <div>
            <label htmlFor="tarifa-precio" className="mb-1.5 block text-xs font-semibold text-[#111827]">Precio por hora (S/)</label>
            <div className="relative flex items-center">
              <span className="pointer-events-none absolute left-3.5 text-sm font-bold text-[#6B7280]">S/</span>
              <input id="tarifa-precio" type="text" inputMode="decimal" required disabled={submitting} value={precioStr} onChange={(e) => setPrecioStr(e.target.value)} placeholder="80.00" className="tabular-nums min-h-11 w-full min-w-0 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] pr-3.5 pl-10 text-base font-bold text-[#111827] placeholder:font-normal placeholder:text-[#6B7280] focus:border-[#124696] focus:bg-white focus:ring-2 focus:ring-[#124696]/15 focus:outline-none" />
            </div>
          </div>

          <div>
            <label htmlFor="tarifa-etiqueta" className="mb-1.5 block text-xs font-semibold text-[#111827]">Etiqueta opcional</label>
            <input id="tarifa-etiqueta" type="text" maxLength={80} disabled={submitting} value={etiqueta} onChange={(e) => setEtiqueta(e.target.value)} placeholder="Ej. Turno Día, Turno Noche" className="min-h-11 w-full min-w-0 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 text-base md:text-sm text-[#111827] placeholder:text-[#6B7280] focus:border-[#124696] focus:bg-white focus:outline-none" />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {ETIQUETAS_TARIFA_SUGERIDAS.map((sug) => (
                <button key={sug} type="button" disabled={submitting} onClick={() => { setEtiqueta(sug); if (sug === "Hora muerta") setEsHoraMuerta(true); }} className={`min-h-11 rounded-xl border px-3 text-xs font-semibold transition-colors ${etiqueta.trim() === sug ? "border-[#16A34A] bg-[#DCFCE7] text-[#16A34A]" : "border-[#E5E7EB] bg-white text-[#6B7280] hover:text-[#111827]"}`}>
                  {sug}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2 rounded-2xl border border-[#E5E7EB] bg-[#F8FAFC] p-3.5">
            <DrawerSwitchRow label="Tarifa de hora muerta (promocional)" checked={esHoraMuerta} disabled={submitting} onToggle={() => setEsHoraMuerta((p) => !p)} />
            <DrawerSwitchRow label="Tarifa activa" checked={activa} disabled={submitting} onToggle={() => setActiva((p) => !p)} bordered />
          </div>

          <div className="flex items-center gap-3 border-t border-[#E5E7EB] pt-4">
            <button type="button" onClick={onClose} disabled={submitting} className="min-h-11 flex-1 rounded-xl border border-[#E5E7EB] bg-white px-4 py-2.5 text-sm font-semibold text-[#111827] hover:bg-[#F8FAFC] disabled:opacity-50">
              Cancelar
            </button>
            <button type="submit" disabled={submitting} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#124696] px-4 py-2.5 text-sm font-bold text-white shadow-2xs hover:bg-[#0E3A7D] disabled:opacity-65">
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{submitting ? "Guardando..." : "Guardar tarifa"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
