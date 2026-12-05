"use client";

import { BadgeCheck, ChevronLeft, ChevronRight, MessageSquarePlus, Star } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type MouseEvent } from "react";
import { listarMisReservas, obtenerDetalleMiReserva } from "@/webapp/api/jugador";
import { listarResenasPublicas } from "@/webapp/api/publico";
import { useAuth } from "@/webapp/features/auth/AuthContext";
import { formatDateLima } from "@/webapp/lib/peruFormat";
import type { JugadorReservaDetail } from "@/webapp/types/jugador";
import type { ResenasPublicas } from "@/webapp/types/publico";
import { MICRO_CLICK } from "./CelebracionDeportiva";
import { usePublicAuthGate } from "./PublicShell";
import { ResenaVerificadaForm } from "./ResenaVerificadaForm";

const limite = 6;
const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696]";
const pageButton = `inline-flex min-h-11 items-center justify-center gap-1 rounded-full border border-slate-300 px-3 text-sm font-semibold hover:bg-slate-100 disabled:opacity-40 ${focus} ${MICRO_CLICK}`;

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
  seccion.scrollIntoView({
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "instant"
      : "smooth",
  });
}

export function FichaResenas({
  slug,
  complejoNombre,
  onResenaPublicada,
}: {
  slug: string;
  complejoNombre?: string;
  onResenaPublicada?: () => void;
}) {
  const { user } = useAuth();
  const { requireJugador } = usePublicAuthGate();
  const esJugador = Boolean(user?.rol === "JUGADOR" && user.activo);

  const [offset, setOffset] = useState(0);
  const [intento, setIntento] = useState(0);
  const [resultado, setResultado] = useState<{
    offset: number;
    intento: number;
    data?: ResenasPublicas;
  }>();

  const [panelCalificarAbierto, setPanelCalificarAbierto] = useState(false);
  const claveElegible =
    panelCalificarAbierto && esJugador ? `${slug}:${user?.id ?? ""}` : "";
  const [estadoElegible, setEstadoElegible] = useState<{
    clave: string;
    reserva: JugadorReservaDetail | null;
  }>();
  const elegibleActual =
    claveElegible && estadoElegible?.clave === claveElegible
      ? estadoElegible
      : undefined;
  const buscandoElegible = Boolean(claveElegible && !elegibleActual);
  const reservaElegible = elegibleActual?.reserva ?? null;
  const verificadoSinPendiente = Boolean(elegibleActual && !elegibleActual.reserva);

  const actual =
    resultado?.offset === offset && resultado.intento === intento
      ? resultado
      : undefined;
  const pagina = actual?.data;

  useEffect(() => {
    const controller = new AbortController();
    void listarResenasPublicas(slug, offset, limite, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResultado({ offset, intento, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResultado({ offset, intento });
      });
    return () => controller.abort();
  }, [slug, offset, intento]);

  useEffect(() => {
    if (!claveElegible) return;
    const controller = new AbortController();

    void (async () => {
      try {
        const listado = await listarMisReservas(
          { estado: "COMPLETADA", limit: 20, offset: 0 },
          controller.signal
        );
        const candidatas = listado.items.filter(
          (item) => item.complejo_slug === slug && item.origen === "APP"
        );
        let encontrada: JugadorReservaDetail | null = null;
        for (const item of candidatas) {
          const detalle = await obtenerDetalleMiReserva(
            item.id,
            controller.signal
          );
          if (detalle.puede_calificar) {
            encontrada = detalle;
            break;
          }
        }
        if (controller.signal.aborted) return;
        setEstadoElegible({ clave: claveElegible, reserva: encontrada });
      } catch {
        if (!controller.signal.aborted) {
          setEstadoElegible({ clave: claveElegible, reserva: null });
        }
      }
    })();

    return () => controller.abort();
  }, [claveElegible, slug]);

  function abrirCalificador() {
    requireJugador("resena", () => {
      setPanelCalificarAbierto(true);
    });
  }

  return (
    <section
      aria-labelledby="titulo-resenas"
      className="mt-5 scroll-mt-24 rounded-[24px] border border-slate-200 bg-white p-4 lg:mt-6 lg:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="titulo-resenas" className="text-xl font-bold tracking-tight">
          Reseñas verificadas
        </h2>
        <button
          type="button"
          onClick={abrirCalificador}
          className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3.5 text-xs font-bold text-[#0B2239] hover:border-[#124696] hover:text-[#124696] sm:text-sm ${focus} ${MICRO_CLICK}`}
        >
          <MessageSquarePlus aria-hidden="true" className="size-4 shrink-0 text-[#124696]" />
          <span>Calificar mi partido</span>
        </button>
      </div>

      {panelCalificarAbierto && esJugador && (
        <div className="mt-4">
          {buscandoElegible ? (
            <p
              role="status"
              className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-4 text-sm text-slate-600"
            >
              Verificando tus partidos completados en este complejo…
            </p>
          ) : reservaElegible ? (
            <ResenaVerificadaForm
              reservaId={reservaElegible.id}
              canchaNombre={reservaElegible.cancha.nombre}
              complejoNombre={complejoNombre ?? reservaElegible.complejo.nombre}
              onPublicada={() => {
                setOffset(0);
                setIntento((n) => n + 1);
                onResenaPublicada?.();
              }}
              onCancel={() => setPanelCalificarAbierto(false)}
            />
          ) : (
            verificadoSinPendiente && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-[#F8FAFC] p-4 text-sm text-slate-700">
                <p className="max-w-xl leading-relaxed">
                  Solo los jugadores con una reserva{" "}
                  <strong className="text-[#0B2239]">completada</strong> en este
                  complejo pueden publicar una reseña verificada (1 por partido).
                </p>
                <div className="flex items-center gap-2">
                  <Link
                    href="/mis-reservas"
                    prefetch={false}
                    className={`inline-flex min-h-10 items-center rounded-full bg-[#0B2239] px-4 text-xs font-bold text-white hover:bg-[#124696] ${focus} ${MICRO_CLICK}`}
                  >
                    Ver mis reservas
                  </Link>
                  <button
                    type="button"
                    onClick={() => setPanelCalificarAbierto(false)}
                    className={`inline-flex min-h-10 items-center rounded-full border border-slate-300 bg-white px-3.5 text-xs font-semibold hover:bg-slate-50 ${focus}`}
                  >
                    Cerrar
                  </button>
                </div>
              </div>
            )
          )}
        </div>
      )}

      {!actual && (
        <p role="status" className="mt-3 text-sm text-slate-600">
          Cargando reseñas…
        </p>
      )}
      {actual && !pagina && (
        <div
          role="alert"
          className="mt-3 flex flex-wrap items-center gap-3 text-sm"
        >
          <p className="text-red-600">No pudimos cargar las reseñas.</p>
          <button
            type="button"
            className={pageButton}
            onClick={() => setIntento(intento + 1)}
          >
            Reintentar
          </button>
        </div>
      )}
      {pagina &&
        (pagina.total_resenas === 0 ? (
          <p className="mt-3 text-sm text-slate-600">
            Este complejo aún no tiene reseñas verificadas.
          </p>
        ) : (
          <>
            <p
              className="mt-2 flex items-center gap-1.5 text-sm font-semibold tabular-nums"
              aria-live="polite"
            >
              <Star
                aria-hidden="true"
                className="size-5 fill-[#F59E0B] text-[#F59E0B]"
              />
              {pagina.rating_promedio.toFixed(1)} · {pagina.total_resenas}{" "}
              {pagina.total_resenas === 1
                ? "reseña verificada"
                : "reseñas verificadas"}
            </p>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {pagina.items.map((resena) => (
                <li
                  key={resena.id}
                  className="min-w-0 rounded-2xl border border-slate-200 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <p className="inline-flex items-center gap-1.5 font-bold wrap-anywhere">
                      <BadgeCheck
                        aria-hidden="true"
                        className="size-4 shrink-0 text-[#124696]"
                      />{" "}
                      {resena.jugador_nombre_publico}
                    </p>
                    <span
                      className="flex items-center gap-0.5"
                      aria-label={`${resena.estrellas} de 5 estrellas`}
                    >
                      {Array.from({ length: 5 }, (_, i) => (
                        <Star
                          key={i}
                          aria-hidden="true"
                          className={`size-3.5 ${
                            i < resena.estrellas
                              ? "fill-[#F59E0B] text-[#F59E0B]"
                              : "text-slate-400"
                          }`}
                        />
                      ))}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-600 wrap-anywhere">
                    {resena.cancha_nombre} ·{" "}
                    <time dateTime={resena.created_at}>
                      {formatDateLima(resena.created_at)}
                    </time>
                  </p>
                  {resena.comentario && (
                    <p className="mt-2 text-sm whitespace-pre-line wrap-anywhere">
                      {resena.comentario}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </>
        ))}
      {(offset > 0 || (pagina && pagina.total > pagina.limit)) && (
        <nav
          aria-label="Páginas de reseñas"
          className="mt-4 flex items-center justify-between gap-2"
        >
          <button
            type="button"
            disabled={offset === 0}
            className={pageButton}
            onClick={() => setOffset(Math.max(0, offset - limite))}
          >
            <ChevronLeft aria-hidden="true" className="size-4" /> Anterior
          </button>
          <span
            className="text-center text-xs text-slate-600 sm:text-sm"
            aria-live="polite"
          >
            Página {Math.floor(offset / limite) + 1}
          </span>
          <button
            type="button"
            disabled={!pagina || pagina.offset + pagina.limit >= pagina.total}
            className={pageButton}
            onClick={() => {
              if (pagina) setOffset(pagina.offset + pagina.limit);
            }}
          >
            Siguiente <ChevronRight aria-hidden="true" className="size-4" />
          </button>
        </nav>
      )}
    </section>
  );
}
