"use client";

import { ArrowRight, MapPin, Star } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { resolvePublicMediaUrl } from "@/webapp/api/duenoConfig";
import { rutaComplejoPublico } from "@/webapp/api/publico";
import { formatModalidadLabel } from "@/webapp/features/dueno/config/configTabs";
import { formatSoles } from "@/webapp/lib/peruFormat";
import type { ComplejoPublico } from "@/webapp/types/publico";
import { CanchaSvg } from "./CanchaSvg";

const cardClass =
  "min-w-0 overflow-hidden rounded-[20px] border border-slate-200/80 bg-white shadow-[0_7px_18px_#0b223911] md:rounded-[24px]";
const bodyClass = "px-4 pt-3.5 pb-3 md:px-5 md:py-4";

function photoClass(destacado: boolean) {
  return `relative isolate aspect-[16/10] overflow-hidden bg-[#F8FAFC] ${
    destacado ? "" : "lg:aspect-[2/1]"
  }`;
}

export function ComplejoSkeleton({ destacado }: { destacado: boolean }) {
  return (
    <div aria-hidden="true" className={`${cardClass} motion-safe:animate-pulse`}>
      <div className={photoClass(destacado)}>
        <div className="absolute inset-0 bg-slate-200/80" />
        <div className="absolute top-3 left-3 h-8 w-20 rounded-full bg-white/80 md:top-4 md:left-4" />
      </div>
      <div className={`${bodyClass} md:flex md:min-h-[88px] md:items-center md:gap-4`}>
        <div className="min-w-0 flex-1">
          <div className="h-6 w-3/4 rounded bg-slate-200/80" />
          <div className="mt-2.5 h-3.5 w-1/2 rounded bg-slate-200/80" />
        </div>
        <div className="hidden h-6 w-16 rounded bg-slate-200/80 md:block" />
        <div className="hidden h-11 w-28 shrink-0 rounded-full bg-slate-200/80 md:block" />
        <div className="mt-3 h-3 w-2/3 rounded bg-slate-200/80 md:hidden" />
        <div className="mt-3 flex items-center justify-between border-t border-slate-200/80 pt-2.5 md:hidden">
          <div className="h-5 w-24 rounded bg-slate-200/80" />
          <div className="h-11 w-32 rounded-full bg-slate-200/80" />
        </div>
      </div>
    </div>
  );
}

export function ComplejoCard({
  complejo,
  destacado,
  primero = false,
}: {
  complejo: ComplejoPublico;
  destacado: boolean;
  primero?: boolean;
}) {
  const foto = resolvePublicMediaUrl(complejo.foto_portada_url);
  const [fotoFallida, setFotoFallida] = useState<string | null>(null);
  const modalidades = complejo.modalidades.map(formatModalidadLabel);
  const ubicacion = [complejo.distrito, complejo.provincia].filter(Boolean).join(", ");

  return (
    <article className={cardClass}>
      <div className={photoClass(destacado)}>
        <CanchaSvg className="absolute inset-0 h-full w-full opacity-[0.10]" />
        {foto && foto !== fotoFallida && (
          <Image
            src={foto}
            alt=""
            fill
            unoptimized
            loading={destacado ? "eager" : "lazy"}
            fetchPriority={primero ? "high" : undefined}
            onError={() => setFotoFallida(foto)}
            className="object-cover"
          />
        )}
        <span className="absolute top-3 left-3 inline-flex min-h-8 items-center gap-1.5 rounded-full bg-white px-3 text-sm font-bold tabular-nums shadow-sm md:top-4 md:left-4">
          {complejo.total_resenas > 0 ? (
            <>
              <Star aria-hidden="true" className="size-4 fill-[#F59E0B] text-[#F59E0B]" />
              {complejo.rating_promedio.toFixed(1)}
              <span aria-label={`${complejo.total_resenas} reseñas`} className="font-medium">
                ({complejo.total_resenas})
              </span>
            </>
          ) : (
            "Nuevo"
          )}
        </span>
        {modalidades.length > 0 && (
          <ul
            aria-label="Deportes"
            className="absolute inset-x-0 bottom-0 hidden flex-wrap gap-1.5 bg-linear-to-t from-[#0B2239]/95 via-[#0B2239]/75 to-transparent px-4 pt-5 pb-3 md:flex"
          >
            {modalidades.map((modalidad) => (
              <li key={modalidad} className="rounded-full bg-[#0B2239]/80 px-2.5 py-1 text-xs leading-tight font-semibold text-white">
                {modalidad}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className={`${bodyClass} flex min-w-0 flex-col gap-3 md:min-h-[88px] md:flex-wrap md:flex-row md:items-center md:justify-between md:gap-x-3 md:gap-y-2`}>
        <div className="min-w-0 wrap-anywhere md:flex-1 md:basis-32">
          <h2 className={`font-bold text-[#0B2239] ${destacado ? "text-[21px] lg:text-xl" : "text-[21px] md:text-lg"}`}>
            {complejo.nombre}
          </h2>
          {ubicacion && (
            <p className="mt-1.5 flex items-start gap-1.5 text-[13px] leading-snug text-slate-700">
              <MapPin aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-[#0B2239]" />
              {ubicacion}
            </p>
          )}
          {modalidades.length > 0 && (
            <p className="mt-1 pl-5 text-[13px] leading-snug text-slate-700 md:hidden">{modalidades.join(" · ")}</p>
          )}
        </div>

        <div className="flex items-center justify-between gap-2.5 border-t border-slate-200/80 pt-2.5 md:border-none md:pt-0">
          <p className="text-xs leading-tight text-slate-700 tabular-nums">
            {complejo.tarifa_desde === null ? (
              "Tarifa por consultar"
            ) : (
              <>
                <span className="md:block">Desde </span>
                <span className="whitespace-nowrap">
                  <strong className="text-base font-bold text-[#0B2239]">{formatSoles(complejo.tarifa_desde)}</strong>
                  <span className="md:hidden"> / hora</span>
                  <span className="hidden md:inline"> / h</span>
                </span>
              </>
            )}
          </p>
          <Link
            href={rutaComplejoPublico(complejo.slug)}
            prefetch={false}
            aria-label={`Ver horarios de ${complejo.nombre}`}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#0B2239] px-3.5 text-xs font-bold text-white hover:bg-[#124696] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696] sm:px-4"
          >
            Ver horarios <ArrowRight aria-hidden="true" className="size-3.5" />
          </Link>
        </div>
      </div>
    </article>
  );
}
