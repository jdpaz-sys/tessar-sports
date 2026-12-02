export interface Coordinates {
  lat: number;
  lng: number;
}

type ParsedCoordinates =
  | { status: "valid"; coordinates: Coordinates }
  | { status: "short-link" | "invalid" };

const decimal = "[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)";
const pair = new RegExp(`^(${decimal})(?:\\s*,\\s*|\\s+)(${decimal})$`);
const mapPin = new RegExp(`!3d(${decimal})!4d(${decimal})(?=!|$)`);
const mapCenter = new RegExp(`@(${decimal}),(${decimal})(?=,|/|$)`);
const manualDecimal = /^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/;

export function hasLocation(
  lat: number | null | undefined,
  lng: number | null | undefined
): boolean {
  return typeof lat === "number" && Math.abs(lat) <= 90 &&
    typeof lng === "number" && Math.abs(lng) <= 180 &&
    (lat !== 0 || lng !== 0);
}

export function isInPeru({ lat, lng }: Coordinates): boolean {
  return lat >= -18.5 && lat <= 0 && lng >= -81.5 && lng <= -68.5;
}

export function parseCoordinate(raw: string, limit: number): number | null {
  const input = raw.trim();
  if (!manualDecimal.test(input)) {
    return null;
  }
  const value = Number(input.replace(",", "."));
  return Math.abs(value) <= limit ? Math.round(value * 1_000_000) / 1_000_000 : null;
}

export function parsePastedCoordinates(raw: string): ParsedCoordinates {
  const input = raw.trim();
  const direct = input.replace(/^(?:@|[?&]?(?:q|ll)=)/, "").match(pair) ??
    (input.startsWith("!3d") ? input.match(mapPin) : null);
  if (direct) {
    return fromMatch(direct);
  }

  try {
    const url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
    const { hostname, pathname, searchParams } = url;
    if (hostname === "maps.app.goo.gl" ||
        (hostname === "goo.gl" && pathname.startsWith("/maps/"))) {
      return { status: "short-link" };
    }
    const googleHost = /^(?:(?:www|maps)\.)?google\.(?:com(?:\.[a-z]{2})?|co\.[a-z]{2}|[a-z]{2})$/.test(hostname);
    if (!googleHost || (!hostname.startsWith("maps.") && !/^\/maps(?:\/|$)/.test(pathname))) {
      return { status: "invalid" };
    }
    const path = decodeURIComponent(pathname);
    // Los datos del lugar indican la posición del pin. @ indica el centro de la vista.
    for (const match of [
      path.match(mapPin),
      searchParams.get("q")?.trim().match(pair),
      searchParams.get("ll")?.trim().match(pair),
      searchParams.get("query")?.trim().match(pair),
      path.match(mapCenter),
    ]) {
      if (match) {
        const result = fromMatch(match);
        if (result.status === "valid") {
          return result;
        }
      }
    }
  } catch {
    return { status: "invalid" };
  }
  return { status: "invalid" };
}

function fromMatch(match: RegExpMatchArray): ParsedCoordinates {
  const lat = parseCoordinate(match[1], 90);
  const lng = parseCoordinate(match[2], 180);
  if (lat === null || lng === null || !hasLocation(lat, lng)) {
    return { status: "invalid" };
  }
  return { status: "valid", coordinates: { lat, lng } };
}
