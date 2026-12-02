"use client";

import { AlertCircle, Check, CheckCircle2, Info, Loader2 } from "lucide-react";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { updateDuenoComplejo } from "@/webapp/api/duenoConfig";
import { useSubmitLock } from "@/webapp/hooks/useSubmitLock";
import { useTransientBanner } from "@/webapp/hooks/useTransientBanner";
import {
  ApiClientError,
  isAbortError,
  type RequisitoPublicacion,
} from "@/webapp/types/api";
import type {
  DuenoComplejoPerfil,
  ModalidadPagoComplejo,
  TipoAdelantoComplejo,
} from "@/webapp/types/dueno";

const DEFAULT_TERMINOS_SUGERIDOS =
  "Presentarse 10 minutos antes del turno con zapatillas para grass sintético. Los adelantos validados reservan el horario en firme y no generan devoluciones automáticas.";

const BASE_ANTICIPACION_OPTIONS = [30, 60, 90, 120] as const;

interface ConfigPerfilReglasTabProps {
  complejo: DuenoComplejoPerfil;
}

export function ConfigPerfilReglasTab({ complejo }: ConfigPerfilReglasTabProps) {
  const initialTerminos =
    complejo.terminos_reserva?.trim() || DEFAULT_TERMINOS_SUGERIDOS;

  const [nombre, setNombre] = useState(complejo.nombre);
  const [telefono, setTelefono] = useState(complejo.telefono_contacto ?? "");
  const [descripcion, setDescripcion] = useState(complejo.descripcion ?? "");
  const [terminos, setTerminos] = useState(initialTerminos);
  const [modalidadPago, setModalidadPago] = useState<ModalidadPagoComplejo>(
    complejo.modalidad_pago
  );
  const [tipoAdelanto, setTipoAdelanto] = useState<TipoAdelantoComplejo>(
    complejo.tipo_adelanto || "PORCENTAJE"
  );
  const [valorAdelantoStr, setValorAdelantoStr] = useState(
    String(complejo.valor_adelanto > 0 ? complejo.valor_adelanto : 50)
  );
  const [margenMin, setMargenMin] = useState<number>(
    complejo.margen_anticipacion_min >= 0 ? complejo.margen_anticipacion_min : 60
  );
  const [exigir4Faltas, setExigir4Faltas] = useState<boolean>(
    complejo.exigir_adelanto_si_4_faltas
  );

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [missingReqs, setMissingReqs] = useState<RequisitoPublicacion[]>([]);

  const { feedbackBanner, showTransientBanner } = useTransientBanner(5_000);
  const acquireLock = useSubmitLock();
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const anticipacionChips = useMemo(() => {
    const set = new Set<number>(BASE_ANTICIPACION_OPTIONS);
    if (Number.isInteger(complejo.margen_anticipacion_min) && complejo.margen_anticipacion_min >= 0) {
      set.add(complejo.margen_anticipacion_min);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [complejo.margen_anticipacion_min]);

  const isDirty = useMemo(() => {
    const serverTerminos = (complejo.terminos_reserva ?? "").trim();
    const parsedValor = Number(valorAdelantoStr.replace(",", "."));
    const adelantoChanged =
      modalidadPago === "CON_ADELANTO" &&
      (tipoAdelanto !== complejo.tipo_adelanto ||
        parsedValor !== complejo.valor_adelanto);

    return (
      nombre.trim() !== complejo.nombre.trim() ||
      telefono.trim() !== (complejo.telefono_contacto ?? "").trim() ||
      descripcion.trim() !== (complejo.descripcion ?? "").trim() ||
      terminos.trim() !== serverTerminos ||
      modalidadPago !== complejo.modalidad_pago ||
      margenMin !== complejo.margen_anticipacion_min ||
      exigir4Faltas !== complejo.exigir_adelanto_si_4_faltas ||
      adelantoChanged
    );
  }, [
    complejo,
    nombre,
    telefono,
    descripcion,
    terminos,
    modalidadPago,
    tipoAdelanto,
    valorAdelantoStr,
    margenMin,
    exigir4Faltas,
  ]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextFieldErrors: Record<string, string> = {};
    const cleanNombre = nombre.trim();
    const cleanTelefono = telefono.trim();
    const cleanDescripcion = descripcion.trim();
    const cleanTerminos = terminos.trim();

    if (cleanNombre.length < 2 || cleanNombre.length > 150) {
      nextFieldErrors.nombre = "El nombre debe tener entre 2 y 150 caracteres.";
    }
    if (cleanTelefono.length > 20) {
      nextFieldErrors.telefono_contacto =
        "El teléfono no puede superar los 20 caracteres.";
    }
    if (cleanDescripcion.length > 4000) {
      nextFieldErrors.descripcion =
        "La descripción no puede exceder los 4000 caracteres.";
    }
    if (!cleanTerminos || cleanTerminos.length > 10000) {
      nextFieldErrors.terminos_reserva =
        "Ingresa las reglas o términos básicos de reserva (máx. 10000 caracteres).";
    }

    let safeTipoAdelanto: TipoAdelantoComplejo =
      complejo.tipo_adelanto || "PORCENTAJE";
    let safeValorAdelanto =
      complejo.valor_adelanto > 0 ? complejo.valor_adelanto : 50;

    if (modalidadPago === "CON_ADELANTO") {
      safeTipoAdelanto = tipoAdelanto;
      const parsedVal = Number(valorAdelantoStr.replace(",", "."));
      if (!Number.isFinite(parsedVal)) {
        nextFieldErrors.valor_adelanto = "Ingresa un monto o porcentaje válido.";
      } else if (
        tipoAdelanto === "PORCENTAJE" &&
        (parsedVal < 1 || parsedVal > 100)
      ) {
        nextFieldErrors.valor_adelanto =
          "El porcentaje de adelanto debe estar entre 1% y 100%.";
      } else if (
        tipoAdelanto === "MONTO_FIJO" &&
        (parsedVal <= 0 || parsedVal > 99_999_999.99)
      ) {
        nextFieldErrors.valor_adelanto =
          "El monto fijo de adelanto debe ser mayor a S/ 0.00.";
      } else {
        safeValorAdelanto = Math.round(parsedVal * 100) / 100;
      }
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      setErrorMsg("Revisa los campos marcados antes de guardar.");
      return;
    }

    const release = acquireLock();
    if (!release) {
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSaving(true);
    setErrorMsg(null);
    setFieldErrors({});
    setMissingReqs([]);

    try {
      await updateDuenoComplejo(
        {
          nombre: cleanNombre,
          telefono_contacto: cleanTelefono,
          descripcion: cleanDescripcion,
          terminos_reserva: cleanTerminos,
          modalidad_pago: modalidadPago,
          tipo_adelanto: safeTipoAdelanto,
          valor_adelanto: safeValorAdelanto,
          margen_anticipacion_min: margenMin,
          exigir_adelanto_si_4_faltas: exigir4Faltas,
        },
        controller.signal
      );
      if (controller.signal.aborted) {
        return;
      }
      showTransientBanner("Perfil y reglas de cobro guardados correctamente.");
    } catch (err: unknown) {
      if (controller.signal.aborted || isAbortError(err)) {
        return;
      }
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
        setFieldErrors(err.details);
        setMissingReqs(err.requisitosFaltantes);
      } else {
        setErrorMsg("No se pudo guardar los cambios. Inténtalo nuevamente.");
      }
    } finally {
      release();
      if (!controller.signal.aborted) {
        setSaving(false);
      }
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {feedbackBanner && (
        <output className="flex items-center gap-2.5 rounded-2xl border border-[#16A34A]/30 bg-[#DCFCE7] px-4 py-3 text-sm font-semibold text-[#16A34A]">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>{feedbackBanner}</span>
        </output>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-[#FECDD3] bg-[#FFF1F2] p-4 text-sm text-[#DC2626]"
        >
          <div className="flex items-start gap-2.5 font-semibold">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          {missingReqs.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-7 text-xs text-[#991B1B]">
              {missingReqs.map((r) => (
                <li key={r.codigo}>{r.mensaje}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
        {/* Columna izquierda: Datos del complejo */}
        <section className="space-y-4 rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-[0_1px_3px_rgba(11,34,57,0.04)] sm:p-6">
          <h2 className="text-base font-bold text-[#111827] sm:text-lg">
            Datos del complejo
          </h2>

          <div>
            <label
              htmlFor="cfg-nombre"
              className="mb-1.5 block text-xs font-semibold text-[#111827]"
            >
              Nombre
            </label>
            <input
              id="cfg-nombre"
              type="text"
              maxLength={150}
              required
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              disabled={saving}
              placeholder="Ej. Complejo El Golazo"
              className="min-h-11 w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 text-sm text-[#111827] focus:border-[#124696] focus:bg-white focus:ring-2 focus:ring-[#124696]/15 focus:outline-none disabled:opacity-60"
            />
            {fieldErrors.nombre && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">
                {fieldErrors.nombre}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="cfg-telefono"
              className="mb-1.5 block text-xs font-semibold text-[#111827]"
            >
              Teléfono de contacto
            </label>
            <input
              id="cfg-telefono"
              type="tel"
              inputMode="tel"
              maxLength={20}
              value={telefono}
              onChange={(e) => setTelefono(e.target.value)}
              disabled={saving}
              placeholder="Ej. 987 654 321"
              className="tabular-nums min-h-11 w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 text-sm text-[#111827] focus:border-[#124696] focus:bg-white focus:ring-2 focus:ring-[#124696]/15 focus:outline-none disabled:opacity-60"
            />
            {fieldErrors.telefono_contacto && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">
                {fieldErrors.telefono_contacto}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="cfg-descripcion"
              className="mb-1.5 block text-xs font-semibold text-[#111827]"
            >
              Descripción breve
            </label>
            <textarea
              id="cfg-descripcion"
              rows={3}
              maxLength={4000}
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              disabled={saving}
              placeholder="Ej. 3 canchas de grass sintético con iluminación LED y estacionamiento."
              className="w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3.5 text-sm text-[#111827] focus:border-[#124696] focus:bg-white focus:ring-2 focus:ring-[#124696]/15 focus:outline-none disabled:opacity-60"
            />
            {fieldErrors.descripcion && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">
                {fieldErrors.descripcion}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="cfg-terminos"
              className="mb-1.5 block text-xs font-semibold text-[#111827]"
            >
              Términos y reglas para el jugador
            </label>
            <textarea
              id="cfg-terminos"
              rows={3}
              maxLength={10000}
              value={terminos}
              onChange={(e) => setTerminos(e.target.value)}
              disabled={saving}
              placeholder="Indica las normas de ingreso, puntualidad y calzado permitido."
              className="w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3.5 text-sm text-[#111827] focus:border-[#124696] focus:bg-white focus:ring-2 focus:ring-[#124696]/15 focus:outline-none disabled:opacity-60"
            />
            <p className="mt-1 text-[11px] text-[#6B7280]">
              Visible antes de confirmar una reserva (obligatorio para publicar).
            </p>
            {fieldErrors.terminos_reserva && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">
                {fieldErrors.terminos_reserva}
              </p>
            )}
          </div>
        </section>

        {/* Columna derecha: Reglas de reserva y cobro */}
        <section className="space-y-5 rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-[0_1px_3px_rgba(11,34,57,0.04)] sm:p-6">
          <h2 className="text-base font-bold text-[#111827] sm:text-lg">
            Reglas de reserva y cobro
          </h2>

          <div>
            <span className="mb-2 block text-xs font-semibold text-[#111827]">
              Selector de pago
            </span>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {(
                [
                  {
                    value: "SIN_ADELANTO",
                    label: "Cobro 100% en recinto",
                  },
                  {
                    value: "CON_ADELANTO",
                    label: "Exigir adelanto",
                  },
                ] as const
              ).map((opt) => {
                const selected = modalidadPago === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setModalidadPago(opt.value)}
                    disabled={saving}
                    aria-pressed={selected}
                    className={`flex min-h-12 items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-sm font-semibold transition-colors ${
                      selected
                        ? "border-[#124696] bg-[#EFF6FF] text-[#124696]"
                        : "border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#F8FAFC]"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                        selected
                          ? "border-[#16A34A] bg-[#16A34A] text-white"
                          : "border-[#6B7280]/50 bg-white"
                      }`}
                    >
                      {selected && <Check className="h-3.5 w-3.5 stroke-[2.8]" />}
                    </span>
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {modalidadPago === "CON_ADELANTO" && (
            <div className="space-y-3 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-4 transition-all">
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { value: "PORCENTAJE", label: "Porcentaje (%)" },
                    { value: "MONTO_FIJO", label: "Monto fijo (S/)" },
                  ] as const
                ).map((item) => {
                  const active = tipoAdelanto === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => setTipoAdelanto(item.value)}
                      disabled={saving}
                      aria-pressed={active}
                      className={`min-h-11 rounded-xl border px-3.5 text-xs font-bold transition-colors ${
                        active
                          ? "border-[#124696] bg-[#124696] text-white"
                          : "border-[#E5E7EB] bg-white text-[#6B7280] hover:text-[#111827]"
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              <div>
                <label
                  htmlFor="cfg-valor-adelanto"
                  className="mb-1.5 block text-xs font-semibold text-[#111827]"
                >
                  {tipoAdelanto === "PORCENTAJE"
                    ? "Porcentaje a cobrar por adelantado (1% – 100%)"
                    : "Monto fijo a cobrar por adelantado (S/)"}
                </label>
                <div className="relative">
                  <input
                    id="cfg-valor-adelanto"
                    type="number"
                    inputMode="decimal"
                    min={tipoAdelanto === "PORCENTAJE" ? 1 : 0.5}
                    max={tipoAdelanto === "PORCENTAJE" ? 100 : 99999}
                    step={tipoAdelanto === "PORCENTAJE" ? "1" : "0.50"}
                    value={valorAdelantoStr}
                    onChange={(e) => setValorAdelantoStr(e.target.value)}
                    disabled={saving}
                    className="tabular-nums min-h-11 w-full rounded-xl border border-[#E5E7EB] bg-white px-3.5 pr-12 text-sm font-semibold text-[#111827] focus:border-[#124696] focus:ring-2 focus:ring-[#124696]/15 focus:outline-none"
                  />
                  <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-xs font-bold text-[#6B7280]">
                    {tipoAdelanto === "PORCENTAJE" ? "%" : "S/"}
                  </span>
                </div>
                {fieldErrors.valor_adelanto && (
                  <p className="mt-1 text-xs font-medium text-[#DC2626]">
                    {fieldErrors.valor_adelanto}
                  </p>
                )}
              </div>
            </div>
          )}

          <div>
            <span className="mb-2 block text-xs font-semibold text-[#111827]">
              Margen mínimo de anticipación
            </span>
            <div className="flex flex-wrap gap-2">
              {anticipacionChips.map((mins) => {
                const selected = margenMin === mins;
                return (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setMargenMin(mins)}
                    disabled={saving}
                    aria-pressed={selected}
                    className={`tabular-nums min-h-11 rounded-xl border px-3.5 text-xs font-bold transition-colors ${
                      selected
                        ? "border-[#124696] bg-[#EFF6FF] text-[#124696]"
                        : "border-[#E5E7EB] bg-[#F8FAFC] text-[#6B7280] hover:text-[#111827]"
                    }`}
                  >
                    {mins} min
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 py-2.5">
            <span
              id="label-exigir-faltas"
              className="text-xs leading-snug font-semibold text-[#111827] sm:text-sm"
            >
              Exigir adelanto a jugadores con 4 o más faltas (No-Show)
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={exigir4Faltas}
              aria-labelledby="label-exigir-faltas"
              disabled={saving}
              onClick={() => setExigir4Faltas((prev) => !prev)}
              className="inline-flex min-h-11 min-w-12 shrink-0 items-center justify-end"
            >
              <span
                className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors ${
                  exigir4Faltas ? "bg-[#16A34A]" : "bg-[#E5E7EB]"
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                    exigir4Faltas ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </span>
            </button>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-[#F59E0B] bg-[#FEF3C7] p-3.5 text-xs leading-relaxed font-medium text-[#92400E]">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
            <span>
              Política de plataforma: los adelantos validados no generan
              devoluciones automáticas.
            </span>
          </div>

          <button
            type="submit"
            disabled={!isDirty || saving}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#124696] px-5 py-3 text-sm font-bold text-white shadow-xs transition-colors hover:bg-[#0E3A7D] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-55"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{saving ? "Guardando cambios..." : "Guardar cambios"}</span>
          </button>
        </section>
      </div>
    </form>
  );
}
