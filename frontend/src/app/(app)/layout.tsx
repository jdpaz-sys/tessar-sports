import type { Viewport } from "next";
import { AppShell } from "@/webapp/components/AppShell";
import { AuthProvider } from "@/webapp/features/auth/AuthContext";

export const viewport: Viewport = {
  themeColor: "#F7FAFC",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function WebAppLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="webapp-root min-h-dvh bg-[#F7FAFC] text-[#0B2239]">
      <AuthProvider>
        <AppShell>{children}</AppShell>
      </AuthProvider>
    </div>
  );
}
