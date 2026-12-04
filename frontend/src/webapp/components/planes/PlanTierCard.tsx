import {
  BarChart3,
  Building2,
  Compass,
  Images,
  LayoutGrid,
  ShieldCheck,
  Tag,
  Users,
} from "lucide-react";
import Image from "next/image";
import type { ReactNode } from "react";
import { formatSoles } from "@/webapp/lib/peruFormat";
import {
  detectPlanVisualTier,
  formatCanchasSpec,
  formatCompactDuration,
  formatComplejosSpec,
  formatCuponesSpec,
  formatFotosSpec,
  formatPeriodicidadLabel,
  formatRecepcionistasSpec,
  formatReportesSpec,
  getTierEmblemPath,
  getTierKicker,
  type PlanTierData,
  type PlanVisualTier,
} from "./planTierVisuals";

interface PlanTierCardProps {
  plan: PlanTierData;
  isCurrentPlan?: boolean;
  isRecommended?: boolean;
  taxNote?: string;
  renderHeaderActions?: (context: { isDark: boolean; tier: PlanVisualTier }) => ReactNode;
  renderFooter: (context: { isDark: boolean; tier: PlanVisualTier }) => ReactNode;
}

interface TierAppearance {
  cardClass: string;
  accentBarClass: string;
  emblemFrameClass: string;
  kickerClass: string;
  periodicidadClass: string;
}

const TIER_APPEARANCE: Record<PlanVisualTier, TierAppearance> = {
  PRUEBA: {
    cardClass: "border-slate-300 bg-linear-to-b from-slate-50 to-slate-100 text-[#0B2239]",
    accentBarClass: "bg-slate-300",
    emblemFrameClass: "border-slate-200 bg-white text-slate-600",
    kickerClass: "text-slate-700",
    periodicidadClass: "bg-slate-200 text-slate-800",
  },
  COBRE: {
    cardClass: "border-[#D5B297] bg-linear-to-b from-[#FFFBF7] via-[#FDF4EC] to-[#F8E7D8] text-[#0B2239] shadow-[0_3px_12px_rgba(135,74,40,0.09)]",
    accentBarClass: "bg-linear-to-r from-[#8C5230] via-[#D99B66] to-[#9C5935]",
    emblemFrameClass: "border-[#BB8A67] bg-[#FAF5F0] inset-ring-1 inset-ring-white/75",
    kickerClass: "text-[#6D3A20]",
    periodicidadClass: "bg-[#F6EBE2] text-[#6D3A20] ring-1 ring-[#E5CBB8]",
  },
  PLATA: {
    cardClass: "border-slate-300 bg-linear-to-b from-white via-[#F4F7FB] to-[#E6EDF5] text-[#0B2239] shadow-[0_6px_16px_-8px_rgba(11,34,57,0.2)]",
    accentBarClass: "bg-linear-to-r from-slate-600 via-[#D8E1EB] to-slate-500",
    emblemFrameClass: "border-slate-400 bg-[#F1F5F9] inset-ring-1 inset-ring-white/85",
    kickerClass: "text-slate-700",
    periodicidadClass: "bg-[#E6EDF5] text-[#0B2239] ring-1 ring-slate-300",
  },
  ORO: {
    cardClass: "border-[#C89B3C]/80 bg-[#FBF0D1] bg-[radial-gradient(ellipse_at_92%_0%,rgba(255,253,247,0.95),transparent_47%),linear-gradient(148deg,#FFFDF6_0%,#FBF0D1_43%,#F1DC9E_100%)] text-[#0B2239] inset-ring-1 inset-ring-white/70 shadow-[0_14px_34px_-12px_rgba(161,116,32,0.28)]",
    accentBarClass: "bg-linear-to-r from-[#9E7422] via-[#E8CA74] to-[#B58529]",
    emblemFrameClass: "border-[#D4AF37] bg-[#0B2239] inset-ring-1 inset-ring-[#EAD08A]/60 shadow-[0_0_14px_rgba(184,137,45,0.42)]",
    kickerClass: "text-[#0B2239]",
    periodicidadClass: "bg-[#0B2239] text-[#F6E29D]",
  },
  DIAMANTE: {
    cardClass: "border-[#38BDF8]/45 bg-[#0B2239] bg-[radial-gradient(ellipse_at_95%_0%,rgba(56,189,248,0.16),transparent_48%),linear-gradient(148deg,transparent_34%,rgba(186,230,253,0.08)_46%,transparent_59%),linear-gradient(148deg,#04101E_0%,#0B2239_52%,#0E3B6E_100%)] text-white inset-ring-1 inset-ring-white/15 shadow-[0_18px_40px_-14px_rgba(4,16,30,0.55)]",
    accentBarClass: "bg-[linear-gradient(90deg,#0E3B6E,#38BDF8_37%,#E0F2FE_64%,#124696)]",
    emblemFrameClass: "border-[#7DD3FC]/35 bg-white/10 text-sky-200 backdrop-blur-sm inset-ring-1 inset-ring-white/15 shadow-[0_0_16px_rgba(56,189,248,0.18)]",
    kickerClass: "w-fit rounded-full bg-[#04101E] px-2 py-0.5 text-[#BAE6FD] ring-1 ring-[#38BDF8]/45 shadow-[0_0_10px_rgba(56,189,248,0.2)]",
    periodicidadClass: "bg-[#071A30] text-white ring-1 ring-[#7DD3FC]/35",
  },
  PERSONALIZADO: {
    cardClass: "border-slate-300 bg-linear-to-b from-[#EAF4FF] via-[#F4F8FD] to-white text-[#0B2239] shadow-[0_2px_10px_rgba(18,70,150,0.06)]",
    accentBarClass: "bg-[#124696]",
    emblemFrameClass: "border-[#BFDBFE] bg-[#EAF4FF] text-[#124696]",
    kickerClass: "text-[#124696]",
    periodicidadClass: "bg-[#EAF4FF] text-[#124696] ring-1 ring-[#BFDBFE]",
  },
};

function PlanTierEmblem({ tier }: { tier: PlanVisualTier }) {
  const emblemPath = getTierEmblemPath(tier);
  return (
    <div
      aria-hidden="true"
      className={`flex size-12 shrink-0 items-center justify-center rounded-xl border p-0.5 ${TIER_APPEARANCE[tier].emblemFrameClass}`}
    >
      {emblemPath ? (
        <Image src={emblemPath} alt="" width={48} height={48} className="size-full rounded-lg object-cover" />
      ) : tier === "PRUEBA" ? (
        <Compass className="size-5.5" />
      ) : (
        <ShieldCheck className="size-5.5" />
      )}
    </div>
  );
}

export function PlanTierPreview({
  plan,
}: {
  plan: Parameters<typeof detectPlanVisualTier>[0];
}) {
  const tier = detectPlanVisualTier(plan);
  const ui = TIER_APPEARANCE[tier];
  const label = tier === "PRUEBA" ? "Prueba gratuita" : tier === "PERSONALIZADO" ? "Personalizado" : getTierKicker(tier);

  return (
    <div>
      <p className="mb-1.5 text-xs font-semibold text-slate-700">
        Vista previa del acabado automático
      </p>
      <div className={`overflow-hidden rounded-xl border ${ui.cardClass}`}>
        <div aria-hidden="true" className={`h-1 ${ui.accentBarClass}`} />
        <div className="flex items-center gap-3 px-3 py-2.5">
          <PlanTierEmblem tier={tier} />
          <div className="min-w-0">
            <p role="status" className={`text-[11px] font-bold tracking-wider uppercase ${ui.kickerClass}`}>
              {label}
            </p>
            <p className="mt-1 text-xs">Así se verá en Admin y en Mi Plan del dueño.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PlanTierCard({
  plan,
  isCurrentPlan = false,
  isRecommended = false,
  taxNote,
  renderHeaderActions,
  renderFooter,
}: PlanTierCardProps) {
  const tier = detectPlanVisualTier(plan);
  const ui = TIER_APPEARANCE[tier];
  const isDark = tier === "DIAMANTE";
  const isGold = tier === "ORO";
  const supportingText = isDark ? "text-sky-100" : isGold ? "text-[#0B2239]" : "text-slate-600";
  const divider = isDark ? "border-sky-200/25" : isGold ? "border-[#8F671B]/30" : "border-slate-200/90";
  const specIcon = isDark ? "text-[#7DD3FC]" : isGold ? "text-[#624710]" : "text-[#124696]";
  const premiumPill = isDark
    ? "bg-[#BAE6FD] text-[#04101E]"
    : "bg-[#0B2239] text-[#F6E29D]";

  const recepcionistas = formatRecepcionistasSpec(plan.max_recepcionistas);
  const cupones = formatCuponesSpec(plan.max_cupones);

  const specs = [
    {
      key: "complejos",
      icon: Building2,
      label: "Sedes",
      value: formatComplejosSpec(plan.max_complejos),
      disabled: false,
    },
    {
      key: "canchas",
      icon: LayoutGrid,
      label: "Canchas por sede",
      value: formatCanchasSpec(plan.max_canchas),
      disabled: false,
    },
    {
      key: "recepcionistas",
      icon: Users,
      label: "Recepcionistas",
      value: recepcionistas.text,
      disabled: recepcionistas.disabled,
    },
    {
      key: "cupones",
      icon: Tag,
      label: "Cupones activos",
      value: cupones.text,
      disabled: cupones.disabled,
    },
    {
      key: "fotos",
      icon: Images,
      label: "Fotos de galería",
      value: formatFotosSpec(plan.max_fotos),
      disabled: false,
    },
  ] as const;

  return (
    <article
      className={`relative flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border ${ui.cardClass} ${
        isCurrentPlan ? (isDark ? "ring-2 ring-sky-300" : "ring-2 ring-[#124696]") : ""
      }`}
    >
      {/* Filete superior de nivel */}
      <div aria-hidden="true" className={`h-1 w-full shrink-0 ${ui.accentBarClass}`} />

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        {/* Fila superior: badges + acciones opcionales */}
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold tracking-wide ${ui.periodicidadClass}`}
            >
              {formatPeriodicidadLabel(plan.periodicidad)}
            </span>

            {plan.activo === false && (
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  isDark
                    ? "bg-[#071A30] text-sky-100"
                    : "bg-slate-200/90 text-slate-700"
                }`}
              >
                Archivado
              </span>
            )}

            {isCurrentPlan && (
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  isDark || isGold ? premiumPill : "bg-[#124696] text-white"
                }`}
              >
                Plan actual
              </span>
            )}

            {isRecommended && !isCurrentPlan && (
              <span className="inline-flex items-center rounded-full border border-[#C59632]/45 bg-[#FBF4DF] px-2.5 py-0.5 text-[11px] font-bold text-[#0B2239]">
                Recomendado
              </span>
            )}
          </div>

          {renderHeaderActions && (
            <div className="flex items-center gap-1">
              {renderHeaderActions({ isDark, tier })}
            </div>
          )}
        </div>

        {/* Cabecera con emblema y nombre */}
        <div className="mt-3 flex items-center gap-3.5">
          <PlanTierEmblem tier={tier} />

          <div className="min-w-0 flex-1">
            <p
              className={`text-[11px] font-bold tracking-wider uppercase ${ui.kickerClass}`}
            >
              {getTierKicker(tier)}
            </p>
            <h3
              className={`mt-0.5 wrap-anywhere text-lg leading-snug font-extrabold ${
                isDark ? "text-white" : "text-[#0B2239]"
              }`}
            >
              {plan.nombre}
            </h3>
          </div>
        </div>

        {/* Bloque de precio protagonista */}
        <div className="mt-4">
          <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
            <span
              className={`text-[30px] leading-none font-extrabold tracking-tight tabular-nums sm:text-[32px] ${
                isDark ? "text-white" : "text-[#0B2239]"
              }`}
            >
              {formatSoles(plan.precio)}
            </span>
            <span
              className={`text-sm font-semibold tabular-nums ${
                supportingText
              }`}
            >
              {formatCompactDuration(plan.cantidad_duracion, plan.unidad_duracion)}
            </span>
          </div>

          {taxNote && (
            <p
              className={`mt-1 text-xs font-medium ${
                supportingText
              }`}
            >
              {taxNote}
            </p>
          )}

          {plan.descripcion && (
            <p
              className={`mt-2.5 line-clamp-2 break-words text-xs leading-relaxed sm:text-[13px] ${
                supportingText
              }`}
            >
              {plan.descripcion}
            </p>
          )}
        </div>

        {/* Lista estructurada de especificaciones sincronizada 100% en vivo */}
        <ul
          aria-label={`Especificaciones de ${plan.nombre}`}
          className={`mt-4 space-y-2 border-t pt-3.5 text-xs sm:text-[13px] ${
            divider
          }`}
        >
          {specs.map(({ key, icon: Icon, label, value, disabled }) => (
            <li
              key={key}
              className="flex items-center justify-between gap-2.5 leading-snug"
            >
              <span className={`inline-flex min-w-0 items-center gap-2 ${supportingText}`}>
                <Icon aria-hidden="true" className={`size-4 shrink-0 ${specIcon}`} />
                <span>{label}</span>
              </span>
              <strong className={`max-w-[55%] text-right tabular-nums ${
                disabled ? `font-medium ${supportingText}` : "font-semibold"
              }`}>
                {value}
              </strong>
            </li>
          ))}

          {/* Fila de Reportes + pill Exportación CSV */}
          <li className="flex flex-wrap items-center justify-between gap-2 pt-0.5 leading-snug">
            <span
              className={`inline-flex items-center gap-2 font-semibold ${
                isDark ? "text-white" : "text-[#0B2239]"
              }`}
            >
              <BarChart3
                aria-hidden="true"
                className={`size-4 shrink-0 ${
                  specIcon
                }`}
              />
              <span>{formatReportesSpec(plan.nivel_reportes)}</span>
            </span>

            {plan.permite_exportar_reportes && (
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  isDark || isGold ? premiumPill : "bg-green-100 text-green-950 ring-1 ring-green-800/25"
                }`}
              >
                Exportación CSV
              </span>
            )}
          </li>
        </ul>

        {/* Pie adaptable (Admin o Dueño) */}
        <div
          className={`mt-auto pt-4 ${
            isDark ? "text-slate-200" : "text-slate-700"
          }`}
        >
          <div
            className={`border-t pt-3 ${
              divider
            }`}
          >
            {renderFooter({ isDark, tier })}
          </div>
        </div>
      </div>
    </article>
  );
}
