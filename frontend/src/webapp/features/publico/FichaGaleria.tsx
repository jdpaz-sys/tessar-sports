"use client";

import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Clock,
  ImageIcon,
  Layers,
  MapPin,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { formatModalidadLabel } from "@/webapp/features/dueno/config/configTabs";
import type { ComplejoFichaPublica } from "@/webapp/types/publico";
import { CanchaSvg } from "./CanchaSvg";
import { MICRO_CLICK } from "./CelebracionDeportiva";
import {
  etiquetaSuperficie,
  importeCorto,
  resumenHorariosComplejo,
  resumenModalidadAtencion,
  tarifaMinimaComplejo,
  urlMapaComplejo,
} from "./fichaHelpers";

export type FotoFicha = { id: string; src: string; alt: string };

export function FotoCancha({
  src,
  className = "",
  eager = false,
  alt = "",
  adaptarRetrato = false,
}: {
  src?: string | null;
  className?: string;
  eager?: boolean;
  alt?: string;
  adaptarRetrato?: boolean;
}) {
  const [fallida, setFallida] = useState<string>();
  const [encuadre, setEncuadre] = useState<{ src: string; modo: "contain" | "portrait" }>();
  const modoActivo = adaptarRetrato && src && encuadre?.src === src ? encuadre.modo : "cover";

  return (
    <div className={`relative isolate overflow-hidden bg-[#0B2239] ${className}`}>
      <CanchaSvg className="absolute inset-0 size-full opacity-15" />
      {src && src !== fallida && (
        <>
          {modoActivo === "contain" && (
            <Image
              src={src}
              alt=""
              aria-hidden="true"
              fill
              unoptimized
              className="scale-110 object-cover object-center opacity-40 blur-xl"
            />
          )}
          <Image
            src={src}
            alt={alt}
            fill
            unoptimized
            loading={eager ? "eager" : "lazy"}
            className={
              modoActivo === "contain"
                ? "object-contain object-center"
                : modoActivo === "portrait"
                  ? "object-cover object-[50%_64%]"
                  : "object-cover object-center"
            }
            onLoad={(event) => {
              if (!adaptarRetrato) return;
              const { naturalWidth, naturalHeight } = event.currentTarget;
              if (naturalHeight <= 0) return;
              const ratio = naturalWidth / naturalHeight;
              if (ratio < 0.48) {
                setEncuadre({ src, modo: "contain" });
              } else if (ratio < 0.95) {
                setEncuadre({ src, modo: "portrait" });
              }
            }}
            onError={() => setFallida(src)}
          />
        </>
      )}
    </div>
  );
}

const circular = `inline-grid size-11 shrink-0 place-items-center rounded-full bg-white text-[#0B2239] shadow-sm hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696] ${MICRO_CLICK}`;
const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696]";

export function VolverExplorar() {
  return (
    <Link
      href="/explorar"
      prefetch={false}
      className={`inline-flex min-h-9 items-center gap-2 rounded-full text-sm font-semibold text-[#124696] hover:underline ${focus} ${MICRO_CLICK}`}
    >
      <ArrowLeft aria-hidden="true" className="size-4 shrink-0" /> Volver a explorar complejos
    </Link>
  );
}

function irASelectorReserva(event: MouseEvent<HTMLAnchorElement>) {
  const destino = document.getElementById("selector-reserva");
  if (!destino || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  destino.focus({ preventScroll: true });
  destino.scrollIntoView({
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
  });
}

function TarjetasApoyoComplejo({
  ficha,
  tieneFoto,
  onAmpliar,
}: {
  ficha: ComplejoFichaPublica;
  tieneFoto: boolean;
  onAmpliar: () => void;
}) {
  const canchas = [...ficha.canchas].sort((a, b) => a.orden - b.orden);
  const desde = tarifaMinimaComplejo(ficha);
  const horarioResumen = resumenHorariosComplejo(ficha.horarios);
  const modalidadAtencion = resumenModalidadAtencion(ficha);
  const mapaUrl = urlMapaComplejo(ficha);

  const resumenCanchas = Array.from(
    new Set(
      canchas.map((c) => `${formatModalidadLabel(c.modalidad)} · ${etiquetaSuperficie(c.superficie)}`)
    )
  ).slice(0, 4);

  const superficiesUnicas = Array.from(new Set(canchas.map((c) => etiquetaSuperficie(c.superficie))));
  const atributos: string[] = [];
  if (canchas.some((c) => c.techada)) atributos.push("Techada");
  if (canchas.some((c) => c.iluminacion)) atributos.push("Iluminación nocturna");
  for (const servicio of ficha.servicios.slice(0, 2)) {
    if (servicio.trim()) atributos.push(servicio.trim());
  }
  if (atributos.length === 0 && superficiesUnicas.length > 0) {
    atributos.push(`Superficie: ${superficiesUnicas.join(", ")}`);
  }

  const referenciaUbicacion = ficha.referencias?.trim()
    ? `Ref.: ${ficha.referencias.trim()}`
    : ficha.direccion_escrita?.trim() || [ficha.distrito, ficha.provincia].filter(Boolean).join(", ");

  return (
    <div className="lg:col-span-5 grid min-h-0 grid-rows-2 gap-3">
      <article className="flex min-w-0 flex-col justify-between gap-2 rounded-[20px] border border-slate-200/80 bg-white p-4 shadow-[0_8px_22px_-18px_#0B223929]">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-[#124696]/10 text-[#124696]">
              <Layers aria-hidden="true" className="size-4" />
            </span>
            <h2 className="text-base leading-tight font-extrabold tracking-tight text-[#0B2239]">
              {canchas.length > 0
                ? `${canchas.length} ${canchas.length === 1 ? "cancha disponible" : "canchas disponibles"}`
                : "Espacios del complejo"}
            </h2>
          </div>
          {desde !== null && (
            <span className="shrink-0 rounded-full border border-slate-200/80 bg-[#F8FAFC] px-2.5 py-1 text-xs font-extrabold text-[#0B2239] tabular-nums">
              Desde {importeCorto(desde)} / h
            </span>
          )}
        </div>

        {resumenCanchas.length > 0 ? (
          <ul aria-label="Canchas y superficies" className="flex flex-wrap gap-1.5">
            {resumenCanchas.map((etiqueta) => (
              <li
                key={etiqueta}
                className="rounded-full border border-slate-200/80 bg-[#F8FAFC] px-2.5 py-1 text-xs font-semibold text-[#0B2239]"
              >
                {etiqueta}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-slate-600">Consulta disponibilidad en vivo según fecha y horario.</p>
        )}

        {atributos.length > 0 && (
          <p className="flex items-center gap-1.5 truncate text-xs font-medium text-slate-600">
            <Sparkles aria-hidden="true" className="size-3.5 shrink-0 text-[#16A34A]" />
            <span className="truncate">{atributos.join(" · ")}</span>
          </p>
        )}
      </article>

      <article className="flex min-w-0 flex-col justify-between gap-2 rounded-[20px] border border-slate-200/80 bg-[#F8FAFC] p-4">
        <div className="space-y-1.5">
          {horarioResumen && (
            <p className="flex items-center gap-2 text-xs font-bold text-[#0B2239]">
              <Clock aria-hidden="true" className="size-4 shrink-0 text-[#124696]" />
              <span className="truncate">{horarioResumen}</span>
            </p>
          )}
          <p className="flex items-start gap-2 text-xs leading-snug text-slate-700">
            <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[#16A34A]" />
            <span className="line-clamp-2">{modalidadAtencion}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-2 text-xs">
          {referenciaUbicacion ? (
            <span className="inline-flex min-w-0 max-w-[54%] items-center gap-1 truncate font-medium text-slate-600">
              <MapPin aria-hidden="true" className="size-3.5 shrink-0 text-slate-500" />
              <span className="truncate">{referenciaUbicacion}</span>
            </span>
          ) : (
            <span />
          )}
          <div className="flex shrink-0 items-center gap-3">
            {ficha.acepta_reservas && canchas.length > 0 && (
              <a
                href="#selector-reserva"
                onClick={irASelectorReserva}
                className={`font-bold text-[#124696] hover:underline ${focus}`}
              >
                Elegir turno ↓
              </a>
            )}
            {mapaUrl ? (
              <a
                href={mapaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`font-semibold text-slate-700 hover:text-[#0B2239] hover:underline ${focus}`}
              >
                Ubicación ↗
              </a>
            ) : tieneFoto ? (
              <button
                type="button"
                onClick={onAmpliar}
                className={`font-semibold text-slate-700 hover:text-[#0B2239] hover:underline ${focus}`}
              >
                Ver foto
              </button>
            ) : null}
          </div>
        </div>
      </article>
    </div>
  );
}

export function FichaGaleria({
  fotos,
  ficha,
}: {
  fotos: FotoFicha[];
  ficha: ComplejoFichaPublica;
}) {
  const [actual, setActual] = useState(0);
  const [ampliada, setAmpliada] = useState<number | null>(null);
  const modal = useRef<HTMLDialogElement>(null);
  const abierta = ampliada !== null;
  const seleccionada = ampliada === null ? undefined : fotos[ampliada];
  const [principal, ...secundarias] = fotos;
  const unaSolaOSinFoto = fotos.length <= 1;
  const dosFotos = fotos.length === 2;

  useEffect(() => {
    if (!abierta) return;
    const dialog = modal.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, [abierta]);

  function mover(paso: number) {
    setAmpliada((indice) => (indice === null ? null : (indice + paso + fotos.length) % fotos.length));
  }

  const botonVerFotos = fotos.length > 0 && (
    <button
      type="button"
      onClick={() => setAmpliada(0)}
      className={`absolute right-3 bottom-3 z-10 inline-flex min-h-10 items-center gap-2 rounded-full border border-slate-200/80 bg-white/95 px-4 text-sm font-bold text-[#0B2239] shadow-sm backdrop-blur-sm hover:bg-white ${focus} ${MICRO_CLICK}`}
    >
      <ImageIcon aria-hidden="true" className="size-4 text-[#124696]" /> Ver todas las fotos ({fotos.length})
    </button>
  );

  return (
    <section aria-label="Fotos del complejo" className="relative">
      <div className="relative lg:hidden">
        <div
          className="flex aspect-[1.83] snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]"
          onScroll={(event) => {
            const { scrollLeft, clientWidth } = event.currentTarget;
            if (clientWidth > 0) setActual(Math.round(scrollLeft / clientWidth));
          }}
        >
          {fotos.length ? (
            fotos.map((foto, indice) => (
              <button
                key={foto.id}
                type="button"
                onClick={() => setAmpliada(indice)}
                aria-label={`Ampliar foto ${indice + 1} de ${fotos.length}`}
                className="min-w-full snap-start focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white"
              >
                <FotoCancha
                  src={foto.src}
                  alt={foto.alt}
                  className="size-full"
                  eager={indice === 0}
                  adaptarRetrato={fotos.length === 1}
                />
              </button>
            ))
          ) : (
            <FotoCancha className="size-full" />
          )}
        </div>
        <Link
          href="/explorar"
          prefetch={false}
          aria-label="Volver a explorar complejos"
          className={`absolute top-[max(0.875rem,env(safe-area-inset-top))] left-3 inline-flex min-h-11 items-center gap-1.5 rounded-full border border-slate-200/80 bg-white/95 px-3.5 text-xs font-bold text-[#0B2239] shadow-sm backdrop-blur-sm hover:bg-white ${focus} ${MICRO_CLICK}`}
        >
          <ArrowLeft aria-hidden="true" className="size-4 shrink-0 text-[#124696]" />
          <span>Volver a explorar complejos</span>
        </Link>
        {fotos.length > 0 && (
          <span className="pointer-events-none absolute right-4 bottom-6 rounded-full bg-[#0B2239]/90 px-3 py-1 text-xs font-bold text-white tabular-nums">
            {actual + 1} / {fotos.length}
          </span>
        )}
      </div>

      {unaSolaOSinFoto ? (
        <div className="hidden lg:grid lg:min-h-[268px] lg:grid-cols-12 lg:gap-3 xl:min-h-[296px]">
          <div className="relative min-h-[268px] overflow-hidden rounded-[22px] border border-slate-200/80 bg-[#0B2239] lg:col-span-7 xl:min-h-[296px]">
            {principal ? (
              <button
                type="button"
                aria-label="Ampliar foto principal"
                onClick={() => setAmpliada(0)}
                className="size-full focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white"
              >
                <FotoCancha src={principal.src} alt={principal.alt} className="size-full" eager adaptarRetrato />
              </button>
            ) : (
              <FotoCancha className="size-full" />
            )}
            {botonVerFotos}
          </div>
          <TarjetasApoyoComplejo
            ficha={ficha}
            tieneFoto={Boolean(principal)}
            onAmpliar={() => {
              if (principal) setAmpliada(0);
            }}
          />
        </div>
      ) : dosFotos ? (
        <div className="relative hidden h-[clamp(240px,19.5vw,312px)] overflow-hidden rounded-[24px] lg:grid lg:grid-cols-2 lg:gap-3">
          {fotos.map((foto, indice) => (
            <button
              type="button"
              key={foto.id}
              aria-label={`Ampliar foto ${indice + 1} de 2`}
              onClick={() => setAmpliada(indice)}
              className="min-h-0 overflow-hidden rounded-[22px] border border-slate-200/80 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white"
            >
              <FotoCancha src={foto.src} alt={foto.alt} className="size-full" eager={indice === 0} />
            </button>
          ))}
          {botonVerFotos}
        </div>
      ) : (
        <div className="relative hidden h-[clamp(240px,19.5vw,320px)] overflow-hidden rounded-[24px] lg:grid lg:grid-cols-12 lg:gap-3">
          {principal && (
            <button
              type="button"
              aria-label="Ampliar foto principal"
              onClick={() => setAmpliada(0)}
              className="min-h-0 overflow-hidden rounded-[22px] focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white lg:col-span-7"
            >
              <FotoCancha src={principal.src} alt={principal.alt} className="size-full" eager />
            </button>
          )}
          <div className="grid min-h-0 grid-rows-2 gap-3 lg:col-span-5">
            {secundarias.slice(0, 2).map((foto, indice) => (
              <button
                type="button"
                key={foto.id}
                aria-label={`Ampliar foto ${indice + 2}`}
                onClick={() => setAmpliada(indice + 1)}
                className="min-h-0 overflow-hidden rounded-[20px] focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white"
              >
                <FotoCancha src={foto.src} alt={foto.alt} className="size-full" />
              </button>
            ))}
          </div>
          {botonVerFotos}
        </div>
      )}

      {seleccionada && (
        <dialog
          ref={modal}
          aria-label="Galería de fotos"
          className="fixed inset-0 m-auto w-[min(94vw,1100px)] max-w-none bg-transparent p-0 text-white backdrop:bg-[#0B2239]/95"
          onCancel={() => setAmpliada(null)}
          onClick={(event) => {
            if (event.target === event.currentTarget) setAmpliada(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
              event.preventDefault();
              mover(event.key === "ArrowLeft" ? -1 : 1);
            }
          }}
        >
          <div className="mb-2 flex items-center justify-between gap-3 px-1">
            <p aria-live="polite" className="text-sm font-semibold tabular-nums">
              Foto {(ampliada ?? 0) + 1} de {fotos.length}
            </p>
            <button
              autoFocus
              type="button"
              onClick={() => setAmpliada(null)}
              aria-label="Cerrar galería"
              className={circular}
            >
              <X aria-hidden="true" className="size-5" />
            </button>
          </div>
          <figure className="relative">
            <div className="relative h-[min(67dvh,670px)] overflow-hidden rounded-2xl bg-[#0B2239]">
              <Image src={seleccionada.src} alt={seleccionada.alt} fill unoptimized className="object-contain" />
            </div>
            {fotos.length > 1 && (
              <div className="pointer-events-none absolute inset-x-2 top-1/2 flex -translate-y-1/2 justify-between">
                <button
                  type="button"
                  onClick={() => mover(-1)}
                  aria-label="Foto anterior"
                  className={`pointer-events-auto ${circular}`}
                >
                  <ChevronLeft aria-hidden="true" className="size-5" />
                </button>
                <button
                  type="button"
                  onClick={() => mover(1)}
                  aria-label="Foto siguiente"
                  className={`pointer-events-auto ${circular}`}
                >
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
