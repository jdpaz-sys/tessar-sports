import type { Metadata } from "next";
import { DuenoPageAccess, DuenoPageLoading } from "@/webapp/features/dueno/components/DuenoPageAccess";
import { DuenoReportesView } from "@/webapp/features/dueno/reportes/DuenoReportesView";

export const metadata: Metadata = { title: "Reportes del dueño" };

export default function DuenoReportesPage() {
  return (
    <DuenoPageAccess fallback={<DuenoPageLoading title="Reportes" description="Cobros y actividad de la sede." />}>
      <DuenoReportesView />
    </DuenoPageAccess>
  );
}
