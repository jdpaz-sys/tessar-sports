import { ArrowLeft, Compass, LogIn } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { SITE_CONFIG } from "@/shared/site-config";

export const metadata: Metadata = {
  title: "Registro de Jugador",
  description:
    "Crea tu cuenta de jugador para reservar canchas deportivas y recibir tu pase QR.",
};

export default function RegistroPage() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[#F7FAFC] px-4 py-8">
      <div className="w-full max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-[0_2px_12px_rgba(11,34,57,0.05)] sm:p-8">
        <div className="mb-5 flex items-center justify-between">
          <Link
            href="/login"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2 text-xs font-semibold text-[#64748B] transition-colors hover:text-[#0B2239]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Volver</span>
          </Link>
        </div>

        <div className="mb-5 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white">
            <Image
              src={SITE_CONFIG.media.logo}
              alt={SITE_CONFIG.shortName}
              width={1536}
              height={1024}
              sizes="64px"
              className="h-auto w-14 max-w-none shrink-0 object-contain"
            />
          </div>
          <p className="text-sm font-bold tracking-tight text-[#124696]">
            {SITE_CONFIG.name}
          </p>
          <h1 className="mt-1 text-xl font-bold tracking-tight text-[#0B2239] sm:text-2xl">
            Registro de jugador
          </h1>
          <p className="mt-1.5 text-sm text-[#475569]">
            El alta rápida con correo y celular WhatsApp se habilitará junto con
            el flujo de reserva de canchas.
          </p>
        </div>

        <div className="space-y-3">
          <Link
            href="/explorar"
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-4 py-3 text-base font-semibold text-white transition-colors hover:bg-[#15803D]"
          >
            <Compass className="h-5 w-5" />
            <span>Explorar complejos</span>
          </Link>

          <Link
            href="/login"
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-[#E2E8F0] bg-white px-4 py-3 text-base font-semibold text-[#0B2239] transition-colors hover:bg-[#F7FAFC]"
          >
            <LogIn className="h-5 w-5 text-[#124696]" />
            <span>Ya tengo una cuenta</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
