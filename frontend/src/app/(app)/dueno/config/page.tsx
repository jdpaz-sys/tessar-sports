import type { Metadata } from "next";
import { DuenoPageAccess, DuenoPageLoading } from "@/webapp/features/dueno/components/DuenoPageAccess";
import { DuenoConfigView } from "@/webapp/features/dueno/config/DuenoConfigView";

export const metadata: Metadata = {
  title: "Configuración del Complejo",
  robots: {
    index: false,
    follow: false,
  },
};

export default function DuenoConfigPage() {
  return (
    <DuenoPageAccess fallback={<DuenoPageLoading title="Configuración del complejo" />}>
      <DuenoConfigView />
    </DuenoPageAccess>
  );
}
