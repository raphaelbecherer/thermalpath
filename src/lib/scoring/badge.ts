import { SCORE_STOPS, scoreColor, type Rgba } from './heatmap';

/** WCAG relative luminance of an sRGB colour (0–255 channels). */
export function relativeLuminance(r: number, g: number, b: number): number {
  const lin = (c: number) => {
    const x = c / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG contrast ratio between two luminances. */
export function contrastRatio(l1: number, l2: number): number {
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * The two text colours used on score badges. Black, not the brand navy: on the mid-tone reds
 * where dark and light text contrast equally, only pure black and white both reach 4.5:1.
 */
export const BADGE_DARK = '#000000';
export const BADGE_LIGHT = '#ffffff';

/** Text colour for a number drawn on a score colour: whichever contrasts more. */
export function badgeTextColor(r: number, g: number, b: number): string {
  const l = relativeLuminance(r, g, b);
  return contrastRatio(l, 0) >= contrastRatio(l, 1) ? BADGE_DARK : BADGE_LIGHT;
}

/** Scores below this get no heat colour: there is nothing to gain at that spot or hour. */
export const BADGE_NEUTRAL_BELOW = 12;

/** Opaque heat colour for marks that must stay visible on any surface (chips, bars, charts). */
export function solidScoreColor(score: number): string {
  const [r, g, b] = scoreColor(SCORE_STOPS, Math.max(score, 20), [0, 0, 0, 0] as Rgba);
  return `rgb(${r}, ${g}, ${b})`;
}

/** Background and text colour of a score chip; null for a neutral chip (low or no score). */
export function scoreBadge(score: number): { bg: string; fg: string } | null {
  if (!Number.isFinite(score) || score < BADGE_NEUTRAL_BELOW) return null;
  const [r, g, b] = scoreColor(SCORE_STOPS, Math.max(score, 20), [0, 0, 0, 0] as Rgba);
  return { bg: `rgb(${r}, ${g}, ${b})`, fg: badgeTextColor(r, g, b) };
}
