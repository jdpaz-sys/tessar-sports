import type { Metadata } from "next";
import { Suspense } from "react";
import {
  DuenoConfigSkeleton,
  DuenoConfigView,
} from "@/webapp/features/dueno/config/DuenoConfigView";

export const instant = false;

export const metadata: Metadata = {
  title: "Configuración del Complejo",
  robots: {
    index: false,
    follow: false,
  },
};

export default function DuenoConfigPage() {
  return (
    <Suspense fallback={<DuenoConfigSkeleton />}>
      <DuenoConfigView />
    </Suspense>
  );
}
