"use client";

import { useEffect, useState } from "react";
import { obtenerEvidenciaReserva } from "@/webapp/api/reservasOperacion";
import { DialogoOperativo, aviso, errorOperacion, secundario } from "./reservasUI";

type Imagen = { url: string } | { error: string };

function ImagenComprobante({
  id,
  imagenCargada,
}: {
  id: string;
  imagenCargada: (id: string) => void;
}) {
  const [imagen, setImagen] = useState<Imagen>();
  const [intento, setIntento] = useState(0);
  const [zoom, setZoom] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let url: string | undefined;
    void obtenerEvidenciaReserva(id, controller.signal).then((blob) => {
      if (controller.signal.aborted) return;
      if (!["image/jpeg", "image/png", "image/webp"].includes(blob.type)) {
        setImagen({ error: "El archivo tiene un formato de imagen que no se puede mostrar." });
        return;
      }
      url = URL.createObjectURL(blob);
      setImagen({ url });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        setImagen({ error: errorOperacion(error, "No se pudo cargar la imagen. Intenta nuevamente.") });
      }
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, intento]);

  if (!imagen) {
    return <div role="status" className="mx-auto my-6 min-h-64 w-5/6 animate-pulse rounded-xl bg-slate-200 p-5">Cargando captura…</div>;
  }
  if ("error" in imagen) {
    return (
      <div className="space-y-3 p-4">
        <p role="alert" className={aviso}>{imagen.error}</p>
        <button type="button" className={secundario} onClick={() => { setImagen(undefined); setIntento(intento + 1); }}>Reintentar</button>
      </div>
    );
  }
  return (
    <>
      <div className="sticky top-[77px] z-10 flex justify-center bg-slate-100 p-2">
        <button type="button" className={secundario} aria-pressed={zoom} onClick={() => setZoom(!zoom)}>
          {zoom ? "Ajustar imagen" : "Ampliar imagen"}
        </button>
      </div>
      <div className="overflow-auto bg-slate-100 p-3" tabIndex={zoom ? 0 : undefined} aria-label={zoom ? "Imagen ampliada desplazable" : undefined}>
        {/* eslint-disable-next-line @next/next/no-img-element -- El archivo privado vive en una URL Blob local. */}
        <img src={imagen.url} alt="Captura de pago subida por el jugador" onLoad={() => imagenCargada(id)} onError={() => setImagen({ error: "La captura está dañada o no se puede mostrar." })}
          className={zoom ? "mx-auto w-[200%] max-w-none" : "mx-auto max-h-[74dvh] max-w-full object-contain"} />
      </div>
    </>
  );
}

export function VisorComprobante({
  id,
  cerrar,
  imagenCargada,
}: {
  id: string;
  cerrar: () => void;
  imagenCargada: (id: string) => void;
}) {
  return (
    <DialogoOperativo titulo="Comprobante privado" cerrar={cerrar} amplio>
      <ImagenComprobante key={id} id={id} imagenCargada={imagenCargada} />
    </DialogoOperativo>
  );
}
