"use client";

import {
  Check,
  Eye,
  FileCheck2,
  PencilLine,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { useRef, useState } from "react";
import {
  buildTerminosLegalesPeru,
  countTerminosRunes,
  MAX_TERMINOS_RESERVA_RUNES,
  type ModalidadCobroUI,
  parseTerminosForPlayerPreview,
} from "@/webapp/lib/terminosComplejoTemplate";
import type { TipoAdelantoComplejo } from "@/webapp/types/dueno";

interface TerminosLegalesCardProps {
  terminos: string;
  onChange: (nextTerminos: string) => void;
  disabled?: boolean;
  error?: string;
  nombreComplejo: string;
  modalidadCobro: ModalidadCobroUI;
  tipoAdelanto: TipoAdelantoComplejo;
  valorAdelanto: number;
  holdDuracionMin: number;
  horasMinCancelacion: number;
  exigirAdelantoSi4Faltas: boolean;
}

export function TerminosLegalesCard({
  terminos,
  onChange,
  disabled = false,
  error,
  nombreComplejo,
  modalidadCobro,
  tipoAdelanto,
  valorAdelanto,
  holdDuracionMin,
  horasMinCancelacion,
  exigirAdelantoSi4Faltas,
}: TerminosLegalesCardProps) {
  const [viewMode, setViewMode] = useState<"edit" | "preview">("edit");
  const [manualModeWhenEmpty, setManualModeWhenEmpty] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [justLoaded, setJustLoaded] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const hasContent = terminos.trim().length > 0;
  const runeCount = countTerminosRunes(terminos);
  const overLimit = runeCount > MAX_TERMINOS_RESERVA_RUNES;
  const nearLimit = !overLimit && runeCount >= 9_000;

  const generateLegalText = () =>
    buildTerminosLegalesPeru({
      nombreComplejo,
      modalidadCobro,
      tipoAdelanto,
      valorAdelanto,
      holdDuracionMin,
      horasMinCancelacion,
      exigirAdelantoSi4Faltas,
    });

  const handleLoadRecommended = () => {
    const generated = generateLegalText();
    onChange(generated);
    setConfirmRestore(false);
    setManualModeWhenEmpty(false);
    setJustLoaded(true);
    setTimeout(() => setJustLoaded(false), 3_000);
  };

  const previewDoc = parseTerminosForPlayerPreview(terminos);

  return (
    <section
      aria-labelledby="terminos-legales-heading"
      className="space-y-4 rounded-2xl border border-slate-200/85 bg-white p-5 shadow-[0_1px_2px_rgba(11,34,57,0.04)] sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="terminos-legales-heading"
              className="text-base font-bold text-[#0B2239] sm:text-lg"
            >
              Términos y reglas para el jugador
            </h2>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
              Obligatorio para publicar
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">
            El jugador debe aceptar estas condiciones antes de enviar su pago. Incluye política expresa de{" "}
            <strong className="font-semibold text-[#0B2239]">no devolución</strong>, puntualidad y uso de cancha.
          </p>
        </div>

        {hasContent && (
          <div
            role="group"
            aria-label="Modo de visualización de términos"
            className="inline-flex rounded-xl border border-slate-200/90 bg-slate-100/80 p-1"
          >
            <button
              type="button"
              disabled={disabled}
              aria-pressed={viewMode === "edit"}
              onClick={() => setViewMode("edit")}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors ${
                viewMode === "edit"
                  ? "bg-white text-[#0B2239] shadow-2xs"
                  : "text-slate-600 hover:text-[#0B2239]"
              }`}
            >
              <PencilLine className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Editar</span>
            </button>
            <button
              type="button"
              disabled={disabled}
              aria-pressed={viewMode === "preview"}
              onClick={() => setViewMode("preview")}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors ${
                viewMode === "preview"
                  ? "bg-[#0B2239] text-white shadow-2xs"
                  : "text-slate-600 hover:text-[#0B2239]"
              }`}
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Vista previa jugador</span>
            </button>
          </div>
        )}
      </div>

      {justLoaded && (
        <output className="flex items-center gap-2 rounded-xl border border-[#16A34A]/30 bg-[#DCFCE7] px-3.5 py-2.5 text-xs font-semibold text-[#16A34A]">
          <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Plantilla legal cargada con los datos y reglas actuales de tu complejo. Puedes personalizar cualquier cláusula o pulsar «Guardar cambios».
          </span>
        </output>
      )}

      {!hasContent && !manualModeWhenEmpty ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-[#F8FAFC] p-5 text-center sm:p-6">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EFF6FF] text-[#124696]">
            <FileCheck2 className="h-5 w-5" aria-hidden="true" />
          </div>
          <h3 className="mt-3 text-sm font-bold text-[#0B2239] sm:text-base">
            Aún no has redactado las reglas de tu complejo
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-600">
            Carga en 1 toque nuestra plantilla redactada bajo normativa peruana (Ley N.º 29571 — Indecopi), adaptada automáticamente al nombre y porcentaje de adelanto de tu sede.
          </p>

          <div className="mt-4 flex flex-col items-stretch justify-center gap-2.5 sm:flex-row sm:items-center">
            <button
              type="button"
              disabled={disabled}
              onClick={handleLoadRecommended}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#0B2239] px-4 py-2.5 text-xs font-bold text-white shadow-2xs transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#124696] active:scale-[0.985] focus-visible:ring-2 focus-visible:ring-[#124696]/35 focus-visible:outline-none disabled:opacity-60 motion-reduce:transform-none motion-reduce:transition-none sm:text-sm"
            >
              <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Cargar plantilla legal recomendada (Perú)</span>
            </button>

            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                setManualModeWhenEmpty(true);
                setViewMode("edit");
                requestAnimationFrame(() => textareaRef.current?.focus());
              }}
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200/90 bg-white px-4 py-2.5 text-xs font-semibold text-[#0B2239] transition-colors hover:bg-slate-50 sm:text-sm"
            >
              Redactar manualmente
            </button>
          </div>
        </div>
      ) : viewMode === "preview" && hasContent ? (
        <div
          aria-label="Vista previa del documento para el jugador"
          className="space-y-3 rounded-2xl border border-slate-200/90 bg-[#F8FAFC] p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3">
            <span className="text-xs font-bold tracking-wide text-[#0B2239] uppercase">
              Así lo leerá el jugador antes de reservar
            </span>
            <span className="rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-[11px] font-bold text-[#16A34A]">
              Lectura previa obligatoria
            </span>
          </div>

          <div className="max-h-96 space-y-3 overflow-y-auto rounded-xl border border-slate-200/80 bg-white p-4 text-xs leading-relaxed text-slate-700 sm:text-sm">
            {previewDoc.title && (
              <p className="border-b border-slate-100 pb-2 text-xs font-extrabold tracking-tight text-[#0B2239] sm:text-sm">
                {previewDoc.title}
              </p>
            )}
            {previewDoc.blocks.map((block, index) => (
              <div key={index} className="space-y-1">
                {block.heading && (
                  <p className="font-bold text-[#0B2239]">{block.heading}</p>
                )}
                <p className="whitespace-pre-line text-slate-700">
                  {block.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div>
          <label htmlFor="cfg-terminos" className="sr-only">
            Texto de términos y condiciones de reserva
          </label>
          <textarea
            ref={textareaRef}
            id="cfg-terminos"
            rows={10}
            maxLength={MAX_TERMINOS_RESERVA_RUNES}
            value={terminos}
            onChange={(event) => onChange(event.target.value)}
            disabled={disabled}
            placeholder="Indica las normas de confirmación de pago, no devolución, puntualidad, reprogramaciones y uso de instalaciones."
            aria-invalid={Boolean(error || overLimit)}
            className="w-full rounded-xl border border-slate-200/90 bg-[#F8FAFC] p-3.5 text-base leading-relaxed text-[#0B2239] transition-[border-color,box-shadow,background-color] duration-150 focus:border-[#124696] focus:bg-white focus:ring-2 focus:ring-[#124696]/20 focus:outline-none disabled:opacity-60 motion-reduce:transition-none md:text-sm"
          />
        </div>
      )}

      {confirmRestore ? (
        <div
          role="region"
          aria-label="Confirmar restauración de plantilla legal"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F59E0B] bg-amber-50/90 px-3.5 py-2.5 text-xs text-amber-950"
        >
          <span className="font-semibold">
            ¿Reemplazar el texto actual con la plantilla legal recomendada actualizada con tus reglas de cobro?
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={disabled}
              onClick={() => setConfirmRestore(false)}
              className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-[#0B2239] hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={handleLoadRecommended}
              className="min-h-10 rounded-lg bg-[#0B2239] px-3 text-xs font-bold text-white hover:bg-[#124696]"
            >
              Sí, restaurar plantilla
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {hasContent ? (
              <button
                type="button"
                disabled={disabled}
                onClick={() => setConfirmRestore(true)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 font-semibold text-[#124696] transition-colors hover:bg-[#EFF6FF]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Restaurar plantilla legal (Perú)</span>
              </button>
            ) : (
              manualModeWhenEmpty && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={handleLoadRecommended}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#EFF6FF] px-3 font-bold text-[#124696] transition-colors hover:bg-blue-100/70"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Cargar plantilla legal recomendada</span>
                </button>
              )
            )}
          </div>

          <span
            className={`tabular-nums font-medium ${
              overLimit
                ? "font-bold text-[#DC2626]"
                : nearLimit
                  ? "font-semibold text-amber-800"
                  : "text-slate-500"
            }`}
          >
            {runeCount.toLocaleString("es-PE")} /{" "}
            {MAX_TERMINOS_RESERVA_RUNES.toLocaleString("es-PE")} caracteres
          </span>
        </div>
      )}

      {error && (
        <p role="alert" className="text-xs font-semibold text-[#DC2626]">
          {error}
        </p>
      )}
    </section>
  );
}
