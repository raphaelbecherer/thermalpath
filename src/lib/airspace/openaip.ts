/**
 * OpenAIP airspaces (core API v2, `GET /airspaces?bbox=w,s,e,n`). Pure parsing into GeoJSON for
 * the map. Field codes follow OpenAIP's published enums; unknown codes are kept as "other".
 */
import type { MultiPolygon, Polygon } from 'geojson';

export interface OpenAipLimit {
  value: number;
  /** 0 = m, 1 = ft, 6 = flight level. */
  unit: number;
  /** 0 = GND, 1 = MSL, 2 = STD. */
  referenceDatum: number;
}

export interface OpenAipAirspace {
  _id?: string;
  name?: string;
  type?: number;
  icaoClass?: number;
  geometry?: { type: string; coordinates: unknown };
  lowerLimit?: OpenAipLimit;
  upperLimit?: OpenAipLimit;
}

const TYPES: Record<number, string> = {
  0: 'Other',
  1: 'Restricted',
  2: 'Danger',
  3: 'Prohibited',
  4: 'CTR',
  5: 'TMZ',
  6: 'RMZ',
  7: 'TMA',
  8: 'TRA',
  9: 'TSA',
  10: 'FIR',
  11: 'UIR',
  12: 'ADIZ',
  13: 'ATZ',
  14: 'MATZ',
  15: 'Airway',
  16: 'MTR',
  17: 'Alert',
  18: 'Warning',
  19: 'Protected',
  20: 'HTZ',
  21: 'Gliding sector',
  26: 'CTA',
};

const CLASSES: Record<number, string> = { 0: 'A', 1: 'B', 2: 'C', 3: 'D', 4: 'E', 5: 'F', 6: 'G' };

/** Types drawn as "keep out / needs clearance" (red). */
const RESTRICTIVE = new Set([1, 2, 3, 4, 7, 8, 9, 12, 13, 14, 26]);
/** Flight information regions etc. are not useful on a thermal map. */
const SKIP = new Set([10, 11, 15, 16]);

export function airspaceTypeName(type: number | undefined): string {
  return (type !== undefined && TYPES[type]) || 'Other';
}

/** "GND", "1500 m MSL", "4500 ft MSL", "FL 95". */
export function formatLimit(l: OpenAipLimit | undefined): string {
  if (!l || !Number.isFinite(l.value)) return '?';
  if (l.unit === 6) return `FL ${l.value}`;
  if (l.referenceDatum === 0 && l.value === 0) return 'GND';
  const unit = l.unit === 1 ? 'ft' : 'm';
  const ref = l.referenceDatum === 0 ? 'AGL' : l.referenceDatum === 2 ? 'STD' : 'MSL';
  return `${l.value} ${unit} ${ref}`;
}

/** Lower limit in metres MSL where it can be known without terrain (NaN otherwise). */
export function limitMetresMsl(l: OpenAipLimit | undefined): number {
  if (!l || !Number.isFinite(l.value)) return NaN;
  if (l.unit === 6) return l.value * 100 * 0.3048;
  if (l.referenceDatum === 0) return NaN;
  return l.unit === 1 ? l.value * 0.3048 : l.value;
}

export interface AirspaceFeature {
  type: 'Feature';
  geometry: Polygon | MultiPolygon;
  properties: {
    id: string;
    name: string;
    kind: string;
    icaoClass: string;
    restrictive: boolean;
    lower: string;
    upper: string;
    label: string;
    /** Lower limit in m MSL, or null when it depends on the terrain (AGL) or is unknown. */
    lowerM: number | null;
  };
}

export interface AirspaceCollection {
  type: 'FeatureCollection';
  features: AirspaceFeature[];
}

/** Parse an OpenAIP `/airspaces` response (`{ items: [...] }`) into GeoJSON. */
export function airspacesToGeoJson(json: unknown): AirspaceCollection {
  const items =
    typeof json === 'object' && json !== null && Array.isArray((json as { items?: unknown }).items)
      ? ((json as { items: unknown[] }).items as OpenAipAirspace[])
      : [];
  const features: AirspaceFeature[] = [];
  items.forEach((a, i) => {
    const g = a.geometry;
    if (!g || (g.type !== 'Polygon' && g.type !== 'MultiPolygon')) return;
    if (a.type !== undefined && SKIP.has(a.type)) return;
    const kind = airspaceTypeName(a.type);
    const icaoClass = (a.icaoClass !== undefined && CLASSES[a.icaoClass]) || '';
    const lower = formatLimit(a.lowerLimit);
    const upper = formatLimit(a.upperLimit);
    const name = a.name ?? kind;
    features.push({
      type: 'Feature',
      geometry: { type: g.type, coordinates: g.coordinates } as Polygon | MultiPolygon,
      properties: {
        id: a._id ?? String(i),
        name,
        kind,
        icaoClass,
        restrictive: a.type !== undefined && RESTRICTIVE.has(a.type),
        lower,
        upper,
        label: `${name}${icaoClass ? ` (${icaoClass})` : ''} ${lower}–${upper}`,
        lowerM: Number.isFinite(limitMetresMsl(a.lowerLimit))
          ? Math.round(limitMetresMsl(a.lowerLimit))
          : null,
      },
    });
  });
  return { type: 'FeatureCollection', features };
}

/** Request URL; the key goes in the query (`apiKey`) to avoid a CORS preflight. */
export function airspaceUrl(
  baseUrl: string,
  bbox: readonly [number, number, number, number],
  apiKey: string,
  limit = 1000,
): string {
  const b = bbox.map((x) => Math.round(x * 1000) / 1000).join(',');
  return `${baseUrl}/airspaces?bbox=${b}&limit=${limit}&apiKey=${encodeURIComponent(apiKey)}`;
}

/** Snap a bbox outwards to a coarse grid so small pans reuse the same request. */
export function snapAirspaceBBox(
  bbox: readonly [number, number, number, number],
  step = 0.5,
): [number, number, number, number] {
  const f = (x: number) => Math.round(x * 1e6) / 1e6;
  return [
    f(Math.floor(bbox[0] / step) * step),
    f(Math.floor(bbox[1] / step) * step),
    f(Math.ceil(bbox[2] / step) * step),
    f(Math.ceil(bbox[3] / step) * step),
  ];
}
