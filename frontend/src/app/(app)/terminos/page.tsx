import type { Metadata } from "next";
import { Suspense } from "react";
import { publicPageMetadata } from "@/shared/site-seo";
import { LegalDocumentView } from "@/webapp/features/publico/LegalDocumentView";

export const metadata: Metadata = {
  ...publicPageMetadata("/terminos"),
  title: { absolute: "Términos y Condiciones de Uso | Tessar Sports" },
  description:
    "Condiciones generales de uso de Tessar Sports: rol tecnológico, pago directo al complejo deportivo, validación del administrador y política de no devolución conforme a la Ley N.° 29571.",
};

function LegalFallback() {
  return (
    <div
      role="status"
      className="min-h-dvh bg-[#F8FAFC] px-4 py-8 sm:px-6 md:pl-[84px]"
    >
      <span className="sr-only">Cargando términos y condiciones…</span>
      <div
        aria-hidden="true"
        className="mx-auto max-w-4xl space-y-4 motion-safe:animate-pulse"
      >
        <div className="h-44 rounded-[24px] bg-slate-200/75" />
        <div className="h-56 rounded-[22px] bg-slate-200/65" />
      </div>
    </div>
  );
}

export default function TerminosPage() {
  return (
    <Suspense fallback={<LegalFallback />}>
      <LegalDocumentView kind="terminos" />
    </Suspense>
  );
}
