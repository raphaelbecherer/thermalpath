import { useId } from 'react';
import { monotoneArea, monotonePath, runs } from '../../lib/chart';
import { SCORE_STOPS } from '../../lib/scoring';

export interface AreaHour {
  hour: number;
  /** 0–100, NaN without a forecast. */
  score: number;
}

/**
 * The thermal score over the hours as an area in the map's own colour scale: 100 units per hour
 * across, the score upwards. Stretches to its box; strokes keep their width. For use in an SVG
 * with viewBox `0 0 (hours − 1) · 100 100`.
 */
export function ScoreArea({
  hours,
  strokeWidth = 1.75,
}: {
  hours: readonly AreaHour[];
  strokeWidth?: number;
}) {
  const id = useId();
  const first = hours[0]?.hour ?? 0;
  const parts = runs(hours, (h) => Number.isFinite(h.score)).map((run) =>
    run.map((h) => [(h.hour - first) * 100, 100 - h.score] as const),
  );
  return (
    <>
      <defs>
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1="100" x2="0" y2="0">
          {SCORE_STOPS.map((s) => (
            <stop
              key={s.at}
              offset={s.at / 100}
              stopColor={`rgb(${s.color.slice(0, 3).join(' ')})`}
              stopOpacity={s.color[3] / 255}
            />
          ))}
        </linearGradient>
      </defs>
      {parts.map((p) => (
        <g key={p[0]![0]}>
          <path d={monotoneArea(p, 100)} fill={`url(#${id})`} />
          <path
            d={monotonePath(p)}
            fill="none"
            stroke="var(--color-text)"
            strokeWidth={strokeWidth}
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </g>
      ))}
    </>
  );
}
