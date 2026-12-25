import type { Map as MlMap } from 'maplibre-gl';
import { scoreBadge } from '../lib/scoring';
import type { BasemapTheme } from './basemapStyle';

/** Everything that changes how a launch-site pin looks. */
export interface PinLook {
  /** Best launchable score of the day; null while unknown or when the wind never fits. */
  score: number | null;
  selected: boolean;
  theme: BasemapTheme;
}

const FONT = "'Inter Variable', Inter, system-ui, sans-serif";
/** Colours of pins without a score, and of the ring that lifts every pin off the map. */
const NEUTRAL = {
  dark: { fill: '#28323a', text: '#f3f6f8', ring: '#0a0e12', selected: '#f3f6f8' },
  light: { fill: '#ffffff', text: '#42515d', ring: '#ffffff', selected: '#0f1a22' },
} as const;
const EDGE = { dark: 'rgba(243, 246, 248, 0.55)', light: 'rgba(15, 26, 34, 0.55)' } as const;

/** Image id for a look; equal looks share one image. */
export function pinId({ score, selected, theme }: PinLook): string {
  const n = score === null || !Number.isFinite(score) ? 'none' : Math.round(score);
  return `site-${theme}-${n}${selected ? '-on' : ''}`;
}

/** A tag with a small tail whose tip marks the launch; sites without a score get a dot. */
function drawPin(look: PinLook, scale: number): ImageData | null {
  const { score, selected, theme } = look;
  const colors = NEUTRAL[theme];
  const known = score !== null && Number.isFinite(score);
  const badge = known ? scoreBadge(score) : null;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const ring = selected ? 2.5 : 1.5;
  const text = known ? String(Math.round(score)) : '';
  const size = selected ? 14 : 12;
  const font = `600 ${size * scale}px ${FONT}`;
  ctx.font = font;
  const h = selected ? 23 : 19;
  const w = known
    ? Math.max(selected ? 30 : 25, ctx.measureText(text).width / scale + (selected ? 14 : 11))
    : selected
      ? 14
      : 10;
  const tail = known ? (selected ? 6 : 5) : 0;
  const body = known ? h : w;
  // One spare pixel around the ring keeps its edge smooth.
  const pad = ring + 1;
  canvas.width = Math.ceil((w + 2 * pad) * scale);
  canvas.height = Math.ceil((body + tail + 2 * pad) * scale);
  ctx.scale(scale, scale);
  ctx.translate(pad, pad);

  const shape = new Path2D();
  if (known) {
    const r = 5.5;
    const c = w / 2;
    shape.moveTo(r, 0);
    shape.arcTo(w, 0, w, body, r);
    shape.arcTo(w, body, 0, body, r);
    shape.lineTo(c + tail, body);
    shape.lineTo(c, body + tail);
    shape.lineTo(c - tail, body);
    shape.arcTo(0, body, 0, 0, r);
    shape.arcTo(0, 0, w, 0, r);
    shape.closePath();
  } else shape.arc(w / 2, w / 2, w / 2, 0, Math.PI * 2);

  ctx.lineJoin = 'round';
  ctx.strokeStyle = selected ? colors.selected : colors.ring;
  ctx.lineWidth = 2 * ring;
  ctx.stroke(shape);
  ctx.fillStyle = badge?.bg ?? colors.fill;
  ctx.fill(shape);
  if (!badge && !selected) {
    // Neutral pins get a thin edge, or they would sink into the map.
    ctx.strokeStyle = EDGE[theme];
    ctx.lineWidth = 1;
    ctx.stroke(shape);
  }
  if (known) {
    ctx.fillStyle = badge?.fg ?? colors.text;
    ctx.font = `600 ${size}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    // Digits are 0.727 em tall in Inter; this centres them exactly.
    ctx.fillText(text, w / 2, body / 2 + size * 0.3635);
  }
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

/** Registers the image for a look with the map if it is missing, and returns its id. */
export function ensurePin(map: MlMap, look: PinLook): string {
  const id = pinId(look);
  if (!map.hasImage(id)) {
    const scale = Math.max(2, Math.ceil(window.devicePixelRatio || 1));
    const data = drawPin(look, scale);
    if (data) map.addImage(id, data, { pixelRatio: scale });
  }
  return id;
}

/** The pins are drawn with the app's font, which must have arrived first. */
export async function pinFontReady(): Promise<void> {
  try {
    await document.fonts.load("600 12px 'Inter Variable'", '0123456789');
  } catch {
    // No Font Loading API: the fallback font is drawn.
  }
}
