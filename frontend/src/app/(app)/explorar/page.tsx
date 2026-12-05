import type { Metadata } from "next";
import { Suspense } from "react";
import { Explorar, ExplorarSkeleton } from "@/webapp/features/publico/Explorar";

export const metadata: Metadata = {
  title: { absolute: "Explorar complejos deportivos | Digibyte Sports Perú" },
  description:
    "Encuentra complejos de fútbol, vóley, vóley playa, pádel, tenis, básquet y más en Digibyte Sports Perú. Consulta horarios, tarifas y reseñas.",
};

export default function ExplorarPage() {
  return (
    <Suspense fallback={<ExplorarSkeleton />}>
      <Explorar />
    </Suspense>
  );
}
