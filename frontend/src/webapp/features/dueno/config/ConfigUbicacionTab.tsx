"use client";

import {
  AlertCircle,
  CheckCircle2,
  LocateFixed,
  Loader2,
  MapPin,
} from "lucide-react";
import dynamic from "next/dynamic";
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { updateDuenoComplejo } from "@/webapp/api/duenoConfig";
import { useSubmitLock } from "@/webapp/hooks/useSubmitLock";
import { useTransientBanner } from "@/webapp/hooks/useTransientBanner";
import { ApiClientError, isAbortError } from "@/webapp/types/api";
import type { DuenoComplejoPerfil } from "@/webapp/types/dueno";

const HUACHO_DEFAULT_LAT = -11.1067;
const HUACHO_DEFAULT_LNG = -77.605;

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

function parseCoordinate(raw: string, min: number, max: number): number | null {
  const clean = raw.trim().replace(",", ".");
  if (!clean) {
    return null;
  }
  const num = Number(clean);
  if (!Number.isFinite(num) || num < min || num > max) {
    return null;
  }
  return Math.round(num * 1_000_000) / 1_000_000;
}

export function ConfigUbicacionTab({ complejo }: ConfigUbicacionTabProps) {
  const initialLat = complejo.lat ?? HUACHO_DEFAULT_LAT;
  const initialLng = complejo.lng ?? HUACHO_DEFAULT_LNG;

  const [latStr, setLatStr] = useState(initialLat.toFixed(6));
  const [lngStr, setLngStr] = useState(initialLng.toFixed(6));
  const [mapCenter, setMapCenter] = useState<{ lat: number; lng: number }>({
    lat: initialLat,
    lng: initialLng,
  });

  const [departamento, setDepartamento] = useState(
    complejo.departamento || "Lima"
  );
  const [provincia, setProvincia] = useState(complejo.provincia || "Huaura");
  const [distrito, setDistrito] = useState(complejo.distrito || "Huacho");
  const [direccion, setDireccion] = useState(complejo.direccion_escrita ?? "");
  const [referencias, setReferencias] = useState(complejo.referencias ?? "");

  const [locating, setLocating] = useState(false);
  const [geoWarning, setGeoWarning] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const { feedbackBanner, showTransientBanner } = useTransientBanner(5_000);
  const acquireLock = useSubmitLock();
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleMapPick = useCallback((nextLat: number, nextLng: number) => {
    setLatStr(nextLat.toFixed(6));
    setLngStr(nextLng.toFixed(6));
    setMapCenter({ lat: nextLat, lng: nextLng });
  }, []);

  const handleLatInput = (value: string) => {
    setLatStr(value);
    const validLat = parseCoordinate(value, -90, 90);
    const validLng = parseCoordinate(lngStr, -180, 180);
    if (validLat !== null && validLng !== null) {
      setMapCenter({ lat: validLat, lng: validLng });
    }
  };

  const handleLngInput = (value: string) => {
    setLngStr(value);
    const validLat = parseCoordinate(latStr, -90, 90);
    const validLng = parseCoordinate(value, -180, 180);
    if (validLat !== null && validLng !== null) {
      setMapCenter({ lat: validLat, lng: validLng });
    }
  };

  const handleUseCurrentLocation = () => {
    setGeoWarning(null);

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

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        const nextLat =
          Math.round(position.coords.latitude * 1_000_000) / 1_000_000;
        const nextLng =
          Math.round(position.coords.longitude * 1_000_000) / 1_000_000;
        setLatStr(nextLat.toFixed(6));
        setLngStr(nextLng.toFixed(6));
        setMapCenter({ lat: nextLat, lng: nextLng });
      },
      () => {
        setLocating(false);
        setGeoWarning(
          "No pudimos obtener tu ubicación GPS (permiso denegado o señal agotada). Puedes arrastrar el pin en el mapa o ingresar Latitud y Longitud manualmente."
        );
      },
      {
        enableHighAccuracy: true,
        timeout: 10_000,
        maximumAge: 60_000,
      }
    );
  };

  const isDirty = useMemo(() => {
    const parsedLat = parseCoordinate(latStr, -90, 90);
    const parsedLng = parseCoordinate(lngStr, -180, 180);
    if (complejo.lat === null || complejo.lng === null) {
      return true;
    }
    return (
      parsedLat !== Math.round(complejo.lat * 1_000_000) / 1_000_000 ||
      parsedLng !== Math.round(complejo.lng * 1_000_000) / 1_000_000 ||
      departamento.trim() !== complejo.departamento.trim() ||
      provincia.trim() !== complejo.provincia.trim() ||
      distrito.trim() !== complejo.distrito.trim() ||
      direccion.trim() !== (complejo.direccion_escrita ?? "").trim() ||
      referencias.trim() !== (complejo.referencias ?? "").trim()
    );
  }, [
    complejo,
    latStr,
    lngStr,
    departamento,
    provincia,
    distrito,
    direccion,
    referencias,
  ]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};

    const validLat = parseCoordinate(latStr, -90, 90);
    const validLng = parseCoordinate(lngStr, -180, 180);

    if (validLat === null) {
      nextErrors.lat = "Ingresa una latitud válida entre -90 y 90.";
    }
    if (validLng === null) {
      nextErrors.lng = "Ingresa una longitud válida entre -180 y 180.";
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

    if (Object.keys(nextErrors).length > 0 || validLat === null || validLng === null) {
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

    setSaving(true);
    setErrorMsg(null);
    setFieldErrors({});

    try {
      await updateDuenoComplejo(
        {
          departamento: departamento.trim(),
          provincia: provincia.trim(),
          distrito: distrito.trim(),
          direccion_escrita: direccion.trim(),
          referencias: referencias.trim(),
          lat: validLat,
          lng: validLng,
        },
        controller.signal
      );
      if (controller.signal.aborted) {
        return;
      }
      showTransientBanner("Ubicación GPS y dirección guardadas con éxito.");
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

      {geoWarning && (
        <div
          role="status"
          className="rounded-2xl border border-[#F59E0B] bg-[#FEF3C7] px-4 py-3 text-xs leading-relaxed font-medium text-[#92400E]"
        >
          {geoWarning}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {/* Izquierda: Mapa interactivo + Coordenadas */}
        <section className="space-y-4 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-[0_1px_3px_rgba(11,34,57,0.04)] sm:p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div>
              <h2 className="text-base font-bold text-[#111827]">
                Ubicación en el mapa
              </h2>
              <p className="text-xs text-[#6B7280]">
                Arrastra el pin azul o toca el punto exacto de ingreso a tus canchas.
              </p>
            </div>

            <button
              type="button"
              onClick={handleUseCurrentLocation}
              disabled={locating || saving}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#124696] px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#0E3A7D] disabled:opacity-60"
            >
              {locating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <LocateFixed className="h-4 w-4" />
              )}
              <span>
                {locating ? "Obteniendo GPS..." : "Usar mi ubicación actual"}
              </span>
            </button>
          </div>

          <div className="relative isolate z-0 overflow-hidden rounded-xl border border-[#E5E7EB]">
            <UbicacionMapPicker
              lat={mapCenter.lat}
              lng={mapCenter.lng}
              complejoNombre={complejo.nombre}
              onCoordinatesChange={handleMapPick}
            />
          </div>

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
                onChange={(e) => handleLatInput(e.target.value)}
                disabled={saving}
                placeholder="-11.106700"
                className="tabular-nums min-h-11 w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 text-sm text-[#111827] focus:border-[#124696] focus:bg-white focus:ring-2 focus:ring-[#124696]/15 focus:outline-none"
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
                onChange={(e) => handleLngInput(e.target.value)}
                disabled={saving}
                placeholder="-77.605000"
                className="tabular-nums min-h-11 w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 text-sm text-[#111827] focus:border-[#124696] focus:bg-white focus:ring-2 focus:ring-[#124696]/15 focus:outline-none"
              />
              {fieldErrors.lng && (
                <p className="mt-1 text-xs font-medium text-[#DC2626]">
                  {fieldErrors.lng}
                </p>
              )}
            </div>
          </div>
        </section>

        {/* Derecha: Departamento, Provincia, Distrito, Dirección y Guardar */}
        <section className="space-y-4 rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-[0_1px_3px_rgba(11,34,57,0.04)] sm:p-6 lg:col-span-5">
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
              onChange={(e) => setDepartamento(e.target.value)}
              disabled={saving}
              className="min-h-11 w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 text-sm text-[#111827] focus:border-[#124696] focus:bg-white focus:ring-2 focus:ring-[#124696]/15 focus:outline-none"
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
                onChange={(e) => setProvincia(e.target.value)}
                disabled={saving}
                className="min-h-11 w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 text-sm text-[#111827] focus:border-[#124696] focus:bg-white focus:ring-2 focus:ring-[#124696]/15 focus:outline-none"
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
                onChange={(e) => setDistrito(e.target.value)}
                disabled={saving}
                className="min-h-11 w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 text-sm text-[#111827] focus:border-[#124696] focus:bg-white focus:ring-2 focus:ring-[#124696]/15 focus:outline-none"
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
              onChange={(e) => setDireccion(e.target.value)}
              disabled={saving}
              placeholder="Ej. Av. Echenique 420, Huacho"
              className="min-h-11 w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 text-sm text-[#111827] focus:border-[#124696] focus:bg-white focus:ring-2 focus:ring-[#124696]/15 focus:outline-none"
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
              onChange={(e) => setReferencias(e.target.value)}
              disabled={saving}
              placeholder="Ej. A media cuadra del óvalo"
              className="min-h-11 w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 text-sm text-[#111827] focus:border-[#124696] focus:bg-white focus:ring-2 focus:ring-[#124696]/15 focus:outline-none"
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
      </div>
    </form>
  );
}
