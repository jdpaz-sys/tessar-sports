"use client";

import { X, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import {
  mensajeErrorJugador,
  obtenerEvidenciaComprobanteJugador,
  TIPOS_IMAGEN_COMPROBANTE,
} from "@/webapp/api/jugador";
import { MICRO_CLICK } from "./CelebracionDeportiva";

type EstadoImagen = { url: string } | { error: string };

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696]";

export function VisorEvidenciaJugador({
  comprobanteId,
  onClose,
}: {
  comprobanteId: string;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [estado, setEstado] = useState<EstadoImagen>();
  const [intento, setIntento] = useState(0);
  const [ampliado, setAmpliado] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | undefined;

    void obtenerEvidenciaComprobanteJugador(comprobanteId, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        if (
          !(TIPOS_IMAGEN_COMPROBANTE as readonly string[]).includes(blob.type)
        ) {
          setEstado({
            error: "La captura no tiene un formato de imagen compatible.",
          });
          return;
        }
        objectUrl = URL.createObjectURL(blob);
        setEstado({ url: objectUrl });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setEstado({
          error: mensajeErrorJugador(
            err,
            "No pudimos cargar la captura del comprobante."
          ),
        });
      });

    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [comprobanteId, intento]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 m-auto max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-xl overflow-hidden rounded-[24px] bg-white p-0 text-[#0B2239] shadow-2xl backdrop:bg-[#0B2239]/65"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5">
        <h3 id={titleId} className="text-base font-extrabold tracking-tight">
          Comprobante enviado
        </h3>
        <div className="flex items-center gap-1.5">
          {estado && "url" in estado && (
            <button
              type="button"
              aria-pressed={ampliado}
              onClick={() => setAmpliado((prev) => !prev)}
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border border-slate-200 px-3 text-xs font-bold text-[#0B2239] hover:bg-slate-100 ${focus} ${MICRO_CLICK}`}
            >
              {ampliado ? (
                <>
                  <ZoomOut aria-hidden="true" className="size-4" /> Ajustar
                </>
              ) : (
                <>
                  <ZoomIn aria-hidden="true" className="size-4" /> Ampliar
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar visor de comprobante"
            className={`grid size-10 place-items-center rounded-full hover:bg-slate-100 ${focus}`}
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>
      </div>

      <div className="max-h-[calc(92dvh-64px)] overflow-auto bg-[#F8FAFC] p-4">
        {!estado ? (
          <div
            role="status"
            className="mx-auto flex min-h-56 items-center justify-center rounded-2xl bg-slate-200/70 p-6 text-sm font-semibold text-slate-700 motion-safe:animate-pulse"
          >
            Cargando captura privada…
          </div>
        ) : "error" in estado ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 text-center">
            <p role="alert" className="text-sm font-medium text-red-600">
              {estado.error}
            </p>
            <button
              type="button"
              onClick={() => {
                setEstado(undefined);
                setIntento((n) => n + 1);
              }}
              className={`mt-3 inline-flex min-h-11 items-center rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold hover:bg-slate-50 ${focus} ${MICRO_CLICK}`}
            >
              Reintentar
            </button>
          </div>
        ) : (
          /* eslint-disable-next-line @next/next/no-img-element -- Captura autenticada servida mediante Blob URL local. */
          <img
            src={estado.url}
            alt="Captura del comprobante de pago enviado al complejo"
            onError={() =>
              setEstado({
                error: "La imagen no pudo mostrarse en este dispositivo.",
              })
            }
            className={
              ampliado
                ? "mx-auto w-[180%] max-w-none rounded-xl"
                : "mx-auto max-h-[72dvh] max-w-full rounded-xl object-contain shadow-sm"
            }
          />
        )}
      </div>
    </dialog>
  );
}
