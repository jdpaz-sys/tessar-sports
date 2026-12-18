import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { esUuidValido } from "@/webapp/api/jugador";
import { JugadorAuthGate } from "@/webapp/features/publico/JugadorAuthGate";
import { ReservaDetallePanel } from "@/webapp/features/publico/ReservaDetallePanel";

export const metadata: Metadata = {
  title: { absolute: "Detalle de reserva y Ticket QR | Tessar Sports" },
  robots: {
    index: false,
    follow: false,
  },
};

type DetalleReservaPageProps = { params: Promise<{ id: string }> };

function DetalleReservaSkeleton() {
  return (
    <div
      role="status"
      className="min-h-dvh bg-[#F8FAFC] px-4 py-6 sm:px-6 md:pl-[84px] lg:px-10"
    >
      <span className="sr-only">Cargando detalle de reserva…</span>
      <div
        aria-hidden="true"
        className="mx-auto h-72 max-w-2xl rounded-[24px] bg-slate-200/70 motion-safe:animate-pulse"
      />
    </div>
  );
}

async function ContenidoDetalle({ params }: DetalleReservaPageProps) {
  const { id } = await params;
  return (
    <JugadorAuthGate page="mis_reservas">
      {!esUuidValido(id) ? (
        <div className="max-w-xl rounded-[24px] border border-slate-200 bg-white p-6">
          <h1 className="text-xl font-extrabold text-[#0B2239]">
            Identificador de reserva no válido
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Revisa el enlace o consulta el listado completo de tus reservas.
          </p>
          <Link
            href="/mis-reservas"
            prefetch={false}
            className="mt-4 inline-flex min-h-11 items-center rounded-full bg-[#0B2239] px-5 text-sm font-bold text-white hover:bg-[#124696]"
          >
            Ir a Mis reservas
          </Link>
        </div>
      ) : (
        <div className="mx-auto max-w-2xl">
          <ReservaDetallePanel key={id.trim()} reservaId={id.trim()} modoPagina />
        </div>
      )}
    </JugadorAuthGate>
  );
}

export default function MisReservaDetallePage({
  params,
}: DetalleReservaPageProps) {
  return (
    <Suspense fallback={<DetalleReservaSkeleton />}>
      <ContenidoDetalle params={params} />
    </Suspense>
  );
}
