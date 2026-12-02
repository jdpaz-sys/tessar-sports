import type { Metadata } from "next";
import { DuenoInicioView } from "@/webapp/features/dueno/DuenoInicioView";

export const instant = false;

export const metadata: Metadata = {
  title: "Inicio del Complejo",
  robots: {
    index: false,
    follow: false,
  },
};

export default function DuenoInicioPage() {
  return <DuenoInicioView />;
}
