import type { Metadata } from "next";
import { Suspense } from "react";
import { Explorar, ExplorarSkeleton } from "@/webapp/features/publico/Explorar";

export const metadata: Metadata = {
  title: "Explorar canchas deportivas",
  description:
    "Encuentra complejos deportivos publicados en Perú y explora sus canchas, tarifas y reseñas.",
};

export default function ExplorarPage() {
  return (
    <Suspense fallback={<ExplorarSkeleton />}>
      <Explorar />
    </Suspense>
  );
}
