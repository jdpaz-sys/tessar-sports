import type { Metadata } from "next";
import { AdminPagosSaasView } from "@/webapp/features/admin/pagosSaas/AdminPagosSaasView";
import { RoleGuard } from "@/webapp/features/auth/RoleGuard";

export const metadata: Metadata = {
  title: "Pagos SaaS",
  robots: { index: false, follow: false },
};

export default function AdminPagosSaasPage() {
  return (
    <RoleGuard allowedRoles={["SUPER_ADMIN"]}>
      <AdminPagosSaasView />
    </RoleGuard>
  );
}
