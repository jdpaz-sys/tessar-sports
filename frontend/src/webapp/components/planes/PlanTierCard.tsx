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

export interface PlanCustomSurface {
  bg: string;
  border: string;
}

interface PlanTierCardProps {
  plan: PlanTierData;
  isCurrentPlan?: boolean;
  isRecommended?: boolean;
  taxNote?: string;
  customSurface?: PlanCustomSurface;
  renderHeaderActions?: (context: { isDark: boolean; tier: PlanVisualTier }) => ReactNode;
  renderFooter: (context: { isDark: boolean; tier: PlanVisualTier }) => ReactNode;
}

interface TierAppearance {
  cardClass: string;
  accentBarClass: string;
  emblemFrameClass: string;
  kickerClass: string;
  periodicidadClass: string;
  isDark: boolean;
}

function resolveAppearance(
  tier: PlanVisualTier,
  isCurrentPlan: boolean,
  hasCustomSurface: boolean
): TierAppearance {
  if (hasCustomSurface) {
    return {
      cardClass: "text-[#0B2239] shadow-[0_2px_8px_rgba(11,34,57,0.05)]",
      accentBarClass: "bg-[#124696]",
      emblemFrameClass: "border-slate-200/90 bg-white/95 text-[#124696]",
      kickerClass: "text-slate-600",
      periodicidadClass: "bg-white/85 text-[#0B2239] ring-1 ring-slate-300/80",
      isDark: false,
    };
  }

  switch (tier) {
    case "PRUEBA":
      return {
        cardClass: `border-slate-300 bg-slate-50/90 text-[#0B2239] ${
          isCurrentPlan ? "ring-2 ring-[#124696]" : ""
        }`,
        accentBarClass: "bg-slate-400",
        emblemFrameClass: "border-slate-200 bg-white text-slate-600",
        kickerClass: "text-slate-600",
        periodicidadClass: "bg-slate-200/90 text-slate-800",
        isDark: false,
      };
    case "COBRE":
      return {
        cardClass: `border-[#D5B297] bg-gradient-to-b from-[#FCF8F4] via-white to-white text-[#0B2239] shadow-[0_2px_10px_rgba(161,98,59,0.07)] ${
          isCurrentPlan ? "ring-2 ring-[#124696]" : ""
        }`,
        accentBarClass: "bg-gradient-to-r from-[#8C5230] via-[#B8774E] to-[#D99B66]",
        emblemFrameClass: "border-[#DFC2AF] bg-[#FAF5F0] text-[#A1623B]",
        kickerClass: "text-[#8C5230]",
        periodicidadClass: "bg-[#F6EBE2] text-[#7A4425] ring-1 ring-[#E5CBB8]",
        isDark: false,
      };
    case "PLATA":
      return {
        cardClass: `border-slate-300 bg-gradient-to-b from-slate-100/85 via-white to-white text-[#0B2239] shadow-[0_2px_10px_rgba(15,23,42,0.05)] ${
          isCurrentPlan ? "ring-2 ring-[#124696]" : ""
        }`,
        accentBarClass: "bg-gradient-to-r from-slate-600 via-slate-400 to-slate-300",
        emblemFrameClass: "border-slate-300 bg-[#F1F5F9] text-slate-700",
        kickerClass: "text-slate-600",
        periodicidadClass: "bg-slate-100 text-slate-800 ring-1 ring-slate-300",
        isDark: false,
      };
    case "ORO":
      return {
        cardClass: `border-[#C59632]/55 bg-gradient-to-b from-[#FCF9F0] via-white to-white text-[#0B2239] shadow-[0_8px_24px_-12px_rgba(11,34,57,0.18)] ${
          isCurrentPlan ? "ring-2 ring-[#124696]" : "ring-1 ring-[#C59632]/25"
        }`,
        accentBarClass: "bg-gradient-to-r from-[#0B2239] via-[#C59632] to-[#0B2239]",
        emblemFrameClass: "border-[#C59632]/45 bg-[#0B2239] text-[#E5C168]",
        kickerClass: "text-[#8A6418]",
        periodicidadClass: "bg-[#0B2239] text-white",
        isDark: false,
      };
    case "DIAMANTE":
      return {
        cardClass: `border-[#124696] bg-gradient-to-br from-[#0B2239] via-[#0E2B4A] to-[#124696] text-white shadow-[0_12px_30px_-12px_rgba(11,34,57,0.5)] ${
          isCurrentPlan ? "ring-2 ring-sky-300" : ""
        }`,
        accentBarClass: "bg-gradient-to-r from-[#38BDF8] via-sky-200 to-[#124696]",
        emblemFrameClass: "border-sky-300/35 bg-[#091C30] text-sky-300",
        kickerClass: "text-sky-300",
        periodicidadClass: "bg-white/15 text-white ring-1 ring-white/25",
        isDark: true,
      };
    case "PERSONALIZADO":
      return {
        cardClass: `border-slate-200 bg-gradient-to-b from-[#F4F8FD] via-white to-white text-[#0B2239] shadow-[0_2px_10px_rgba(18,70,150,0.06)] ${
          isCurrentPlan ? "ring-2 ring-[#124696]" : ""
        }`,
        accentBarClass: "bg-gradient-to-r from-[#0B2239] to-[#124696]",
        emblemFrameClass: "border-[#BFDBFE] bg-[#EAF4FF] text-[#124696]",
        kickerClass: "text-[#124696]",
        periodicidadClass: "bg-[#EAF4FF] text-[#124696] ring-1 ring-[#BFDBFE]",
        isDark: false,
      };
  }
}

export function PlanTierCard({
  plan,
  isCurrentPlan = false,
  isRecommended = false,
  taxNote,
  customSurface,
  renderHeaderActions,
  renderFooter,
}: PlanTierCardProps) {
  const tier = detectPlanVisualTier(plan);
  const emblemPath = getTierEmblemPath(tier);
  const hasCustomSurface = Boolean(customSurface && tier !== "PRUEBA");
  const ui = resolveAppearance(tier, isCurrentPlan, hasCustomSurface);
  const { isDark } = ui;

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
      className={`relative flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border transition-shadow ${ui.cardClass}`}
      style={
        hasCustomSurface && customSurface
          ? {
              backgroundColor: customSurface.bg,
              borderColor: customSurface.border,
            }
          : undefined
      }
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
                    ? "bg-white/15 text-slate-200"
                    : "bg-slate-200/90 text-slate-700"
                }`}
              >
                Archivado
              </span>
            )}

            {isCurrentPlan && (
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  isDark
                    ? "bg-[#16A34A] text-white"
                    : "bg-[#124696] text-white"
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
          <div
            className={`flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border shadow-2xs ${ui.emblemFrameClass}`}
          >
            {emblemPath ? (
              <Image
                src={emblemPath}
                alt=""
                aria-hidden="true"
                width={48}
                height={48}
                className="size-full object-cover"
              />
            ) : tier === "PRUEBA" ? (
              <Compass className="size-5.5" aria-hidden="true" />
            ) : (
              <ShieldCheck className="size-5.5" aria-hidden="true" />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <p
              className={`text-[11px] font-bold tracking-wider uppercase ${ui.kickerClass}`}
            >
              {getTierKicker(tier)}
            </p>
            <h3
              className={`mt-0.5 break-words text-lg leading-snug font-extrabold ${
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
                isDark ? "text-slate-300" : "text-slate-600"
              }`}
            >
              {formatCompactDuration(plan.cantidad_duracion, plan.unidad_duracion)}
            </span>
          </div>

          {taxNote && (
            <p
              className={`mt-1 text-xs font-medium ${
                isDark ? "text-slate-300" : "text-slate-600"
              }`}
            >
              {taxNote}
            </p>
          )}

          {plan.descripcion && (
            <p
              className={`mt-2.5 line-clamp-2 break-words text-xs leading-relaxed sm:text-[13px] ${
                isDark ? "text-slate-200" : "text-slate-600"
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
            isDark ? "border-white/15" : "border-slate-200/90"
          }`}
        >
          {specs.map(({ key, icon: Icon, label, value, disabled }) => (
            <li
              key={key}
              className="flex items-center justify-between gap-2.5 leading-snug"
            >
              <span
                className={`inline-flex min-w-0 items-center gap-2 ${
                  isDark ? "text-slate-300" : "text-slate-600"
                }`}
              >
                <Icon
                  aria-hidden="true"
                  className={`size-4 shrink-0 ${
                    disabled
                      ? isDark
                        ? "text-slate-400"
                        : "text-slate-400"
                      : isDark
                        ? "text-sky-300"
                        : "text-[#124696]"
                  }`}
                />
                <span className="truncate">{label}</span>
              </span>
              <strong
                className={`shrink-0 text-right tabular-nums ${
                  disabled
                    ? isDark
                      ? "font-medium text-slate-400"
                      : "font-medium text-slate-400"
                    : isDark
                      ? "font-semibold text-white"
                      : "font-semibold text-[#0B2239]"
                }`}
              >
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
                  isDark ? "text-sky-300" : "text-[#124696]"
                }`}
              />
              <span>{formatReportesSpec(plan.nivel_reportes)}</span>
            </span>

            {plan.permite_exportar_reportes && (
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  isDark
                    ? "bg-[#16A34A] text-white"
                    : "bg-[#16A34A]/12 text-[#15803D] ring-1 ring-[#16A34A]/25"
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
              isDark ? "border-white/15" : "border-slate-200/90"
            }`}
          >
            {renderFooter({ isDark, tier })}
          </div>
        </div>
      </div>
    </article>
  );
}
