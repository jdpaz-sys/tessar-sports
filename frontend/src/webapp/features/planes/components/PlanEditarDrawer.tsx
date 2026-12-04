import { AlertCircle, X } from "lucide-react";
import {
  useEffect,
  type Dispatch,
  type FormEvent,
  type SetStateAction,
} from "react";
import { PlanesContextualHelp } from "@/webapp/components/planes/ContextualHelp";
import type { PlanPastelThemeId } from "@/webapp/features/planes/planThemeStorage";
import type { Plan } from "@/webapp/types/admin";
import { PastelSwatchesField } from "./PastelSwatchesField";
import { PlanCuotasFields } from "./PlanCuotasFields";
import type { CuotasDraft } from "./planCuotas";

interface PlanEditarDrawerProps {
  cuotas: CuotasDraft;
  setCuotas: Dispatch<SetStateAction<CuotasDraft>>;
  editingPlan: Plan;
  setEditingPlan: Dispatch<SetStateAction<Plan | null>>;
  handleEditSubmit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  editGeneralError: string | null;
  editNombre: string;
  setEditNombre: Dispatch<SetStateAction<string>>;
  editFieldErrors: Record<string, string>;
  editPrecio: string;
  setEditPrecio: Dispatch<SetStateAction<string>>;
  editDescripcion: string;
  setEditDescripcion: Dispatch<SetStateAction<string>>;
  setEditActivo: Dispatch<SetStateAction<boolean>>;
  editActivo: boolean;
  editThemeId: PlanPastelThemeId;
  setEditThemeId: Dispatch<SetStateAction<PlanPastelThemeId>>;
  setEditCustomThemeTouched: Dispatch<SetStateAction<boolean>>;
  updating: boolean;
}

const fieldInputClass =
  "min-h-12 w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 text-base text-[#0B2239] focus:border-[#124696] focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500";

export function PlanEditarDrawer({
  cuotas,
  setCuotas,
  editingPlan,
  setEditingPlan,
  handleEditSubmit,
  editGeneralError,
  editNombre,
  setEditNombre,
  editFieldErrors,
  editPrecio,
  setEditPrecio,
  editDescripcion,
  setEditDescripcion,
  setEditActivo,
  editActivo,
  editThemeId,
  setEditThemeId,
  setEditCustomThemeTouched,
  updating,
}: PlanEditarDrawerProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !updating) {
        setEditingPlan(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [updating, setEditingPlan]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-edit-plan-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !updating) {
          setEditingPlan(null);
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
            <div className="min-w-0">
              <h2
                id="drawer-edit-plan-title"
                className="truncate text-lg font-bold text-[#0B2239]"
              >
                Editar plan
              </h2>
              <p className="truncate font-mono text-xs tabular-nums text-slate-500">
                {editingPlan.codigo} · {editingPlan.periodicidad}
              </p>
            </div>
            <PlanesContextualHelp label="Ayuda para editar un plan" />
          </div>

          <button
            type="button"
            onClick={() => setEditingPlan(null)}
            disabled={updating}
            aria-label="Cerrar edición"
            className="flex size-11 shrink-0 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#0B2239] disabled:opacity-50"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        <form
          onSubmit={handleEditSubmit}
          noValidate
          className="flex min-h-0 flex-1 flex-col"
        >
          {/* Cuerpo desplazable */}
          <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-5 sm:py-5">
            {editGeneralError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{editGeneralError}</span>
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label
                  htmlFor="edit-plan-nombre"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Nombre del plan
                </label>
                <input
                  id="edit-plan-nombre"
                  type="text"
                  required
                  maxLength={100}
                  value={editNombre}
                  onChange={(e) => setEditNombre(e.target.value)}
                  className={fieldInputClass}
                />
                {editFieldErrors.nombre && (
                  <p className="mt-1 text-xs font-medium text-red-700">
                    {editFieldErrors.nombre}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="edit-plan-precio"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Precio en Soles (S/)
                </label>
                <input
                  id="edit-plan-precio"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min={0}
                  disabled={editingPlan.periodicidad === "PRUEBA"}
                  value={editingPlan.periodicidad === "PRUEBA" ? "0.00" : editPrecio}
                  onChange={(e) => setEditPrecio(e.target.value)}
                  className={fieldInputClass + " tabular-nums"}
                />
                {editingPlan.periodicidad === "PRUEBA" && (
                  <p className="mt-1 text-[11px] text-slate-500">
                    Bloqueado en S/ 0.00 por tratarse de un plan de prueba.
                  </p>
                )}
                {editFieldErrors.precio && (
                  <p className="mt-1 text-xs font-medium text-red-700">
                    {editFieldErrors.precio}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="edit-plan-desc"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Descripción{" "}
                  <span className="font-normal text-slate-500">(opcional)</span>
                </label>
                <textarea
                  id="edit-plan-desc"
                  rows={2}
                  maxLength={1000}
                  value={editDescripcion}
                  onChange={(e) => setEditDescripcion(e.target.value)}
                  placeholder="Descripción comercial opcional"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/70 p-3 text-base text-[#0B2239] focus:border-[#124696] focus:bg-white focus:outline-none"
                />
                {editFieldErrors.descripcion && (
                  <p className="mt-1 text-xs font-medium text-red-700">
                    {editFieldErrors.descripcion}
                  </p>
                )}
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Estado en catálogo
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setEditActivo(true)}
                    className={`min-h-11 rounded-xl border text-xs font-bold transition-colors ${
                      editActivo
                        ? "border-[#16A34A] bg-green-50 text-[#15803D]"
                        : "border-slate-300 bg-slate-50 text-slate-700 hover:bg-white"
                    }`}
                  >
                    Activo
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditActivo(false)}
                    className={`min-h-11 rounded-xl border text-xs font-bold transition-colors ${
                      !editActivo
                        ? "border-slate-500 bg-slate-200/80 text-[#0B2239]"
                        : "border-slate-300 bg-slate-50 text-slate-700 hover:bg-white"
                    }`}
                  >
                    Archivado
                  </button>
                </div>
              </div>
            </div>

            <PlanCuotasFields
              value={cuotas}
              setValue={setCuotas}
              errores={editFieldErrors}
            />

            {editingPlan.periodicidad !== "PRUEBA" && (
              <PastelSwatchesField
                value={editThemeId}
                onChange={(id) => {
                  setEditThemeId(id);
                  setEditCustomThemeTouched(true);
                }}
              />
            )}
          </div>

          {/* Pie fijo siempre accesible en móvil 390px y desktop */}
          <div className="flex shrink-0 gap-3 border-t border-slate-200 bg-white px-4 py-3 sm:px-5">
            <button
              type="button"
              onClick={() => setEditingPlan(null)}
              disabled={updating}
              className="min-h-12 flex-1 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={updating}
              className="min-h-12 flex-1 rounded-xl bg-[#124696] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0B2239] disabled:opacity-65"
            >
              {updating ? "Guardando…" : "Guardar cambios"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
