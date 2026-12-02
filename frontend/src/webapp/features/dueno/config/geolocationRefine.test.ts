import assert from "node:assert/strict";
import { test } from "node:test";

import { parsePastedCoordinates } from "./coordsParser";
import { type GpsReading, pickBetterPosition } from "./geolocationRefine";

const locations = [
  ["Referencia", "-11.188311", "-77.570526"],
  ["Cusco", "-13.531950", "-71.967463"],
  ["Piura", "-5.194490", "-80.632820"],
] as const;

for (const [name, lat, lng] of locations) {
  test(`${name}: conserva ${lat}, ${lng} con ±12 m`, () => {
    const latitude = Number(lat);
    const longitude = Number(lng);
    const first = { latitude: latitude + 0.001, longitude, accuracy: 180 };
    const precise = { latitude, longitude, accuracy: 12 };
    const worse = { latitude, longitude: longitude + 0.0005, accuracy: 95 };

    const initial = pickBetterPosition(null, first);
    assert.equal(initial, first);
    const best = [precise, worse].reduce<GpsReading | null>(pickBetterPosition, initial);
    assert.deepEqual(best, precise);
    assert.equal(best?.latitude.toFixed(6), lat);
    assert.equal(best?.longitude.toFixed(6), lng);
  });

  test(`${name}: el texto y Google Maps devuelven las coordenadas exactas`, () => {
    const pair = `${lat}, ${lng}`;
    const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(pair)}`;
    const expected = { status: "valid", coordinates: { lat: Number(lat), lng: Number(lng) } };
    assert.deepEqual(parsePastedCoordinates(pair), expected);
    assert.deepEqual(parsePastedCoordinates(url), expected);
  });
}

test("acepta baja precisión inicial y conserva la posición ante un empate o una lectura inválida", () => {
  const first = { latitude: -10, longitude: -75, accuracy: 850 };
  assert.equal(pickBetterPosition(null, first), first);
  assert.equal(pickBetterPosition(first, { ...first, latitude: -12 }), first);
  assert.equal(pickBetterPosition(first, { ...first, longitude: 181, accuracy: 5 }), first);
  assert.equal(pickBetterPosition(null, { ...first, latitude: NaN }), null);
});
