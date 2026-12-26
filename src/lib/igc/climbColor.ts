import { badgeTextColor } from '../scoring/badge';

type Rgb = readonly [number, number, number];
export interface ClimbStop {
  /** Climb rate (m/s), negative = sinking. */
  at: number;
  color: Rgb;
}

/**
 * Climb rate as a colour, for the track on the map, the thermals and the altitude chart. Rising
 * air runs through the heatmap's yellow, orange and red, so strong climbs match strong forecasts;
 * sink turns blue, and normal glides stay quiet in between. One set per theme: the light map
 * needs darker yellows.
 */
export const CLIMB_STOPS: Record<'dark' | 'light', readonly ClimbStop[]> = {
  dark: [
    { at: -3, color: [61, 139, 255] },
    { at: -1.2, color: [123, 163, 207] },
    { at: 0, color: [167, 179, 188] },
    { at: 0.4, color: [240, 215, 140] },
    { at: 1, color: [255, 196, 66] },
    { at: 2, color: [249, 139, 38] },
    { at: 3, color: [232, 64, 42] },
    { at: 4.5, color: [207, 31, 56] },
  ],
  light: [
    { at: -3, color: [27, 95, 224] },
    { at: -1.2, color: [79, 126, 176] },
    { at: 0, color: [108, 122, 133] },
    { at: 0.4, color: [199, 154, 31] },
    { at: 1, color: [217, 145, 0] },
    { at: 2, color: [224, 102, 12] },
    { at: 3, color: [203, 42, 26] },
    { at: 4.5, color: [151, 16, 31] },
  ],
};

function at(stops: readonly ClimbStop[], v: number): Rgb {
  const first = stops[0]!;
  const last = stops[stops.length - 1]!;
  if (!(v > first.at)) return first.color;
  if (v >= last.at) return last.color;
  const i = stops.findIndex((s) => v < s.at);
  const a = stops[i - 1]!;
  const b = stops[i]!;
  const f = (v - a.at) / (b.at - a.at);
  const mix = (k: 0 | 1 | 2) => Math.round(a.color[k] + (b.color[k] - a.color[k]) * f);
  return [mix(0), mix(1), mix(2)];
}

const css = ([r, g, b]: Rgb) => `rgb(${r}, ${g}, ${b})`;

/** Colour of a climb rate (m/s). */
export function climbColor(v: number, theme: 'dark' | 'light'): string {
  return css(at(CLIMB_STOPS[theme], v));
}

/** Colours of a mark with a number on it: the climb colour and the text that reads on it. */
export function climbBadge(v: number, theme: 'dark' | 'light'): { bg: string; fg: string } {
  const c = at(CLIMB_STOPS[theme], v);
  return { bg: css(c), fg: badgeTextColor(...(c as [number, number, number])) };
}

/** The scale from strong sink to strong climb as a CSS gradient, for legends. */
export function climbGradient(theme: 'dark' | 'light', from: number, to: number): string {
  const stops = CLIMB_STOPS[theme].filter((s) => s.at > from && s.at < to);
  const pct = (v: number) => `${Math.round(((v - from) / (to - from)) * 1000) / 10}%`;
  return `linear-gradient(90deg, ${[
    `${climbColor(from, theme)} 0%`,
    ...stops.map((s) => `${css(s.color)} ${pct(s.at)}`),
    `${climbColor(to, theme)} 100%`,
  ].join(', ')})`;
}
