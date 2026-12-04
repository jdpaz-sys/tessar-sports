import type { Metadata } from "next";
import { RoleGuard } from "@/webapp/features/auth/RoleGuard";
import { DuenoShell } from "@/webapp/features/dueno/components/DuenoShell";

export const instant = false;

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export default function DuenoLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <RoleGuard allowedRoles={["DUENO", "RECEPCIONISTA"]}>
      <DuenoShell>{children}</DuenoShell>
    </RoleGuard>
  );
}
