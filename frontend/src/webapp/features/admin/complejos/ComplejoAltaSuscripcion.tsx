import type { Plan } from "@/webapp/types/admin";
import type { useComplejoAlta } from "./useComplejoAlta";
import { METODOS_PAGO_SAAS, formatPlanOptionLabel } from "./complejoHelpers";
import { DiasRegaloField } from "./DiasRegaloField";
import { esPlanPagado } from "./regaloSuscripcion";

type Props = ReturnType<typeof useComplejoAlta>["suscripcionFields"] & {
  isPlanesLoading: boolean;
  planesActivos: Plan[];
};

export function ComplejoAltaSuscripcion({
  createFieldErrors,
  isPlanesLoading,
  selectedCreatePlan,
  planesActivos,
  setCreatePlanId,
  setCreateMontoTouched,
  effectiveCreateMonto,
  setCreateMontoCobrado,
  createMetodoPago,
  setCreateMetodoPago,
  createReferenciaPago,
  setCreateReferenciaPago,
  createReasonRequired,
  createObservaciones,
  setCreateObservaciones,
}: Props) {
  return (
    <section className="space-y-3.5 rounded-2xl border border-slate-200 bg-slate-50 p-4">
      <h3 className="text-xs font-bold tracking-wide text-[#0B2239] uppercase">Suscripción inicial</h3>
      <div>
        <label
          htmlFor="create-complejo-plan"
          className="mb-1 block text-xs font-semibold text-[#475569]"
        >
          Plan activo inicial *
        </label>
        {isPlanesLoading ? (
          <div className="h-12 w-full animate-pulse rounded-xl bg-slate-200/70" />
        ) : (
          <select
            id="create-complejo-plan"
            value={selectedCreatePlan?.id ?? ""}
            disabled={planesActivos.length === 0}
            onChange={(e) => {
              setCreatePlanId(e.target.value);
              setCreateMontoTouched(false);
            }}
            className="min-h-[48px] w-full rounded-xl border border-[#E2E8F0] bg-white px-3 text-base text-[#0F172A] focus:border-[#1E40AF] focus:outline-none disabled:bg-slate-100 disabled:text-[#64748B]"
          >
            {planesActivos.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {formatPlanOptionLabel(plan)}
              </option>
            ))}
          </select>
        )}
        {createFieldErrors.plan_id && (
          <p className="mt-1 text-xs font-medium text-[#DC2626]">
            {createFieldErrors.plan_id}
          </p>
        )}
      </div>

      {esPlanPagado(selectedCreatePlan) && (
        <DiasRegaloField plan={selectedCreatePlan} error={createFieldErrors.dias_regalo} />
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="create-complejo-monto"
            className="mb-1 block text-xs font-semibold text-[#475569]"
          >
            Monto cobrado (S/)
          </label>
          <input
            id="create-complejo-monto"
            type="number"
            inputMode="decimal"
            step="0.01"
            min={0}
            value={effectiveCreateMonto}
            onChange={(e) => {
              setCreateMontoTouched(true);
              setCreateMontoCobrado(e.target.value);
            }}
            className="tabular-mono min-h-[48px] w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-base text-[#0F172A] focus:border-[#1E40AF] focus:outline-none"
          />
          {createFieldErrors.monto_cobrado && (
            <p className="mt-1 text-xs font-medium text-[#DC2626]">
              {createFieldErrors.monto_cobrado}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="create-complejo-metodo"
            className="mb-1 block text-xs font-semibold text-[#475569]"
          >
            Método de pago SaaS
          </label>
          <select
            id="create-complejo-metodo"
            value={createMetodoPago}
            onChange={(e) => setCreateMetodoPago(e.target.value)}
            className="min-h-[48px] w-full rounded-xl border border-[#E2E8F0] bg-white px-3 text-base text-[#0F172A] focus:border-[#1E40AF] focus:outline-none"
          >
            {METODOS_PAGO_SAAS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          {createFieldErrors.metodo_pago_saas && (
            <p className="mt-1 text-xs font-medium text-[#DC2626]">
              {createFieldErrors.metodo_pago_saas}
            </p>
          )}
        </div>
      </div>

      <div>
        <label
          htmlFor="create-complejo-ref"
          className="mb-1 block text-xs font-semibold text-[#475569]"
        >
          Referencia de pago{" "}
          <span className="font-normal text-[#64748B]">(opc.)</span>
        </label>
        <input
          id="create-complejo-ref"
          type="text"
          maxLength={100}
          value={createReferenciaPago}
          onChange={(e) => setCreateReferenciaPago(e.target.value)}
          placeholder="Ej. Op. Yape 0842193"
          className="min-h-[46px] w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-base text-[#0F172A] focus:border-[#1E40AF] focus:outline-none"
        />
        {createFieldErrors.referencia_pago && (
          <p className="mt-1 text-xs font-medium text-[#DC2626]">
            {createFieldErrors.referencia_pago}
          </p>
        )}
      </div>

      <div>
        <label
          htmlFor="create-complejo-obs"
          className="mb-1 block text-xs font-semibold text-[#475569]"
        >
          Observaciones{" "}
          <span className="font-normal text-[#64748B]">
            {createReasonRequired ? "(indica el motivo del ajuste)" : "(opc.)"}
          </span>
        </label>
        <textarea
          id="create-complejo-obs"
          aria-required={createReasonRequired}
          rows={2}
          maxLength={2000}
          value={createObservaciones}
          onChange={(e) => setCreateObservaciones(e.target.value)}
          placeholder="Notas internas de afiliación o acuerdo comercial"
          className="w-full rounded-xl border border-[#E2E8F0] bg-white p-3 text-base text-[#0F172A] focus:border-[#1E40AF] focus:outline-none"
        />
        {createFieldErrors.observaciones && (
          <p className="mt-1 text-xs font-medium text-[#DC2626]">
            {createFieldErrors.observaciones}
          </p>
        )}
      </div>
    </section>
  );
}
