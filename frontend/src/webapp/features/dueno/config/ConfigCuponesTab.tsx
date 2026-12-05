"use client";

import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Plus,
  TicketPercent,
} from "lucide-react";
import { useRef, useState } from "react";
import { DUENO_CACHE_KEYS } from "@/webapp/api/dueno";
import {
  getDuenoCupones,
  updateDuenoCupon,
} from "@/webapp/api/duenoOperacionConfig";
import type { ReactNode } from "react";
import { useSedeActiva } from "@/webapp/features/dueno/sedes/SedeActivaContext";
import { PlanQuotaBanner, planQuotaError, usePlanQuota } from "./PlanQuotaBanner";
import { useSwrResource } from "@/webapp/api/useSwrResource";
import { CuponFormDrawer } from "@/webapp/features/dueno/config/CuponFormDrawer";
import {
  formatCuponDiscountLabel,
  formatShortLimaDate,
  isCuponAgotado,
  isCuponVencido,
} from "@/webapp/features/dueno/config/operacionConfigHelpers";
import { useTransientBanner } from "@/webapp/hooks/useTransientBanner";
import { ApiClientError, isAbortError } from "@/webapp/types/api";
import type { DuenoCuponItem } from "@/webapp/types/dueno";

export function ConfigCuponesTab() {
  const { actualizarResumen } = useSedeActiva();
  const quota = usePlanQuota("LIMITE_PLAN_CUPONES");
  const cuponesSwr = useSwrResource(DUENO_CACHE_KEYS.cupones, getDuenoCupones);
  const cupones = cuponesSwr.data ?? [];

  const { feedbackBanner, showTransientBanner } = useTransientBanner(5_000);
  const togglesRef = useRef(new Set<string>());
  const [togglingIds, setTogglingIds] = useState<ReadonlySet<string>>(new Set());
  const [toggleError, setToggleError] = useState<ReactNode>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingCupon, setEditingCupon] = useState<DuenoCuponItem | null>(null);

  const handleOpenCreate = () => {
    setEditingCupon(null);
    setDrawerOpen(true);
  };

  const handleOpenEdit = (cupon: DuenoCuponItem) => {
    if (togglesRef.current.has(cupon.id)) return;
    setEditingCupon(cupon);
    setDrawerOpen(true);
  };

  const handleToggleActivo = async (cupon: DuenoCuponItem) => {
    if (togglesRef.current.has(cupon.id) || (drawerOpen && editingCupon?.id === cupon.id)) return;
    const nextActivo = !cupon.activo;
    setToggleError(null);
    togglesRef.current.add(cupon.id);
    setTogglingIds(new Set(togglesRef.current));

    try {
      await updateDuenoCupon(cupon.id, { activo: nextActivo });
      void actualizarResumen();
      showTransientBanner(
        nextActivo
          ? `Cupón ${cupon.codigo} activado.`
          : `Cupón ${cupon.codigo} marcado como inactivo.`
      );
    } catch (err: unknown) {
      if (!isAbortError(err)) {
        setToggleError(
          err instanceof ApiClientError
            ? planQuotaError(err) ?? err.message
            : "No se pudo cambiar el estado del cupón."
        );
      }
    } finally {
      togglesRef.current.delete(cupon.id);
      setTogglingIds(new Set(togglesRef.current));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#111827] sm:text-xl">
            Cupones de descuento
          </h2>
          <p className="mt-0.5 text-xs text-[#6B7280] sm:text-sm">
            Promociona horarios o premia a tus clientes frecuentes con códigos de
            canje directo.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenCreate}
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[#16A34A] px-4 py-2.5 text-sm font-bold text-white shadow-2xs transition-colors hover:bg-[#15803D]"
        >
          <Plus className="h-4 w-4 stroke-[2.5]" />
          <span>Nuevo cupón</span>
        </button>
      </div>

      <PlanQuotaBanner quota={quota} />

      {feedbackBanner && (
        <output className="flex items-center gap-2.5 rounded-2xl border border-[#16A34A]/30 bg-[#DCFCE7] px-4 py-3 text-sm font-semibold text-[#16A34A]">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>{feedbackBanner}</span>
        </output>
      )}

      {(toggleError || cuponesSwr.error) && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-[#DC2626]/30 bg-[#FEF2F2] p-4 text-sm font-medium text-[#DC2626]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{toggleError ?? cuponesSwr.error?.message}</span>
        </div>
      )}

      {cuponesSwr.isLoading ? (
        <div
          aria-busy="true"
          className="grid grid-cols-1 gap-3.5 xl:grid-cols-2"
        >
          {[0, 1].map((idx) => (
            <div
              key={idx}
              className="h-32 animate-pulse rounded-2xl border border-[#E5E7EB] bg-white"
            />
          ))}
        </div>
      ) : cupones.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-[#CBD5E1] bg-white px-5 py-12 text-center shadow-[0_1px_3px_rgba(11,34,57,0.03)]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#DCFCE7] text-[#16A34A]">
            <TicketPercent className="h-6 w-6" />
          </div>
          <h3 className="mt-3 text-base font-bold text-[#111827]">
            Aún no has creado cupones de descuento
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[#6B7280] sm:text-sm">
            Configura códigos en porcentaje (%) o monto fijo (S/) con vigencia y
            límite de usos controlado.
          </p>
          <button
            type="button"
            onClick={handleOpenCreate}
            className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-5 py-2.5 text-sm font-bold text-white shadow-2xs transition-colors hover:bg-[#15803D]"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            <span>Nuevo cupón</span>
          </button>
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-2">
          {cupones.map((cupon) => {
            const agotado = isCuponAgotado(cupon);
            const vencido = isCuponVencido(cupon);
            const venceStr = formatShortLimaDate(cupon.valido_hasta);
            const isToggling = togglingIds.has(cupon.id);

            const usosText =
              cupon.max_usos !== null
                ? `${cupon.usos_actuales} de ${cupon.max_usos} usos`
                : cupon.usos_actuales > 0
                  ? `${cupon.usos_actuales} usos · Usos ilimitados`
                  : "Usos ilimitados";

            const metaParts = [usosText];
            if (venceStr) metaParts.push(`Vence ${venceStr}`);
            if (cupon.descripcion) metaParts.push(cupon.descripcion);

            return (
              <article
                key={cupon.id}
                className={`flex flex-col justify-between gap-3 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-[0_1px_3px_rgba(11,34,57,0.04)] transition-opacity sm:flex-row sm:items-center sm:p-5 ${
                  cupon.activo && !agotado && !vencido ? "" : "opacity-80"
                }`}
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`min-w-0 font-mono text-base font-bold wrap-anywhere tracking-wider sm:text-lg ${
                        agotado || vencido || !cupon.activo
                          ? "text-[#6B7280]"
                          : "text-[#111827]"
                      }`}
                    >
                      {cupon.codigo}
                    </span>

                    <span
                      className={`tabular-nums inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        cupon.tipo_descuento === "PORCENTAJE"
                          ? "bg-[#DCFCE7] text-[#16A34A]"
                          : "bg-[#EFF6FF] text-[#124696]"
                      }`}
                    >
                      {formatCuponDiscountLabel(
                        cupon.tipo_descuento,
                        cupon.valor_descuento
                      )}
                    </span>

                    {agotado && (
                      <span className="inline-flex items-center rounded-full border border-[#E5E7EB] bg-[#F1F5F9] px-2.5 py-0.5 text-xs font-bold text-[#6B7280]">
                        Agotado
                      </span>
                    )}
                    {!agotado && vencido && (
                      <span className="inline-flex items-center rounded-full border border-[#E5E7EB] bg-[#F1F5F9] px-2.5 py-0.5 text-xs font-bold text-[#6B7280]">
                        Vencido
                      </span>
                    )}
                  </div>

                  <p className="tabular-nums text-xs font-medium text-[#6B7280] sm:text-sm">
                    {metaParts.join(" · ")}
                  </p>

                  {cupon.acumulable_hora_muerta && (
                    <span className="inline-flex items-center rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-semibold text-[#6B7280]">
                      Acumulable con hora muerta
                    </span>
                  )}
                </div>

                <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[#E5E7EB] pt-3 sm:border-t-0 sm:pt-0">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={cupon.activo}
                    disabled={isToggling}
                    onClick={() => {
                      void handleToggleActivo(cupon);
                    }}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl pr-1 text-xs font-bold disabled:opacity-60"
                  >
                    <span
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                        cupon.activo ? "bg-[#16A34A]" : "bg-[#CBD5E1]"
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                          cupon.activo ? "translate-x-5" : "translate-x-0.5"
                        }`}
                      />
                    </span>
                    <span
                      className={
                        cupon.activo ? "text-[#16A34A]" : "text-[#6B7280]"
                      }
                    >
                      {isToggling ? (
                        <Loader2 className="inline h-3.5 w-3.5 animate-spin" />
                      ) : cupon.activo ? (
                        "Activo"
                      ) : (
                        "Inactivo"
                      )}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenEdit(cupon)}
                    disabled={isToggling}
                    className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#E5E7EB] bg-white px-4 py-2 text-xs font-bold text-[#111827] transition-colors hover:border-[#124696] hover:text-[#124696] disabled:opacity-60"
                  >
                    Editar
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {drawerOpen && (
        <CuponFormDrawer
          key={editingCupon?.id ?? "new-cupon"}
          open={drawerOpen}
          cupon={editingCupon}
          onClose={() => setDrawerOpen(false)}
          onSaved={showTransientBanner}
        />
      )}
    </div>
  );
}
