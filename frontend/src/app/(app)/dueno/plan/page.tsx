import type { Metadata } from "next";
import { MiPlanView } from "@/webapp/features/dueno/plan/MiPlanView";

export const metadata: Metadata = { title: "Mi Plan" };

export default function DuenoPlanPage() {
  return <MiPlanView />;
}
