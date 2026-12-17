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

/** Night navy (brand) and white: the two text colours used on score badges. */
export const BADGE_DARK = '#0c1a25';
export const BADGE_LIGHT = '#ffffff';
const DARK_L = relativeLuminance(12, 26, 37);

/** Text colour for a number drawn on a score colour: whichever of navy or white contrasts more. */
export function badgeTextColor(r: number, g: number, b: number): string {
  const l = relativeLuminance(r, g, b);
  return contrastRatio(l, DARK_L) >= contrastRatio(l, 1) ? BADGE_DARK : BADGE_LIGHT;
}
