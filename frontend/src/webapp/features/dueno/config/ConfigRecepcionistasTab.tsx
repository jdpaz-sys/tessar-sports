"use client";

import {
  AlertCircle,
  CheckCircle2,
  Pencil,
  Mail,
  Phone,
  Plus,
  ShieldCheck,
} from "lucide-react";
import { useState } from "react";
import { DUENO_CACHE_KEYS } from "@/webapp/api/dueno";
import {
  getDuenoRecepcionistas,
} from "@/webapp/api/duenoOperacionConfig";
import { PlanQuotaBanner, usePlanQuota } from "./PlanQuotaBanner";
import { useSwrResource } from "@/webapp/api/useSwrResource";
import { getInitials } from "@/webapp/components/Sidebar";
import { RecepcionistaFormDrawer } from "@/webapp/features/dueno/config/RecepcionistaFormDrawer";
import { useTransientBanner } from "@/webapp/hooks/useTransientBanner";
import { formatPeruPhoneWithPrefix } from "@/webapp/lib/peruPhone";
import type { DuenoRecepcionistaItem } from "@/webapp/types/dueno";

export function ConfigRecepcionistasTab({ contactoId }: { contactoId: string | null }) {
  const quota = usePlanQuota("RECEPCIONISTAS_LIMITE");
  const recepcionistasSwr = useSwrResource(
    DUENO_CACHE_KEYS.recepcionistas,
    getDuenoRecepcionistas
  );
  const users = recepcionistasSwr.data ?? [];
  const limitReached = quota?.reached ?? false;

  const { feedbackBanner, showTransientBanner } = useTransientBanner(6_000);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<DuenoRecepcionistaItem | null>(null);

  const handleOpenCreate = () => {
    setEditing(null);
    setDrawerOpen(true);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-lg font-bold text-[#111827] sm:text-xl">
            Equipo de recepción
          </h2>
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

      <PlanQuotaBanner quota={quota} />

      {feedbackBanner && (
        <output className="flex items-center gap-2.5 rounded-2xl border border-[#16A34A]/30 bg-[#DCFCE7] px-4 py-3 text-sm font-semibold text-[#16A34A]">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>{feedbackBanner}</span>
        </output>
      )}

      {recepcionistasSwr.error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-[#DC2626]/30 bg-[#FEF2F2] p-4 text-sm font-medium text-[#DC2626]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{recepcionistasSwr.error.message}</span>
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
      ) : !recepcionistasSwr.error && users.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 p-5 text-sm text-slate-600">
          Aún no hay cuentas de recepción registradas.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {users.map((rec) => {
            const isPublicContact = contactoId === rec.id && rec.activo && Boolean(rec.telefono.trim());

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
                        <span>
                          {rec.telefono
                            ? formatPeruPhoneWithPrefix(rec.telefono)
                            : "Sin teléfono registrado"}
                        </span>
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

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E7EB] pt-3">
                  <div>
                    {isPublicContact && (
                      <span className="inline-flex rounded-full bg-green-50 px-2.5 py-1 text-xs font-semibold text-green-800">
                        Contacto público
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label={`Editar a ${rec.nombre_completo}`}
                    onClick={() => {
                      setEditing(rec);
                      setDrawerOpen(true);
                    }}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-[#124696] hover:bg-slate-50"
                  >
                    <Pencil className="size-4" aria-hidden="true" />
                    Editar
                  </button>
                </div>
              </article>
            );
          })}

        </div>
      )}

      {drawerOpen && (
        <RecepcionistaFormDrawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          recepcionista={editing}
          isPublicContact={editing?.id === contactoId && Boolean(editing?.activo && editing.telefono.trim())}
          onSaved={showTransientBanner}
        />
      )}
    </div>
  );
}
