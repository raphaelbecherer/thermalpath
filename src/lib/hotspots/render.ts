import { mercatorLat, rampColor, type Rgba } from '../forecast/derived';
import { sampleHotspot, type HotspotGrid } from './personal';

/** Personal hotspot palette over the value: below neutral grey-blue, above violet → magenta. */
const UP: ReadonlyArray<{ at: number; color: Rgba }> = [
  { at: 0, color: [167, 139, 250, 60] },
  { at: 0.5, color: [139, 92, 246, 150] },
  { at: 1, color: [219, 39, 119, 210] },
];

/** RGBA colour of a hotspot sample (transparent without data). */
export function hotspotColor(value: number | undefined, neutral: number): Rgba {
  if (value === undefined || Number.isNaN(value)) return [0, 0, 0, 0];
  if (value < neutral) {
    const a = Math.round(Math.min(1, (neutral - value) / 0.2) * 90);
    return [100, 116, 139, a];
  }
  return rampColor(UP, (value - neutral) / (1 - neutral));
}

/**
 * Render the personal hotspot grid over `bbox` (rows spaced in Web Mercator, like the other
 * overlays).
 */
export function renderHotspotRaster(
  g: HotspotGrid,
  bbox: readonly [number, number, number, number],
  width: number,
  height: number,
): Uint8ClampedArray<ArrayBuffer> {
  const [w, s, e, n] = bbox;
  const px = new Uint8ClampedArray(width * height * 4);
  for (let row = 0; row < height; row++) {
    const lat = mercatorLat(n, s, (row + 0.5) / height);
    for (let col = 0; col < width; col++) {
      const lon = w + ((e - w) * (col + 0.5)) / width;
      const c = hotspotColor(sampleHotspot(g, lat, lon)?.value, g.config.neutral);
      px.set(c, (row * width + col) * 4);
    }
  }
  return px;
}
