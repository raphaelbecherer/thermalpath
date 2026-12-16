import {
  bbox as turfBBox,
  booleanIntersects,
  booleanPointInPolygon,
  lineString,
  point,
} from '@turf/turf';
import type { Feature, MultiPolygon, Polygon, Position } from 'geojson';
import type { AirspaceCollection } from '../airspace';
import type { LatLon } from './geo';

/** A restrictive airspace the planner must not cross (SPEC §4.3). */
export interface RestrictedArea {
  id: string;
  name: string;
  /** Floor in m MSL; null if it depends on the terrain (AGL, incl. GND) or is unknown. */
  lowerM: number | null;
  feature: Feature<Polygon | MultiPolygon>;
  /** [west, south, east, north] */
  bbox: [number, number, number, number];
}

/** The restrictive features of a parsed OpenAIP collection. */
export function restrictedAreas(fc: AirspaceCollection | null | undefined): RestrictedArea[] {
  if (!fc) return [];
  const out: RestrictedArea[] = [];
  for (const f of fc.features) {
    if (!f.properties.restrictive) continue;
    const geometry = f.geometry;
    const feature: Feature<Polygon | MultiPolygon> = { type: 'Feature', geometry, properties: {} };
    let bb: number[];
    try {
      bb = turfBBox(feature);
    } catch {
      continue;
    }
    if (!bb.every(Number.isFinite)) continue;
    out.push({
      id: f.properties.id,
      name: f.properties.name,
      lowerM: f.properties.lowerM ?? null,
      feature,
      bbox: [bb[0]!, bb[1]!, bb[2]!, bb[3]!],
    });
  }
  return out;
}

/** Simple rectangle area (tests, fixtures). */
export function rectArea(
  id: string,
  [w, s, e, n]: [number, number, number, number],
  lowerM: number | null = null,
): RestrictedArea {
  const ring: Position[] = [
    [w, s],
    [e, s],
    [e, n],
    [w, n],
    [w, s],
  ];
  return {
    id,
    name: id,
    lowerM,
    feature: {
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [ring] },
      properties: {},
    },
    bbox: [w, s, e, n],
  };
}

function bboxOverlap(a: readonly number[], b: readonly number[]): boolean {
  return a[0]! <= b[2]! && a[2]! >= b[0]! && a[1]! <= b[3]! && a[3]! >= b[1]!;
}

/** Does the straight segment a→b touch the area (horizontally)? */
export function segmentIntersects(area: RestrictedArea, a: LatLon, b: LatLon): boolean {
  const sb = [
    Math.min(a.lon, b.lon),
    Math.min(a.lat, b.lat),
    Math.max(a.lon, b.lon),
    Math.max(a.lat, b.lat),
  ];
  if (!bboxOverlap(sb, area.bbox)) return false;
  if (a.lat === b.lat && a.lon === b.lon) return pointInArea(area, a);
  return booleanIntersects(
    lineString([
      [a.lon, a.lat],
      [b.lon, b.lat],
    ]),
    area.feature,
  );
}

export function pointInArea(area: RestrictedArea, p: LatLon): boolean {
  const [w, s, e, n] = area.bbox;
  if (p.lon < w || p.lon > e || p.lat < s || p.lat > n) return false;
  return booleanPointInPolygon(point([p.lon, p.lat]), area.feature);
}

/**
 * The highest altitude (m MSL) at which a segment may be flown without entering restricted
 * airspace: the lowest floor of any area it touches, minus a buffer. −Infinity if it touches an
 * area whose floor is the ground or unknown (the segment is blocked), +Infinity if it touches
 * none. Airspace upper limits are ignored (flying over is never planned).
 */
export function segmentCeiling(
  areas: readonly RestrictedArea[],
  a: LatLon,
  b: LatLon,
  bufferM: number,
): number {
  let cap = Infinity;
  for (const area of areas) {
    if (!segmentIntersects(area, a, b)) continue;
    if (area.lowerM === null) return -Infinity;
    cap = Math.min(cap, area.lowerM - bufferM);
  }
  return cap;
}

/** Areas containing a point whose floor is the ground or unknown (no flying there at all). */
export function blockingAreasAt(areas: readonly RestrictedArea[], p: LatLon): RestrictedArea[] {
  return areas.filter((a) => a.lowerM === null && pointInArea(a, p));
}

/** Lowest floor (minus buffer) of restricted airspace above a point; +Infinity if none. */
export function airspaceCeilingAt(
  areas: readonly RestrictedArea[],
  p: LatLon,
  bufferM: number,
): number {
  let cap = Infinity;
  for (const a of areas) {
    if (!pointInArea(a, p)) continue;
    cap = Math.min(cap, a.lowerM === null ? -Infinity : a.lowerM - bufferM);
  }
  return cap;
}
