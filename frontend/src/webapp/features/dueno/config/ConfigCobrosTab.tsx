"use client";

import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Plus,
  Trash2,
  Wallet,
} from "lucide-react";
import { useRef, useState } from "react";
import { DUENO_CACHE_KEYS } from "@/webapp/api/dueno";
import { resolvePublicMediaUrl } from "@/webapp/api/duenoConfig";
import {
  deactivateDuenoMetodoPago,
  getDuenoMetodosPago,
  updateDuenoMetodoPago,
} from "@/webapp/api/duenoOperacionConfig";
import { useSedeActiva } from "@/webapp/features/dueno/sedes/SedeActivaContext";
import { useSwrResource } from "@/webapp/api/useSwrResource";
import { MetodoPagoFormDrawer } from "@/webapp/features/dueno/config/MetodoPagoFormDrawer";
import { getMetodoPagoBrandBadge } from "@/webapp/features/dueno/config/operacionConfigHelpers";
import { useTransientBanner } from "@/webapp/hooks/useTransientBanner";
import { formatPeruPhoneWithPrefix } from "@/webapp/lib/peruPhone";
import { ApiClientError, isAbortError } from "@/webapp/types/api";
import type { DuenoMetodoPagoItem } from "@/webapp/types/dueno";

export function ConfigCobrosTab() {
  const { actualizarResumen } = useSedeActiva();
  const metodosSwr = useSwrResource(DUENO_CACHE_KEYS.metodosPago, getDuenoMetodosPago);
  const metodos = metodosSwr.data ?? [];

  const { feedbackBanner, showTransientBanner } = useTransientBanner(5_000);
  const busyRef = useRef(new Set<string>());
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(new Set());
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmDeactivateId, setConfirmDeactivateId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingMetodo, setEditingMetodo] = useState<DuenoMetodoPagoItem | null>(null);

  const markBusy = (id: string, busy: boolean) => {
    if (busy) busyRef.current.add(id);
    else busyRef.current.delete(id);
    setBusyIds(new Set(busyRef.current));
  };

  const handleOpenCreate = () => {
    setConfirmDeactivateId(null);
    setEditingMetodo(null);
    setDrawerOpen(true);
  };

  const handleOpenEdit = (metodo: DuenoMetodoPagoItem) => {
    if (busyRef.current.has(metodo.id)) return;
    setConfirmDeactivateId(null);
    setEditingMetodo(metodo);
    setDrawerOpen(true);
  };

  const formatApiError = (err: unknown, fallback: string): string => {
    if (err instanceof ApiClientError) {
      const missing = err.requisitosFaltantes[0]?.mensaje;
      return missing ? `${err.message}: ${missing}` : err.message;
    }
    return fallback;
  };

  const handleToggleActivo = async (metodo: DuenoMetodoPagoItem) => {
    if (busyRef.current.has(metodo.id)) return;
    const nextActivo = !metodo.activo;
    setActionError(null);
    setConfirmDeactivateId(null);
    markBusy(metodo.id, true);
    try {
      await updateDuenoMetodoPago(metodo.id, { activo: nextActivo });
      void actualizarResumen();
      const badge = getMetodoPagoBrandBadge(metodo);
      showTransientBanner(
        nextActivo ? `${badge.label} activado para cobros directos.` : `${badge.label} marcado como inactivo.`
      );
    } catch (err: unknown) {
      if (!isAbortError(err)) {
        setActionError(formatApiError(err, "No se pudo actualizar el estado del método de cobro."));
      }
    } finally {
      markBusy(metodo.id, false);
    }
  };

  const handleConfirmDeactivate = async (metodo: DuenoMetodoPagoItem) => {
    if (busyRef.current.has(metodo.id)) return;
    setActionError(null);
    markBusy(metodo.id, true);
    try {
      await deactivateDuenoMetodoPago(metodo.id);
      void actualizarResumen();
      setConfirmDeactivateId(null);
      const badge = getMetodoPagoBrandBadge(metodo);
      showTransientBanner(`${badge.label} desactivado correctamente.`);
    } catch (err: unknown) {
      if (!isAbortError(err)) {
        setActionError(formatApiError(err, "No se pudo desactivar el método de cobro."));
      }
    } finally {
      markBusy(metodo.id, false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-[#111827] sm:text-xl">Métodos de cobro directo</h2>
        <button type="button" onClick={handleOpenCreate} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[#16A34A] px-4 py-2.5 text-sm font-bold text-white shadow-2xs transition-colors hover:bg-[#15803D]">
          <Plus className="h-4 w-4 stroke-[2.5]" />
          <span>Agregar método</span>
        </button>
      </div>

      <div className="flex items-start gap-2.5 rounded-2xl border border-[#F59E0B] bg-[#FEF3C7] px-4 py-3.5 text-xs font-medium text-[#92400E] sm:text-sm">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
        <span>Los jugadores transferirán directamente a tus cuentas. Activa al menos 1 método si exiges adelanto.</span>
      </div>

      {feedbackBanner && (
        <output className="flex items-center gap-2.5 rounded-2xl border border-[#16A34A]/30 bg-[#DCFCE7] px-4 py-3 text-sm font-semibold text-[#16A34A]">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>{feedbackBanner}</span>
        </output>
      )}

      {(actionError || metodosSwr.error) && (
        <div role="alert" className="flex items-start gap-2.5 rounded-2xl border border-[#DC2626]/30 bg-[#FEF2F2] p-4 text-sm font-medium text-[#DC2626]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{actionError ?? metodosSwr.error?.message}</span>
        </div>
      )}

      {metodosSwr.isLoading ? (
        <div aria-busy="true" className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {[0, 1].map((idx) => <div key={idx} className="h-48 animate-pulse rounded-2xl border border-[#E5E7EB] bg-white" />)}
        </div>
      ) : metodos.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-[#CBD5E1] bg-white px-5 py-12 text-center shadow-[0_1px_3px_rgba(11,34,57,0.03)]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#DCFCE7] text-[#16A34A]">
            <Wallet className="h-6 w-6" />
          </div>
          <h3 className="mt-3 text-base font-bold text-[#111827]">Aún no tienes métodos de cobro directo</h3>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[#6B7280] sm:text-sm">
            Registra tu Yape, Plin o cuenta bancaria para recibir adelantos sin intermediarios ni comisiones por transacción.
          </p>
          <button type="button" onClick={handleOpenCreate} className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-5 py-2.5 text-sm font-bold text-white shadow-2xs transition-colors hover:bg-[#15803D]">
            <Plus className="h-4 w-4 stroke-[2.5]" />
            <span>Agregar método</span>
          </button>
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {metodos.map((metodo) => {
            const brand = getMetodoPagoBrandBadge(metodo);
            const qrSrc = resolvePublicMediaUrl(metodo.qr_url);
            const isBusy = busyIds.has(metodo.id);
            const isConfirming = confirmDeactivateId === metodo.id;

            return (
              <article key={metodo.id} className={`flex flex-col justify-between rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-[0_1px_3px_rgba(11,34,57,0.04)] transition-opacity sm:p-5 ${metodo.activo ? "" : "opacity-80"}`}>
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${brand.badgeClassName}`}>
                        {brand.dotClassName && <span aria-hidden="true" className={`h-2 w-2 rounded-full ${brand.dotClassName}`} />}
                        <span>{brand.label}</span>
                      </span>
                      {metodo.etiqueta && <span className="truncate text-xs font-medium text-[#6B7280]">{metodo.etiqueta}</span>}
                    </div>

                    <button type="button" role="switch" aria-checked={metodo.activo} disabled={isBusy} onClick={() => { void handleToggleActivo(metodo); }} className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl pl-2 text-xs font-bold disabled:opacity-60">
                      <span className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${metodo.activo ? "bg-[#16A34A]" : "bg-[#CBD5E1]"}`}>
                        <span className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${metodo.activo ? "translate-x-5" : "translate-x-0.5"}`} />
                      </span>
                      <span className={metodo.activo ? "text-[#16A34A]" : "text-[#6B7280]"}>
                        {isBusy ? <Loader2 className="inline h-3.5 w-3.5 animate-spin" /> : metodo.activo ? "Activo" : "Inactivo"}
                      </span>
                    </button>
                  </div>

                  <div className="mt-3 flex items-start justify-between gap-4">
                    <div className="min-w-0 space-y-1">
                      {metodo.titular && <p className="truncate text-sm font-bold text-[#111827] sm:text-base">{metodo.titular}</p>}
                      {metodo.numero_destino && (
                        <p className="tabular-nums text-sm font-semibold text-[#111827]">
                          {metodo.tipo === "YAPE" || metodo.tipo === "PLIN"
                            ? formatPeruPhoneWithPrefix(metodo.numero_destino)
                            : metodo.numero_destino}
                        </p>
                      )}
                      {metodo.cci && <p className="tabular-nums text-xs font-medium text-[#6B7280]">CCI: {metodo.cci}</p>}
                      {metodo.instrucciones && <p className="line-clamp-2 pt-0.5 text-xs text-[#6B7280]">{metodo.instrucciones}</p>}
                    </div>

                    {qrSrc && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={qrSrc} alt={`Código QR ${brand.label}`} loading="lazy" className="h-16 w-16 shrink-0 rounded-xl border border-[#E5E7EB] bg-white p-1 object-contain sm:h-20 sm:w-20" />
                    )}
                  </div>
                </div>

                {isConfirming ? (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] px-3 py-2">
                    <span className="text-xs font-semibold text-[#DC2626]">¿Desactivar este método de cobro?</span>
                    <div className="flex items-center gap-2">
                      <button type="button" disabled={isBusy} onClick={() => setConfirmDeactivateId(null)} className="min-h-11 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-semibold text-[#111827] hover:bg-[#F8FAFC]">Cancelar</button>
                      <button type="button" disabled={isBusy} onClick={() => { void handleConfirmDeactivate(metodo); }} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-[#DC2626] px-3 text-xs font-bold text-white hover:bg-[#B91C1C] disabled:opacity-60">
                        {isBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        <span>Confirmar</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E7EB] pt-3">
                    <button type="button" onClick={() => handleOpenEdit(metodo)} disabled={isBusy} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#E5E7EB] bg-white px-4 py-2 text-xs font-bold text-[#111827] transition-colors hover:border-[#124696] hover:text-[#124696] disabled:opacity-60">
                      Editar
                    </button>
                    {metodo.activo && (
                      <button type="button" onClick={() => setConfirmDeactivateId(metodo.id)} disabled={isBusy} aria-label={`Desactivar ${brand.label}`} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-[#E5E7EB] bg-white text-[#DC2626] transition-colors hover:border-[#DC2626]/40 hover:bg-[#FEF2F2] disabled:opacity-50">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {drawerOpen && (
        <MetodoPagoFormDrawer
          key={editingMetodo?.id ?? "new-metodo"}
          open={drawerOpen}
          metodo={editingMetodo}
          onClose={() => setDrawerOpen(false)}
          onSaved={(message) => {
            void actualizarResumen();
            showTransientBanner(message);
          }}
        />
      )}
    </div>
  );
}
