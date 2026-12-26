import type { Map as MlMap } from 'maplibre-gl';
import { climbBadge } from '../lib/igc';
import { solidScoreColor } from '../lib/scoring';
import type { BasemapTheme } from './basemapStyle';
import { ensureMark, MARK_COLORS, markText } from './marks';

/** Missed thermals carry letters, so they are not mistaken for the pilot's own (numbers). */
export const missedLetter = (i: number): string => String.fromCharCode(65 + (i % 26));

/** Number of a flown thermal on the colour of its climb (ClimbMark in the panel). */
export function ensureThermalMark(
  map: MlMap,
  n: number,
  climb: number,
  active: boolean,
  theme: BasemapTheme,
): string {
  const v = Math.round(climb * 10) / 10;
  const { bg, fg } = climbBadge(v, theme);
  const { ring, ink } = MARK_COLORS[theme];
  return ensureMark(
    map,
    `thermal-${theme}-${n}-${v}${active ? '-on' : ''}`,
    { radius: active ? 13 : 10, fill: bg, ring, halo: active ? ink : undefined },
    (ctx) => markText(ctx, String(n), active ? 14 : n > 9 ? 11 : 12, fg),
  );
}

/** Letter of a missed thermal in a ring of its score's colour. */
export function ensureMissedMark(
  map: MlMap,
  i: number,
  score: number,
  active: boolean,
  theme: BasemapTheme,
): string {
  const s = Math.round(score);
  const { ring, ink, paper } = MARK_COLORS[theme];
  return ensureMark(
    map,
    `missed-${theme}-${i}-${s}${active ? '-on' : ''}`,
    {
      radius: active ? 13 : 10,
      fill: paper,
      ring,
      edge: solidScoreColor(s),
      halo: active ? ink : undefined,
    },
    (ctx) => markText(ctx, missedLetter(i), active ? 13 : 11, ink),
  );
}
