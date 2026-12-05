import type { Metadata } from "next";
import { DuenoReportesView } from "@/webapp/features/dueno/reportes/DuenoReportesView";

export const metadata: Metadata = { title: "Reportes del dueño" };

export default function DuenoReportesPage() {
  return <DuenoReportesView />;
}
