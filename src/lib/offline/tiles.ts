/**
 * Pure helpers for "Save area offline": which XYZ tiles (Web Mercator, as used by MapLibre,
 * Terrarium and KK7) cover an area over a zoom range, bounded by a tile budget.
 */

/** [west, south, east, north] in degrees. */
export type BBox = readonly [number, number, number, number];

export interface Tile {
  z: number;
  x: number;
  y: number;
}

/** Web Mercator stops at ±85.0511°. */
const MAX_LAT = 85.0511287798066;

const clampLat = (lat: number) => Math.max(-MAX_LAT, Math.min(MAX_LAT, lat));

/** Tile column/row containing a point at zoom z (clamped to the valid range). */
export function lonLatToTile(lon: number, lat: number, z: number): { x: number; y: number } {
  const n = 2 ** z;
  const x = Math.floor(((lon + 180) / 360) * n);
  const r = (clampLat(lat) * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  const c = (v: number) => Math.max(0, Math.min(n - 1, v));
  return { x: c(x), y: c(y) };
}

/** Inclusive tile index range covering a bbox at zoom z (no antimeridian wrap). */
export function tileRange(bbox: BBox, z: number) {
  const [w, s, e, n] = bbox;
  const a = lonLatToTile(w, n, z);
  const b = lonLatToTile(e, s, z);
  return { minX: a.x, maxX: b.x, minY: a.y, maxY: b.y };
}

export function tileCount(bbox: BBox, minZ: number, maxZ: number): number {
  let total = 0;
  for (let z = minZ; z <= maxZ; z++) {
    const r = tileRange(bbox, z);
    total += (r.maxX - r.minX + 1) * (r.maxY - r.minY + 1);
  }
  return total;
}

/** All tiles covering a bbox from minZ to maxZ, lowest zoom first. */
export function tilesForBBox(bbox: BBox, minZ: number, maxZ: number): Tile[] {
  const out: Tile[] = [];
  for (let z = minZ; z <= maxZ; z++) {
    const r = tileRange(bbox, z);
    for (let x = r.minX; x <= r.maxX; x++) {
      for (let y = r.minY; y <= r.maxY; y++) out.push({ z, x, y });
    }
  }
  return out;
}

/** Square-ish bbox of `radiusKm` around a point. */
export function bboxAround(lat: number, lon: number, radiusKm: number): BBox {
  const dLat = radiusKm / 111.32;
  const dLon = radiusKm / (111.32 * Math.max(0.01, Math.cos((lat * Math.PI) / 180)));
  return [lon - dLon, clampLat(lat - dLat), lon + dLon, clampLat(lat + dLat)];
}

export interface TileLayerSpec {
  /** Identifies the layer in the plan (e.g. "map", "terrain"). */
  id: string;
  minZoom: number;
  maxZoom: number;
}

export interface PlannedLayer {
  id: string;
  minZoom: number;
  /** May be lower than requested to stay within the budget; < minZoom means skipped. */
  maxZoom: number;
  tiles: number;
}

export interface TilePlan {
  layers: PlannedLayer[];
  total: number;
  /** True when some layer's max zoom was lowered to fit the budget. */
  reduced: boolean;
}

/**
 * Fit several tile layers into a tile budget: while the total exceeds `maxTiles`, drop the top
 * zoom of the layer whose top zoom is highest (each zoom level is ~4× the previous one, so the
 * detail levels go first). A layer whose min zoom alone does not fit is skipped.
 */
export function planTiles(
  bbox: BBox,
  layers: readonly TileLayerSpec[],
  maxTiles: number,
): TilePlan {
  const plan = layers.map((l) => ({
    id: l.id,
    minZoom: l.minZoom,
    maxZoom: l.maxZoom,
    tiles: l.maxZoom >= l.minZoom ? tileCount(bbox, l.minZoom, l.maxZoom) : 0,
  }));
  let reduced = false;
  const total = () => plan.reduce((s, l) => s + l.tiles, 0);
  while (total() > maxTiles) {
    const active = plan.filter((l) => l.maxZoom >= l.minZoom);
    if (active.length === 0) break;
    const top = active.reduce((a, b) => (b.maxZoom > a.maxZoom ? b : a));
    top.maxZoom -= 1;
    top.tiles = top.maxZoom >= top.minZoom ? tileCount(bbox, top.minZoom, top.maxZoom) : 0;
    reduced = true;
  }
  return { layers: plan, total: total(), reduced };
}

/** Fill a `{z}/{x}/{y}` URL template. */
export function tileUrl(template: string, t: Tile): string {
  return template
    .replace('{z}', String(t.z))
    .replace('{x}', String(t.x))
    .replace('{y}', String(t.y));
}

/**
 * Glyph URLs (`{fontstack}/{range}.pbf`) for each font and range. The font stack is inserted
 * as MapLibre does (unencoded); fetch/Request normalise spaces the same way for both.
 */
export function glyphUrls(
  template: string,
  fontstacks: readonly string[],
  ranges: readonly string[],
): string[] {
  const out: string[] = [];
  for (const f of fontstacks) {
    for (const r of ranges) {
      out.push(template.replace('{fontstack}', f).replace('{range}', r));
    }
  }
  return out;
}

const EXPRESSION_OPS = new Set(['get', 'case', 'match', 'coalesce', 'step', 'concat', 'to-string']);

/** Font stacks named literally in a style's `text-font` layout properties. */
export function styleFontstacks(layers: ReadonlyArray<{ layout?: Record<string, unknown> }>) {
  const out = new Set<string>();
  for (const l of layers) {
    const f = l.layout?.['text-font'];
    const fonts = Array.isArray(f) && f[0] === 'literal' ? (f[1] as unknown) : f;
    if (!Array.isArray(fonts) || !fonts.every((x) => typeof x === 'string')) continue;
    // A bare array starting with an expression operator is not a font list.
    if (fonts !== f || !EXPRESSION_OPS.has(fonts[0] as string)) out.add(fonts.join(','));
  }
  return [...out];
}
