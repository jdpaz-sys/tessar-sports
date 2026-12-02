"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useRef, useState } from "react";

export interface UbicacionMapPickerProps {
  lat: number;
  lng: number;
  complejoNombre: string;
  hasPin: boolean;
  focusRequest: number;
  gpsAccuracy: number | null;
  disabled: boolean;
  onCoordinatesChange: (lat: number, lng: number) => void;
}

function createComplejoPinIcon(): L.DivIcon {
  const svgPin = `
    <div style="display:flex;flex-direction:column;align-items:center;filter:drop-shadow(0 4px 8px rgba(11,34,57,0.35));">
      <svg width="38" height="46" viewBox="0 0 38 46" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M19 1C9.059 1 1 9.059 1 19C1 31.25 17.15 43.9 18.12 44.64C18.42 44.87 18.7 45 19 45C19.3 45 19.58 44.87 19.88 44.64C20.85 43.9 37 31.25 37 19C37 9.059 28.941 1 19 1Z" fill="#124696" stroke="#FFFFFF" stroke-width="2"/>
        <circle cx="19" cy="18.5" r="7.5" fill="#16A34A" stroke="#FFFFFF" stroke-width="2"/>
      </svg>
    </div>
  `;

  return L.divIcon({
    html: svgPin,
    className: "fdp-complejo-map-pin",
    iconSize: [38, 46],
    iconAnchor: [19, 46],
    tooltipAnchor: [0, -42],
  });
}

export default function UbicacionMapPicker({
  lat,
  lng,
  complejoNombre,
  hasPin,
  focusRequest,
  gpsAccuracy,
  disabled,
  onCoordinatesChange,
}: UbicacionMapPickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const interactionRef = useRef({ onCoordinatesChange, disabled });
  const lastFocusRequest = useRef(0);
  const [satellite, setSatellite] = useState(false);

  useEffect(() => {
    interactionRef.current = { onCoordinatesChange, disabled };
  }, [onCoordinatesChange, disabled]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) {
      return;
    }

    const map = L.map(container, {
      center: [lat, lng],
      zoom: 16,
      maxZoom: 19,
      zoomControl: false,
      attributionControl: true,
    });

    L.control.zoom({ position: "bottomright" }).addTo(map);

    const marker = L.marker([lat, lng], {
      draggable: !disabled,
      icon: createComplejoPinIcon(),
      title: complejoNombre || "Ubicación del complejo",
    });
    if (hasPin) marker.addTo(map);

    if (complejoNombre.trim()) {
      const label = document.createElement("span");
      label.textContent = complejoNombre.trim();
      marker.bindTooltip(label, {
        permanent: false,
        direction: "top",
      });
    }

    marker.on("dragend", () => {
      if (!interactionRef.current.disabled) {
        const pos = marker.getLatLng();
        const nextLat = Number(pos.lat.toFixed(6));
        const nextLng = Number(pos.lng.toFixed(6));
        marker.setLatLng([nextLat, nextLng]);
        map.setView([nextLat, nextLng], Math.max(map.getZoom(), 15), { animate: true });
        interactionRef.current.onCoordinatesChange(nextLat, nextLng);
      }
    });

    map.on("click", (event: L.LeafletMouseEvent) => {
      if (!interactionRef.current.disabled) {
        interactionRef.current.onCoordinatesChange(event.latlng.lat, event.latlng.lng);
      }
    });

    mapRef.current = map;
    markerRef.current = marker;

    const resizeTimer = setTimeout(() => {
      map.invalidateSize();
    }, 120);

    return () => {
      clearTimeout(resizeTimer);
      marker.remove();
      marker.off();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      lastFocusRequest.current = 0;
    };
    // Solo se inicializa una vez al montar; cambios posteriores usan el efecto de abajo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const layer = L.tileLayer(
      satellite
        ? "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
        : "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        maxZoom: 19,
        attribution: satellite
          ? "Imágenes &copy; Esri y sus proveedores"
          : '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
      }
    ).addTo(map);

    return () => { layer.remove(); };
  }, [satellite]);

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      return;
    }

    const focus = focusRequest !== lastFocusRequest.current;
    lastFocusRequest.current = focusRequest;
    if (!hasPin) {
      marker.remove();
      if (focus) map.setView([lat, lng], 16, { animate: false });
      return;
    }
    const wasVisible = map.hasLayer(marker);
    if (focus || !wasVisible || !marker.getLatLng().equals([lat, lng], 0)) {
      marker.setLatLng([lat, lng]);
      const focusZoom = gpsAccuracy !== null && gpsAccuracy > 50 ? 17 : 18;
      const zoom = focus ? focusZoom : Math.max(map.getZoom(), 15);
      map.setView([lat, lng], zoom, { animate: !focus });
      if (!wasVisible) marker.addTo(map);
    }
  }, [lat, lng, hasPin, focusRequest, gpsAccuracy]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !hasPin || gpsAccuracy === null || gpsAccuracy <= 50 || gpsAccuracy > 300) return;

    const circle = L.circle([lat, lng], {
      radius: gpsAccuracy,
      color: "#124696",
      weight: 1,
      opacity: 0.55,
      fillOpacity: 0.12,
      interactive: false,
    }).addTo(map);

    return () => { circle.remove(); };
  }, [lat, lng, hasPin, gpsAccuracy]);

  useEffect(() => {
    const dragging = markerRef.current?.dragging;
    if (disabled) dragging?.disable();
    else dragging?.enable();
  }, [disabled, hasPin]);

  return (
    <>
      <div
        ref={containerRef}
        aria-label="Mapa interactivo de ubicación del complejo"
        className="relative isolate z-0 h-[260px] w-full sm:h-[320px] lg:h-[340px]"
      />
      <div role="group" aria-label="Vista del mapa" className="absolute right-2 top-2 z-10 inline-flex overflow-hidden rounded-lg border border-[#E5E7EB] bg-[#FFFFFF] shadow-sm">
        <button
          type="button"
          aria-pressed={!satellite}
          onClick={() => setSatellite(false)}
          className="min-h-11 px-3 text-xs font-bold text-[#124696] aria-pressed:bg-[#124696] aria-pressed:text-white"
        >
          Calles
        </button>
        <button
          type="button"
          aria-pressed={satellite}
          onClick={() => setSatellite(true)}
          className="min-h-11 px-3 text-xs font-bold text-[#124696] aria-pressed:bg-[#124696] aria-pressed:text-white"
        >
          Satélite
        </button>
      </div>
    </>
  );
}
