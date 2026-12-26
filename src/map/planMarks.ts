import type { Map as MlMap } from 'maplibre-gl';
import type { BasemapTheme } from './basemapStyle';
import { ensureMark, MARK_COLORS, markText } from './marks';

/** Task points on the map, drawn like the symbols beside them in the plan panel (TaskMark). */
export type PlanMark = 'launch' | 'goal' | 'tp1' | 'tp2';

/** What stands out on the disc. */
const GLYPH: Record<BasemapTheme, string> = { dark: '#0d1419', light: '#ffffff' };
/** IconFlag, in its 24 px box. */
const FLAG = 'M6 21V4M6 5c4-2 7 2 12 0v8c-5 2-8-2-12 0';

/** Registers the symbol with the map if it is missing, and returns its image id. */
export function ensurePlanMark(map: MlMap, mark: PlanMark, theme: BasemapTheme): string {
  const { ink, ring } = MARK_COLORS[theme];
  const glyph = GLYPH[theme];
  const look = { radius: mark === 'launch' ? 10 : 12, fill: ink, ring };
  return ensureMark(map, `plan-${theme}-${mark}`, look, (ctx) => {
    if (mark === 'launch') {
      ctx.beginPath();
      ctx.arc(0, 0, 3.75, 0, Math.PI * 2);
      ctx.fillStyle = glyph;
      ctx.fill();
    } else if (mark === 'goal') {
      ctx.scale(14 / 24, 14 / 24);
      ctx.translate(-12.5, -12.5);
      ctx.strokeStyle = glyph;
      ctx.lineWidth = 2.6;
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.stroke(new Path2D(FLAG));
    } else markText(ctx, mark === 'tp1' ? '1' : '2', 13, glyph);
  });
}
