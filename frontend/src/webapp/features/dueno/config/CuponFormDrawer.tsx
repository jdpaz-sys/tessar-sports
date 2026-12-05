"use client";

import { AlertCircle, Loader2, X } from "lucide-react";
import { type ReactNode, type FormEvent, useEffect, useRef, useState } from "react";
import {
  createDuenoCupon,
  updateDuenoCupon,
} from "@/webapp/api/duenoOperacionConfig";
import { parsePrecioSolesInput } from "@/webapp/features/dueno/config/horariosTarifasHelpers";
import {
  getTodayLimaDateInput,
  limaEndOfDayRfc3339,
  limaStartOfDayRfc3339,
  normalizeCuponCodigoInput,
  toLimaDateInputValue,
  validateCuponCodigoClient,
} from "@/webapp/features/dueno/config/operacionConfigHelpers";
import { useSedeActiva } from "@/webapp/features/dueno/sedes/SedeActivaContext";
import { planQuotaError } from "./PlanQuotaBanner";
import { useSubmitLock } from "@/webapp/hooks/useSubmitLock";
import { ApiClientError, isAbortError } from "@/webapp/types/api";
import type { DuenoCuponItem, TipoDescuentoCupon } from "@/webapp/types/dueno";

interface CuponFormDrawerProps {
  open: boolean;
  cupon: DuenoCuponItem | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function CuponFormDrawer({
  open,
  cupon,
  onClose,
  onSaved,
}: CuponFormDrawerProps) {
  const isEditing = cupon !== null;

  const { actualizarResumen } = useSedeActiva();
  const [codigo, setCodigo] = useState<string>(cupon?.codigo ?? "");
  const [descripcion, setDescripcion] = useState<string>(
    cupon?.descripcion ?? ""
  );
  const [tipoDescuento, setTipoDescuento] = useState<TipoDescuentoCupon>(
    cupon?.tipo_descuento ?? "PORCENTAJE"
  );
  const [valorStr, setValorStr] = useState<string>(
    cupon
      ? cupon.tipo_descuento === "PORCENTAJE" &&
        Number.isInteger(cupon.valor_descuento)
        ? String(cupon.valor_descuento)
        : cupon.valor_descuento.toFixed(2)
      : ""
  );
  const [validoDesdeDate, setValidoDesdeDate] = useState<string>(() =>
    cupon ? toLimaDateInputValue(cupon.valido_desde) : getTodayLimaDateInput()
  );
  const [validoHastaDate, setValidoHastaDate] = useState<string>(() =>
    toLimaDateInputValue(cupon?.valido_hasta)
  );
  const [maxUsosStr, setMaxUsosStr] = useState<string>(() =>
    cupon?.max_usos !== null && cupon?.max_usos !== undefined
      ? String(cupon.max_usos)
      : ""
  );
  const [acumulableHoraMuerta, setAcumulableHoraMuerta] = useState<boolean>(
    cupon?.acumulable_hora_muerta ?? false
  );
  const [activo, setActivo] = useState<boolean>(cupon?.activo ?? true);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<ReactNode>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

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

  if (!open) return null;

  const hadExistingHasta = Boolean(cupon?.valido_hasta);
  const hadExistingMaxUsos =
    cupon?.max_usos !== null && cupon?.max_usos !== undefined;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMsg(null);
    setFieldErrors({});

    const normalizedCode = normalizeCuponCodigoInput(codigo.trim());
    const cleanDesc = descripcion.trim();
    const valorNum = parsePrecioSolesInput(valorStr);
    const nextErrors: Record<string, string> = {};

    const codeProblem = validateCuponCodigoClient(normalizedCode);
    if (codeProblem) nextErrors.codigo = codeProblem;

    if (cleanDesc.length > 150) {
      nextErrors.descripcion = "La descripción no puede exceder los 150 caracteres.";
    }

    if (!Number.isFinite(valorNum) || valorNum <= 0) {
      nextErrors.valor_descuento = "Ingresa un valor mayor a 0.";
    } else if (tipoDescuento === "PORCENTAJE" && valorNum > 100) {
      nextErrors.valor_descuento = "El porcentaje debe estar entre 0.01% y 100%.";
    } else if (tipoDescuento === "MONTO_FIJO" && valorNum > 99_999_999.99) {
      nextErrors.valor_descuento = "Monto fuera del límite permitido.";
    }

    if (!validoDesdeDate) {
      nextErrors.valido_desde = "Indica la fecha de inicio de vigencia.";
    }
    if (hadExistingHasta && !validoHastaDate) {
      nextErrors.valido_hasta = "Mantén o actualiza la fecha de vencimiento.";
    } else if (validoDesdeDate && validoHastaDate && validoHastaDate < validoDesdeDate) {
      nextErrors.valido_hasta =
        "La fecha de vencimiento debe ser igual o posterior al inicio.";
    }

    let parsedMaxUsos: number | null = null;
    const cleanMax = maxUsosStr.trim();
    if (hadExistingMaxUsos && !cleanMax) {
      nextErrors.max_usos = "Mantén o incrementa el límite de usos.";
    } else if (cleanMax !== "") {
      if (!/^\d+$/.test(cleanMax)) {
        nextErrors.max_usos = "Ingresa un número entero válido.";
      } else {
        const asInt = Number.parseInt(cleanMax, 10);
        const minAllowed = cupon ? Math.max(1, cupon.usos_actuales) : 1;
        if (!Number.isFinite(asInt) || asInt < minAllowed) {
          nextErrors.max_usos =
            cupon && cupon.usos_actuales > 0
              ? `No puede ser menor a los usos actuales (${cupon.usos_actuales}).`
              : "El límite de usos debe ser mayor a 0.";
        } else {
          parsedMaxUsos = asInt;
        }
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    const release = acquireSubmit();
    if (!release) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setSubmitting(true);

    const validoDesdeIso = limaStartOfDayRfc3339(validoDesdeDate);
    const validoHastaIso = validoHastaDate
      ? limaEndOfDayRfc3339(validoHastaDate)
      : undefined;

    try {
      if (isEditing && cupon) {
        await updateDuenoCupon(
          cupon.id,
          {
            codigo: normalizedCode,
            descripcion: cleanDesc || null,
            tipo_descuento: tipoDescuento,
            valor_descuento: valorNum,
            valido_desde: validoDesdeIso,
            valido_hasta: validoHastaIso,
            max_usos: parsedMaxUsos ?? undefined,
            acumulable_hora_muerta: acumulableHoraMuerta,
            activo,
          },
          controller.signal
        );
      } else {
        await createDuenoCupon(
          {
            codigo: normalizedCode,
            descripcion: cleanDesc || null,
            tipo_descuento: tipoDescuento,
            valor_descuento: valorNum,
            valido_desde: validoDesdeIso,
            valido_hasta: validoHastaIso ?? null,
            max_usos: parsedMaxUsos,
            acumulable_hora_muerta: acumulableHoraMuerta,
            activo,
          },
          controller.signal
        );
      }

      if (controller.signal.aborted) return;
      void actualizarResumen();
      onSaved(
        isEditing
          ? `Cupón ${normalizedCode} actualizado correctamente.`
          : `Cupón ${normalizedCode} creado y listo para canjes.`
      );
      onClose();
    } catch (err: unknown) {
      if (controller.signal.aborted || isAbortError(err)) return;
      if (err instanceof ApiClientError) {
        setFieldErrors(err.details);
        setErrorMsg(planQuotaError(err) ?? err.message);
      } else {
        setErrorMsg("No se pudo guardar el cupón. Verifica tu conexión.");
      }
    } finally {
      release();
      if (!controller.signal.aborted) setSubmitting(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="cupon-drawer-title" className="fixed inset-0 z-50 flex items-end justify-center lg:items-stretch lg:justify-end">
      <div aria-hidden="true" onClick={() => !submitting && onClose()} className="fixed inset-0 bg-[#0B2239]/55 backdrop-blur-[2px]" />

      <div className="relative z-10 flex max-h-[90dvh] w-full flex-col overflow-y-auto rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:p-6 lg:h-full lg:max-h-none lg:max-w-lg lg:rounded-none lg:rounded-l-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-[#E5E7EB] pb-4">
          <h2 id="cupon-drawer-title" className="text-lg font-bold text-[#111827]">
            {isEditing ? "Editar cupón promocional" : "Nuevo cupón de descuento"}
          </h2>
          <button type="button" onClick={onClose} disabled={submitting} aria-label="Cerrar panel" className="flex min-h-11 min-w-11 items-center justify-center rounded-xl text-[#6B7280] hover:bg-[#F8FAFC] hover:text-[#111827] disabled:opacity-50">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
          {errorMsg && (
            <div role="alert" className="flex items-start gap-2 rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] p-3 text-xs font-medium text-[#DC2626]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label htmlFor="cupon-codigo" className="mb-1.5 block text-xs font-semibold text-[#111827]">Código promocional</label>
            <input id="cupon-codigo" type="text" maxLength={40} required disabled={submitting} value={codigo} onChange={(e) => setCodigo(normalizeCuponCodigoInput(e.target.value))} placeholder="Ej. GOLAZO10" className="min-h-11 w-full min-w-0 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 font-mono text-base md:text-sm font-bold tracking-wider text-[#111827] uppercase placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-[#6B7280] focus:border-[#124696] focus:bg-white focus:outline-none" />
            {fieldErrors.codigo && <p className="mt-1 text-xs font-medium text-[#DC2626]">{fieldErrors.codigo}</p>}
          </div>

          <div>
            <label htmlFor="cupon-desc" className="mb-1.5 block text-xs font-semibold text-[#111827]">Descripción opcional</label>
            <input id="cupon-desc" type="text" maxLength={150} disabled={submitting} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} placeholder="Ej. Solo turno noche" className="min-h-11 w-full min-w-0 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 text-base md:text-sm text-[#111827] placeholder:text-[#6B7280] focus:border-[#124696] focus:bg-white focus:outline-none" />
            {fieldErrors.descripcion && <p className="mt-1 text-xs font-medium text-[#DC2626]">{fieldErrors.descripcion}</p>}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <span className="mb-1.5 block text-xs font-semibold text-[#111827]">Tipo de descuento</span>
              <div className="grid grid-cols-2 gap-2">
                {(["PORCENTAJE", "MONTO_FIJO"] as const).map((t) => {
                  const selected = tipoDescuento === t;
                  return (
                    <button key={t} type="button" disabled={submitting} aria-pressed={selected} onClick={() => setTipoDescuento(t)} className={`min-h-11 rounded-xl border px-2.5 text-xs font-bold transition-colors ${selected ? "border-[#124696] bg-[#124696] text-white shadow-2xs" : "border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#F8FAFC]"}`}>
                      {t === "PORCENTAJE" ? "Porcentaje (%)" : "Monto fijo (S/)"}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="cupon-valor" className="mb-1.5 block text-xs font-semibold text-[#111827]">
                {tipoDescuento === "PORCENTAJE" ? "Valor (%)" : "Descuento (S/)"}
              </label>
              <div className="relative flex items-center">
                {tipoDescuento === "MONTO_FIJO" && <span className="pointer-events-none absolute left-3.5 text-sm font-bold text-[#6B7280]">S/</span>}
                <input id="cupon-valor" type="text" inputMode="decimal" required disabled={submitting} value={valorStr} onChange={(e) => setValorStr(e.target.value)} placeholder={tipoDescuento === "PORCENTAJE" ? "10" : "15.00"} className={`tabular-nums min-h-11 w-full min-w-0 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] text-base font-bold text-[#111827] placeholder:font-normal placeholder:text-[#6B7280] focus:border-[#124696] focus:bg-white focus:outline-none ${tipoDescuento === "MONTO_FIJO" ? "pr-3.5 pl-10" : "px-3.5"}`} />
              </div>
              {fieldErrors.valor_descuento && <p className="mt-1 text-xs font-medium text-[#DC2626]">{fieldErrors.valor_descuento}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="cupon-desde" className="mb-1.5 block text-xs font-semibold text-[#111827]">Válido desde</label>
              <input id="cupon-desde" type="date" required disabled={submitting} value={validoDesdeDate} onChange={(e) => setValidoDesdeDate(e.target.value)} className="tabular-nums min-h-11 w-full min-w-0 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 text-base md:text-sm font-medium text-[#111827] focus:border-[#124696] focus:bg-white focus:outline-none" />
              {fieldErrors.valido_desde && <p className="mt-1 text-xs font-medium text-[#DC2626]">{fieldErrors.valido_desde}</p>}
            </div>

            <div>
              <label htmlFor="cupon-hasta" className="mb-1.5 block text-xs font-semibold text-[#111827]">
                {hadExistingHasta ? "Válido hasta" : "Válido hasta (opcional)"}
              </label>
              <input id="cupon-hasta" type="date" required={hadExistingHasta} min={validoDesdeDate || undefined} disabled={submitting} value={validoHastaDate} onChange={(e) => setValidoHastaDate(e.target.value)} className="tabular-nums min-h-11 w-full min-w-0 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 text-base md:text-sm font-medium text-[#111827] focus:border-[#124696] focus:bg-white focus:outline-none" />
              {fieldErrors.valido_hasta && <p className="mt-1 text-xs font-medium text-[#DC2626]">{fieldErrors.valido_hasta}</p>}
            </div>
          </div>

          <div>
            <label htmlFor="cupon-max" className="mb-1.5 block text-xs font-semibold text-[#111827]">
              {hadExistingMaxUsos ? "Límite total de usos" : "Límite total de usos (opcional)"}
            </label>
            <input id="cupon-max" type="text" inputMode="numeric" disabled={submitting} value={maxUsosStr} onChange={(e) => setMaxUsosStr(e.target.value.replace(/[^\d]/g, ""))} placeholder="Vacío = usos ilimitados (ej. 50)" className="tabular-nums min-h-11 w-full min-w-0 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 text-base md:text-sm font-semibold text-[#111827] placeholder:font-normal placeholder:text-[#6B7280] focus:border-[#124696] focus:bg-white focus:outline-none" />
            {fieldErrors.max_usos && <p className="mt-1 text-xs font-medium text-[#DC2626]">{fieldErrors.max_usos}</p>}
          </div>

          <div className="space-y-2 rounded-2xl border border-[#E5E7EB] bg-[#F8FAFC] p-3.5">
            <button type="button" role="switch" aria-checked={acumulableHoraMuerta} disabled={submitting} onClick={() => setAcumulableHoraMuerta((p) => !p)} className="flex min-h-11 w-full items-center justify-between gap-3 px-1 text-left">
              <span className="text-xs font-semibold text-[#111827] sm:text-sm">Acumulable con tarifa de hora muerta</span>
              <span className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${acumulableHoraMuerta ? "bg-[#16A34A]" : "bg-[#CBD5E1]"}`}>
                <span className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${acumulableHoraMuerta ? "translate-x-5" : "translate-x-0.5"}`} />
              </span>
            </button>

            <button type="button" role="switch" aria-checked={activo} disabled={submitting} onClick={() => setActivo((p) => !p)} className="flex min-h-11 w-full items-center justify-between gap-3 border-t border-[#E5E7EB] px-1 pt-2 text-left">
              <span className="text-xs font-semibold text-[#111827] sm:text-sm">Cupón activo</span>
              <span className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${activo ? "bg-[#16A34A]" : "bg-[#CBD5E1]"}`}>
                <span className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${activo ? "translate-x-5" : "translate-x-0.5"}`} />
              </span>
            </button>
          </div>

          <div className="flex items-center gap-3 border-t border-[#E5E7EB] pt-4">
            <button type="button" onClick={onClose} disabled={submitting} className="min-h-11 flex-1 rounded-xl border border-[#E5E7EB] bg-white px-4 py-2.5 text-sm font-semibold text-[#111827] hover:bg-[#F8FAFC] disabled:opacity-50">
              Cancelar
            </button>
            <button type="submit" disabled={submitting} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#124696] px-4 py-2.5 text-sm font-bold text-white shadow-2xs hover:bg-[#0E3A7D] disabled:opacity-65">
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{submitting ? "Guardando..." : "Guardar cupón"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
