"use client";

import {
  AlertCircle,
  CheckCircle2,
  CircleHelp,
  ExternalLink,
  LocateFixed,
  Loader2,
  MapPin,
  X,
} from "lucide-react";
import dynamic from "next/dynamic";
import { type ClipboardEvent, type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useSedeActiva } from "@/webapp/features/dueno/sedes/SedeActivaContext";
import { updateDuenoComplejo } from "@/webapp/api/duenoConfig";
import { useSubmitLock } from "@/webapp/hooks/useSubmitLock";
import { useTransientBanner } from "@/webapp/hooks/useTransientBanner";
import { ApiClientError, isAbortError } from "@/webapp/types/api";
import type { DuenoComplejoPerfil } from "@/webapp/types/dueno";

import { hasLocation, isInPeru, parseCoordinate, parsePastedCoordinates } from "./coordsParser";
import { type GpsReading, pickBetterPosition } from "./geolocationRefine";

const HUACHO = { lat: -11.1067, lng: -77.605 };

const UI_COOKIE_NAME = "fdb_ui_ubicacion_tip";
const GPS_SAMPLE_WINDOW_MS = 6_000;
const GPS_UNAVAILABLE_MESSAGE =
  "No pudimos obtener tu ubicación GPS. Puedes arrastrar el pin en el mapa o ingresar Latitud y Longitud manualmente.";

function getUiCookie(name: string): string | null {
  try {
    const entry = document.cookie
      .split("; ")
      .find((row) => row.startsWith(`${name}=`));
    return entry ? entry.split("=").slice(1).join("=") : null;
  } catch {
    return null;
  }
}

function setUiCookie(name: string, value: string): void {
  try {
    document.cookie = `${name}=${value}; path=/; max-age=31536000; SameSite=Lax`;
  } catch {
    // Sin Web Storage disponible; se ignora silenciosamente.
  }
}

function locationFields(complejo: DuenoComplejoPerfil) {
  const { lat, lng } = complejo;
  const configured = hasLocation(lat, lng);
  return {
    lat: configured ? lat?.toFixed(6) ?? "" : "",
    lng: configured ? lng?.toFixed(6) ?? "" : "",
    departamento: complejo.departamento || "Lima",
    provincia: complejo.provincia || "Huaura",
    distrito: complejo.distrito || "Huacho",
    direccion: complejo.direccion_escrita ?? "",
    referencias: complejo.referencias ?? "",
  };
}

const UbicacionMapPicker = dynamic(() => import("./UbicacionMapPicker"), {
  ssr: false,
  loading: () => (
    <div
      aria-busy="true"
      className="flex h-[260px] w-full animate-pulse flex-col items-center justify-center gap-2 bg-[#F8FAFC] text-xs font-semibold text-[#6B7280] sm:h-[320px] lg:h-[340px]"
    >
      <MapPin className="h-6 w-6 text-[#124696]" />
      <span>Cargando mapa interactivo...</span>
    </div>
  ),
});

interface ConfigUbicacionTabProps {
  complejo: DuenoComplejoPerfil;
}

export function ConfigUbicacionTab({ complejo }: ConfigUbicacionTabProps) {
  const { actualizarResumen } = useSedeActiva();
  const [server, setServer] = useState(complejo);
  const [fields, setFields] = useState(() => locationFields(complejo));
  const [pasted, setPasted] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState(0);
  const stopGpsRef = useRef<(() => void) | null>(null);
  const { lat: latStr, lng: lngStr, departamento, provincia, distrito, direccion, referencias } = fields;

  const baseline = locationFields(server);
  const isDirty = Object.keys(baseline).some((key) => {
    const field = key as keyof typeof baseline;
    return fields[field].trim() !== baseline[field].trim();
  });

  if (server !== complejo) {
    setServer(complejo);
    if (!isDirty) {
      setFields(locationFields(complejo));
      setPasted(null);
    }
  }

  const lat = parseCoordinate(latStr, 90);
  const lng = parseCoordinate(lngStr, 180);
  const pin = lat !== null && lng !== null && hasLocation(lat, lng) ? { lat, lng } : null;
  const mapCenter = pin ?? HUACHO;
  const outsidePeru = pin !== null && !isInPeru(pin);
  const pastedResult = pasted?.trim() ? parsePastedCoordinates(pasted) : null;
  const coordinateText = pin ? `${pin.lat.toFixed(6)}, ${pin.lng.toFixed(6)}` : "";

  const [locating, setLocating] = useState(false);
  const [geoWarning, setGeoWarning] = useState<string | null>(null);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [gpsUndo, setGpsUndo] = useState<Pick<typeof fields, "lat" | "lng"> | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const { feedbackBanner, showTransientBanner } = useTransientBanner(5_000);
  const acquireLock = useSubmitLock();
  const abortRef = useRef<AbortController | null>(null);
  const [showRecommendation, setShowRecommendation] = useState(false);
  const recommendationGuard = useRef(false);
  const recommendationDialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      stopGpsRef.current?.();
    };
  }, []);

  useEffect(() => {
    if (!showRecommendation) return;
    const dialog = recommendationDialog.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, [showRecommendation]);

  const dismissRecommendation = () => {
    recommendationDialog.current?.close();
    setShowRecommendation(false);
    setUiCookie(UI_COOKIE_NAME, "dismissed");
  };

  useEffect(() => {
    if (recommendationGuard.current) return;
    recommendationGuard.current = true;

    const value = getUiCookie(UI_COOKIE_NAME);
    let show = false;
    let next: string | null = value;

    if (value === null || value === "0") {
      show = true;
      next = "1";
    } else if (value === "1") {
      show = true;
      next = "2";
    }

    setShowRecommendation(show);
    if (next !== null && next !== value) {
      setUiCookie(UI_COOKIE_NAME, next);
    }
  }, []);

  const applyCoordinates = useCallback((lat: number, lng: number) => {
    setFields((prev) => ({ ...prev, lat: lat.toFixed(6), lng: lng.toFixed(6) }));
    setFieldErrors((prev) => ({ ...prev, lat: "", lng: "" }));
  }, []);

  const cancelGps = useCallback(() => {
    stopGpsRef.current?.();
    setLocating(false);
    setGeoWarning(null);
    setGpsAccuracy(null);
    setGpsUndo(null);
  }, []);

  const handleMapPick = useCallback((lat: number, lng: number) => {
    if (!saving) {
      cancelGps();
      setPasted(null);
      applyCoordinates(lat, lng);
    }
  }, [saving, applyCoordinates, cancelGps]);

  const handlePasted = (value: string) => {
    cancelGps();
    setPasted(value);
    const result = parsePastedCoordinates(value);
    if (result.status === "valid") {
      applyCoordinates(result.coordinates.lat, result.coordinates.lng);
      setFocusRequest((request) => request + 1);
    }
  };

  const pasteCoordinates = (event: ClipboardEvent<HTMLInputElement>) => {
    const value = event.clipboardData.getData("text").trim();
    if (parsePastedCoordinates(value).status !== "invalid") {
      event.preventDefault();
      handlePasted(value);
    }
  };

  const editCoordinate = (name: "lat" | "lng", value: string) => {
    cancelGps();
    setPasted(null);
    setFields((prev) => ({ ...prev, [name]: value }));
  };

  const handleUseCurrentLocation = () => {
    cancelGps();

    if (
      typeof window === "undefined" ||
      typeof navigator === "undefined" ||
      !("geolocation" in navigator)
    ) {
      setGeoWarning(
        "Tu navegador no dispone de GPS automático. Arrastra el pin en el mapa o ingresa Latitud y Longitud manualmente."
      );
      return;
    }

    if (!window.isSecureContext) {
      setGeoWarning(
        "La geolocalización automática requiere conexión HTTPS segura (no disponible en red local HTTP). Arrastra el pin en el mapa o escribe las coordenadas manualmente."
      );
      return;
    }

    const geolocation = navigator.geolocation;
    const previousCoordinates = { lat: latStr, lng: lngStr };
    let best: GpsReading | null = null;
    let watchId: number | undefined;

    const stop = () => {
      stopGpsRef.current = null;
      window.clearTimeout(timerId);
      if (watchId !== undefined) geolocation.clearWatch(watchId);
    };
    const finish = () => {
      if (stopGpsRef.current !== stop) return;
      stop();
      setLocating(false);
      if (best === null) setGeoWarning(GPS_UNAVAILABLE_MESSAGE);
    };

    const timerId = window.setTimeout(finish, GPS_SAMPLE_WINDOW_MS);
    stopGpsRef.current = stop;
    setLocating(true);
    try {
      watchId = geolocation.watchPosition(
        ({ coords }) => {
          if (stopGpsRef.current !== stop) return;
          const next = pickBetterPosition(best, coords);
          if (next === null || next === best) return;

          best = next;
          setPasted(null);
          applyCoordinates(next.latitude, next.longitude);
          setFocusRequest((current) => current + 1);
          setGpsAccuracy(next.accuracy);
          setGpsUndo(next.accuracy > 300 ? previousCoordinates : null);
          if (next.accuracy <= 20) finish();
        },
        (error) => {
          if (error.code === error.PERMISSION_DENIED) finish();
        },
        { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 }
      );
      if (stopGpsRef.current !== stop) geolocation.clearWatch(watchId);
    } catch {
      finish();
    }
  };

  const undoGps = () => {
    if (gpsUndo === null) return;
    cancelGps();
    setFields((prev) => ({ ...prev, ...gpsUndo }));
    setFocusRequest((current) => current + 1);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    const coordinatesChanged = latStr.trim() !== baseline.lat || lngStr.trim() !== baseline.lng;

    if (coordinatesChanged) {
      if (lat === null) {
        nextErrors.lat = "Ingresa una latitud válida entre -90 y 90.";
      }
      if (lng === null) {
        nextErrors.lng = "Ingresa una longitud válida entre -180 y 180.";
      }
      if (lat === 0 && lng === 0) {
        nextErrors.lat = "Selecciona el punto de ingreso del complejo.";
      }
    }
    if (departamento.trim().length < 2 || departamento.trim().length > 60) {
      nextErrors.departamento = "El departamento debe tener entre 2 y 60 caracteres.";
    }
    if (provincia.trim().length < 2 || provincia.trim().length > 60) {
      nextErrors.provincia = "La provincia debe tener entre 2 y 60 caracteres.";
    }
    if (distrito.trim().length < 2 || distrito.trim().length > 80) {
      nextErrors.distrito = "El distrito debe tener entre 2 y 80 caracteres.";
    }
    if (!direccion.trim() || direccion.trim().length > 255) {
      nextErrors.direccion_escrita =
        "Ingresa la dirección referencial del complejo (máx. 255 caracteres).";
    }
    if (referencias.trim().length > 150) {
      nextErrors.referencias =
        "Las referencias no pueden superar los 150 caracteres.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setErrorMsg("Corrige los datos de ubicación antes de guardar.");
      return;
    }

    const release = acquireLock();
    if (!release) {
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    stopGpsRef.current?.();
    setLocating(false);
    setSaving(true);
    setErrorMsg(null);
    setFieldErrors({});

    try {
      const saved = await updateDuenoComplejo(
        {
          departamento: departamento.trim(),
          provincia: provincia.trim(),
          distrito: distrito.trim(),
          direccion_escrita: direccion.trim(),
          referencias: referencias.trim(),
          ...(coordinatesChanged && pin ? pin : {}),
        }
      );
      if (controller.signal.aborted) {
        return;
      }
      void actualizarResumen();
      setFields(locationFields(saved));
      setPasted(null);
      cancelGps();
      showTransientBanner(coordinatesChanged ? "Ubicación GPS y dirección guardadas con éxito." : "Dirección guardada con éxito.");
    } catch (err: unknown) {
      if (controller.signal.aborted || isAbortError(err)) {
        return;
      }
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
        setFieldErrors(err.details);
      } else {
        setErrorMsg("No se pudo guardar la ubicación. Inténtalo de nuevo.");
      }
    } finally {
      release();
      if (!controller.signal.aborted) {
        setSaving(false);
      }
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {showRecommendation && (
        <dialog
          ref={recommendationDialog}
          aria-labelledby="cfg-location-tip-title"
          aria-describedby="cfg-location-tip-description"
          onCancel={(event) => {
            event.preventDefault();
            dismissRecommendation();
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget) dismissRecommendation();
          }}
          className="fixed inset-0 z-[1000] m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-[#E5E7EB] bg-[#FFFFFF] p-0 text-[#111827] shadow-xl backdrop:bg-[#0B2239]/50 backdrop:backdrop-blur-[2px]"
        >
          <div className="space-y-3 p-5">
            <div className="flex items-center gap-2.5">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[#124696]">
                <MapPin aria-hidden="true" className="size-5" />
              </span>
              <h2 id="cfg-location-tip-title" className="text-base font-bold">
                Consejo para una ubicación exacta
              </h2>
              <button
                type="button"
                aria-label="Cerrar recomendación"
                onClick={dismissRecommendation}
                className="-mr-1 ml-auto inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#0B2239]/5"
              >
                <X aria-hidden="true" className="size-5" />
              </button>
            </div>
            <p id="cfg-location-tip-description" className="text-sm leading-relaxed">
              Usa el GPS de tu celular o copia las coordenadas de la entrada desde la vista Satélite de Google Maps. En una PC con VPN activa, la ubicación automática puede ser inexacta.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={dismissRecommendation}
                className="min-h-11 rounded-xl bg-[#124696] px-4 text-sm font-bold text-white"
              >
                Entendido
              </button>
            </div>
          </div>
        </dialog>
      )}
      {feedbackBanner && (
        <output className="flex items-center gap-2.5 rounded-2xl border border-[#16A34A]/30 bg-[#DCFCE7] px-4 py-3 text-sm font-semibold text-[#16A34A]">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>{feedbackBanner}</span>
        </output>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-[#FECDD3] bg-[#FFF1F2] p-4 text-sm font-semibold text-[#DC2626]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        <section className="space-y-4 rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-[0_1px_3px_rgba(11,34,57,0.04)] sm:p-6 lg:col-span-5">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[#111827]">1. Dirección de tu complejo</h2>
            <p className="text-sm text-[#6B7280]">
              Empieza completando tu dirección para ubicar tu zona y distrito en el catálogo.
            </p>
          </div>

          <div>
            <label
              htmlFor="cfg-departamento"
              className="mb-1.5 block text-xs font-semibold text-[#111827]"
            >
              Departamento
            </label>
            <input
              id="cfg-departamento"
              type="text"
              maxLength={60}
              value={departamento}
              onChange={(e) => setFields((prev) => ({ ...prev, departamento: e.target.value }))}
              disabled={saving}
              className="min-h-11 w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 text-base text-[#111827] focus:border-[#124696] focus:bg-white focus:ring-2 focus:ring-[#124696]/15 focus:outline-none md:text-sm"
            />
            {fieldErrors.departamento && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">
                {fieldErrors.departamento}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-1">
            <div>
              <label
                htmlFor="cfg-provincia"
                className="mb-1.5 block text-xs font-semibold text-[#111827]"
              >
                Provincia
              </label>
              <input
                id="cfg-provincia"
                type="text"
                maxLength={60}
                value={provincia}
                onChange={(e) => setFields((prev) => ({ ...prev, provincia: e.target.value }))}
                disabled={saving}
                className="min-h-11 w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 text-base text-[#111827] focus:border-[#124696] focus:bg-white focus:ring-2 focus:ring-[#124696]/15 focus:outline-none md:text-sm"
              />
              {fieldErrors.provincia && (
                <p className="mt-1 text-xs font-medium text-[#DC2626]">
                  {fieldErrors.provincia}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="cfg-distrito"
                className="mb-1.5 block text-xs font-semibold text-[#111827]"
              >
                Distrito
              </label>
              <input
                id="cfg-distrito"
                type="text"
                maxLength={80}
                value={distrito}
                onChange={(e) => setFields((prev) => ({ ...prev, distrito: e.target.value }))}
                disabled={saving}
                className="min-h-11 w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 text-base text-[#111827] focus:border-[#124696] focus:bg-white focus:ring-2 focus:ring-[#124696]/15 focus:outline-none md:text-sm"
              />
              {fieldErrors.distrito && (
                <p className="mt-1 text-xs font-medium text-[#DC2626]">
                  {fieldErrors.distrito}
                </p>
              )}
            </div>
          </div>

          <div>
            <label
              htmlFor="cfg-direccion"
              className="mb-1.5 block text-xs font-semibold text-[#111827]"
            >
              Dirección referencial
            </label>
            <input
              id="cfg-direccion"
              type="text"
              maxLength={255}
              value={direccion}
              onChange={(e) => setFields((prev) => ({ ...prev, direccion: e.target.value }))}
              disabled={saving}
              placeholder="Ej. Av. Echenique 420, Huacho"
              className="min-h-11 w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 text-base text-[#111827] focus:border-[#124696] focus:bg-white focus:ring-2 focus:ring-[#124696]/15 focus:outline-none md:text-sm"
            />
            {fieldErrors.direccion_escrita && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">
                {fieldErrors.direccion_escrita}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="cfg-referencias"
              className="mb-1.5 block text-xs font-semibold text-[#6B7280]"
            >
              Referencia adicional (opcional)
            </label>
            <input
              id="cfg-referencias"
              type="text"
              maxLength={150}
              value={referencias}
              onChange={(e) => setFields((prev) => ({ ...prev, referencias: e.target.value }))}
              disabled={saving}
              placeholder="Ej. A media cuadra del óvalo"
              className="min-h-11 w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 text-base text-[#111827] focus:border-[#124696] focus:bg-white focus:ring-2 focus:ring-[#124696]/15 focus:outline-none md:text-sm"
            />
            {fieldErrors.referencias && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">
                {fieldErrors.referencias}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={!isDirty || saving}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#124696] px-5 py-3 text-sm font-bold text-white shadow-xs transition-colors hover:bg-[#0E3A7D] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-55"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{saving ? "Guardando ubicación..." : "Guardar ubicación"}</span>
          </button>
        </section>

        <section className="space-y-4 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-[0_1px_3px_rgba(11,34,57,0.04)] sm:p-5 lg:col-span-7">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-x-3">
              <h2 className="text-base font-bold text-[#111827]">2. Ubicación exacta en el mapa</h2>
              <button
                type="button"
                onClick={() => setShowRecommendation(true)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-[#124696] hover:bg-[#124696]/5"
              >
                <CircleHelp aria-hidden="true" className="size-4" />
                ¿Cómo ubicar?
              </button>
            </div>
            <span className="inline-flex rounded-full border border-[#16A34A] bg-[#DCFCE7] px-2.5 py-1 text-xs font-semibold text-[#166534]">
              Mejor experiencia para tus jugadores
            </span>
            <p className="text-sm leading-relaxed text-[#6B7280]">
              Ubicar tu pin exacto en el mapa (con tu dispositivo o copiando las coordenadas desde Google Maps) ayuda a que los jugadores encuentren tus canchas por cercanía y lleguen directo a la puerta sin confusiones.
            </p>
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${mapCenter.lat}%2C${mapCenter.lng}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#124696] px-4 text-sm font-bold text-white"
            >
              Abrir Google Maps <ExternalLink aria-hidden="true" className="h-4 w-4" />
            </a>
            <ol className="list-decimal space-y-1.5 pl-5 text-sm text-[#111827]">
              <li>Busca tu complejo en Google Maps.</li>
              <li>Mantén presionado en celular (o haz clic derecho en PC) sobre la puerta de entrada y copia las coordenadas.</li>
              <li>Pégalas en el cuadro de abajo.</li>
            </ol>
            <label htmlFor="cfg-coords-paste" className="block text-sm font-semibold text-[#111827]">
              Pegar coordenadas o enlace de Google Maps
            </label>
            <input
              id="cfg-coords-paste"
              type="text"
              value={pasted ?? coordinateText}
              onChange={(event) => handlePasted(event.target.value)}
              onPaste={pasteCoordinates}
              disabled={saving}
              placeholder="-11.106700, -77.605000"
              className="tabular-nums min-h-11 w-full rounded-xl border border-[#6B7280]/40 px-3 text-base text-[#111827] focus:border-[#124696] focus:ring-2 focus:ring-[#124696]/20 focus:outline-none md:text-sm"
            />
            {pastedResult?.status === "valid" && (
              <output className="block rounded-xl bg-[#DCFCE7] px-3 py-2 text-sm text-[#111827]">Ubicación actualizada en el mapa.</output>
            )}
            {pastedResult?.status === "short-link" && (
              <output className="block rounded-xl bg-[#FEF3C7] px-3 py-2 text-sm text-[#111827]">Los enlaces cortos no contienen coordenadas visibles. Copia directamente los números desde Google Maps.</output>
            )}
            {pastedResult?.status === "invalid" && (
              <output className="block text-sm text-[#DC2626]">Pega dos coordenadas válidas o un enlace completo de Google Maps que las incluya.</output>
            )}
            {outsidePeru && (
              <p role="status" className="rounded-xl border border-[#F59E0B] bg-[#FEF3C7] px-3 py-2 text-sm text-[#111827]">El pin está fuera de los límites aproximados de Perú. Verifica las coordenadas antes de guardar.</p>
            )}
          </div>

          <div>
            <h2 className="text-base font-bold text-[#111827]">
              Verificación visual
            </h2>
            <p className="text-xs text-[#6B7280]">
              Confirma que el pin cayó en la puerta de ingreso. Puedes arrastrarlo o tocar el mapa para ajustar.
            </p>
          </div>

          <div className="relative isolate z-0 overflow-hidden rounded-xl border border-[#E5E7EB]">
            <UbicacionMapPicker
              lat={mapCenter.lat}
              lng={mapCenter.lng}
              hasPin={pin !== null}
              focusRequest={focusRequest}
              gpsAccuracy={gpsAccuracy}
              disabled={saving}
              complejoNombre={complejo.nombre}
              onCoordinatesChange={handleMapPick}
            />
            <button
              type="button"
              title="Usar GPS de este dispositivo"
              aria-label="Usar GPS de este dispositivo"
              aria-busy={locating}
              onClick={handleUseCurrentLocation}
              disabled={locating || saving}
              className="absolute left-2 top-2 z-10 inline-flex size-11 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#FFFFFF] text-[#124696] shadow-sm disabled:opacity-60"
            >
              {locating ? (
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <LocateFixed aria-hidden="true" className="size-4" />
              )}
            </button>
          </div>

          {geoWarning && (
            <output className="block rounded-xl border border-[#F59E0B] bg-[#FEF3C7] px-3 py-2 text-sm text-[#111827]">
              {geoWarning}
            </output>
          )}
          {gpsAccuracy !== null && gpsAccuracy <= 50 && (
            <output className="block rounded-xl bg-[#DCFCE7] px-3 py-2 text-sm text-[#166534]">
              Ubicación precisa detectada (±{Math.ceil(gpsAccuracy)} m). Verifica el pin en la puerta.
            </output>
          )}
          {gpsAccuracy !== null && gpsAccuracy > 50 && gpsAccuracy <= 300 && (
            <output className="block rounded-xl bg-[#EFF6FF] px-3 py-2 text-sm text-[#124696]">
              Ubicación aproximada (±{Math.ceil(gpsAccuracy)} m). Cambia a vista Satélite y arrastra el pin a la puerta exacta si es necesario.
            </output>
          )}
          {gpsAccuracy !== null && gpsAccuracy > 300 && (
            <div className="flex flex-wrap items-center justify-between gap-x-3 rounded-xl bg-[#FEF3C7] px-3 py-2 text-sm text-[#92400E]">
              <output>
                La precisión del dispositivo es baja (±{Math.ceil(gpsAccuracy)} m). Verifica el pin antes de guardar.
              </output>
              {gpsUndo !== null && (
                <button type="button" onClick={undoGps} disabled={saving} className="min-h-11 font-bold underline disabled:opacity-60">
                  Deshacer
                </button>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="cfg-lat"
                className="mb-1 block text-xs font-semibold text-[#111827]"
              >
                Latitud
              </label>
              <input
                id="cfg-lat"
                type="text"
                inputMode="decimal"
                value={latStr}
                onChange={(e) => editCoordinate("lat", e.target.value)}
                disabled={saving}
                placeholder="-11.106700"
                className="tabular-nums min-h-11 w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 text-base text-[#111827] focus:border-[#124696] focus:bg-white focus:ring-2 focus:ring-[#124696]/15 focus:outline-none md:text-sm"
              />
              {fieldErrors.lat && (
                <p className="mt-1 text-xs font-medium text-[#DC2626]">
                  {fieldErrors.lat}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="cfg-lng"
                className="mb-1 block text-xs font-semibold text-[#111827]"
              >
                Longitud
              </label>
              <input
                id="cfg-lng"
                type="text"
                inputMode="decimal"
                value={lngStr}
                onChange={(e) => editCoordinate("lng", e.target.value)}
                disabled={saving}
                placeholder="-77.605000"
                className="tabular-nums min-h-11 w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 text-base text-[#111827] focus:border-[#124696] focus:bg-white focus:ring-2 focus:ring-[#124696]/15 focus:outline-none md:text-sm"
              />
              {fieldErrors.lng && (
                <p className="mt-1 text-xs font-medium text-[#DC2626]">
                  {fieldErrors.lng}
                </p>
              )}
            </div>
          </div>
        </section>
      </div>
    </form>
  );
}
