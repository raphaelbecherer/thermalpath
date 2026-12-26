import type { Map as MlMap } from 'maplibre-gl';
import type { BasemapTheme } from './basemapStyle';

const FONT = "'Inter Variable', Inter, system-ui, sans-serif";

/** Ring that lifts a mark off the map, and the ink of neutral marks. */
export const MARK_COLORS: Record<BasemapTheme, { ring: string; ink: string; paper: string }> = {
  dark: { ring: '#0a0e12', ink: '#f3f6f8', paper: '#12181d' },
  light: { ring: '#ffffff', ink: '#0f1a22', paper: '#ffffff' },
};

export interface MarkLook {
  /** Of the disc, without the ring (px). */
  radius: number;
  fill: string;
  ring: string;
  /** A line inside the edge of the disc, for hollow marks. */
  edge?: string;
  /** A second ring around the first, for the chosen mark. */
  halo?: string;
}

const RING = 2.5;
const HALO = 2.5;
const EDGE = 2.5;

/** Text in the middle of a mark: digits and capitals are 0.727 em tall in Inter. */
export function markText(ctx: CanvasRenderingContext2D, text: string, px: number, color: string) {
  ctx.fillStyle = color;
  ctx.font = `600 ${px}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(text, 0, px * 0.3635);
}

/**
 * Registers a round symbol with the map if it is missing. `draw` puts something on the disc,
 * with the origin at its centre.
 */
export function ensureMark(
  map: MlMap,
  id: string,
  look: MarkLook,
  draw: (ctx: CanvasRenderingContext2D) => void,
): string {
  if (map.hasImage(id)) return id;
  const scale = Math.max(2, Math.ceil(window.devicePixelRatio || 1));
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return id;
  const outer = look.radius + RING + (look.halo ? HALO : 0);
  // One spare pixel keeps the edge smooth.
  const size = 2 * (outer + 1);
  canvas.width = canvas.height = Math.ceil(size * scale);
  ctx.scale(scale, scale);
  ctx.translate(size / 2, size / 2);
  const disc = (radius: number, fill: string) => {
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  if (look.halo) disc(outer, look.halo);
  disc(look.radius + RING, look.ring);
  if (look.edge) disc(look.radius, look.edge);
  disc(look.edge ? look.radius - EDGE : look.radius, look.fill);
  draw(ctx);
  map.addImage(id, ctx.getImageData(0, 0, canvas.width, canvas.height), { pixelRatio: scale });
  return id;
}
