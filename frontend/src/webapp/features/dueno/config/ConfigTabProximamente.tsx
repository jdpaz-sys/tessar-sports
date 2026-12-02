"use client";

import { ArrowLeft, CalendarClock, CheckCircle2, Sparkles } from "lucide-react";
import Link from "next/link";
import { RONDA2_TAB_DETAILS } from "@/webapp/features/dueno/config/configTabs";
import type { DuenoConfigTabId } from "@/webapp/types/dueno";

interface ConfigTabProximamenteProps {
  tab: "horarios" | "tarifas" | "cobros" | "cupones" | "recepcionistas";
  onSelectTab: (tab: DuenoConfigTabId) => void;
}

export function ConfigTabProximamente({
  tab,
  onSelectTab,
}: ConfigTabProximamenteProps) {
  const detail = RONDA2_TAB_DETAILS[tab];

  return (
    <section
      aria-labelledby="ronda2-tab-heading"
      className="rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_3px_rgba(11,34,57,0.04)] sm:p-8"
    >
      <div className="max-w-2xl">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F59E0B] bg-[#FEF3C7] px-3 py-1 text-xs font-bold text-[#92400E]">
          <Sparkles className="h-3.5 w-3.5 text-[#F59E0B]" />
          <span>Disponible en el siguiente módulo</span>
        </span>

        <div className="mt-4 flex items-start gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#EFF6FF] text-[#124696]">
            <CalendarClock className="h-5 w-5" />
          </span>
          <div>
            <h2
              id="ronda2-tab-heading"
              className="text-lg font-bold text-[#111827] sm:text-xl"
            >
              {detail.title}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#6B7280]">
              {detail.summary}
            </p>
          </div>
        </div>

        <ul className="mt-5 space-y-2.5 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-4">
          {detail.bullets.map((bullet) => (
            <li
              key={bullet}
              className="flex items-start gap-2.5 text-xs font-medium text-[#111827] sm:text-sm"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#16A34A]" />
              <span>{bullet}</span>
            </li>
          ))}
        </ul>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onSelectTab(detail.prevTab)}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#124696] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#0E3A7D]"
          >
            <span>{detail.prevTabLabel}</span>
          </button>

          <Link
            href="/dueno"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#E5E7EB] bg-white px-4 py-2.5 text-sm font-semibold text-[#111827] transition-colors hover:bg-[#F8FAFC]"
          >
            <ArrowLeft className="h-4 w-4 text-[#6B7280]" />
            <span>Volver al panel de inicio</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
