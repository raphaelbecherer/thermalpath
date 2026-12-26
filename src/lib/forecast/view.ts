import type { BBox } from './types';

/** MapLibre's world is 512 px wide at zoom 0. */
const WORLD_PX = 512;
const RAD = Math.PI / 180;

export interface Camera {
  /** [lon, lat] */
  center: readonly [number, number];
  zoom: number;
}

/**
 * The area a flat, north-up map of `width` × `height` px shows: what MapLibre's getBounds() says
 * once the map exists. `offset` is where on the screen the centre sits, from the middle (px).
 */
export function viewBBox(
  { center: [lon, lat], zoom }: Camera,
  width: number,
  height: number,
  [dx, dy]: readonly [number, number] = [0, 0],
): BBox {
  const world = WORLD_PX * 2 ** zoom;
  // The middle of the screen as fractions of the Mercator world.
  const x = (lon + 180) / 360 - dx / world;
  const y = 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / (2 * Math.PI) - dy / world;
  const lonAt = (px: number) => (x + px / world) * 360 - 180;
  const latAt = (px: number) =>
    (2 * Math.atan(Math.exp((0.5 - y - px / world) * 2 * Math.PI)) - Math.PI / 2) / RAD;
  return [lonAt(-width / 2), latAt(height / 2), lonAt(width / 2), latAt(-height / 2)];
}

/** Two boxes less than about ten metres apart on every side. */
export function sameBBox(a: BBox, b: BBox): boolean {
  return a.every((x, i) => Math.abs(x - b[i]!) < 1e-4);
}
