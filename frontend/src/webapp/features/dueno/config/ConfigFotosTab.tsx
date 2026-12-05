"use client";

import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ImagePlus,
  Info,
  Loader2,
  Star,
  Trash2,
} from "lucide-react";
import {
  type ChangeEvent,
  type DragEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { getDuenoComplejoId } from "@/webapp/api/client";
import { getSessionScope } from "@/webapp/api/storage";
import { DUENO_CACHE_KEYS, getDuenoFotos } from "@/webapp/api/dueno";
import {
  deleteDuenoFoto,
  resolvePublicMediaUrl,
  updateDuenoFoto,
  uploadDuenoFoto,
} from "@/webapp/api/duenoConfig";
import type { ReactNode } from "react";
import { useSedeActiva } from "@/webapp/features/dueno/sedes/SedeActivaContext";
import { PlanQuotaBanner, planQuotaError, usePlanQuota } from "./PlanQuotaBanner";
import { useSwrResource } from "@/webapp/api/useSwrResource";
import {
  compressImageForUpload,
  formatFileSizeKb,
} from "@/webapp/features/dueno/config/imageCompression";
import { useSubmitLock } from "@/webapp/hooks/useSubmitLock";
import { useTransientBanner } from "@/webapp/hooks/useTransientBanner";
import { ApiClientError, isAbortError } from "@/webapp/types/api";

export function ConfigFotosTab() {
  const { actualizarResumen } = useSedeActiva();
  const quota = usePlanQuota("LIMITE_PLAN_FOTOS");
  const fotosSwr = useSwrResource(DUENO_CACHE_KEYS.fotos, getDuenoFotos);
  const fotos = fotosSwr.data ?? [];

  const { feedbackBanner, showTransientBanner } = useTransientBanner(5_000);
  const acquireAction = useSubmitLock();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [uploadStage, setUploadStage] = useState<
    "idle" | "optimizing" | "uploading"
  >("idle");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [busyFotoId, setBusyFotoId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<ReactNode>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, []);

  const clearPreviewUrl = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewUrl(null);
  };

  const isBusy = uploadStage !== "idle" || busyFotoId !== null;
  const canUpload = fotosSwr.data !== undefined && !isBusy && !quota?.reached;

  const processSelectedFile = async (rawFile: File) => {
    if (!canUpload) return;

    const release = acquireAction();
    if (!release) {
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setErrorMessage(null);
    setConfirmDeleteId(null);
    setUploadStage("optimizing");

    try {
      const optimized = await compressImageForUpload(rawFile);
      if (controller.signal.aborted) {
        return;
      }

      clearPreviewUrl();
      const tempPreview = URL.createObjectURL(optimized.file);
      previewUrlRef.current = tempPreview;
      setPreviewUrl(tempPreview);
      setUploadStage("uploading");

      const shouldBePortada =
        fotos.length === 0 || !fotos.some((item) => item.es_portada);

      await uploadDuenoFoto(
        {
          file: optimized.file,
          es_portada: shouldBePortada,
          orden: Math.min(32767, fotos.reduce((max, foto) => Math.max(max, foto.orden), -1) + 1),
        }
      );

      void actualizarResumen();
      if (controller.signal.aborted) {
        return;
      }

      showTransientBanner(
        `Foto subida con éxito (${formatFileSizeKb(optimized.compressedBytes)} optimizados).`
      );
    } catch (err: unknown) {
      if (controller.signal.aborted || isAbortError(err)) {
        return;
      }
      if (err instanceof ApiClientError) {
        setErrorMessage(planQuotaError(err) ?? err.message);
      } else if (err instanceof Error) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("No se pudo subir la imagen. Inténtalo nuevamente.");
      }
    } finally {
      release();
      clearPreviewUrl();
      if (!controller.signal.aborted) {
        setUploadStage("idle");
      }
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      void processSelectedFile(file);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (!canUpload) {
      return;
    }
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void processSelectedFile(file);
    }
  };

  const handleMakePortada = async (fotoId: string) => {
    const release = acquireAction();
    if (!release) {
      return;
    }

    setErrorMessage(null);
    setConfirmDeleteId(null);
    setBusyFotoId(fotoId);

    try {
      await updateDuenoFoto(fotoId, { es_portada: true });
      void actualizarResumen();
      showTransientBanner("Foto principal actualizada como portada.");
    } catch (err: unknown) {
      if (isAbortError(err)) {
        return;
      }
      setErrorMessage(
        err instanceof ApiClientError
          ? err.message
          : "No se pudo actualizar la foto de portada."
      );
    } finally {
      release();
      setBusyFotoId(null);
    }
  };

  const handleDeleteConfirmed = async (fotoId: string) => {
    const release = acquireAction();
    if (!release) {
      return;
    }

    setErrorMessage(null);
    setBusyFotoId(fotoId);

    const sede = getDuenoComplejoId();
    const scope = getSessionScope();
    try {
      const deletingCover = fotos.some((foto) => foto.id === fotoId && foto.es_portada);
      const replacement = deletingCover ? fotos.find((foto) => foto.id !== fotoId) : undefined;
      if (replacement) {
        await updateDuenoFoto(replacement.id, { es_portada: true });
        void actualizarResumen();
        if (scope !== getSessionScope() || sede !== getDuenoComplejoId()) return;
      }
      await deleteDuenoFoto(fotoId);
      void actualizarResumen();
      setConfirmDeleteId(null);
      showTransientBanner("Foto eliminada de la galería.");
    } catch (err: unknown) {
      if (isAbortError(err)) {
        return;
      }
      setErrorMessage(
        err instanceof ApiClientError
          ? err.message
          : "No se pudo eliminar la foto seleccionada."
      );
    } finally {
      release();
      setBusyFotoId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3 rounded-2xl border border-[#E5E7EB] bg-white px-4 py-3.5 text-xs leading-relaxed text-[#6B7280] sm:text-sm">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#124696]" />
        <p>
          <strong className="font-semibold text-[#111827]">
            Requisito de publicación:
          </strong>{" "}
          sube al menos 1 foto real de tus canchas. Las imágenes se optimizan
          automáticamente en tu dispositivo para cargar rápido en datos móviles.
        </p>
      </div>

      <PlanQuotaBanner quota={quota} />

      {feedbackBanner && (
        <output className="flex items-center gap-2.5 rounded-2xl border border-[#16A34A]/30 bg-[#DCFCE7] px-4 py-3 text-sm font-semibold text-[#16A34A]">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>{feedbackBanner}</span>
        </output>
      )}

      {(errorMessage || fotosSwr.error) && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-[#DC2626]/30 bg-[#FEF2F2] p-4 text-sm font-medium text-[#DC2626]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMessage ?? fotosSwr.error?.message}</span>
        </div>
      )}

      <section className="rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-[0_1px_3px_rgba(11,34,57,0.04)] sm:p-6">
        <input
          ref={fileInputRef}
          type="file"
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
          onChange={handleFileChange}
          disabled={!canUpload}
          className="sr-only"
          id="complejo-foto-upload"
        />

        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (canUpload) {
              setIsDragging(true);
            }
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`rounded-2xl border-2 border-dashed p-5 text-center transition-colors sm:p-7 ${
            !canUpload
              ? "border-[#E5E7EB] bg-[#F8FAFC] opacity-75"
              : isDragging
                ? "border-[#124696] bg-[#EFF6FF]"
                : "border-[#CBD5E1] bg-[#F8FAFC]/70 hover:border-[#124696]/60 hover:bg-[#F8FAFC]"
          }`}
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EFF6FF] text-[#124696]">
            {uploadStage !== "idle" ? (
              <Loader2 className="h-6 w-6 animate-spin" />
            ) : (
              <Camera className="h-6 w-6" />
            )}
          </div>

          <p className="mt-3 text-sm font-bold text-[#111827] sm:text-base">
            {uploadStage === "optimizing"
              ? "Optimizando imagen para carga rápida..."
              : uploadStage === "uploading"
                ? "Subiendo foto optimizada al servidor..."
                : "+ Subir fotos del complejo"}
          </p>
          <p className="mt-1 text-xs text-[#6B7280]">
            JPG, PNG o WebP · Máx. 5 MB por archivo · Arrastra aquí o toca el
            botón
          </p>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              disabled={!canUpload}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#124696] px-5 py-2.5 text-sm font-bold text-white shadow-2xs transition-colors hover:bg-[#0E3A7D] disabled:cursor-not-allowed disabled:opacity-55"
            >
              <ImagePlus className="h-4 w-4" />
              <span>Seleccionar imagen</span>
            </button>
          </div>
        </div>

        {fotosSwr.isLoading ? (
          <div
            aria-busy="true"
            className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:grid-cols-3 lg:gap-4"
          >
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="aspect-[4/3] animate-pulse rounded-2xl border border-[#E5E7EB] bg-[#F8FAFC]"
              />
            ))}
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:grid-cols-3 lg:gap-4">
            {previewUrl && (
              <div className="relative overflow-hidden rounded-2xl border border-[#124696]/40 bg-[#0B2239]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt="Subiendo vista previa"
                  className="aspect-[4/3] w-full object-cover opacity-55"
                />
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-3 text-center text-xs font-bold text-white">
                  <Loader2 className="h-6 w-6 animate-spin" />
                  <span>Subiendo...</span>
                </div>
              </div>
            )}

            {fotos.map((foto, index) => {
              const resolvedSrc = resolvePublicMediaUrl(foto.url);
              const isCardBusy = busyFotoId === foto.id;
              const isConfirming = confirmDeleteId === foto.id;

              return (
                <article
                  key={foto.id}
                  className="group relative overflow-hidden rounded-2xl border border-[#E5E7EB] bg-[#F8FAFC]"
                >
                  {resolvedSrc ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={resolvedSrc}
                      alt={
                        foto.descripcion?.trim() ||
                        `Foto ${index + 1} del complejo`
                      }
                      loading="lazy"
                      className="aspect-[4/3] w-full object-cover"
                    />
                  ) : (
                    <div className="flex aspect-[4/3] w-full items-center justify-center bg-[#F8FAFC] text-xs text-[#6B7280]">
                      Sin vista previa
                    </div>
                  )}

                  {foto.es_portada && (
                    <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-[#16A34A] px-2.5 py-1 text-[11px] font-bold text-white shadow-xs">
                      <Star className="h-3 w-3 fill-current" />
                      <span>Portada</span>
                    </span>
                  )}

                  {!isConfirming && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setConfirmDeleteId(foto.id)}
                      aria-label="Eliminar foto"
                      className="absolute top-2 right-2 flex min-h-11 min-w-11 items-center justify-center rounded-xl bg-[#DC2626] text-white shadow-xs transition-opacity hover:bg-[#B91C1C] disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}

                  {!foto.es_portada && !isConfirming && (
                    <div className="absolute inset-x-2 bottom-2 flex justify-center">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          void handleMakePortada(foto.id);
                        }}
                        className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-white/95 px-3 py-2 text-xs font-bold text-[#111827] shadow-xs backdrop-blur-xs transition-colors hover:bg-white disabled:opacity-60"
                      >
                        {isCardBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#124696]" />
                        ) : (
                          <span>Hacer portada</span>
                        )}
                      </button>
                    </div>
                  )}

                  {isConfirming && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-[#0B2239]/90 p-3 text-center text-white">
                      <p className="text-xs font-bold">
                        ¿Eliminar esta foto del complejo?
                      </p>
                      <div className="flex w-full items-center justify-center gap-2">
                        <button
                          type="button"
                          disabled={isCardBusy}
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-11 flex-1 rounded-xl border border-white/25 bg-white/10 px-2.5 text-xs font-semibold text-white hover:bg-white/20"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={isCardBusy}
                          onClick={() => {
                            void handleDeleteConfirmed(foto.id);
                          }}
                          className="inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded-xl bg-[#DC2626] px-2.5 text-xs font-bold text-white hover:bg-[#B91C1C] disabled:opacity-65"
                        >
                          {isCardBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <span>Eliminar</span>
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
