"use client";

import { BadgeCheck, ChevronLeft, ChevronRight, Star } from "lucide-react";
import { useEffect, useState, type MouseEvent } from "react";
import { listarResenasPublicas } from "@/webapp/api/publico";
import { formatDateLima } from "@/webapp/lib/peruFormat";
import type { ResenasPublicas } from "@/webapp/types/publico";
import { MICRO_CLICK } from "./CelebracionDeportiva";

const limite = 6;
const pageButton = `inline-flex min-h-11 items-center justify-center gap-1 rounded-full border border-slate-300 px-3 text-sm font-semibold hover:bg-slate-100 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-[#124696] ${MICRO_CLICK}`;

export function irAResenas(event: MouseEvent<HTMLAnchorElement>) {
  const seccion = document.getElementById("resenas");
  if (!seccion || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  window.history.replaceState(
    window.history.state,
    "",
    `${window.location.pathname}${window.location.search}#resenas`
  );
  seccion.focus({ preventScroll: true });
  seccion.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
}

export function FichaResenas({ slug }: { slug: string }) {
  const [offset, setOffset] = useState(0);
  const [intento, setIntento] = useState(0);
  const [resultado, setResultado] = useState<{ offset: number; intento: number; data?: ResenasPublicas }>();
  const actual = resultado?.offset === offset && resultado.intento === intento ? resultado : undefined;
  const pagina = actual?.data;

  useEffect(() => {
    const controller = new AbortController();
    void listarResenasPublicas(slug, offset, limite, controller.signal).then((data) => {
      if (!controller.signal.aborted) setResultado({ offset, intento, data });
    }).catch(() => {
      if (!controller.signal.aborted) setResultado({ offset, intento });
    });
    return () => controller.abort();
  }, [slug, offset, intento]);

  return (
    <section aria-labelledby="titulo-resenas"
      className="mt-5 scroll-mt-24 rounded-[24px] border border-slate-200 bg-white p-4 lg:mt-6 lg:p-6">
      <h2 id="titulo-resenas" className="text-xl font-bold tracking-tight">Reseñas verificadas</h2>
      {!actual && <p role="status" className="mt-3 text-sm text-slate-600">Cargando reseñas…</p>}
      {actual && !pagina && (
        <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <p className="text-red-600">No pudimos cargar las reseñas.</p>
          <button type="button" className={pageButton} onClick={() => setIntento(intento + 1)}>Reintentar</button>
        </div>
      )}
      {pagina && (pagina.total_resenas === 0 ? (
        <p className="mt-3 text-sm text-slate-600">Este complejo aún no tiene reseñas verificadas.</p>
      ) : (
        <>
          <p className="mt-2 flex items-center gap-1.5 text-sm font-semibold tabular-nums" aria-live="polite">
            <Star aria-hidden="true" className="size-5 fill-[#F59E0B] text-[#F59E0B]" />
            {pagina.rating_promedio.toFixed(1)} · {pagina.total_resenas} {pagina.total_resenas === 1 ? "reseña verificada" : "reseñas verificadas"}
          </p>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {pagina.items.map((resena) => (
              <li key={resena.id} className="min-w-0 rounded-2xl border border-slate-200 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <p className="inline-flex items-center gap-1.5 font-bold wrap-anywhere">
                    <BadgeCheck aria-hidden="true" className="size-4 shrink-0 text-[#124696]" /> {resena.jugador_nombre_publico}
                  </p>
                  <span className="flex items-center gap-0.5" aria-label={`${resena.estrellas} de 5 estrellas`}>
                    {Array.from({ length: 5 }, (_, i) => (
                      <Star key={i} aria-hidden="true" className={`size-3.5 ${i < resena.estrellas ? "fill-[#F59E0B] text-[#F59E0B]" : "text-slate-400"}`} />
                    ))}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-slate-600 wrap-anywhere">
                  {resena.cancha_nombre} · <time dateTime={resena.created_at}>{formatDateLima(resena.created_at)}</time>
                </p>
                {resena.comentario && <p className="mt-2 text-sm whitespace-pre-line wrap-anywhere">{resena.comentario}</p>}
              </li>
            ))}
          </ul>
        </>
      ))}
      {(offset > 0 || (pagina && pagina.total > pagina.limit)) && (
        <nav aria-label="Páginas de reseñas" className="mt-4 flex items-center justify-between gap-2">
          <button type="button" disabled={offset === 0} className={pageButton}
            onClick={() => setOffset(Math.max(0, offset - limite))}>
            <ChevronLeft aria-hidden="true" className="size-4" /> Anterior
          </button>
          <span className="text-center text-xs text-slate-600 sm:text-sm" aria-live="polite">Página {Math.floor(offset / limite) + 1}</span>
          <button type="button" disabled={!pagina || pagina.offset + pagina.limit >= pagina.total} className={pageButton}
            onClick={() => { if (pagina) setOffset(pagina.offset + pagina.limit); }}>
            Siguiente <ChevronRight aria-hidden="true" className="size-4" />
          </button>
        </nav>
      )}
    </section>
  );
}
