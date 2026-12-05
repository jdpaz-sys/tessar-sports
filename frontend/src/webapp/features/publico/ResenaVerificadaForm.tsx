"use client";

import { BadgeCheck, Star } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { crearResenaVerificada, mensajeErrorJugador } from "@/webapp/api/jugador";
import { useSubmitLock } from "@/webapp/hooks/useSubmitLock";
import type { ResenaCreadaJugador } from "@/webapp/types/jugador";
import { CelebracionDeportiva, MICRO_CLICK } from "./CelebracionDeportiva";

const MAX_COMENTARIO = 400;

const ETIQUETAS_ESTRELLAS: Record<number, string> = {
  1: "1 estrella · Muy por mejorar",
  2: "2 estrellas · Regular",
  3: "3 estrellas · Buena",
  4: "4 estrellas · Muy buena",
  5: "5 estrellas · Excelente cancha",
};

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696]";

export function ResenaVerificadaForm({
  reservaId,
  canchaNombre,
  complejoNombre,
  onPublicada,
  onCancel,
}: {
  reservaId: string;
  canchaNombre: string;
  complejoNombre: string;
  onPublicada: (resena: ResenaCreadaJugador) => void;
  onCancel?: () => void;
}) {
  const id = useId();
  const acquire = useSubmitLock();
  const [estrellas, setEstrellas] = useState<number>(5);
  const [hoverEstrellas, setHoverEstrellas] = useState<number | null>(null);
  const [comentario, setComentario] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [publicada, setPublicada] = useState<ResenaCreadaJugador | null>(null);

  const largoComentario = [...comentario.trim()].length;
  const valorVisual = hoverEstrellas ?? estrellas;

  function manejarEnvio(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (estrellas < 1 || estrellas > 5) {
      setError("Selecciona de 1 a 5 estrellas para calificar tu experiencia.");
      return;
    }
    if (largoComentario > MAX_COMENTARIO) {
      setError(`El comentario no puede superar los ${MAX_COMENTARIO} caracteres.`);
      return;
    }

    const release = acquire();
    if (!release) return;

    setEnviando(true);
    setError("");
    void crearResenaVerificada(reservaId, {
      estrellas,
      comentario: comentario.trim() || undefined,
    })
      .then((creada) => {
        setPublicada(creada);
        onPublicada(creada);
      })
      .catch((err: unknown) => {
        setError(
          mensajeErrorJugador(
            err,
            "No pudimos publicar tu reseña en este momento. Inténtalo de nuevo."
          )
        );
      })
      .finally(() => {
        release();
        setEnviando(false);
      });
  }

  if (publicada) {
    return (
      <div className="space-y-3 rounded-2xl border border-[#16A34A]/30 bg-[#F8FAFC] p-4">
        <CelebracionDeportiva etiqueta="¡Reseña verificada publicada!" />
        <p className="text-sm font-semibold text-[#0B2239]">
          Tu calificación de {publicada.estrellas}{" "}
          {publicada.estrellas === 1 ? "estrella" : "estrellas"} ya suma a la
          reputación pública de {complejoNombre}.
        </p>
      </div>
    );
  }

  return (
    <form
      onSubmit={manejarEnvio}
      noValidate
      className="space-y-3.5 rounded-2xl border border-slate-200 bg-[#F8FAFC] p-4"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs font-bold text-[#124696]">
            <BadgeCheck aria-hidden="true" className="size-4 shrink-0" />
            Reseña de jugador verificado
          </p>
          <h4 className="mt-0.5 text-base font-extrabold tracking-tight text-[#0B2239]">
            ¿Cómo estuvo tu partido en {canchaNombre}?
          </h4>
        </div>
      </div>

      <fieldset disabled={enviando} className="space-y-3">
        <div>
          <span id={`${id}-estrellas-label`} className="block text-xs font-bold text-slate-700">
            Tu calificación en estrellas
          </span>
          <div
            role="radiogroup"
            aria-labelledby={`${id}-estrellas-label`}
            onMouseLeave={() => setHoverEstrellas(null)}
            className="mt-1.5 flex flex-wrap items-center gap-1.5"
          >
            {[1, 2, 3, 4, 5].map((valor) => {
              const activa = valor <= valorVisual;
              const seleccionada = valor === estrellas;
              return (
                <button
                  key={valor}
                  type="button"
                  role="radio"
                  aria-checked={seleccionada}
                  aria-label={`${valor} ${valor === 1 ? "estrella" : "estrellas"}`}
                  onMouseEnter={() => setHoverEstrellas(valor)}
                  onClick={() => {
                    setEstrellas(valor);
                    setError("");
                  }}
                  className={`grid size-11 place-items-center rounded-xl border bg-white ${
                    seleccionada
                      ? "border-[#0B2239] ring-1 ring-[#0B2239]"
                      : "border-slate-200 hover:border-slate-300"
                  } ${focus} ${MICRO_CLICK}`}
                >
                  <Star
                    aria-hidden="true"
                    className={`size-6 ${
                      activa
                        ? "fill-[#F59E0B] text-[#F59E0B]"
                        : "text-slate-300"
                    }`}
                  />
                </button>
              );
            })}
            <span className="ml-1 text-xs font-bold text-[#0B2239]" aria-live="polite">
              {ETIQUETAS_ESTRELLAS[valorVisual]}
            </span>
          </div>
        </div>

        <label htmlFor={`${id}-comentario`} className="block space-y-1">
          <span className="flex items-center justify-between gap-2 text-xs font-bold text-slate-700">
            <span>Comentario para otros jugadores (opcional)</span>
            <span
              className={`tabular-nums ${
                largoComentario > MAX_COMENTARIO
                  ? "text-red-600"
                  : "text-slate-500"
              }`}
            >
              {largoComentario}/{MAX_COMENTARIO}
            </span>
          </span>
          <textarea
            id={`${id}-comentario`}
            rows={3}
            maxLength={MAX_COMENTARIO}
            value={comentario}
            onChange={(event) => {
              setComentario(event.currentTarget.value);
              if (error) setError("");
            }}
            placeholder="Estado del grass, iluminación, puntualidad en puerta…"
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-[#0B2239] placeholder:text-slate-400 focus-visible:border-[#124696] focus-visible:ring-2 focus-visible:ring-[#124696]/25 focus-visible:outline-none"
          />
        </label>

        {error && (
          <p role="alert" className="text-xs font-semibold text-red-600">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <button
            type="submit"
            disabled={enviando || largoComentario > MAX_COMENTARIO}
            className={`inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full bg-[#0B2239] px-4 text-sm font-bold text-white hover:bg-[#124696] disabled:opacity-60 sm:flex-none sm:px-5 ${focus} ${MICRO_CLICK}`}
          >
            {enviando ? "Publicando reseña…" : "Publicar reseña verificada"}
          </button>
          {onCancel && (
            <button
              type="button"
              disabled={enviando}
              onClick={onCancel}
              className={`inline-flex min-h-11 items-center justify-center rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 ${focus} ${MICRO_CLICK}`}
            >
              Ahora no
            </button>
          )}
        </div>
      </fieldset>
    </form>
  );
}
