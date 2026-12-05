"use client";

import { ArrowLeft, ChevronLeft, ChevronRight, ImageIcon, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CanchaSvg } from "./CanchaSvg";

export type FotoFicha = { id: string; src: string; alt: string };

export function FotoCancha({ src, className = "", eager = false, alt = "" }: {
  src?: string | null;
  className?: string;
  eager?: boolean;
  alt?: string;
}) {
  const [fallida, setFallida] = useState<string>();
  return (
    <div className={`relative isolate overflow-hidden bg-[#0B2239] ${className}`}>
      <CanchaSvg className="absolute inset-0 size-full opacity-15" />
      {src && src !== fallida && (
        <Image src={src} alt={alt} fill unoptimized loading={eager ? "eager" : "lazy"}
          className="object-cover" onError={() => setFallida(src)} />
      )}
    </div>
  );
}

const circular = "inline-grid size-11 shrink-0 place-items-center rounded-full bg-white text-[#0B2239] shadow-sm hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696]";

export function VolverExplorar() {
  return (
    <Link href="/explorar" prefetch={false}
      className="inline-flex min-h-8 items-center gap-2 text-sm font-semibold text-[#124696] hover:underline">
      <ArrowLeft aria-hidden="true" className="size-4" /> Volver a explorar complejos
    </Link>
  );
}

export function FichaGaleria({ fotos }: { fotos: FotoFicha[] }) {
  const [actual, setActual] = useState(0);
  const [ampliada, setAmpliada] = useState<number | null>(null);
  const modal = useRef<HTMLDialogElement>(null);
  const abierta = ampliada !== null;
  const seleccionada = ampliada === null ? undefined : fotos[ampliada];
  const [principal, ...secundarias] = fotos;

  useEffect(() => {
    if (!abierta) return;
    const dialog = modal.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, [abierta]);

  function mover(paso: number) {
    setAmpliada((indice) => indice === null ? null : (indice + paso + fotos.length) % fotos.length);
  }

  return (
    <section aria-label="Fotos del complejo" className="relative">
      <div className="relative lg:hidden">
        <div className="flex aspect-[1.83] snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]"
          onScroll={(event) => {
            const { scrollLeft, clientWidth } = event.currentTarget;
            if (clientWidth > 0) setActual(Math.round(scrollLeft / clientWidth));
          }}>
          {fotos.length ? fotos.map((foto, indice) => (
            <button key={foto.id} type="button" onClick={() => setAmpliada(indice)}
              aria-label={`Ampliar foto ${indice + 1} de ${fotos.length}`}
              className="min-w-full snap-start focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white">
              <FotoCancha src={foto.src} className="size-full" eager={indice === 0} />
            </button>
          )) : <FotoCancha className="size-full" />}
        </div>
        <Link href="/explorar" prefetch={false} aria-label="Volver a explorar complejos"
          className={`absolute top-[max(1rem,env(safe-area-inset-top))] left-4 ${circular}`}>
          <ArrowLeft aria-hidden="true" className="size-5" />
        </Link>
        {fotos.length > 0 && <span className="pointer-events-none absolute right-4 bottom-6 rounded-full bg-[#0B2239] px-3 py-1.5 text-sm font-bold text-white tabular-nums">
          {actual + 1} / {fotos.length}
        </span>}
      </div>

      <div className={`relative hidden h-[clamp(224px,17.5vw,320px)] overflow-hidden rounded-[24px] lg:grid ${secundarias.length ? "grid-cols-[1.78fr_1fr] gap-2.5" : ""}`}>
        {principal ? (
          <button type="button" aria-label="Ampliar foto principal" onClick={() => setAmpliada(0)}
            className="min-h-0 overflow-hidden rounded-2xl focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white">
            <FotoCancha src={principal.src} className="size-full" eager />
          </button>
        ) : <FotoCancha className="size-full" />}
        {secundarias.length > 0 && (
          <div className={`grid min-h-0 gap-2.5 ${secundarias.length > 1 ? "grid-rows-2" : ""}`}>
            {secundarias.slice(0, 2).map((foto, indice) => (
              <button type="button" key={foto.id} aria-label={`Ampliar foto ${indice + 2}`}
                onClick={() => setAmpliada(indice + 1)}
                className="min-h-0 overflow-hidden rounded-2xl focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white">
                <FotoCancha src={foto.src} className="size-full" />
              </button>
            ))}
          </div>
        )}
        {fotos.length > 0 && (
          <button type="button" onClick={() => setAmpliada(0)}
            className="absolute right-3 bottom-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-4 text-sm font-bold shadow-sm hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-[#124696]">
            <ImageIcon aria-hidden="true" className="size-4" /> Ver todas las fotos ({fotos.length})
          </button>
        )}
      </div>

      {seleccionada && (
        <dialog ref={modal} aria-label="Galería de fotos"
          className="fixed inset-0 m-auto w-[min(94vw,1100px)] max-w-none bg-transparent p-0 text-white backdrop:bg-[#0B2239]/95"
          onCancel={() => setAmpliada(null)}
          onClick={(event) => { if (event.target === event.currentTarget) setAmpliada(null); }}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
              event.preventDefault();
              mover(event.key === "ArrowLeft" ? -1 : 1);
            }
          }}>
          <div className="mb-2 flex items-center justify-between gap-3 px-1">
            <p aria-live="polite" className="text-sm font-semibold tabular-nums">Foto {(ampliada ?? 0) + 1} de {fotos.length}</p>
            <button autoFocus type="button" onClick={() => setAmpliada(null)} aria-label="Cerrar galería" className={circular}>
              <X aria-hidden="true" className="size-5" />
            </button>
          </div>
          <figure className="relative">
            <div className="relative h-[min(67dvh,670px)] overflow-hidden rounded-2xl bg-[#0B2239]">
              <Image src={seleccionada.src} alt={seleccionada.alt} fill unoptimized className="object-contain" />
            </div>
            {fotos.length > 1 && (
              <div className="pointer-events-none absolute inset-x-2 top-1/2 flex -translate-y-1/2 justify-between">
                <button type="button" onClick={() => mover(-1)} aria-label="Foto anterior" className={`pointer-events-auto ${circular}`}>
                  <ChevronLeft aria-hidden="true" className="size-5" />
                </button>
                <button type="button" onClick={() => mover(1)} aria-label="Foto siguiente" className={`pointer-events-auto ${circular}`}>
                  <ChevronRight aria-hidden="true" className="size-5" />
                </button>
              </div>
            )}
          </figure>
        </dialog>
      )}
    </section>
  );
}
