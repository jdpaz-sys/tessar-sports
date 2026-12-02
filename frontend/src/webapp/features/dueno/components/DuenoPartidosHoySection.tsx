import { AlertTriangle, CheckCircle2, ChevronRight } from "lucide-react";
import Link from "next/link";
import { resolveReservaPlayerName } from "@/webapp/features/dueno/lib/duenoOperativoHelpers";
import {
  formatSoles,
  formatTimeLima,
  toCentimos,
} from "@/webapp/lib/peruFormat";
import type { DuenoReservaItem } from "@/webapp/types/dueno";

interface DuenoPartidosHoySectionProps {
  partidos: readonly DuenoReservaItem[];
  isLoading: boolean;
}

function PartidoCobroAction({ item }: { item: DuenoReservaItem }) {
  if (item.estado === "POR_VALIDAR") {
    return (
      <Link
        href="/dueno/validar"
        className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[#D97706]/40 bg-[#FFFBEB] px-3.5 py-2 text-xs font-bold text-[#B45309] transition-colors hover:bg-[#FEF3C7]"
      >
        <span>Ver solicitud</span>
        <ChevronRight className="h-4 w-4" />
      </Link>
    );
  }

  if (toCentimos(item.saldo_pendiente) <= 0) {
    return (
      <span className="inline-flex items-center rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1 text-xs font-bold text-[#059669]">
        Pagado 100%
      </span>
    );
  }

  return (
    <span className="tabular-nums inline-flex items-center rounded-xl bg-[#F8FAFC] px-3 py-1.5 text-xs font-bold text-[#0F172A] ring-1 ring-[#E2E8F0]">
      Cobrar {formatSoles(item.saldo_pendiente, 0)} en puerta
    </span>
  );
}

function PartidoEstadoBadges({ item }: { item: DuenoReservaItem }) {
  const isPorValidar = item.estado === "POR_VALIDAR";
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span
        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${
          isPorValidar
            ? "border-[#D97706]/40 bg-[#FFFBEB] text-[#B45309]"
            : "border-[#A7F3D0] bg-[#ECFDF5] text-[#059669]"
        }`}
      >
        {isPorValidar ? "Por validar" : "Confirmada"}
      </span>

      {item.faltas_complejo >= 4 && (
        <span className="tabular-nums inline-flex items-center gap-1 rounded-full border border-[#FECDD3] bg-[#FFF1F2] px-2.5 py-0.5 text-xs font-bold text-[#DC2626]">
          <AlertTriangle className="h-3 w-3 shrink-0" />
          <span>{item.faltas_complejo} faltas previas</span>
        </span>
      )}
    </div>
  );
}

export function DuenoPartidosHoySection({
  partidos,
  isLoading,
}: DuenoPartidosHoySectionProps) {
  return (
    <section
      aria-labelledby="partidos-hoy-heading"
      className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] sm:p-6"
    >
      <div className="mb-4 flex items-center justify-between gap-2">
        <div>
          <h2
            id="partidos-hoy-heading"
            className="text-lg font-bold text-[#0F172A]"
          >
            Próximos partidos de hoy
          </h2>
          <p className="text-xs text-[#64748B]">
            Turnos confirmados y solicitudes del día en hora Perú
          </p>
        </div>
        <span className="tabular-nums rounded-full bg-[#F8FAFC] px-2.5 py-1 text-xs font-semibold text-[#475569] ring-1 ring-[#E2E8F0]">
          {partidos.length} {partidos.length === 1 ? "partido" : "partidos"}
        </span>
      </div>

      {isLoading ? (
        <div className="space-y-3" aria-busy="true">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="h-16 animate-pulse rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]"
            />
          ))}
        </div>
      ) : partidos.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-9 text-center">
          <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-[#64748B] ring-1 ring-[#E2E8F0]">
            <CheckCircle2 className="h-5 w-5 text-[#10B981]" />
          </span>
          <p className="mt-3 text-sm font-bold text-[#0F172A]">
            Aún no hay partidos programados para hoy
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[#64748B]">
            Las nuevas reservas hechas por jugadores o registradas manualmente
            aparecerán aquí al instante.
          </p>
        </div>
      ) : (
        <>
          {/* Lista vertical en móvil (< 1024px) */}
          <ul className="space-y-3 lg:hidden">
            {partidos.map((item) => {
              const horaInicio = formatTimeLima(item.inicio);
              const horaFin = formatTimeLima(item.fin);
              const playerName = resolveReservaPlayerName(item);

              return (
                <li
                  key={item.id}
                  className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC]/70 p-4"
                >
                  <div className="min-w-0">
                    <p className="tabular-nums text-sm font-bold text-[#0F172A]">
                      {horaInicio}
                      {horaFin ? `–${horaFin}` : ""} · {item.cancha_nombre}
                    </p>
                    <p className="mt-0.5 truncate text-sm font-medium text-[#475569]">
                      {playerName}
                    </p>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-3">
                    <PartidoEstadoBadges item={item} />
                    <PartidoCobroAction item={item} />
                  </div>
                </li>
              );
            })}
          </ul>

          {/* Tabla limpia estructurada en PC (>= 1024px) */}
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-xs font-semibold tracking-wide text-[#64748B] uppercase">
                  <th className="pb-3 pr-4">Horario y cancha</th>
                  <th className="px-4 pb-3">Jugador</th>
                  <th className="px-4 pb-3">Estado</th>
                  <th className="pb-3 pl-4 text-right">Cobro / Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-sm">
                {partidos.map((item) => {
                  const horaInicio = formatTimeLima(item.inicio);
                  const horaFin = formatTimeLima(item.fin);
                  const playerName = resolveReservaPlayerName(item);

                  return (
                    <tr
                      key={item.id}
                      className="transition-colors hover:bg-[#F8FAFC]"
                    >
                      <td className="py-3.5 pr-4 whitespace-nowrap">
                        <span className="tabular-nums font-bold text-[#0F172A]">
                          {horaInicio}
                          {horaFin ? ` – ${horaFin}` : ""}
                        </span>
                        <span className="mx-2 text-[#CBD5E1]">·</span>
                        <span className="font-semibold text-[#475569]">
                          {item.cancha_nombre}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 font-medium text-[#0F172A]">
                        {playerName}
                      </td>
                      <td className="px-4 py-3.5">
                        <PartidoEstadoBadges item={item} />
                      </td>
                      <td className="py-3.5 pl-4 text-right whitespace-nowrap">
                        <PartidoCobroAction item={item} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
