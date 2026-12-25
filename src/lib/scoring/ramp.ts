import { SCORE_STOPS, type ColorStop } from './heatmap';

const css = ([r, g, b, a]: ColorStop['color']) => `rgb(${r} ${g} ${b} / ${(a / 255).toFixed(3)})`;

/** A colour ramp as a CSS gradient, each stop at its true position between `from` and `to`. */
export function rampGradient(
  stops: readonly ColorStop[],
  { from = stops[0]!.at, to = stops[stops.length - 1]!.at, angle = 'to right' } = {},
): string {
  const parts = stops.map((s) => {
    const pct = ((s.at - from) / (to - from)) * 100;
    return `${css(s.color)} ${Number(pct.toFixed(2))}%`;
  });
  return `linear-gradient(${angle}, ${parts.join(', ')})`;
}

/** The thermal score scale, 0–100, as drawn on the map. */
export const SCORE_GRADIENT = rampGradient(SCORE_STOPS, { from: 0, to: 100 });
