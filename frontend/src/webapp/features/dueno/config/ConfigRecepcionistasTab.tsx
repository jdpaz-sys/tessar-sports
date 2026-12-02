"use client";

import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Mail,
  Phone,
  Plus,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import { useRef, useState } from "react";
import { DUENO_CACHE_KEYS } from "@/webapp/api/dueno";
import {
  getDuenoRecepcionistas,
  updateDuenoRecepcionista,
} from "@/webapp/api/duenoOperacionConfig";
import { useSwrResource } from "@/webapp/api/useSwrResource";
import { getInitials } from "@/webapp/components/Sidebar";
import { RecepcionistaFormDrawer } from "@/webapp/features/dueno/config/RecepcionistaFormDrawer";
import { useTransientBanner } from "@/webapp/hooks/useTransientBanner";
import { ApiClientError, isAbortError } from "@/webapp/types/api";
import type { DuenoRecepcionistaItem } from "@/webapp/types/dueno";

const MAX_RECEPCIONISTAS_POR_COMPLEJO = 2;

export function ConfigRecepcionistasTab() {
  const recepcionistasSwr = useSwrResource(
    DUENO_CACHE_KEYS.recepcionistas,
    getDuenoRecepcionistas
  );
  const users = recepcionistasSwr.data ?? [];
  const totalUsed = users.length;
  const remainingSlots = Math.max(0, MAX_RECEPCIONISTAS_POR_COMPLEJO - totalUsed);
  const limitReached = totalUsed >= MAX_RECEPCIONISTAS_POR_COMPLEJO;

  const { feedbackBanner, showTransientBanner } = useTransientBanner(6_000);
  const togglesRef = useRef(new Set<string>());
  const [togglingIds, setTogglingIds] = useState<ReadonlySet<string>>(new Set());
  const [toggleError, setToggleError] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const handleOpenCreate = () => {
    if (limitReached) return;
    setDrawerOpen(true);
  };

  const handleToggleActivo = async (rec: DuenoRecepcionistaItem) => {
    if (togglesRef.current.has(rec.id)) return;
    const nextActivo = !rec.activo;
    setToggleError(null);
    togglesRef.current.add(rec.id);
    setTogglingIds(new Set(togglesRef.current));

    try {
      await updateDuenoRecepcionista(rec.id, { activo: nextActivo });
      showTransientBanner(
        nextActivo
          ? `Acceso de ${rec.nombre_completo} reactivado correctamente.`
          : `Acceso de ${rec.nombre_completo} desactivado. Sus sesiones activas se cerraron inmediatamente.`
      );
    } catch (err: unknown) {
      if (!isAbortError(err)) {
        setToggleError(
          err instanceof ApiClientError
            ? err.message
            : "No se pudo cambiar el estado del recepcionista."
        );
      }
    } finally {
      togglesRef.current.delete(rec.id);
      setTogglingIds(new Set(togglesRef.current));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-lg font-bold text-[#111827] sm:text-xl">
            Equipo de recepción
          </h2>
          <span className="tabular-nums inline-flex items-center rounded-full border border-[#E5E7EB] bg-white px-3 py-1 text-xs font-bold text-[#111827]">
            {totalUsed} de {MAX_RECEPCIONISTAS_POR_COMPLEJO} cuentas usadas
          </span>
        </div>

        <button
          type="button"
          onClick={handleOpenCreate}
          disabled={limitReached || recepcionistasSwr.isLoading}
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[#16A34A] px-4 py-2.5 text-sm font-bold text-white shadow-2xs transition-colors hover:bg-[#15803D] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="h-4 w-4 stroke-[2.5]" />
          <span>Nuevo recepcionista</span>
        </button>
      </div>

      <div className="flex items-start gap-3 rounded-2xl border border-[#E5E7EB] bg-white px-4 py-3.5 text-xs leading-relaxed text-[#6B7280] shadow-[0_1px_3px_rgba(11,34,57,0.03)] sm:text-sm">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#124696]" />
        <span>
          Los recepcionistas solo acceden a Agenda del día, Validación de cobros
          y Escáner QR en puerta. No pueden editar tarifas ni ver reportes
          financieros.
        </span>
      </div>

      {feedbackBanner && (
        <output className="flex items-center gap-2.5 rounded-2xl border border-[#16A34A]/30 bg-[#DCFCE7] px-4 py-3 text-sm font-semibold text-[#16A34A]">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>{feedbackBanner}</span>
        </output>
      )}

      {(toggleError || recepcionistasSwr.error) && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-[#DC2626]/30 bg-[#FEF2F2] p-4 text-sm font-medium text-[#DC2626]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{toggleError ?? recepcionistasSwr.error?.message}</span>
        </div>
      )}

      {recepcionistasSwr.isLoading ? (
        <div
          aria-busy="true"
          className="grid grid-cols-1 gap-4 md:grid-cols-2"
        >
          {[0, 1].map((idx) => (
            <div
              key={idx}
              className="h-40 animate-pulse rounded-2xl border border-[#E5E7EB] bg-white"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {users.map((rec) => {
            const isToggling = togglingIds.has(rec.id);

            return (
              <article
                key={rec.id}
                className={`flex flex-col justify-between rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-[0_1px_3px_rgba(11,34,57,0.04)] transition-opacity sm:p-5 ${
                  rec.activo ? "" : "opacity-80"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#DCFCE7] text-sm font-bold text-[#16A34A]">
                      {getInitials(rec.nombre_completo)}
                    </span>

                    <div className="min-w-0 space-y-1">
                      <h3 className="truncate text-base font-bold text-[#111827]">
                        {rec.nombre_completo}
                      </h3>
                      <p className="flex items-center gap-1.5 truncate text-xs text-[#6B7280] sm:text-sm">
                        <Mail className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{rec.email}</span>
                      </p>
                      <p className="tabular-nums flex items-center gap-1.5 text-xs font-medium text-[#111827] sm:text-sm">
                        <Phone className="h-3.5 w-3.5 shrink-0 text-[#6B7280]" />
                        <span>{rec.telefono}</span>
                      </p>
                    </div>
                  </div>

                  <span
                    className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${
                      rec.activo
                        ? "bg-[#DCFCE7] text-[#16A34A]"
                        : "border border-[#E5E7EB] bg-[#F1F5F9] text-[#6B7280]"
                    }`}
                  >
                    {rec.activo ? "Activo" : "Inactivo"}
                  </span>
                </div>

                <div className="mt-4 flex items-center justify-between gap-3 border-t border-[#E5E7EB] pt-3">
                  <span className="text-xs font-medium text-[#6B7280]">
                    {rec.activo
                      ? "Acceso habilitado en puerta"
                      : "Sesiones revocadas"}
                  </span>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={rec.activo}
                    disabled={isToggling}
                    onClick={() => {
                      void handleToggleActivo(rec);
                    }}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl pl-2 text-xs font-bold disabled:opacity-60"
                  >
                    <span
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                        rec.activo ? "bg-[#16A34A]" : "bg-[#CBD5E1]"
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                          rec.activo ? "translate-x-5" : "translate-x-0.5"
                        }`}
                      />
                    </span>
                    <span
                      className={
                        rec.activo ? "text-[#16A34A]" : "text-[#6B7280]"
                      }
                    >
                      {isToggling ? (
                        <Loader2 className="inline h-3.5 w-3.5 animate-spin" />
                      ) : rec.activo ? (
                        "Activo"
                      ) : (
                        "Inactivo"
                      )}
                    </span>
                  </button>
                </div>
              </article>
            );
          })}

          {remainingSlots > 0 && (
            <button
              type="button"
              onClick={handleOpenCreate}
              className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#CBD5E1] bg-white p-6 text-center transition-colors hover:border-[#124696] hover:bg-[#EFF6FF]/40"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#DCFCE7] text-[#16A34A]">
                <UserPlus className="h-5 w-5" />
              </span>
              <span className="tabular-nums text-sm font-bold text-[#111827]">
                {remainingSlots === 1
                  ? "1 cupo disponible (máx. 2 recepcionistas por complejo)"
                  : "2 cupos disponibles (máx. 2 recepcionistas por complejo)"}
              </span>
              <span className="text-xs font-semibold text-[#124696]">
                Toca para registrar cuenta de recepción
              </span>
            </button>
          )}
        </div>
      )}

      {drawerOpen && (
        <RecepcionistaFormDrawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          onCreated={showTransientBanner}
        />
      )}
    </div>
  );
}
