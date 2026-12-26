import { decodeTerrarium } from './terrarium';

/** [west, south, east, north] in degrees. */
export type LonLatBBox = readonly [number, number, number, number];

export interface TileId {
  z: number;
  x: number;
  y: number;
}

/** Web Mercator ground resolution at the equator for a 256 px tile at zoom 0 (m/px). */
export const EQUATOR_M_PER_PX = 156543.03392;

/** Fractional slippy-map tile coordinates of a point. */
export function lonLatToTile(lon: number, lat: number, z: number): { x: number; y: number } {
  const n = 2 ** z;
  const latR = (Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI) / 180;
  return {
    x: ((lon + 180) / 360) * n,
    y: ((1 - Math.log(Math.tan(latR) + 1 / Math.cos(latR)) / Math.PI) / 2) * n,
  };
}

/** Metres per pixel of a 256 px tile at zoom z and latitude lat. */
export function metresPerPixel(z: number, lat: number): number {
  return (EQUATOR_M_PER_PX * Math.cos((lat * Math.PI) / 180)) / 2 ** z;
}

/** Tiles covering a bbox at zoom z. */
export function tilesForBBox(bbox: LonLatBBox, z: number): TileId[] {
  const [w, s, e, n] = bbox;
  const a = lonLatToTile(w, n, z);
  const b = lonLatToTile(e, s, z);
  const max = 2 ** z - 1;
  const out: TileId[] = [];
  for (let y = Math.max(0, Math.floor(a.y)); y <= Math.min(max, Math.floor(b.y)); y++) {
    for (let x = Math.max(0, Math.floor(a.x)); x <= Math.min(max, Math.floor(b.x)); x++) {
      out.push({ z, x, y });
    }
  }
  return out;
}

/**
 * Zoom level for sampling elevation on a grid with `cellSizeM` cells: the lowest zoom whose
 * pixels are at most half a cell, reduced until the bbox needs at most `maxTiles` tiles.
 */
export function chooseTileZoom(
  bbox: LonLatBBox,
  cellSizeM: number,
  maxTiles: number,
  maxZoom: number,
): number {
  const lat = (bbox[1] + bbox[3]) / 2;
  let z = 0;
  while (z < maxZoom && metresPerPixel(z, lat) > cellSizeM / 2) z++;
  while (z > 0 && tilesForBBox(bbox, z).length > maxTiles) z--;
  return z;
}

/** The tiles under a set of points, at the finest zoom that needs at most `maxTiles` of them. */
export function tilesForPoints(
  points: ReadonlyArray<{ lat: number; lon: number }>,
  maxTiles: number,
  maxZoom: number,
): TileId[] {
  for (let z = maxZoom; z >= 0; z--) {
    const tiles = new Map<string, TileId>();
    for (const p of points) {
      const t = lonLatToTile(p.lon, p.lat, z);
      const id = { z, x: Math.floor(t.x), y: Math.floor(t.y) };
      tiles.set(tileKey(id), id);
      if (tiles.size > maxTiles) break;
    }
    if (tiles.size <= maxTiles) return [...tiles.values()];
  }
  return [];
}

export function tileKey(t: TileId): string {
  return `${t.z}/${t.x}/${t.y}`;
}

/** Decode RGBA pixels of a Terrarium PNG into elevations (m). */
export function decodeTerrariumPixels(rgba: ArrayLike<number>, size: number): Float32Array {
  const out = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    out[i] = decodeTerrarium(rgba[i * 4]!, rgba[i * 4 + 1]!, rgba[i * 4 + 2]!);
  }
  return out;
}

/**
 * Bilinear elevation lookup across a set of decoded tiles at one zoom level. Pixel values are
 * taken at pixel centres; a missing tile yields NaN for points that need it.
 */
export class TileElevationSampler {
  constructor(
    readonly z: number,
    private readonly tiles: ReadonlyMap<string, Float32Array>,
    readonly tileSize = 256,
  ) {}

  private pixel(px: number, py: number): number {
    const size = this.tileSize;
    const tx = Math.floor(px / size);
    const ty = Math.floor(py / size);
    const data = this.tiles.get(`${this.z}/${tx}/${ty}`);
    if (!data) return NaN;
    return data[(py - ty * size) * size + (px - tx * size)] ?? NaN;
  }

  sample(lat: number, lon: number): number {
    const t = lonLatToTile(lon, lat, this.z);
    const fx = t.x * this.tileSize - 0.5;
    const fy = t.y * this.tileSize - 0.5;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const v00 = this.pixel(x0, y0);
    const v10 = this.pixel(x0 + 1, y0);
    const v01 = this.pixel(x0, y0 + 1);
    const v11 = this.pixel(x0 + 1, y0 + 1);
    let sum = 0;
    let wsum = 0;
    const add = (v: number, w: number) => {
      if (Number.isNaN(v) || w === 0) return;
      sum += v * w;
      wsum += w;
    };
    add(v00, (1 - tx) * (1 - ty));
    add(v10, tx * (1 - ty));
    add(v01, (1 - tx) * ty);
    add(v11, tx * ty);
    return wsum === 0 ? NaN : sum / wsum;
  }
}
