import type { Metadata } from "next";
import { JugadorAuthGate } from "@/webapp/features/publico/JugadorAuthGate";
import { MisReservasPlaceholderView } from "@/webapp/features/reservas/MisReservasPlaceholderView";

export const metadata: Metadata = {
  title: "Mis Reservas",
  robots: {
    index: false,
    follow: false,
  },
};

export default function MisReservasPage() {
  return (
    <JugadorAuthGate page="mis_reservas">
      <MisReservasPlaceholderView />
    </JugadorAuthGate>
  );
}
