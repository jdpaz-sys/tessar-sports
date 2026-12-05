"use client";

import { useEffect, useRef } from "react";

export const MICRO_CLICK =
  "motion-safe:transition-[transform,background-color,border-color,box-shadow,color] motion-safe:duration-150 motion-safe:ease-out motion-safe:active:scale-[0.98]";

function prefiereMovimientoReducido(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Micro-pulso discreto (<= 170ms) en transform/opacity al confirmar una selección táctil.
 */
export function pulsoDeportivoBreve(elemento: HTMLElement | null): void {
  if (!elemento || prefiereMovimientoReducido() || typeof elemento.animate !== "function") return;
  elemento.animate(
    [
      { transform: "scale(0.975)", opacity: 0.92 },
      { transform: "scale(1.015)", opacity: 1, offset: 0.6 },
      { transform: "scale(1)", opacity: 1 },
    ],
    { duration: 165, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
  );
}

/**
 * Celebración contenida con guiño deportivo (balón geométrico + estela sobria hacia meta)
 * al completar un paso clave. Respeta estrictamente prefers-reduced-motion: reduce.
 */
export function CelebracionDeportiva({ etiqueta = "Turno listo para confirmar" }: { etiqueta?: string }) {
  const estelaRef = useRef<SVGPathElement>(null);
  const balonRef = useRef<SVGGElement>(null);
  const metaRef = useRef<SVGGElement>(null);

  useEffect(() => {
    if (prefiereMovimientoReducido()) return;

    const estela = estelaRef.current;
    const balon = balonRef.current;
    const meta = metaRef.current;

    const animEstela = estela?.animate(
      [
        { strokeDashoffset: 128, opacity: 0.2 },
        { strokeDashoffset: 0, opacity: 1 },
      ],
      { duration: 420, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" }
    );

    const animBalon = balon?.animate(
      [
        { transform: "translate(-86px, 8px) rotate(-130deg) scale(0.88)", opacity: 0 },
        { transform: "translate(-36px, -6px) rotate(-45deg) scale(1)", opacity: 1, offset: 0.55 },
        { transform: "translate(0px, 0px) rotate(0deg) scale(1)", opacity: 1 },
      ],
      { duration: 460, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" }
    );

    const animMeta = meta?.animate(
      [
        { transform: "scale(0.82)", opacity: 0 },
        { transform: "scale(1.06)", opacity: 1, offset: 0.75 },
        { transform: "scale(1)", opacity: 1 },
      ],
      { duration: 360, delay: 140, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" }
    );

    return () => {
      animEstela?.cancel();
      animBalon?.cancel();
      animMeta?.cancel();
    };
  }, []);

  return (
    <div className="inline-flex items-center gap-2.5 rounded-full border border-[#16A34A]/25 bg-[#F8FAFC] px-3 py-1.5 text-xs font-bold text-[#0B2239]">
      <svg aria-hidden="true" viewBox="0 0 124 32" fill="none" className="h-6 w-24 shrink-0 overflow-visible">
        <path
          d="M6 24C34 8 66 8 96 16"
          stroke="#CBD5E1"
          strokeWidth="1.5"
          strokeDasharray="3 3"
          strokeLinecap="round"
        />
        <path
          ref={estelaRef}
          d="M6 24C34 8 66 8 96 16"
          stroke="#16A34A"
          strokeWidth="2.25"
          strokeDasharray="128"
          strokeDashoffset="0"
          strokeLinecap="round"
        />
        <g ref={metaRef} style={{ transformOrigin: "108px 16px" }}>
          <circle cx="108" cy="16" r="10" fill="#16A34A" fillOpacity="0.14" />
          <path
            d="M103.5 16.2 106.6 19.2 112.8 13"
            stroke="#16A34A"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
        <g ref={balonRef} style={{ transformBox: "fill-box", transformOrigin: "center" }}>
          <circle cx="88" cy="16" r="8.5" fill="#FFFFFF" stroke="#0B2239" strokeWidth="1.75" />
          <polygon points="88,11.3 91.2,13.6 90,17.3 86,17.3 84.8,13.6" fill="#0B2239" />
          <path
            d="M88 7.5v3.8M95.8 13.2l-4.6.4M92.8 22.8l-2.8-5.5M83.2 22.8l2.8-5.5M80.2 13.2l4.6.4"
            stroke="#124696"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </g>
      </svg>
      <span>{etiqueta}</span>
    </div>
  );
}
