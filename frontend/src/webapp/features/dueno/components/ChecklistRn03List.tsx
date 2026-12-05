import { Check, ChevronRight, Info } from "lucide-react";
import Link from "next/link";
import type { ChecklistStepItem } from "@/webapp/features/dueno/lib/duenoInicioHelpers";

interface ChecklistRn03ListProps {
  steps: readonly ChecklistStepItem[];
  showOptionalCobrosNote: boolean;
}

export function ChecklistRn03List({
  steps,
  showOptionalCobrosNote,
}: ChecklistRn03ListProps) {
  return (
    <div>
      <ul className="divide-y divide-slate-200/80 overflow-hidden rounded-2xl border border-slate-200/85 bg-white">
        {steps.map((step) => (
          <li key={step.id}>
            <Link
              href={step.href}
              className="group flex min-h-14 items-center justify-between gap-3 px-4 py-3 transition-colors duration-150 hover:bg-[#F8FAFC] focus-visible:ring-2 focus-visible:ring-[#124696]/30 focus-visible:outline-none motion-reduce:transition-none"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  aria-hidden="true"
                  className={`tabular-nums flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    step.ready
                      ? "bg-[#16A34A] text-white"
                      : "border border-[#E5E7EB] bg-[#F8FAFC] text-[#6B7280]"
                  }`}
                >
                  {step.ready ? (
                    <Check className="h-4 w-4 stroke-[2.6]" />
                  ) : (
                    step.stepNumber
                  )}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#111827] group-hover:text-[#124696]">
                    {step.title}
                  </p>
                  <p className="truncate text-xs text-[#6B7280]">
                    {step.helperText}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    step.ready
                      ? "bg-[#DCFCE7] text-[#16A34A]"
                      : "bg-[#FEF3C7] text-[#92400E]"
                  }`}
                >
                  {step.ready ? "Listo" : "Pendiente"}
                </span>
                <ChevronRight className="h-4 w-4 text-[#6B7280] transition-transform group-hover:translate-x-0.5 group-hover:text-[#111827]" />
              </div>
            </Link>
          </li>
        ))}
      </ul>

      {showOptionalCobrosNote && (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-[#F8FAFC] px-3.5 py-2.5 text-xs leading-relaxed text-[#6B7280] ring-1 ring-[#E5E7EB]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#124696]" />
          <span>
            Yape / Plin es opcional mientras uses cobro 100% en recinto
          </span>
        </p>
      )}
    </div>
  );
}
