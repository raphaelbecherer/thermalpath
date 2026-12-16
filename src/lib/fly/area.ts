import { distanceM, type LatLon } from '../routing/geo';

export type BBox = [number, number, number, number];

/** Area (w, s, e, n) of radiusKm around a point, for the forecast and terrain in flight. */
export function flyAreaBBox(p: LatLon, radiusKm: number): BBox {
  const dLat = radiusKm / 111.32;
  const dLon = radiusKm / (111.32 * Math.max(0.1, Math.cos((p.lat * Math.PI) / 180)));
  return [p.lon - dLon, p.lat - dLat, p.lon + dLon, p.lat + dLat];
}

/** True when there is no loaded area or the pilot is within marginKm of its edge (or outside). */
export function needsArea(p: LatLon, loaded: readonly number[] | null, marginKm: number): boolean {
  if (!loaded) return true;
  const [w, s, e, n] = loaded as [number, number, number, number];
  if (p.lon <= w || p.lon >= e || p.lat <= s || p.lat >= n) return true;
  const edges = [
    distanceM(p, { lat: p.lat, lon: w }),
    distanceM(p, { lat: p.lat, lon: e }),
    distanceM(p, { lat: s, lon: p.lon }),
    distanceM(p, { lat: n, lon: p.lon }),
  ];
  return Math.min(...edges) < marginKm * 1000;
}
