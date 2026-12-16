import type { HotspotProvider } from '../scoring/evaluate';
import type { TileElevationSampler } from '../terrain/tiles';

/**
 * Hotspot intensity 0..1 of one KK7 tile pixel, NaN where transparent (no data). KK7 colours
 * hotspots from blue (rare) over green and yellow to red (frequent); the hue is mapped
 * linearly (blue 240° → 0.2, red 0° → 1, purple/magenta → 1) and scaled by the opacity.
 * The palette is not documented, so this is an approximation (see README).
 */
export function kk7Intensity(r: number, g: number, b: number, a: number): number {
  if (a < 16) return NaN;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let hue = 0;
  if (d > 0) {
    if (max === r) hue = 60 * (((g - b) / d + 6) % 6);
    else if (max === g) hue = 60 * ((b - r) / d + 2);
    else hue = 60 * ((r - g) / d + 4);
  }
  const fromHue = d < 20 ? 0.5 : hue > 240 ? 1 : 1 - (0.8 * hue) / 240;
  return Math.min(1, Math.max(0, fromHue * (0.5 + (0.5 * a) / 255)));
}

/** Decode RGBA tile pixels into intensities (NaN = no data). */
export function decodeKk7Pixels(rgba: ArrayLike<number>, size: number): Float32Array {
  const out = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++)
    out[i] = kk7Intensity(rgba[i * 4]!, rgba[i * 4 + 1]!, rgba[i * 4 + 2]!, rgba[i * 4 + 3]!);
  return out;
}

/**
 * KK7 tiles as a hotspot provider. KK7 only marks places where thermals were recorded, so a
 * marked pixel never lowers the score: value = neutral + (1 − neutral) · intensity. KK7 is
 * built from many pilots' flights, so its density is a fixed, fairly high `density`.
 */
export function kk7HotspotProvider(
  sampler: Pick<TileElevationSampler, 'sample'>,
  neutral = 0.5,
  density = 0.6,
): HotspotProvider {
  const v = (lat: number, lon: number) => {
    const x = sampler.sample(lat, lon);
    return Number.isNaN(x) ? undefined : neutral + (1 - neutral) * x;
  };
  return {
    valueAt: v,
    densityAt: (lat, lon) => (v(lat, lon) === undefined ? undefined : density),
  };
}
