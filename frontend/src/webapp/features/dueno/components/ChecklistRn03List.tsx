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
      <ul className="divide-y divide-[#E2E8F0] overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white">
        {steps.map((step) => (
          <li key={step.id}>
            <Link
              href={step.href}
              className="group flex min-h-14 items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-[#F8FAFC]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  aria-hidden="true"
                  className={`tabular-nums flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    step.ready
                      ? "bg-[#10B981] text-white"
                      : "border border-[#CBD5E1] bg-[#F8FAFC] text-[#64748B]"
                  }`}
                >
                  {step.ready ? (
                    <Check className="h-4 w-4 stroke-[2.6]" />
                  ) : (
                    step.stepNumber
                  )}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#0F172A] group-hover:text-[#1E40AF]">
                    {step.title}
                  </p>
                  <p className="truncate text-xs text-[#64748B]">
                    {step.helperText}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    step.ready
                      ? "bg-[#ECFDF5] text-[#059669]"
                      : "bg-slate-100 text-[#475569]"
                  }`}
                >
                  {step.ready ? "Listo" : "Pendiente"}
                </span>
                <ChevronRight className="h-4 w-4 text-[#64748B] transition-transform group-hover:translate-x-0.5 group-hover:text-[#0F172A]" />
              </div>
            </Link>
          </li>
        ))}
      </ul>

      {showOptionalCobrosNote && (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-[#F8FAFC] px-3.5 py-2.5 text-xs leading-relaxed text-[#475569] ring-1 ring-[#E2E8F0]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#1E40AF]" />
          <span>
            Yape / Plin es opcional mientras uses cobro 100% en recinto
          </span>
        </p>
      )}
    </div>
  );
}
