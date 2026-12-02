import { hasLocation } from "./coordsParser";

export type GpsReading = Pick<GeolocationCoordinates, "latitude" | "longitude" | "accuracy">;

export function pickBetterPosition(
  best: GpsReading | null,
  reading: GpsReading
): GpsReading | null {
  if (
    !hasLocation(reading.latitude, reading.longitude) ||
    !Number.isFinite(reading.accuracy) ||
    reading.accuracy < 0
  ) {
    return best;
  }

  return best === null || reading.accuracy < best.accuracy ? reading : best;
}
