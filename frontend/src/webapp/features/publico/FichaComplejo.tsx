"use client";

import { MapPin, MessageCircle, Star } from "lucide-react";
import { useEffect, useState } from "react";
import { resolvePublicMediaUrl } from "@/webapp/api/duenoConfig";
import { obtenerFichaComplejo } from "@/webapp/api/publico";
import { ApiClientError } from "@/webapp/types/api";
import type { ComplejoFichaPublica } from "@/webapp/types/publico";
import { MICRO_CLICK } from "./CelebracionDeportiva";
import { FichaGaleria, VolverExplorar } from "./FichaGaleria";
import { FichaReserva } from "./FichaReserva";
import { FichaResenas, irAResenas } from "./FichaResenas";
import { urlMapaComplejo } from "./fichaHelpers";
import { PublicShell } from "./PublicShell";

export function FichaSkeleton() {
  return (
    <div role="status" className="mx-auto max-w-[1640px] px-4 py-5 sm:px-6 lg:px-10">
      <span className="sr-only">Cargando ficha del complejo…</span>
      <div aria-hidden="true" className="space-y-4 motion-safe:animate-pulse">
        <div className="h-8 w-3/4 max-w-sm rounded-xl bg-slate-200" />
        <div className="aspect-[1.83] rounded-[24px] bg-slate-200 lg:grid lg:aspect-auto lg:h-68 lg:grid-cols-12 lg:gap-3 lg:bg-transparent">
          <div className="hidden rounded-[22px] bg-slate-200 lg:col-span-7 lg:block" />
          <div className="hidden grid-rows-2 gap-3 lg:col-span-5 lg:grid">
            <div className="rounded-[20px] bg-slate-200" />
            <div className="rounded-[20px] bg-slate-200" />
          </div>
        </div>
        <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
          <div className="h-48 rounded-[24px] bg-slate-200" />
          <div className="hidden h-48 rounded-[24px] bg-slate-200 lg:block" />
        </div>
      </div>
    </div>
  );
}

const contactoBtn = `inline-flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-full border border-slate-200/90 bg-white px-3.5 text-center text-sm font-semibold text-[#0B2239] hover:border-slate-300 hover:bg-[#F8FAFC] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696] lg:px-4 ${MICRO_CLICK}`;

function ContactoComplejo({ ficha, className = "" }: { ficha: ComplejoFichaPublica; className?: string }) {
  const digitos = ficha.telefono_contacto?.replace(/\D/g, "");
  const telefono = digitos?.startsWith("00") ? digitos.slice(2) : digitos;
  const whatsapp = telefono && /^9\d{8}$/.test(telefono) ? `51${telefono}` : telefono;
  const mapa = urlMapaComplejo(ficha);
  if (!whatsapp && !mapa) return null;

  return (
    <div className={`flex flex-wrap gap-2.5 ${className}`}>
      {whatsapp && (
        <a
          href={`https://wa.me/${whatsapp}`}
          target="_blank"
          rel="noopener noreferrer"
          className={`${contactoBtn} flex-1 lg:flex-none`}
        >
          <MessageCircle aria-hidden="true" className="size-4.5 shrink-0 text-[#16A34A]" />
          <span>
            WhatsApp<span className="hidden sm:inline"> del complejo</span>
          </span>
        </a>
      )}
      {mapa && (
        <a
          href={mapa}
          target="_blank"
          rel="noopener noreferrer"
          className={`${contactoBtn} flex-1 lg:flex-none`}
        >
          <MapPin aria-hidden="true" className="size-4.5 shrink-0 text-[#124696]" />
          <span>
            Cómo llegar<span className="hidden sm:inline"> en mapa</span>
          </span>
        </a>
      )}
    </div>
  );
}

function ContenidoFicha({
  ficha,
  onRefrescarFicha,
}: {
  ficha: ComplejoFichaPublica;
  onRefrescarFicha: () => void;
}) {
  const fotos = [...ficha.fotos]
    .sort((a, b) => Number(b.es_portada) - Number(a.es_portada) || a.orden - b.orden)
    .flatMap((foto) => {
      const src = resolvePublicMediaUrl(foto.url);
      return src ? [{ id: foto.id, src, alt: foto.descripcion || ficha.nombre }] : [];
    });
  const ubicacion = [ficha.distrito, ficha.provincia].filter(Boolean).join(", ");
  const direccion = ficha.direccion_escrita;

  return (
    <main className="mx-auto flex w-full max-w-[1640px] flex-col lg:px-10 lg:pt-2.5">
      <div className="order-2 relative -mt-3 rounded-t-[24px] bg-white px-4 pt-3.5 sm:px-6 lg:order-1 lg:mt-0 lg:rounded-none lg:bg-transparent lg:px-0 lg:pt-0 lg:pb-3">
        <div className="hidden lg:mb-1 lg:block">
          <VolverExplorar />
        </div>
        <div className="lg:flex lg:items-start lg:justify-between lg:gap-5">
          <div className="flex min-w-0 flex-col gap-1.5 lg:gap-1">
            <h1 className="order-2 text-[clamp(1.35rem,6vw,2.2rem)] leading-[1.08] font-extrabold tracking-[-0.04em] wrap-anywhere lg:order-1 lg:text-[clamp(1.95rem,2.7vw,2.75rem)]">
              {ficha.nombre}
            </h1>
            <div className="order-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] font-semibold text-slate-700 lg:order-2 lg:text-sm">
              {ficha.total_resenas > 0 ? (
                <a
                  href="#resenas"
                  onClick={irAResenas}
                  className="inline-flex items-center gap-1.5 rounded-sm text-[#0B2239] tabular-nums hover:underline focus-visible:outline-2 focus-visible:outline-[#124696] lg:order-2"
                >
                  <Star aria-hidden="true" className="size-4 shrink-0 fill-[#F59E0B] text-[#F59E0B]" />
                  {ficha.rating_promedio.toFixed(1)}{" "}
                  <span>
                    · {ficha.total_resenas} {ficha.total_resenas === 1 ? "reseña" : "reseñas"}
                    <span className="hidden lg:inline">
                      {" "}
                      {ficha.total_resenas === 1 ? "verificada" : "verificadas"}
                    </span>
                  </span>
                </a>
              ) : (
                ficha.acepta_reservas && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700 lg:order-2">
                    Nuevo
                  </span>
                )
              )}
              {ubicacion && (
                <span className="inline-flex min-w-0 items-center gap-1.5 wrap-anywhere">
                  <MapPin aria-hidden="true" className="size-4 shrink-0 text-[#124696]" /> {ubicacion}
                </span>
              )}
              {direccion && (
                <span className="order-3 hidden border-l border-slate-300 pl-3 text-xs font-medium text-slate-600 wrap-anywhere lg:inline">
                  {direccion}
                </span>
              )}
            </div>
          </div>
          <ContactoComplejo ficha={ficha} className="hidden lg:flex lg:shrink-0 lg:self-center" />
        </div>
      </div>

      <div className="order-1 lg:order-2">
        <FichaGaleria fotos={fotos} ficha={ficha} />
      </div>

      <div className="order-3 min-w-0 rounded-b-[24px] bg-white px-4 pb-5 sm:px-6 lg:bg-transparent lg:px-0 lg:pb-0">
        {ficha.acepta_reservas ? (
          <>
            <FichaReserva ficha={ficha} />
            <div className="mt-4 lg:hidden">
              <ContactoComplejo ficha={ficha} />
            </div>
            <div id="resenas" tabIndex={-1} className="scroll-mt-24">
              <FichaResenas
                slug={ficha.slug}
                complejoNombre={ficha.nombre}
                onResenaPublicada={onRefrescarFicha}
              />
            </div>
          </>
        ) : (
          <>
            <div role="status" className="mt-5 rounded-[24px] border border-slate-200 bg-white p-5">
              <p className="font-bold">Complejo temporalmente no disponible</p>
              {ficha.motivo && <p className="mt-1 text-sm text-slate-600">{ficha.motivo}</p>}
            </div>
            <div className="mt-4 lg:hidden">
              <ContactoComplejo ficha={ficha} />
            </div>
          </>
        )}
      </div>
    </main>
  );
}

export function FichaComplejo({ slug }: { slug: string }) {
  const [intento, setIntento] = useState(0);
  const [resultado, setResultado] = useState<{ data?: ComplejoFichaPublica; noEncontrado?: boolean }>();

  useEffect(() => {
    const controller = new AbortController();
    void obtenerFichaComplejo(slug, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResultado({ data });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setResultado({ noEncontrado: error instanceof ApiClientError && error.status === 404 });
        }
      });
    return () => controller.abort();
  }, [slug, intento]);

  return (
    <PublicShell ficha>
      {!resultado ? (
        <FichaSkeleton />
      ) : resultado.data ? (
        <ContenidoFicha
          ficha={resultado.data}
          onRefrescarFicha={() => setIntento((actual) => actual + 1)}
        />
      ) : (
        <main className="mx-auto max-w-[1640px] px-6 py-5 lg:px-10">
          <VolverExplorar />
          <div className="mt-4 rounded-[24px] border border-slate-200 bg-white p-6">
            <h1 className="text-2xl font-bold">
              {resultado.noEncontrado ? "Complejo no encontrado" : "No pudimos cargar el complejo"}
            </h1>
            {!resultado.noEncontrado && (
              <button
                type="button"
                onClick={() => {
                  setResultado(undefined);
                  setIntento(intento + 1);
                }}
                className={`mt-3 min-h-11 rounded-full bg-[#124696] px-4 font-semibold text-white ${MICRO_CLICK}`}
              >
                Reintentar
              </button>
            )}
          </div>
        </main>
      )}
    </PublicShell>
  );
}
