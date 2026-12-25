import { solidScoreColor } from '../../lib/scoring';
import { isLaunchable, type SiteHour } from '../../lib/sites';

const H = 22;
const W = 4;
const GAP = 2;

/**
 * The day at one launch site as twelve tiny bars: height and colour are the score, hours in
 * which the wind does not fit the launch are grey. Decorative next to the row's text.
 */
export function MiniBars({ hours }: { hours: readonly SiteHour[] }) {
  const w = hours.length * (W + GAP) - GAP;
  return (
    <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} aria-hidden className="shrink-0">
      {hours.map((h, i) => {
        const ok = Number.isFinite(h.score);
        const height = ok ? Math.max(2, (Math.min(100, h.score) / 100) * H * 1.15) : 2;
        const top = Math.max(0, H - height);
        return (
          <path
            key={h.hour}
            // Rounded data end, square at the baseline.
            d={`M${i * (W + GAP)},${H}V${top + 1.25}a1.25,1.25 0 0 1 1.25,-1.25h${W - 2.5}a1.25,1.25 0 0 1 1.25,1.25V${H}Z`}
            style={{
              fill:
                ok && isLaunchable(h) && h.score >= 12
                  ? solidScoreColor(h.score)
                  : 'var(--color-raised-2)',
            }}
          />
        );
      })}
    </svg>
  );
}
