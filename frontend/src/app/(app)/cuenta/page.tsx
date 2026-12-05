import type { Metadata } from "next";
import { CuentaView } from "@/webapp/features/cuenta/CuentaView";
import { CuentaAccess } from "@/webapp/features/publico/JugadorAuthGate";

export const metadata: Metadata = {
  title: "Mi Cuenta",
  robots: {
    index: false,
    follow: false,
  },
};

export default function CuentaPage() {
  return (
    <CuentaAccess>
      <CuentaView />
    </CuentaAccess>
  );
}
