import type { useComplejoAlta } from "./useComplejoAlta";
import type { useDuenosSedes } from "./useDuenosSedes";

type Props = ReturnType<typeof useComplejoAlta>["modoAlta"] & {
  creando: boolean;
  directorio: ReturnType<typeof useDuenosSedes>;
};

const selectClass = "min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 disabled:bg-slate-100";

export function ComplejoAltaModo({
  esSedeAdicional, cambiarModo, duenoId, setDuenoId, errorDueno, creando, directorio,
}: Props) {
  return (
    <section className="space-y-3">
      <label className="block space-y-1 text-xs font-semibold text-slate-700">
        Modo de alta
        <select
          value={esSedeAdicional ? "sede" : "nuevo"}
          onChange={(event) => cambiarModo(event.target.value === "sede")}
          disabled={creando}
          className={selectClass}
        >
          <option value="nuevo">Dueño nuevo</option>
          <option value="sede">Agregar sede a dueño existente</option>
        </select>
      </label>
      {esSedeAdicional && (
        <>
          <label className="block space-y-1 text-xs font-semibold text-slate-700">
            Dueño de la nueva sede
            <select
              value={duenoId}
              onChange={(event) => setDuenoId(event.target.value)}
              disabled={creando || !directorio.data?.length}
              aria-invalid={Boolean(errorDueno)}
              aria-describedby={errorDueno ? "alta-dueno-error" : "alta-dueno-aviso"}
              className={selectClass}
            >
              <option value="">
                {directorio.isLoading ? "Cargando dueños…" : "Selecciona un dueño"}
              </option>
              {directorio.data?.map((dueno) => (
                <option key={dueno.id} value={dueno.id}>
                  {dueno.nombre_completo} · {dueno.email} · {dueno.sedes} {dueno.sedes === 1 ? "sede" : "sedes"}
                </option>
              ))}
            </select>
          </label>
          {errorDueno && <p id="alta-dueno-error" className="text-xs text-red-700">{errorDueno}</p>}
          {directorio.error && (
            <p role="alert" className="text-xs text-red-700">
              No se pudieron cargar los dueños.{" "}
              <button type="button" className="min-h-11 font-semibold underline" onClick={() => void directorio.revalidate()}>
                Reintentar
              </button>
            </p>
          )}
          {!directorio.isLoading && !directorio.error && directorio.data?.length === 0 && (
            <p className="text-xs text-slate-600">Todavía no hay dueños con sedes registradas.</p>
          )}
          <p id="alta-dueno-aviso" className="rounded-lg bg-slate-100 p-3 text-sm text-slate-700">
            La nueva sede heredará automáticamente el plan y la vigencia de la suscripción activa del dueño.
          </p>
        </>
      )}
    </section>
  );
}
