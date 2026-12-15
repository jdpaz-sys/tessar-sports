import type { Metadata } from "next";
import { Suspense } from "react";
import { publicPageMetadata } from "@/shared/site-seo";
import { Explorar, ExplorarSkeleton } from "@/webapp/features/publico/Explorar";

export const metadata: Metadata = {
  ...publicPageMetadata("/explorar"),
  title: { absolute: "Explorar complejos deportivos | Tessar Sports" },
  description:
    "Encuentra complejos de fútbol, vóley, vóley playa, pádel, tenis, básquet y más en Tessar Sports. Consulta horarios, tarifas y reseñas.",
};

export default function ExplorarPage() {
  return (
    <Suspense fallback={<ExplorarSkeleton />}>
      <Explorar />
    </Suspense>
  );
}
