import { CalendarCheck2, QrCode, ShieldCheck } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { SITE_CONFIG } from "@/shared/site-config";

const VALUE_PILLARS = [
  {
    icon: CalendarCheck2,
    title: "Agenda en vivo sin cruces de horario",
    detail:
      "Disponibilidad al segundo, tarifas claras en Soles (S/) y reservas desde cualquier celular.",
  },
  {
    icon: ShieldCheck,
    title: "Cobros directos al complejo",
    detail:
      "Modalidad 100% en recinto o validación ágil de adelantos por Yape, Plin y transferencia.",
  },
  {
    icon: QrCode,
    title: "Ingreso rápido con pase QR",
    detail:
      "Control de asistencia en puerta y métricas operativas del día en tiempo real.",
  },
] as const;

export function LoginBrandPanel() {
  return (
    <aside
      aria-label={`Presentación ${SITE_CONFIG.name}`}
      className="relative hidden flex-col justify-between overflow-hidden bg-[#0B2239] p-10 text-white lg:col-span-5 lg:flex xl:col-span-6 xl:p-14"
      style={{
        backgroundImage:
          "radial-gradient(circle at 15% 20%, rgba(18, 70, 150, 0.55) 0%, rgba(11, 34, 57, 0) 58%), linear-gradient(160deg, #0B2239 0%, #124696 100%)",
      }}
    >
      <div className="flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-3 rounded-xl pr-3 transition-opacity hover:opacity-90"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/20 bg-white shadow-xs">
            <Image
              src={SITE_CONFIG.media.logo}
              alt={SITE_CONFIG.shortName}
              width={1536}
              height={1024}
              sizes="64px"
              priority
              className="h-auto w-13 max-w-none shrink-0 object-contain"
            />
          </span>
          <div>
            <span className="block text-base font-bold tracking-tight text-white">
              {SITE_CONFIG.name}
            </span>
            <span className="block text-xs text-slate-300">
              Gestión de Complejos y Reservas
            </span>
          </div>
        </Link>
      </div>

      <div className="my-auto max-w-lg py-10">
        <span className="inline-flex items-center gap-2 rounded-full border border-[#16A34A]/40 bg-[#16A34A]/20 px-3 py-1 text-xs font-semibold text-[#DCFCE7]">
          Operación deportiva en Soles (S/)
        </span>
        <h2 className="mt-4 text-3xl leading-tight font-bold tracking-tight text-white xl:text-4xl">
          Tu complejo sintético y tus partidos en un solo lugar.
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-slate-300 xl:text-base">
          Administra canchas, valida comprobantes y controla el ingreso en
          puerta, o reserva tu próximo turno en segundos desde el celular.
        </p>

        <ul className="mt-8 space-y-4">
          {VALUE_PILLARS.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.title} className="flex items-start gap-3.5">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/10 text-[#DCFCE7]">
                  <Icon className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-white">
                    {item.title}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-300">
                    {item.detail}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="flex items-center justify-between border-t border-white/10 pt-5 text-xs text-slate-300">
        <span>Desarrollado por {SITE_CONFIG.organization}</span>
        <span>Zona horaria Perú (UTC-5)</span>
      </div>
    </aside>
  );
}
