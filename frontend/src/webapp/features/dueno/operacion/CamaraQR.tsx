"use client";

import { Camera, Pause, SwitchCamera } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { aviso, primario, secundario } from "./reservasUI";

function errorCamara(error: unknown): string {
  if (error instanceof DOMException) {
    switch (error.name) {
      case "NotAllowedError":
      case "SecurityError":
        return "El navegador bloqueó la cámara. Habilita el permiso del sitio o usa el código manual.";
      case "NotFoundError":
      case "OverconstrainedError":
        return "No encontramos una cámara disponible. Prueba con la otra cámara o usa el código manual.";
      case "NotReadableError":
      case "AbortError":
        return "La cámara está ocupada o se desconectó. Ciérrala en otras aplicaciones y reintenta.";
    }
  }
  return "No se pudo iniciar el escaneo. Reintenta o usa el código manual.";
}

async function solicitarCamara(frontal: boolean, signal: AbortSignal) {
  const preferida = frontal ? "user" : "environment";
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { exact: preferida }, width: { ideal: 1280 } },
    });
  } catch (error) {
    if (!(error instanceof DOMException) || !["NotFoundError", "OverconstrainedError"].includes(error.name)) {
      throw error;
    }
    signal.throwIfAborted();
    return navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: preferida }, width: { ideal: 1280 } },
    });
  }
}

export function CamaraQR({ detectar, bloqueada = false }: {
  detectar: (codigo: string) => void;
  bloqueada?: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [activa, setActiva] = useState(true);
  const [lista, setLista] = useState(false);
  const [frontal, setFrontal] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const elemento = video.current;
    if (!activa || bloqueada || !elemento) return;

    const apertura = new AbortController();
    let stream: MediaStream | undefined;
    let frame = 0;
    let ultimaLectura = -Infinity;

    function detener() {
      apertura.abort();
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((track) => track.stop());
      if (elemento) elemento.srcObject = null;
    }

    function pausar() {
      detener();
      setActiva(false);
      setLista(false);
    }

    const alOcultar = () => { if (document.hidden) pausar(); };
    const alDesconectar = () => {
      pausar();
      setError("La cámara se desconectó. Vuelve a activarla o usa el código manual.");
    };
    document.addEventListener("visibilitychange", alOcultar);
    window.addEventListener("pagehide", pausar);

    async function iniciar(preview: HTMLVideoElement) {
      try {
        if (document.hidden) { pausar(); return; }
        if (!window.isSecureContext) {
          setError("La cámara requiere HTTPS. Abre la versión segura del sitio o usa el código manual.");
          pausar();
          return;
        }
        if (!navigator.mediaDevices?.getUserMedia) {
          setError("Este navegador no ofrece acceso a la cámara. Usa el código manual.");
          pausar();
          return;
        }

        const nuevoStream = await solicitarCamara(frontal, apertura.signal);

        if (apertura.signal.aborted) {
          nuevoStream.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = nuevoStream;
        stream.getVideoTracks().forEach((track) => track.addEventListener("ended", alDesconectar, { once: true }));
        preview.srcObject = stream;
        await preview.play();
        if (apertura.signal.aborted) return;
        const { default: leerQR } = await import("jsqr");
        if (apertura.signal.aborted) return;
        setLista(true);

        const lienzo = document.createElement("canvas");
        const contexto = lienzo.getContext("2d", { willReadFrequently: true });
        if (!contexto) throw new Error("Vista de cámara no disponible.");

        function leer(tiempo: number) {
          if (apertura.signal.aborted || !contexto) return;
          if (tiempo - ultimaLectura >= 150 && preview.readyState >= 2 && preview.videoWidth && preview.videoHeight) {
            ultimaLectura = tiempo;
            const escala = Math.min(1, 640 / Math.max(preview.videoWidth, preview.videoHeight));
            const ancho = Math.round(preview.videoWidth * escala);
            const alto = Math.round(preview.videoHeight * escala);
            if (lienzo.width !== ancho) lienzo.width = ancho;
            if (lienzo.height !== alto) lienzo.height = alto;
            contexto.drawImage(preview, 0, 0, ancho, alto);
            const { data } = contexto.getImageData(0, 0, ancho, alto);
            const codigo = leerQR(data, ancho, alto)?.data.trim();
            if (codigo) {
              pausar();
              detectar(codigo);
              return;
            }
          }
          frame = requestAnimationFrame(leer);
        }
        frame = requestAnimationFrame(leer);
      } catch (err) {
        if (!apertura.signal.aborted) {
          setError(errorCamara(err));
          pausar();
        }
      }
    }

    queueMicrotask(() => {
      if (!apertura.signal.aborted) void iniciar(elemento);
    });
    return () => {
      document.removeEventListener("visibilitychange", alOcultar);
      window.removeEventListener("pagehide", pausar);
      stream?.getVideoTracks().forEach((track) => track.removeEventListener("ended", alDesconectar));
      detener();
    };
  }, [activa, bloqueada, detectar, frontal]);

  return (
    <div className="space-y-3">
      <div className="relative grid h-56 place-items-center overflow-hidden rounded-xl bg-[#0B2239] sm:h-72">
        <video ref={video} muted playsInline className="absolute inset-0 size-full object-contain" aria-hidden="true" />
        <div aria-hidden="true" className="absolute size-36 rounded-2xl border-2 border-white/95 sm:size-44" />
        {!(activa && lista) && (
          <div role="status" className="relative rounded-xl bg-[#0B2239] px-3 py-2 text-center text-sm font-bold text-white">
            {activa && !bloqueada ? "Abriendo cámara…" : "Cámara apagada"}
          </div>
        )}
      </div>
      {error && <p role="alert" className={aviso}>{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={activa ? secundario : primario} disabled={bloqueada} onClick={() => {
          setError("");
          setLista(false);
          setActiva(!activa);
        }}>
          {activa ? <Pause className="size-4" aria-hidden="true" /> : <Camera className="size-4" aria-hidden="true" />}
          {activa ? "Pausar cámara" : "Activar cámara"}
        </button>
        <button type="button" className={secundario} disabled={bloqueada} onClick={() => {
          setError("");
          setLista(false);
          setFrontal(!frontal);
          setActiva(true);
        }}>
          <SwitchCamera className="size-4" aria-hidden="true" /> Cambiar cámara
        </button>
      </div>
    </div>
  );
}
