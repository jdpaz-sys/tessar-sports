"use client";

import {
  AlertCircle,
  Camera,
  Home,
  Lightbulb,
  Loader2,
  Trash2,
  X,
} from "lucide-react";
import { type ReactNode, type ChangeEvent, type FormEvent, useEffect, useRef, useState } from "react";
import {
  createDuenoCancha,
  deleteDuenoCanchaFoto,
  resolvePublicMediaUrl,
  updateDuenoCancha,
  uploadDuenoCanchaFoto,
} from "@/webapp/api/duenoConfig";
import {
  MODALIDAD_GROUPS,
  SUPERFICIE_OPTIONS,
} from "@/webapp/features/dueno/config/configTabs";
import { compressImageForUpload } from "@/webapp/features/dueno/config/imageCompression";
import { useSedeActiva } from "@/webapp/features/dueno/sedes/SedeActivaContext";
import { planQuotaError } from "./PlanQuotaBanner";
import { useSubmitLock } from "@/webapp/hooks/useSubmitLock";
import { ApiClientError, isAbortError } from "@/webapp/types/api";
import type {
  DuenoCanchaItem,
  ModalidadCancha,
  SuperficieCancha,
} from "@/webapp/types/dueno";

interface CanchaFormDrawerProps {
  open: boolean;
  cancha: DuenoCanchaItem | null;
  nextSuggestedOrder: number;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function CanchaFormDrawer({
  open,
  cancha,
  nextSuggestedOrder,
  onClose,
  onSaved,
}: CanchaFormDrawerProps) {
  const isEditing = cancha !== null;

  const { actualizarResumen } = useSedeActiva();
  const [nombre, setNombre] = useState(cancha?.nombre ?? "");
  const [modalidad, setModalidad] = useState<ModalidadCancha>(
    cancha?.modalidad ?? "7v7"
  );
  const [superficie, setSuperficie] = useState<SuperficieCancha>(
    cancha?.superficie ?? "SINTETICO"
  );
  const [iluminacion, setIluminacion] = useState<boolean>(
    cancha?.iluminacion ?? true
  );
  const [techada, setTechada] = useState<boolean>(cancha?.techada ?? false);

  const [createdCancha, setCreatedCancha] = useState<DuenoCanchaItem | null>(null);
  const savedCancha = cancha ?? createdCancha;

  const [pendingPhotoFile, setPendingPhotoFile] = useState<File | null>(null);
  const [localPhotoPreview, setLocalPhotoPreview] = useState<string | null>(
    null
  );
  const [removeExistingPhoto, setRemoveExistingPhoto] = useState(false);

  const [optimizingPhoto, setOptimizingPhoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<ReactNode>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const acquireSubmit = useSubmitLock();
  const abortRef = useRef<AbortController | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const photoJobRef = useRef<AbortController | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const revokePreview = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      photoJobRef.current?.abort();
      revokePreview();
    };
  }, []);

  useEffect(() => {
    if (!open) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting && !optimizingPhoto) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose, submitting, optimizingPhoto]);

  if (!open) {
    return null;
  }

  const handleSelectPhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const raw = event.target.files?.[0];
    if (!raw || photoJobRef.current || submitting) {
      return;
    }
    const job = new AbortController();
    photoJobRef.current = job;
    setErrorMsg(null);
    setOptimizingPhoto(true);
    try {
      const compressed = await compressImageForUpload(raw);
      if (job.signal.aborted) return;
      revokePreview();
      const nextUrl = URL.createObjectURL(compressed.file);
      previewUrlRef.current = nextUrl;
      setLocalPhotoPreview(nextUrl);
      setPendingPhotoFile(compressed.file);
      setRemoveExistingPhoto(false);
    } catch (err: unknown) {
      if (job.signal.aborted) return;
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "No se pudo procesar la foto de la cancha."
      );
    } finally {
      photoJobRef.current = null;
      if (!job.signal.aborted) setOptimizingPhoto(false);
      if (photoInputRef.current) {
        photoInputRef.current.value = "";
      }
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (photoJobRef.current) return;
    const cleanNombre = nombre.trim();
    if (cleanNombre.length < 1 || cleanNombre.length > 100) {
      setFieldErrors({
        nombre: "Ingresa un nombre entre 1 y 100 caracteres (ej. Cancha 1).",
      });
      return;
    }

    const release = acquireSubmit();
    if (!release) {
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSubmitting(true);
    setErrorMsg(null);
    setFieldErrors({});

    try {
      const details = { nombre: cleanNombre, modalidad, superficie, iluminacion, techada };
      const saved = savedCancha
        ? await updateDuenoCancha(savedCancha.id, details)
        : await createDuenoCancha({
            ...details,
            orden: nextSuggestedOrder,
            activa: true,
          });

      void actualizarResumen();

      if (!savedCancha && !controller.signal.aborted) {
        setCreatedCancha(saved);
      }

      if (controller.signal.aborted) {
        return;
      }

      if (pendingPhotoFile) {
        await uploadDuenoCanchaFoto(
          saved.id,
          pendingPhotoFile,
          controller.signal
        );
      } else if (removeExistingPhoto && saved.foto_url) {
        await deleteDuenoCanchaFoto(saved.id, controller.signal);
      }

      if (pendingPhotoFile || removeExistingPhoto) void actualizarResumen();
      if (controller.signal.aborted) {
        return;
      }

      onSaved(
        isEditing
          ? `Cancha "${cleanNombre}" actualizada correctamente.`
          : `Cancha "${cleanNombre}" creada y activa.`
      );
      onClose();
    } catch (err: unknown) {
      if (controller.signal.aborted || isAbortError(err)) {
        return;
      }
      if (err instanceof ApiClientError) {
        setFieldErrors(err.details);
        setErrorMsg(planQuotaError(err) ?? err.message);
      } else {
        setErrorMsg("No se pudo guardar la cancha. Verifica tu conexión.");
      }
    } finally {
      release();
      if (!controller.signal.aborted) {
        setSubmitting(false);
      }
    }
  };

  const currentPhotoSrc =
    localPhotoPreview ??
    (!removeExistingPhoto ? resolvePublicMediaUrl(savedCancha?.foto_url) : null);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cancha-drawer-title"
      className="fixed inset-0 z-50 flex items-end justify-center lg:items-stretch lg:justify-end"
    >
      <div
        aria-hidden="true"
        onClick={() => {
          if (!submitting && !optimizingPhoto) {
            onClose();
          }
        }}
        className="fixed inset-0 bg-[#0B2239]/55 backdrop-blur-[2px]"
      />

      <div className="relative z-10 flex max-h-[90dvh] w-full flex-col overflow-y-auto rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:p-6 lg:h-full lg:max-h-none lg:max-w-md lg:rounded-none lg:rounded-l-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-[#E5E7EB] pb-4">
          <h2
            id="cancha-drawer-title"
            className="text-lg font-bold text-[#111827]"
          >
            {isEditing ? "Editar cancha" : "Nueva cancha"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting || optimizingPhoto}
            aria-label="Cerrar panel"
            className="flex min-h-11 min-w-11 items-center justify-center rounded-xl text-[#6B7280] transition-colors hover:bg-[#F8FAFC] hover:text-[#111827] disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-5">
          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] p-3.5 text-xs font-medium text-[#DC2626]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="cancha-nombre"
              className="mb-1.5 block text-xs font-semibold text-[#111827]"
            >
              Nombre de la cancha
            </label>
            <input
              id="cancha-nombre"
              type="text"
              maxLength={100}
              required
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              disabled={submitting}
              placeholder="Ej. Cancha 1 — Principal"
              className="min-h-11 w-full min-w-0 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 text-base md:text-sm text-[#111827] placeholder:text-[#6B7280] focus:border-[#124696] focus:bg-white focus:ring-2 focus:ring-[#124696]/15 focus:outline-none"
            />
            {fieldErrors.nombre && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">
                {fieldErrors.nombre}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="cancha-modalidad" className="mb-2 block text-xs font-semibold text-[#111827]">
              Formato de juego
            </label>
            <select
              id="cancha-modalidad"
              value={modalidad}
              onChange={(event) => setModalidad(event.target.value as ModalidadCancha)}
              disabled={submitting}
              className="min-h-11 w-full min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3 text-base md:text-sm text-[#0B2239]"
            >
              {MODALIDAD_GROUPS.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.options.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </optgroup>
              ))}
            </select>
            {fieldErrors.modalidad && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">
                {fieldErrors.modalidad}
              </p>
            )}
          </div>

          <div>
            <span className="mb-2 block text-xs font-semibold text-[#111827]">
              Superficie
            </span>
            <div className="flex flex-wrap gap-2">
              {SUPERFICIE_OPTIONS.map((opt) => {
                const selected = superficie === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={submitting}
                    onClick={() => setSuperficie(opt.value)}
                    aria-pressed={selected}
                    className={`min-h-11 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors ${
                      selected
                        ? "border-[#16A34A] bg-[#DCFCE7] text-[#16A34A]"
                        : "border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#F8FAFC]"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5 rounded-2xl border border-[#E5E7EB] bg-[#F8FAFC] p-3.5">
            <button
              type="button"
              role="switch"
              aria-checked={iluminacion}
              disabled={submitting}
              onClick={() => setIluminacion((prev) => !prev)}
              className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-1 text-left"
            >
              <span className="flex items-center gap-2.5 text-sm font-semibold text-[#111827]">
                <Lightbulb className="h-4 w-4 text-[#124696]" />
                <span>Iluminación LED</span>
              </span>
              <span
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  iluminacion ? "bg-[#16A34A]" : "bg-[#CBD5E1]"
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                    iluminacion ? "translate-x-5" : "translate-x-0.5"
                  }`}
                />
              </span>
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={techada}
              disabled={submitting}
              onClick={() => setTechada((prev) => !prev)}
              className="flex min-h-11 w-full items-center justify-between gap-3 border-t border-[#E5E7EB] pt-2.5 px-1 text-left"
            >
              <span className="flex items-center gap-2.5 text-sm font-semibold text-[#111827]">
                <Home className="h-4 w-4 text-[#124696]" />
                <span>Techada</span>
              </span>
              <span
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  techada ? "bg-[#16A34A]" : "bg-[#CBD5E1]"
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                    techada ? "translate-x-5" : "translate-x-0.5"
                  }`}
                />
              </span>
            </button>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-semibold text-[#111827]">
              Foto referencial de la cancha (opcional)
            </span>
            <input
              ref={photoInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              onChange={handleSelectPhoto}
              disabled={submitting || optimizingPhoto}
              className="sr-only"
            />
            {currentPhotoSrc ? (
              <div className="relative overflow-hidden rounded-xl border border-[#E5E7EB]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={currentPhotoSrc}
                  alt="Vista previa de cancha"
                  className="aspect-[16/9] w-full object-cover"
                />
                <div className="absolute right-2 bottom-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() => photoInputRef.current?.click()}
                    disabled={submitting || optimizingPhoto}
                    className="min-h-11 rounded-xl bg-white/95 px-3 text-xs font-bold text-[#111827] shadow-xs"
                  >
                    Cambiar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      revokePreview();
                      setLocalPhotoPreview(null);
                      setPendingPhotoFile(null);
                      setRemoveExistingPhoto(true);
                    }}
                    disabled={submitting || optimizingPhoto}
                    aria-label="Quitar foto de cancha"
                    className="flex min-h-11 min-w-11 items-center justify-center rounded-xl bg-[#DC2626] text-white shadow-xs"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                disabled={submitting || optimizingPhoto}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-3 text-xs font-semibold text-[#6B7280] hover:border-[#124696] hover:text-[#124696]"
              >
                {optimizingPhoto ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[#124696]" />
                ) : (
                  <Camera className="h-4 w-4" />
                )}
                <span>
                  {optimizingPhoto
                    ? "Optimizando imagen..."
                    : "Subir foto de esta cancha (JPG, PNG o WebP)"}
                </span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 border-t border-[#E5E7EB] pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting || optimizingPhoto}
              className="min-h-11 flex-1 rounded-xl border border-[#E5E7EB] bg-white px-4 py-2.5 text-sm font-semibold text-[#111827] transition-colors hover:bg-[#F8FAFC] disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || optimizingPhoto}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#124696] px-4 py-2.5 text-sm font-bold text-white shadow-2xs transition-colors hover:bg-[#0E3A7D] disabled:opacity-65"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{submitting ? "Guardando..." : "Guardar cancha"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
