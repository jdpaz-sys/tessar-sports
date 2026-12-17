import type { Metadata } from "next";
import { Suspense } from "react";
import { DuenoReportesView } from "@/webapp/features/dueno/reportes/DuenoReportesView";

export const metadata: Metadata = { title: "Reportes del dueño" };

export default function DuenoReportesPage() {
  return (
    <Suspense fallback={<p role="status">Cargando reportes…</p>}>
      <DuenoReportesView />
    </Suspense>
  );
}
