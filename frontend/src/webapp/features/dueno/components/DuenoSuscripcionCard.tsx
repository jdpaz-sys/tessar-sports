import { ShieldCheck } from "lucide-react";
import { deriveSuscripcionInfo } from "@/webapp/features/dueno/lib/duenoInicioHelpers";
import type { DuenoComplejoPerfil } from "@/webapp/types/dueno";

interface DuenoSuscripcionCardProps {
  complejo: DuenoComplejoPerfil;
}

const BADGE_STYLES: Record<
  ReturnType<typeof deriveSuscripcionInfo>["tone"],
  string
> = {
  emerald: "border-[#A7F3D0] bg-[#ECFDF5] text-[#059669]",
  blue: "border-[#BFDBFE] bg-[#EFF6FF] text-[#1E40AF]",
  amber: "border-[#D97706]/40 bg-[#FFFBEB] text-[#B45309]",
  danger: "border-[#FECDD3] bg-[#FFF1F2] text-[#DC2626]",
};

const ICON_STYLES: Record<
  ReturnType<typeof deriveSuscripcionInfo>["tone"],
  string
> = {
  emerald: "bg-[#ECFDF5] text-[#10B981]",
  blue: "bg-[#EFF6FF] text-[#1E40AF]",
  amber: "bg-[#FFFBEB] text-[#D97706]",
  danger: "bg-[#FFF1F2] text-[#DC2626]",
};

export function DuenoSuscripcionCard({ complejo }: DuenoSuscripcionCardProps) {
  const info = deriveSuscripcionInfo(complejo);

  return (
    <section
      aria-label="Estado de suscripción del complejo"
      className="rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-[0_1px_3px_rgba(15,23,42,0.03)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${ICON_STYLES[info.tone]}`}
          >
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <p className="text-sm font-bold text-[#0F172A]">
                {info.planLabel}
              </p>
              <span aria-hidden="true" className="text-xs text-[#64748B]">
                ·
              </span>
              <p className="tabular-nums text-sm font-semibold text-[#475569]">
                {info.daysLabel}
              </p>
            </div>
            <p className="tabular-nums mt-0.5 text-xs text-[#64748B]">
              {info.expirationLabel}
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-bold ${BADGE_STYLES[info.tone]}`}
        >
          {info.badgeLabel}
        </span>
      </div>
    </section>
  );
}
