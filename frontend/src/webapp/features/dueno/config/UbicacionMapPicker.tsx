"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useRef } from "react";

export interface UbicacionMapPickerProps {
  lat: number;
  lng: number;
  complejoNombre: string;
  onCoordinatesChange: (lat: number, lng: number) => void;
}

function roundCoord(val: number): number {
  return Math.round(val * 1_000_000) / 1_000_000;
}

function createComplejoPinIcon(): L.DivIcon {
  const svgPin = `
    <div style="display:flex;flex-direction:column;align-items:center;filter:drop-shadow(0 4px 8px rgba(11,34,57,0.35));">
      <svg width="38" height="46" viewBox="0 0 38 46" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M19 1C9.059 1 1 9.059 1 19C1 31.25 17.15 43.9 18.12 44.64C18.64 45.04 19.36 45.04 19.88 44.64C20.85 43.9 37 31.25 37 19C37 9.059 28.941 1 19 1Z" fill="#124696" stroke="#FFFFFF" stroke-width="2"/>
        <circle cx="19" cy="18.5" r="7.5" fill="#16A34A" stroke="#FFFFFF" stroke-width="2"/>
      </svg>
    </div>
  `;

  return L.divIcon({
    html: svgPin,
    className: "fdp-complejo-map-pin",
    iconSize: [38, 46],
    iconAnchor: [19, 45],
    tooltipAnchor: [0, -42],
  });
}

export default function UbicacionMapPicker({
  lat,
  lng,
  complejoNombre,
  onCoordinatesChange,
}: UbicacionMapPickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const callbackRef = useRef(onCoordinatesChange);

  useEffect(() => {
    callbackRef.current = onCoordinatesChange;
  }, [onCoordinatesChange]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) {
      return;
    }

    const map = L.map(container, {
      center: [lat, lng],
      zoom: 16,
      zoomControl: false,
      attributionControl: true,
    });

    L.control.zoom({ position: "bottomright" }).addTo(map);

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
    }).addTo(map);

    const marker = L.marker([lat, lng], {
      draggable: true,
      icon: createComplejoPinIcon(),
      title: complejoNombre || "Ubicación del complejo",
    }).addTo(map);

    if (complejoNombre.trim()) {
      marker.bindTooltip(complejoNombre.trim(), {
        permanent: false,
        direction: "top",
      });
    }

    marker.on("dragend", () => {
      const pos = marker.getLatLng();
      callbackRef.current(roundCoord(pos.lat), roundCoord(pos.lng));
    });

    map.on("click", (event: L.LeafletMouseEvent) => {
      const nextLat = roundCoord(event.latlng.lat);
      const nextLng = roundCoord(event.latlng.lng);
      marker.setLatLng([nextLat, nextLng]);
      callbackRef.current(nextLat, nextLng);
    });

    mapRef.current = map;
    markerRef.current = marker;

    const resizeTimer = setTimeout(() => {
      map.invalidateSize();
    }, 120);

    return () => {
      clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // Solo se inicializa una vez al montar; cambios posteriores usan el efecto de abajo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      return;
    }

    const current = marker.getLatLng();
    const diffLat = Math.abs(current.lat - lat);
    const diffLng = Math.abs(current.lng - lng);

    if (diffLat > 0.000001 || diffLng > 0.000001) {
      marker.setLatLng([lat, lng]);
      map.setView([lat, lng], Math.max(map.getZoom(), 15), { animate: true });
    }
  }, [lat, lng]);

  return (
    <div
      ref={containerRef}
      aria-label="Mapa interactivo de ubicación del complejo"
      className="h-[260px] w-full sm:h-[320px] lg:h-[340px]"
    />
  );
}
