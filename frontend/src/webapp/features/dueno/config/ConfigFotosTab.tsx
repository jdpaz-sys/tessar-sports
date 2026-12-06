"use client";

import {
  AlertCircle,
  ArrowUpRight,
  Camera,
  CheckCircle2,
  Eye,
  ImagePlus,
  Info,
  Layers,
  Loader2,
  MapPin,
  ShieldCheck,
  Star,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import {
  type ChangeEvent,
  type DragEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { getDuenoComplejoId } from "@/webapp/api/client";
import { DUENO_CACHE_KEYS, getDuenoFotos } from "@/webapp/api/dueno";
import {
  deleteDuenoFoto,
  resolvePublicMediaUrl,
  updateDuenoFoto,
  uploadDuenoFoto,
} from "@/webapp/api/duenoConfig";
import { rutaComplejoPublico } from "@/webapp/api/publico";
import { getSessionScope } from "@/webapp/api/storage";
import { useSwrResource } from "@/webapp/api/useSwrResource";
import {
  compressImageForUpload,
  formatFileSizeKb,
} from "@/webapp/features/dueno/config/imageCompression";
import { useSedeActiva } from "@/webapp/features/dueno/sedes/SedeActivaContext";
import { CanchaSvg } from "@/webapp/features/publico/CanchaSvg";
import { useSubmitLock } from "@/webapp/hooks/useSubmitLock";
import { useTransientBanner } from "@/webapp/hooks/useTransientBanner";
import { ApiClientError, isAbortError } from "@/webapp/types/api";
import type { DuenoComplejoPerfil } from "@/webapp/types/dueno";
import { PlanQuotaBanner, planQuotaError, usePlanQuota } from "./PlanQuotaBanner";

interface ConfigFotosTabProps {
  complejo?: DuenoComplejoPerfil;
}

export function ConfigFotosTab({ complejo }: ConfigFotosTabProps) {
  const { sedeActiva, actualizarResumen } = useSedeActiva();
  const quota = usePlanQuota("LIMITE_PLAN_FOTOS");
  const fotosSwr = useSwrResource(DUENO_CACHE_KEYS.fotos, getDuenoFotos);
  const fotos = useMemo(() => fotosSwr.data ?? [], [fotosSwr.data]);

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
  const [coverDimensions, setCoverDimensions] = useState<{
    src: string;
    width: number;
    height: number;
  } | null>(null);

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

  const fotosOrdenadas = useMemo(
    () =>
      [...fotos].sort(
        (a, b) => Number(b.es_portada) - Number(a.es_portada) || a.orden - b.orden
      ),
    [fotos]
  );

  const previewFuentes = useMemo(() => {
    const resueltas = fotosOrdenadas
      .map((f) => resolvePublicMediaUrl(f.url))
      .filter((src): src is string => Boolean(src));
    const subiendoComoPortada =
      Boolean(previewUrl) &&
      (fotos.length === 0 || !fotos.some((item) => item.es_portada));
    if (subiendoComoPortada && previewUrl) {
      return [previewUrl, ...resueltas];
    }
    if (previewUrl) {
      return [...resueltas, previewUrl];
    }
    return resueltas;
  }, [fotos, fotosOrdenadas, previewUrl]);

  const portadaSrc = previewFuentes[0] ?? null;
  const secundariasSrc = previewFuentes.slice(1, 3);
  const totalFotosVista = previewFuentes.length;

  const activeDimensions =
    portadaSrc && coverDimensions?.src === portadaSrc ? coverDimensions : null;
  const esPortadaVertical =
    activeDimensions !== null &&
    activeDimensions.height > 0 &&
    activeDimensions.width / activeDimensions.height < 0.95;

  const nombreVista =
    complejo?.nombre?.trim() ||
    sedeActiva?.nombre?.trim() ||
    "Tu complejo deportivo";
  const ubicacionVista =
    [complejo?.distrito?.trim(), complejo?.provincia?.trim()]
      .filter(Boolean)
      .join(", ") || "Distrito, Provincia";
  const slugVista = complejo?.slug?.trim() || sedeActiva?.slug?.trim() || "";
  const publicadoVista = Boolean(complejo?.publicado ?? sedeActiva?.publicado);
  const canchasActivasVista =
    complejo?.checklist_publicacion.canchas_activas ?? 0;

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

      await uploadDuenoFoto({
        file: optimized.file,
        es_portada: shouldBePortada,
        orden: Math.min(
          32767,
          fotos.reduce((max, foto) => Math.max(max, foto.orden), -1) + 1
        ),
      });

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
      const deletingCover = fotos.some(
        (foto) => foto.id === fotoId && foto.es_portada
      );
      const replacement = deletingCover
        ? fotos.find((foto) => foto.id !== fotoId)
        : undefined;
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

      {/* =====================================================================
          VISTA PREVIA EN LA WEB (TIEMPO REAL: /explorar 16:10 + /explorar/[slug])
          ===================================================================== */}
      <section
        aria-labelledby="vista-previa-web-heading"
        className="space-y-4 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-[0_1px_3px_rgba(11,34,57,0.04)] sm:p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#124696]">
                <Eye className="h-4 w-4" aria-hidden="true" />
              </span>
              <h2
                id="vista-previa-web-heading"
                className="text-base font-extrabold tracking-tight text-[#0B2239] sm:text-lg"
              >
                Vista previa en la web
              </h2>
            </div>
            <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
              Revisa cómo lucirá tu foto marcada como{" "}
              <strong className="font-semibold text-[#0B2239]">Portada</strong>{" "}
              en el catálogo público y en la cabecera de tu ficha antes de publicar.
            </p>
          </div>

          {publicadoVista && slugVista && (
            <Link
              href={rutaComplejoPublico(slugVista)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200/90 bg-[#F8FAFC] px-3 py-1.5 text-xs font-bold text-[#124696] transition-colors hover:border-[#124696]/40 hover:bg-[#EFF6FF]"
            >
              <span>Abrir ficha pública</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
        </div>

        {!fotosSwr.isLoading && !portadaSrc && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300/80 bg-amber-50/70 px-4 py-3 text-xs leading-relaxed text-[#0B2239] sm:text-sm">
            <div className="flex min-w-0 flex-1 items-start gap-2.5">
              <AlertCircle
                className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[#F59E0B]"
                aria-hidden="true"
              />
              <p>
                <strong className="font-extrabold">
                  Aún no has subido tu foto de portada.
                </strong>{" "}
                Sube una foto horizontal e iluminada de tu cancha principal para
                reemplazar el lienzo genérico y atraer más reservas.
              </p>
            </div>
            <button
              type="button"
              disabled={!canUpload}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#0B2239] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#124696] disabled:opacity-50"
            >
              <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Subir primera foto</span>
            </button>
          </div>
        )}

        {portadaSrc && esPortadaVertical && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-amber-300/80 bg-amber-50/70 px-4 py-3 text-xs leading-relaxed text-[#0B2239]">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]"
              aria-hidden="true"
            />
            <p>
              <strong className="font-bold">Sugerencia de encuadre:</strong> tu
              portada actual es vertical. En la tarjeta de{" "}
              <code className="rounded bg-white/80 px-1 py-0.5 font-mono text-[11px]">
                /explorar
              </code>{" "}
              se recortará al formato horizontal 16:10; una toma horizontal
              mostrará mejor toda tu cancha.
            </p>
          </div>
        )}

        {portadaSrc && activeDimensions && !esPortadaVertical && (
          <div className="flex items-center gap-2 rounded-2xl border border-[#16A34A]/30 bg-[#DCFCE7]/50 px-3.5 py-2.5 text-xs font-semibold text-[#0B2239]">
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-[#16A34A]"
              aria-hidden="true"
            />
            <span>
              Encuadre horizontal validado: tu portada aprovecha el formato del
              catálogo y de la galería principal.
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* 1. Tarjeta en /explorar (aspect-[16/10]) */}
          <div className="min-w-0 space-y-2 lg:col-span-5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-[#0B2239]">
                Tarjeta en{" "}
                <span className="font-mono text-[#124696]">/explorar</span>
              </span>
              <span className="tabular-nums rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                Encuadre 16:10
              </span>
            </div>

            <div className="overflow-hidden rounded-[22px] bg-white ring-1 ring-slate-200/80 shadow-[0_10px_26px_-14px_rgba(11,34,57,0.14)]">
              <div className="relative isolate aspect-[16/10] overflow-hidden bg-[#F7FAFC]">
                <CanchaSvg className="absolute inset-0 h-full w-full opacity-[0.10]" />
                {portadaSrc && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={portadaSrc}
                    alt={`Vista previa en explorar de ${nombreVista}`}
                    onLoad={(event) => {
                      const { naturalWidth, naturalHeight } = event.currentTarget;
                      if (naturalWidth > 0 && naturalHeight > 0) {
                        setCoverDimensions({
                          src: portadaSrc,
                          width: naturalWidth,
                          height: naturalHeight,
                        });
                      }
                    }}
                    className="h-full w-full object-cover object-center"
                  />
                )}
                <span className="absolute top-3 left-3 inline-flex min-h-7 items-center gap-1 rounded-full bg-white px-2.5 text-xs font-bold text-[#0B2239] shadow-xs">
                  {portadaSrc ? "Portada activa" : "Sin portada"}
                </span>
              </div>

              <div className="space-y-2.5 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-base font-bold text-[#0B2239]">
                    {nombreVista}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-slate-600">
                    <MapPin
                      className="h-3.5 w-3.5 shrink-0 text-[#0B2239]"
                      aria-hidden="true"
                    />
                    <span className="truncate">{ubicacionVista}</span>
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                  <span className="text-[11px] font-semibold text-slate-600">
                    Vista de catálogo público
                  </span>
                  <span className="inline-flex min-h-8 items-center rounded-full bg-[#0B2239] px-3 text-[11px] font-bold text-white">
                    Reservar →
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* 2. Galería en /explorar/[slug] */}
          <div className="min-w-0 space-y-2 lg:col-span-7">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate font-bold text-[#0B2239]">
                Galería en{" "}
                <span className="font-mono text-[#124696]">
                  /explorar/{slugVista || "tu-complejo"}
                </span>
              </span>
              <span className="tabular-nums shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                {totalFotosVista}{" "}
                {totalFotosVista === 1 ? "foto cargada" : "fotos cargadas"}
              </span>
            </div>

            <div className="overflow-hidden rounded-[22px] border border-slate-200/80 bg-[#F8FAFC] p-3">
              {totalFotosVista >= 3 ? (
                <div className="grid aspect-[16/10] grid-cols-12 gap-2.5 sm:aspect-[16/9]">
                  <div className="relative col-span-7 overflow-hidden rounded-[16px] bg-[#0B2239]">
                    <CanchaSvg className="absolute inset-0 size-full opacity-15" />
                    {portadaSrc && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={portadaSrc}
                        alt={`Portada en galería de ${nombreVista}`}
                        className="size-full object-cover object-center"
                      />
                    )}
                    <span className="absolute bottom-2 left-2 rounded-full bg-[#16A34A] px-2 py-0.5 text-[10px] font-bold text-white">
                      Principal
                    </span>
                  </div>
                  <div className="col-span-5 grid grid-rows-2 gap-2.5">
                    {secundariasSrc.map((secSrc, idx) => (
                      <div
                        key={`${secSrc}-${idx}`}
                        className="relative overflow-hidden rounded-[14px] bg-[#0B2239]"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={secSrc}
                          alt={`Foto secundaria ${idx + 2}`}
                          className="size-full object-cover object-center"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ) : totalFotosVista === 2 ? (
                <div className="grid aspect-[16/10] grid-cols-2 gap-2.5 sm:aspect-[16/9]">
                  {[portadaSrc, secundariasSrc[0]].map((src, idx) => (
                    <div
                      key={`${src ?? idx}-${idx}`}
                      className="relative overflow-hidden rounded-[16px] bg-[#0B2239]"
                    >
                      <CanchaSvg className="absolute inset-0 size-full opacity-15" />
                      {src && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={src}
                          alt={`Foto ${idx + 1} en galería`}
                          className="size-full object-cover object-center"
                        />
                      )}
                      {idx === 0 && (
                        <span className="absolute bottom-2 left-2 rounded-full bg-[#16A34A] px-2 py-0.5 text-[10px] font-bold text-white">
                          Portada
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 sm:aspect-[16/9] sm:grid-cols-12">
                  <div className="relative aspect-[1.83] overflow-hidden rounded-[16px] bg-[#0B2239] sm:col-span-7 sm:aspect-auto">
                    <CanchaSvg className="absolute inset-0 size-full opacity-15" />
                    {portadaSrc ? (
                      <>
                        {esPortadaVertical && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={portadaSrc}
                            alt=""
                            aria-hidden="true"
                            className="absolute inset-0 size-full scale-110 object-cover opacity-40 blur-lg"
                          />
                        )}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={portadaSrc}
                          alt={`Portada en ficha de ${nombreVista}`}
                          className={`relative size-full ${
                            esPortadaVertical
                              ? "object-contain object-center"
                              : "object-cover object-center"
                          }`}
                        />
                      </>
                    ) : (
                      <div className="relative flex size-full items-center justify-center p-4 text-center text-xs font-semibold text-slate-300">
                        Aquí se mostrará tu foto principal en la ficha del complejo
                      </div>
                    )}
                  </div>

                  <div className="grid grid-rows-2 gap-2.5 sm:col-span-5">
                    <div className="flex flex-col justify-between rounded-[14px] border border-slate-200/80 bg-white p-3">
                      <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#0B2239]">
                        <Layers
                          className="h-3.5 w-3.5 shrink-0 text-[#124696]"
                          aria-hidden="true"
                        />
                        <span className="truncate">
                          {canchasActivasVista > 0
                            ? `${canchasActivasVista} ${canchasActivasVista === 1 ? "cancha disponible" : "canchas disponibles"}`
                            : "Espacios del complejo"}
                        </span>
                      </div>
                      <p className="text-[11px] leading-snug text-slate-600">
                        Con 1 foto, tu ficha equilibra el diseño con tarjetas de
                        resumen deportivo.
                      </p>
                    </div>

                    <div className="flex flex-col justify-between rounded-[14px] border border-slate-200/80 bg-white p-3">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[#0B2239]">
                        <ShieldCheck
                          className="h-3.5 w-3.5 shrink-0 text-[#16A34A]"
                          aria-hidden="true"
                        />
                        <span className="truncate">Reserva directa con QR</span>
                      </div>
                      <p className="truncate text-[11px] font-medium text-slate-600">
                        {ubicacionVista}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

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
