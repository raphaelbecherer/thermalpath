import { describe, expect, it } from 'vitest';
import { CLIMB_STOPS, climbBadge, climbColor, climbGradient } from '../../src/lib/igc';
import { contrastRatio, relativeLuminance } from '../../src/lib/scoring';

const rgb = (css: string) => css.match(/\d+/g)!.map(Number) as [number, number, number];
const luminance = (css: string) =>
  css.startsWith('#')
    ? relativeLuminance(
        ...([1, 3, 5].map((i) => parseInt(css.slice(i, i + 2), 16)) as [number, number, number]),
      )
    : relativeLuminance(...rgb(css));

describe('climbColor', () => {
  it('meets its stops and mixes between them', () => {
    for (const theme of ['dark', 'light'] as const)
      for (const s of CLIMB_STOPS[theme])
        expect(rgb(climbColor(s.at, theme))).toEqual([...s.color]);
    // Half way between 1 m/s (255, 196, 66) and 2 m/s (249, 139, 38).
    expect(climbColor(1.5, 'dark')).toBe('rgb(252, 168, 52)');
  });

  it('holds the end colours beyond the scale and for unknown rates', () => {
    expect(climbColor(-9, 'dark')).toBe(climbColor(-3, 'dark'));
    expect(climbColor(12, 'light')).toBe(climbColor(4.5, 'light'));
    expect(climbColor(NaN, 'dark')).toBe(climbColor(-3, 'dark'));
  });

  it('is blue for sink and warm for climbs', () => {
    for (const theme of ['dark', 'light'] as const) {
      const [r, , b] = rgb(climbColor(-2.5, theme));
      expect(b).toBeGreaterThan(r + 60);
      const [r2, , b2] = rgb(climbColor(2, theme));
      expect(r2).toBeGreaterThan(b2 + 100);
    }
  });
});

describe('climbBadge', () => {
  it('puts readable numbers on every climb colour', () => {
    for (const theme of ['dark', 'light'] as const)
      for (let v = -4; v <= 6; v += 0.1) {
        const { bg, fg } = climbBadge(v, theme);
        expect(contrastRatio(luminance(bg), luminance(fg)), `${theme} ${v}`).toBeGreaterThan(4.4);
      }
  });
});

describe('climbGradient', () => {
  it('runs from one end of the legend to the other through the stops between', () => {
    const g = climbGradient('dark', -3, 3);
    expect(g).toContain('rgb(61, 139, 255) 0%');
    expect(g).toContain('rgb(167, 179, 188) 50%');
    expect(g).toContain('rgb(232, 64, 42) 100%');
    expect(g).not.toContain('rgb(207, 31, 56)');
  });
});
