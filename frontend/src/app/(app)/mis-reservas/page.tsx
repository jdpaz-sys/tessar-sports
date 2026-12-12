import type { Metadata } from "next";
import { Suspense } from "react";
import { JugadorAuthGate } from "@/webapp/features/publico/JugadorAuthGate";
import { MisReservasView } from "@/webapp/features/publico/MisReservasView";

export const metadata: Metadata = {
  title: { absolute: "Mis reservas | Tessar Sports" },
  robots: {
    index: false,
    follow: false,
  },
};

function MisReservasFallback() {
  return (
    <div
      role="status"
      className="min-h-dvh bg-[#F8FAFC] px-4 py-6 sm:px-6 md:pl-[84px] lg:px-10"
    >
      <span className="sr-only">Cargando mis reservas…</span>
      <div className="mx-auto max-w-[1640px] space-y-4">
        <div
          aria-hidden="true"
          className="h-9 w-56 rounded-xl bg-slate-200/80 motion-safe:animate-pulse"
        />
        <div
          aria-hidden="true"
          className="h-40 rounded-[24px] bg-slate-200/70 motion-safe:animate-pulse"
        />
      </div>
    </div>
  );
}

export default function MisReservasPage() {
  return (
    <Suspense fallback={<MisReservasFallback />}>
      <JugadorAuthGate page="mis_reservas">
        <MisReservasView />
      </JugadorAuthGate>
    </Suspense>
  );
}
