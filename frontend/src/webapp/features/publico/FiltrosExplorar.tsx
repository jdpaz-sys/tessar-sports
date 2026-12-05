"use client";

import { ChevronDown, CircleDot, Goal, Grid2X2, Volleyball } from "lucide-react";
import { useState, type FormEvent } from "react";
import { MobileSheet } from "@/webapp/components/MobileSheet";
import {
  MODALIDAD_GROUPS,
  formatModalidadLabel,
} from "@/webapp/features/dueno/config/configTabs";
import type { ModalidadCancha } from "@/webapp/types/dueno";
import type {
  FiltrosComplejosPublicos,
  OrdenComplejosPublicos,
} from "@/webapp/types/publico";

const modalidades: readonly ModalidadCancha[] = [
  "7v7", "5v5", "VOLEY_PLAYA", "PADEL", "FUTSAL", "TENIS", "VOLEY",
  "BASQUET", "MULTIDEPORTIVA", "6v6", "8v8", "9v9", "11v11",
];

const deportesDestacados = modalidades.slice(0, 6);

const zonas = [
  { name: "departamento", label: "Departamento", maxLength: 60 },
  { name: "provincia", label: "Provincia", maxLength: 60 },
  { name: "distrito", label: "Distrito", maxLength: 80 },
] as const;

export const ORDEN_INICIAL: OrdenComplejosPublicos = "mejor_calificados";

function modalidadCanonica(raw: string | null) {
  const value = raw?.trim().toUpperCase();
  return modalidades.find((modalidad) => modalidad.toUpperCase() === value);
}

export function leerFiltros(params: Pick<URLSearchParams, "get">): FiltrosComplejosPublicos {
  function texto(name: string) {
    return params.get(name)?.trim() || undefined;
  }

  const lat = Number(texto("lat"));
  const lng = Number(texto("lng"));
  const radio = Number(texto("radio_km"));
  const puntoValido = Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

  return {
    q: texto("q"),
    departamento: texto("departamento"),
    provincia: texto("provincia"),
    distrito: texto("distrito"),
    modalidad: modalidadCanonica(params.get("modalidad")),
    orden: texto("orden")?.toLowerCase() === "default" ? "default" : ORDEN_INICIAL,
    lat: puntoValido ? lat : undefined,
    lng: puntoValido ? lng : undefined,
    radio_km: puntoValido && radio > 0 && radio <= 50 ? radio : undefined,
  };
}

export function etiquetaOrden(filtros: FiltrosComplejosPublicos) {
  if (filtros.orden !== "default") return "Mejor calificados";
  return filtros.lat === undefined ? "Nombre (A–Z)" : "Más cercanos";
}

export function contarFiltros(filtros: FiltrosComplejosPublicos) {
  return zonas.filter(({ name }) => filtros[name]).length +
    Number(Boolean(filtros.modalidad)) +
    Number(filtros.lat !== undefined) +
    Number(filtros.orden === "default");
}

const pillClass =
  "inline-flex min-h-11 shrink-0 snap-start items-center justify-center gap-2 rounded-full border px-3.5 text-xs font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#124696] md:min-h-9 md:px-4";

export function Deportes({
  value,
  onChange,
}: {
  value: ModalidadCancha | undefined;
  onChange: (modalidad: ModalidadCancha | undefined) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Filtrar por deporte"
      className="min-w-0 snap-x scroll-px-5 overflow-x-auto px-5 py-1 [scrollbar-width:none] sm:scroll-px-8 sm:px-8 md:-ml-1 md:overflow-visible md:px-1"
    >
      <div className="flex w-max gap-2 md:w-auto md:flex-wrap">
        {[undefined, ...modalidades].map((modalidad) => {
          const elegido = modalidad === value;
          const secundario = modalidad && !deportesDestacados.includes(modalidad) && !elegido;
          const Icono = !modalidad ? Grid2X2
            : modalidad.startsWith("VOLEY") ? Volleyball
            : modalidad.includes("v") || modalidad === "FUTSAL" ? Goal
            : CircleDot;
          return (
            <button
              className={`${pillClass} ${secundario ? "md:hidden" : ""} ${elegido
                ? "border-[#0B2239] bg-[#0B2239] text-white shadow-sm"
                : "border-slate-200/80 bg-white/80 text-[#0B2239] hover:bg-[#F7FAFC]"}`}
              key={modalidad ?? "todos"}
              aria-pressed={elegido}
              type="button"
              onClick={() => onChange(modalidad)}
            >
              <Icono aria-hidden="true" className={`size-4 ${modalidad ? "" : "hidden md:block"}`} />
              {modalidad ? formatModalidadLabel(modalidad) : "Todos"}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const controlClass =
  "min-h-11 w-full rounded-xl border border-slate-200/80 bg-[#F8FAFC] px-3 text-base text-[#0B2239] focus-visible:outline-2 focus-visible:outline-[#124696] md:text-sm";

function OpcionesOrden({ gps }: { gps: boolean }) {
  return (
    <>
      <option value="mejor_calificados">Mejor calificados</option>
      <option value="default">{gps ? "Más cercanos" : "Nombre (A–Z)"}</option>
    </>
  );
}

export function OpcionesDeporte() {
  return (
    <>
      <option value="">Todos los deportes</option>
      {MODALIDAD_GROUPS.map((grupo) => (
        <optgroup key={grupo.label} label={grupo.label}>
          {grupo.options.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </optgroup>
      ))}
    </>
  );
}

export function OrdenExplorar({
  filtros,
  onChange,
}: {
  filtros: FiltrosComplejosPublicos;
  onChange: (orden: OrdenComplejosPublicos) => void;
}) {
  return (
    <label className="relative hidden shrink-0 md:block">
      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-xs font-semibold">Orden:</span>
      <select
        aria-label="Orden"
        value={filtros.orden}
        onChange={(event) => onChange(event.target.value === "default" ? "default" : ORDEN_INICIAL)}
        className="h-10 appearance-none rounded-full border border-slate-200/80 bg-white pr-8 pl-14 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-[#124696]"
      >
        <OpcionesOrden gps={filtros.lat !== undefined} />
      </select>
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 size-3.5 -translate-y-1/2" />
    </label>
  );
}

export function FiltrosExplorar({
  filtros,
  onClose,
  onApply,
}: {
  filtros: FiltrosComplejosPublicos;
  onClose: () => void;
  onApply: (filtros: FiltrosComplejosPublicos) => void;
}) {
  const [error, setError] = useState("");
  const [latitud, setLatitud] = useState(String(filtros.lat ?? ""));
  const [longitud, setLongitud] = useState(String(filtros.lng ?? ""));
  const gps = latitud !== "" && longitud !== "";

  function aplicar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    const form = new FormData(event.currentTarget);

    for (const [key, value] of form) {
      if (typeof value === "string") params.set(key, value);
    }
    if ((latitud !== "") !== (longitud !== "")) {
      setError("Ingresa latitud y longitud juntas para buscar por coordenadas.");
      return;
    }
    if (gps && params.get("radio_km") && Number(params.get("radio_km")) <= 0) {
      setError("El radio debe ser mayor a 0 km.");
      return;
    }
    onApply({ ...leerFiltros(params), q: filtros.q });
  }

  return (
    <MobileSheet
      open
      onClose={onClose}
      title="Filtros"
      footer={
        <button
          type="submit"
          form="filtros-explorar"
          className="min-h-11 w-full rounded-full bg-[#0B2239] px-5 text-sm font-bold text-white hover:bg-[#124696] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696]"
        >
          Aplicar filtros
        </button>
      }
    >
      <form id="filtros-explorar" className="space-y-5 px-4 py-5 sm:px-5" onSubmit={aplicar}>
        <label className="block space-y-2 text-sm font-semibold">
          <span>Orden</span>
          <select name="orden" defaultValue={filtros.orden} className={controlClass}>
            <OpcionesOrden gps={gps} />
          </select>
        </label>
        <label className="block space-y-2 text-sm font-semibold">
          <span>Deporte</span>
          <select name="modalidad" defaultValue={filtros.modalidad ?? ""} className={controlClass}>
            <OpcionesDeporte />
          </select>
        </label>
        <fieldset className="grid gap-3 border-t border-slate-200/80">
          <legend className="pr-3 text-sm font-bold">Ubicación exacta</legend>
          {zonas.map(({ name, label, maxLength }) => (
            <label key={name} className="block space-y-1.5 text-sm font-medium">
              <span>{label}</span>
              <input name={name} defaultValue={filtros[name]} maxLength={maxLength} className={controlClass} />
            </label>
          ))}
        </fieldset>
        <details open={filtros.lat !== undefined || undefined} className="border-t border-slate-200/80 pt-2">
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-bold">
            <ChevronDown aria-hidden="true" className="size-4" /> Buscar alrededor de un punto
          </summary>
          <p className="mb-3 text-sm text-slate-700">Las coordenadas del punto de búsqueda forman parte del enlace compartido.</p>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5 text-sm font-medium">
              <span>Latitud</span>
              <input name="lat" type="number" min="-90" max="90" step="any" inputMode="decimal" value={latitud} onChange={(event) => setLatitud(event.target.value)} className={controlClass} />
            </label>
            <label className="block space-y-1.5 text-sm font-medium">
              <span>Longitud</span>
              <input name="lng" type="number" min="-180" max="180" step="any" inputMode="decimal" value={longitud} onChange={(event) => setLongitud(event.target.value)} className={controlClass} />
            </label>
            <label className="col-span-2 block space-y-1.5 text-sm font-medium">
              <span>Radio en km</span>
              <input name="radio_km" type="number" min="0" max="50" step="any" inputMode="decimal" defaultValue={filtros.radio_km} placeholder="10 km" disabled={!gps} className={`${controlClass} disabled:opacity-60`} />
            </label>
          </div>
        </details>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      </form>
    </MobileSheet>
  );
}
