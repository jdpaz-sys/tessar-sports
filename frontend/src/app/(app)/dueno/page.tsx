import type { Metadata } from "next";
import { DuenoPageAccess, DuenoPageLoading } from "@/webapp/features/dueno/components/DuenoPageAccess";
import { DuenoInicioView } from "@/webapp/features/dueno/DuenoInicioView";

export const metadata: Metadata = {
  title: "Inicio del Complejo",
  robots: {
    index: false,
    follow: false,
  },
};

export default function DuenoInicioPage() {
  return (
    <DuenoPageAccess fallback={<DuenoPageLoading title="Inicio del complejo" />}>
      <DuenoInicioView />
    </DuenoPageAccess>
  );
}
