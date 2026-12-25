// @ts-expect-error -- plain JS tooling module without types
import { check, contrast } from '../../scripts/contrast.mjs';
import {
  BADGE_NEUTRAL_BELOW,
  contrastRatio,
  relativeLuminance,
  scoreBadge,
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
    // Black or white is picked per colour. Chip numbers are semibold 13 px or larger.
    for (let s = BADGE_NEUTRAL_BELOW; s <= 100; s++) {
      const { bg, fg } = scoreBadge(s)!;
      const [r, g, b] = bg.match(/\d+/g)!.map(Number) as [number, number, number];
      const hex = `#${[r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
      expect(contrast(fg, hex), `score ${s} (${hex})`).toBeGreaterThanOrEqual(4.5);
    }
    expect(scoreBadge(BADGE_NEUTRAL_BELOW - 1)).toBeNull();
    expect(scoreBadge(NaN)).toBeNull();
  });
});
