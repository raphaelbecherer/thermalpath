// @ts-expect-error -- plain JS tooling module without types
import { check, contrast } from '../../scripts/contrast.mjs';
import {
  SCORE_STOPS,
  badgeTextColor,
  contrastRatio,
  relativeLuminance,
  scoreColor,
  type Rgba,
} from '../../src/lib/scoring';

type Row = { theme: string; fg: string; bg: string; ratio: number; min: number; ok: boolean };

describe('design token contrast (WCAG AA)', () => {
  it('meets the minimum for every text and UI pair in all themes', () => {
    const failing = (check() as Row[]).filter((r) => !r.ok);
    expect(failing).toEqual([]);
  });

  it('matches the reference contrast maths', () => {
    expect(contrastRatio(relativeLuminance(0, 0, 0), relativeLuminance(255, 255, 255))).toBeCloseTo(
      21,
      5,
    );
    expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
  });

  it('keeps the score number readable on every badge colour', () => {
    // Badges use the score ramp from 25 up (src/components/InfoCard.tsx, SiteList.tsx). The
    // numbers are 20 px+ extra-bold, i.e. WCAG "large text" (3:1); navy or white is picked per
    // colour, which keeps every step at 4:1 or more.
    for (let s = 25; s <= 100; s += 5) {
      const [r, g, b] = scoreColor(SCORE_STOPS, s, [0, 0, 0, 0] as Rgba);
      const hex = `#${[r, g, b].map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}`;
      expect(contrast(badgeTextColor(r, g, b), hex), `score ${s} (${hex})`).toBeGreaterThanOrEqual(
        4,
      );
    }
  });
});
