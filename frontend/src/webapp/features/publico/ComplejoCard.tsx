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
  "@container min-w-0 overflow-hidden rounded-[24px] bg-white ring-1 ring-slate-200/70 shadow-[0_14px_34px_-14px_rgba(11,34,57,0.12)]";
const bodyClass = "px-4 pt-3.5 pb-3.5 md:px-5 md:py-4";

const photoClass = "relative isolate aspect-[16/10] overflow-hidden bg-[#F7FAFC]";

export function ComplejoSkeleton() {
  return (
    <div aria-hidden="true" className={`${cardClass} motion-safe:animate-pulse`}>
      <div className={photoClass}>
        <div className="absolute inset-0 bg-slate-200/80" />
        <div className="absolute top-3 left-3 h-8 w-20 rounded-full bg-white/80 md:top-4 md:left-4" />
      </div>
      <div className={`${bodyClass} @min-[420px]:flex @min-[420px]:min-h-[96px] @min-[420px]:items-center @min-[420px]:gap-4`}>
        <div className="min-w-0 flex-1">
          <div className="h-6 w-3/4 rounded bg-slate-200/80" />
          <div className="mt-2.5 h-3.5 w-1/2 rounded bg-slate-200/80" />
        </div>
        <div className="hidden h-6 w-16 rounded bg-slate-200/80 @min-[420px]:block" />
        <div className="hidden h-11 w-28 shrink-0 rounded-full bg-slate-200/80 @min-[420px]:block" />
        <div className="mt-3 h-3 w-2/3 rounded bg-slate-200/80 @min-[420px]:hidden" />
        <div className="mt-3 flex items-center justify-between border-t border-slate-200/80 pt-2.5 @min-[420px]:hidden">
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
    <article className={`${cardClass} motion-safe:transition-all motion-safe:duration-200 motion-safe:hover:-translate-y-0.5`}>
      <div className={photoClass}>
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
            className="absolute inset-x-0 bottom-0 hidden flex-wrap gap-1.5 bg-linear-to-t from-[#0B2239]/95 via-[#0B2239]/45 to-transparent px-4 pt-5 pb-3 md:flex"
          >
            {modalidades.map((modalidad) => (
              <li key={modalidad} className="rounded-full bg-[#0B2239]/80 px-2.5 py-1 text-xs leading-tight font-semibold text-white">
                {modalidad}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className={`${bodyClass} flex min-w-0 flex-col gap-3 @min-[420px]:min-h-[96px] @min-[420px]:flex-row @min-[420px]:items-center`}>
        <div className="min-w-0 wrap-anywhere @min-[420px]:flex-1">
          <h2 className={`text-xl font-extrabold text-[#0B2239]`}>
            {complejo.nombre}
          </h2>
          {ubicacion && (
            <p className="mt-1.5 flex items-start gap-1.5 text-[13px] leading-snug text-slate-700">
              <MapPin aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-[#0B2239]" />
              <span>
                {ubicacion}
                {modalidades.length > 0 && <span className="md:hidden"> · {modalidades.join(" · ")}</span>}
              </span>
            </p>
          )}
          {!ubicacion && modalidades.length > 0 && (
            <p className="mt-1 text-[13px] leading-snug text-slate-700 md:hidden">{modalidades.join(" · ")}</p>
          )}
        </div>

        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-slate-200/80 pt-2.5 @min-[420px]:shrink-0 @min-[420px]:border-none @min-[420px]:pt-0">
          <p className="text-xs leading-tight text-slate-700 tabular-nums">
            {complejo.tarifa_desde === null ? (
              "Tarifa por consultar"
            ) : (
              <>
                <span className="block">Desde</span>
                <span className="whitespace-nowrap">
                  <strong className="text-[1.35rem] font-extrabold text-[#0B2239]">{formatSoles(complejo.tarifa_desde)}</strong>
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
