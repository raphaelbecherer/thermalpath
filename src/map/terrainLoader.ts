import { config } from '../config';
import { bilinear, gridBBox, type BBox, type ForecastGrid } from '../lib/forecast';
import {
  TileElevationSampler,
  buildTerrainGrid,
  cellGridSpec,
  chooseTileZoom,
  decodeTerrariumPixels,
  tileKey,
  tilesForBBox,
  tilesForPoints,
  type TerrainGrid,
  type TileId,
} from '../lib/terrain';
import type { TerrainSource } from '../store/terrainStore';

/** Decoded tiles (null = failed), kept for the session. ~256 KB each. */
const tileCache = new Map<string, Promise<Float32Array | null>>();
const MAX_CACHED_TILES = 64;

function tileUrl(t: TileId): string {
  return config.terrain.terrariumTilesUrl
    .replace('{z}', String(t.z))
    .replace('{x}', String(t.x))
    .replace('{y}', String(t.y));
}

async function fetchTile(t: TileId): Promise<Float32Array | null> {
  try {
    const res = await fetch(tileUrl(t));
    if (!res.ok) return null;
    const bitmap = await createImageBitmap(await res.blob());
    const size = bitmap.width;
    const canvas =
      typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(size, size)
        : Object.assign(document.createElement('canvas'), { width: size, height: size });
    // Only read back, never shown: keep it in main memory.
    const ctx = canvas.getContext('2d', { willReadFrequently: true }) as
      CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    return decodeTerrariumPixels(ctx.getImageData(0, 0, size, size).data, size);
  } catch {
    return null;
  }
}

function getTile(t: TileId): Promise<Float32Array | null> {
  const key = tileKey(t);
  let p = tileCache.get(key);
  if (!p) {
    p = fetchTile(t);
    tileCache.set(key, p);
    // Failed tiles are retried on the next load.
    void p.then((d) => d ?? tileCache.delete(key));
    if (tileCache.size > MAX_CACHED_TILES) {
      const oldest = tileCache.keys().next().value;
      if (oldest !== undefined) tileCache.delete(oldest);
    }
  }
  return p;
}

/** Loads tiles of one zoom; null when none of them could be loaded. */
async function loadTiles(ids: readonly TileId[]): Promise<TileElevationSampler | null> {
  const data = await Promise.all(ids.map(getTile));
  const tiles = new Map<string, Float32Array>();
  ids.forEach((t, i) => {
    const d = data[i];
    if (d) tiles.set(tileKey(t), d);
  });
  const first = tiles.values().next().value;
  if (!first) return null;
  return new TileElevationSampler(ids[0]!.z, tiles, Math.round(Math.sqrt(first.length)));
}

/**
 * Terrain height (m) under each point of a flown track, as fine as the tile budget allows. Much
 * sharper than the scoring grid, which matters close to ridges. NaN where nothing is known.
 */
export async function elevationsAt(
  points: ReadonlyArray<{ lat: number; lon: number }>,
): Promise<number[]> {
  const s = config.scoring;
  const sampler = await loadTiles(tilesForPoints(points, s.maxTerrainTiles, s.terrainMaxZoom));
  return points.map((p) => sampler?.sample(p.lat, p.lon) ?? NaN);
}

function intersect(a: BBox, b: BBox): BBox {
  return [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
}

function terrainPlan(area: BBox) {
  const s = config.scoring;
  const spec = cellGridSpec(area, s.cellSizeM, s.maxCells);
  if (!spec) return null;
  const bbox: BBox = [
    spec.lonMin,
    spec.latMin,
    spec.lonMin + spec.nx * spec.dLon,
    spec.latMin + spec.ny * spec.dLat,
  ];
  const z = chooseTileZoom(bbox, spec.cellSizeM, s.maxTerrainTiles, s.terrainMaxZoom);
  return { spec, tiles: tilesForBBox(bbox, z) };
}

/**
 * Start loading the terrain of a view next to its forecast instead of after it. The forecast
 * area covers the view, so `loadTerrain` then finds the same tiles.
 */
export function prefetchTerrain(view: BBox): void {
  terrainPlan(view)?.tiles.forEach((t) => void getTile(t));
}

/**
 * Terrain grid (~500 m cells) over the visible part of the forecast area. Elevations come
 * from AWS Terrarium tiles; where tiles can't be loaded, from Open-Meteo's point elevations
 * (coarse, so slopes are underestimated — the source is reported).
 */
export async function loadTerrain(
  view: BBox,
  forecast: ForecastGrid,
): Promise<{ terrain: TerrainGrid; source: TerrainSource } | null> {
  const plan = terrainPlan(intersect(view, gridBBox(forecast.grid)));
  if (!plan) return null;
  const { spec } = plan;
  const sampler = await loadTiles(plan.tiles);
  const fromForecast = (lat: number, lon: number) =>
    bilinear(forecast.grid, forecast.elevation, lat, lon);
  if (!sampler) return { terrain: buildTerrainGrid(spec, fromForecast), source: 'forecast' };
  const terrain = buildTerrainGrid(spec, (lat, lon) => {
    const e = sampler.sample(lat, lon);
    return Number.isNaN(e) ? fromForecast(lat, lon) : e;
  });
  return { terrain, source: 'dem' };
}
