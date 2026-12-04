import { AlertCircle, Sparkles, X } from "lucide-react";
import {
  useEffect,
  type Dispatch,
  type FormEvent,
  type SetStateAction,
} from "react";
import { PlanesContextualHelp } from "@/webapp/components/planes/ContextualHelp";
import type { PlanPastelThemeId } from "@/webapp/features/planes/planThemeStorage";
import type { PlanPeriodicidad, PlanUnidadDuracion } from "@/webapp/types/admin";
import { PastelSwatchesField } from "./PastelSwatchesField";
import { PlanCuotasFields } from "./PlanCuotasFields";
import { PLANTILLAS_PLAN, type CuotasDraft } from "./planCuotas";
import { deriveCodePreview } from "./planHelpers";

interface PlanCrearDrawerProps {
  cuotas: CuotasDraft;
  setCuotas: Dispatch<SetStateAction<CuotasDraft>>;
  applyTemplate: (template: (typeof PLANTILLAS_PLAN)[number]) => void;
  setCreateOpen: Dispatch<SetStateAction<boolean>>;
  handleCreateSubmit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  createGeneralError: string | null;
  createNombre: string;
  setCreateNombre: Dispatch<SetStateAction<string>>;
  createFieldErrors: Record<string, string>;
  createCodigo: string;
  setCreateCodigo: Dispatch<SetStateAction<string>>;
  createPeriodicidad: PlanPeriodicidad;
  handlePeriodicidadChange: (next: PlanPeriodicidad) => void;
  createCantidad: string;
  setCreateCantidad: Dispatch<SetStateAction<string>>;
  createUnidad: PlanUnidadDuracion;
  setCreateUnidad: Dispatch<SetStateAction<PlanUnidadDuracion>>;
  createPrecio: string;
  setCreatePrecio: Dispatch<SetStateAction<string>>;
  createDescripcion: string;
  setCreateDescripcion: Dispatch<SetStateAction<string>>;
  createThemeId: PlanPastelThemeId;
  setCreateThemeId: Dispatch<SetStateAction<PlanPastelThemeId>>;
  setCreateCustomThemeTouched: Dispatch<SetStateAction<boolean>>;
  creating: boolean;
}

const fieldInputClass =
  "min-h-12 w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 text-base text-[#0B2239] focus:border-[#124696] focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500";

export function PlanCrearDrawer({
  cuotas,
  setCuotas,
  applyTemplate,
  setCreateOpen,
  handleCreateSubmit,
  createGeneralError,
  createNombre,
  setCreateNombre,
  createFieldErrors,
  createCodigo,
  setCreateCodigo,
  createPeriodicidad,
  handlePeriodicidadChange,
  createCantidad,
  setCreateCantidad,
  createUnidad,
  setCreateUnidad,
  createPrecio,
  setCreatePrecio,
  createDescripcion,
  setCreateDescripcion,
  createThemeId,
  setCreateThemeId,
  setCreateCustomThemeTouched,
  creating,
}: PlanCrearDrawerProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !creating) {
        setCreateOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [creating, setCreateOpen]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-create-plan-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !creating) {
          setCreateOpen(false);
        }
      }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/40 backdrop-blur-[1px] lg:items-stretch lg:justify-end"
    >
      <div
        className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl lg:h-full lg:max-h-none lg:max-w-lg lg:rounded-t-none lg:rounded-l-2xl"
        style={{
          paddingBottom: "env(safe-area-inset-bottom, 0px)",
        }}
      >
        {/* Cabecera fija con ayuda contextual `?` */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-4 py-3.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <h2
              id="drawer-create-plan-title"
              className="truncate text-lg font-bold text-[#0B2239]"
            >
              Nuevo plan
            </h2>
            <PlanesContextualHelp label="Ayuda para crear un plan" />
          </div>

          <button
            type="button"
            onClick={() => setCreateOpen(false)}
            disabled={creating}
            aria-label="Cerrar formulario"
            className="flex size-11 shrink-0 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#0B2239] disabled:opacity-50"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        <form
          onSubmit={handleCreateSubmit}
          noValidate
          className="flex min-h-0 flex-1 flex-col"
        >
          {/* Cuerpo desplazable por secciones claras */}
          <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-5 sm:py-5">
            {createGeneralError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{createGeneralError}</span>
              </div>
            )}

            {/* Sección 1: Plantillas sugeridas */}
            <fieldset className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
              <legend className="px-1 text-xs font-bold text-[#0B2239]">
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="size-3.5 text-[#124696]" aria-hidden="true" />
                  Plantillas rápidas sugeridas
                </span>
              </legend>
              <p className="mb-2.5 text-[11px] text-slate-600">
                Rellenan cuotas base editables para agilizar el registro.
              </p>
              <div className="flex flex-wrap gap-2">
                {PLANTILLAS_PLAN.map((template) => {
                  const active =
                    createNombre.trim().toLowerCase() ===
                    template.nombre.toLowerCase();
                  return (
                    <button
                      key={template.nombre}
                      type="button"
                      disabled={creating}
                      onClick={() => applyTemplate(template)}
                      className={`min-h-11 rounded-xl border px-3 text-xs font-bold transition-colors ${
                        active
                          ? "border-[#124696] bg-[#124696] text-white"
                          : "border-slate-300 bg-white text-[#0B2239] hover:border-[#124696] hover:text-[#124696]"
                      }`}
                    >
                      {template.etiqueta}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* Sección 2: Identidad y condiciones comerciales */}
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="create-plan-nombre"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Nombre del plan
                </label>
                <input
                  id="create-plan-nombre"
                  type="text"
                  required
                  maxLength={100}
                  value={createNombre}
                  onChange={(e) => setCreateNombre(e.target.value)}
                  placeholder="Ej. Oro Mensual"
                  className={fieldInputClass}
                />
                {createFieldErrors.nombre && (
                  <p className="mt-1 text-xs font-medium text-red-700">
                    {createFieldErrors.nombre}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="create-plan-codigo"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Código interno{" "}
                  <span className="font-normal text-slate-500">(opcional)</span>
                </label>
                <input
                  id="create-plan-codigo"
                  type="text"
                  maxLength={40}
                  value={createCodigo}
                  onChange={(e) =>
                    setCreateCodigo(
                      e.target.value.toUpperCase().replace(/\s+/g, "_")
                    )
                  }
                  placeholder={`Auto: ${deriveCodePreview(createNombre)}`}
                  className={fieldInputClass + " font-mono uppercase tabular-nums"}
                />
                {createFieldErrors.codigo && (
                  <p className="mt-1 text-xs font-medium text-red-700">
                    {createFieldErrors.codigo}
                  </p>
                )}
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Periodicidad
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(["PRUEBA", "MENSUAL", "ANUAL"] as const).map((option) => {
                    const selected = createPeriodicidad === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        onClick={() => handlePeriodicidadChange(option)}
                        className={`min-h-11 rounded-xl border text-xs font-bold transition-colors ${
                          selected
                            ? "border-[#0B2239] bg-[#0B2239] text-white"
                            : "border-slate-300 bg-slate-50 text-slate-700 hover:bg-white"
                        }`}
                      >
                        {option}
                      </button>
                    );
                  })}
                </div>
                {createFieldErrors.periodicidad && (
                  <p className="mt-1 text-xs font-medium text-red-700">
                    {createFieldErrors.periodicidad}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="create-plan-cantidad"
                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                  >
                    Duración
                  </label>
                  <input
                    id="create-plan-cantidad"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={1200}
                    required
                    value={createCantidad}
                    onChange={(e) => setCreateCantidad(e.target.value)}
                    className={fieldInputClass + " tabular-nums"}
                  />
                  {createFieldErrors.cantidad_duracion && (
                    <p className="mt-1 text-xs font-medium text-red-700">
                      {createFieldErrors.cantidad_duracion}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="create-plan-unidad"
                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                  >
                    Unidad
                  </label>
                  <select
                    id="create-plan-unidad"
                    value={createUnidad}
                    onChange={(e) =>
                      setCreateUnidad(e.target.value as PlanUnidadDuracion)
                    }
                    className={fieldInputClass + " px-3"}
                  >
                    <option value="DIAS">Días</option>
                    <option value="MESES">Meses</option>
                  </select>
                  {createFieldErrors.unidad_duracion && (
                    <p className="mt-1 text-xs font-medium text-red-700">
                      {createFieldErrors.unidad_duracion}
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label
                  htmlFor="create-plan-precio"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Precio en Soles (S/)
                </label>
                <input
                  id="create-plan-precio"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min={0}
                  disabled={createPeriodicidad === "PRUEBA"}
                  value={createPeriodicidad === "PRUEBA" ? "0.00" : createPrecio}
                  onChange={(e) => setCreatePrecio(e.target.value)}
                  className={fieldInputClass + " tabular-nums"}
                />
                {createPeriodicidad === "PRUEBA" && (
                  <p className="mt-1 text-[11px] text-slate-500">
                    Los planes de prueba siempre tienen costo S/ 0.00.
                  </p>
                )}
                {createFieldErrors.precio && (
                  <p className="mt-1 text-xs font-medium text-red-700">
                    {createFieldErrors.precio}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="create-plan-desc"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Descripción breve{" "}
                  <span className="font-normal text-slate-500">(opcional)</span>
                </label>
                <textarea
                  id="create-plan-desc"
                  rows={2}
                  maxLength={1000}
                  value={createDescripcion}
                  onChange={(e) => setCreateDescripcion(e.target.value)}
                  placeholder="Incluye agenda digital, validación QR y reportes..."
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/70 p-3 text-base text-[#0B2239] focus:border-[#124696] focus:bg-white focus:outline-none"
                />
                {createFieldErrors.descripcion && (
                  <p className="mt-1 text-xs font-medium text-red-700">
                    {createFieldErrors.descripcion}
                  </p>
                )}
              </div>
            </div>

            {/* Sección 3: Cuotas y límites */}
            <PlanCuotasFields
              value={cuotas}
              setValue={setCuotas}
              errores={createFieldErrors}
            />

            {/* Sección 4: Color opcional en Admin */}
            {createPeriodicidad !== "PRUEBA" && (
              <PastelSwatchesField
                value={createThemeId}
                onChange={(id) => {
                  setCreateThemeId(id);
                  setCreateCustomThemeTouched(true);
                }}
              />
            )}
          </div>

          {/* Pie fijo siempre accesible en móvil 390px y desktop */}
          <div className="flex shrink-0 gap-3 border-t border-slate-200 bg-white px-4 py-3 sm:px-5">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              disabled={creating}
              className="min-h-12 flex-1 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={creating}
              className="min-h-12 flex-1 rounded-xl bg-[#124696] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0B2239] disabled:opacity-65"
            >
              {creating ? "Guardando…" : "Crear plan"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
