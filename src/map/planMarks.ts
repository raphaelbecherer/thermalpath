import type { Map as MlMap } from 'maplibre-gl';
import type { BasemapTheme } from './basemapStyle';

/** Task points on the map, drawn like the symbols beside them in the plan panel (TaskMark). */
export type PlanMark = 'launch' | 'goal' | 'tp1' | 'tp2';

const COLORS = {
  dark: { disc: '#f3f6f8', glyph: '#0d1419', ring: '#0a0e12' },
  light: { disc: '#0f1a22', glyph: '#ffffff', ring: '#ffffff' },
} as const;
const FONT = "'Inter Variable', Inter, system-ui, sans-serif";
/** IconFlag, in its 24 px box. */
const FLAG = 'M6 21V4M6 5c4-2 7 2 12 0v8c-5 2-8-2-12 0';

function draw(mark: PlanMark, theme: BasemapTheme, scale: number): ImageData | null {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const c = COLORS[theme];
  const r = mark === 'launch' ? 10 : 12;
  const ring = 2.5;
  const size = 2 * (r + ring + 1);
  canvas.width = canvas.height = Math.ceil(size * scale);
  ctx.scale(scale, scale);
  ctx.translate(size / 2, size / 2);
  const disc = (radius: number, fill: string) => {
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  disc(r + ring, c.ring);
  disc(r, c.disc);
  if (mark === 'launch') disc(3.75, c.glyph);
  else if (mark === 'goal') {
    ctx.save();
    ctx.scale(14 / 24, 14 / 24);
    ctx.translate(-12.5, -12.5);
    ctx.strokeStyle = c.glyph;
    ctx.lineWidth = 2.6;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.stroke(new Path2D(FLAG));
    ctx.restore();
  } else {
    const px = 13;
    ctx.fillStyle = c.glyph;
    ctx.font = `600 ${px}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(mark === 'tp1' ? '1' : '2', 0, px * 0.3635);
  }
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

/** Registers the symbol with the map if it is missing, and returns its image id. */
export function ensurePlanMark(map: MlMap, mark: PlanMark, theme: BasemapTheme): string {
  const id = `plan-${theme}-${mark}`;
  if (!map.hasImage(id)) {
    const scale = Math.max(2, Math.ceil(window.devicePixelRatio || 1));
    const data = draw(mark, theme, scale);
    if (data) map.addImage(id, data, { pixelRatio: scale });
  }
  return id;
}
