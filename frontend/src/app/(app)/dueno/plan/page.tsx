import type { Metadata } from "next";
import { DuenoPageAccess, DuenoPageLoading } from "@/webapp/features/dueno/components/DuenoPageAccess";
import { MiPlanView } from "@/webapp/features/dueno/plan/MiPlanView";

export const metadata: Metadata = { title: "Mi Plan" };

export default function DuenoPlanPage() {
  return (
    <DuenoPageAccess fallback={<DuenoPageLoading title="Mi Plan" />}>
      <MiPlanView />
    </DuenoPageAccess>
  );
}
