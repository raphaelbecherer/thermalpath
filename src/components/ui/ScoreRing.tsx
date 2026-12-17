import { SCORE_STOPS, scoreColor, type Rgba } from '../../lib/scoring';

/**
 * Circular score gauge: a thin arc filled to the score (0–100) in the heatmap colour, with the
 * number in the regular text colour so it stays readable on any panel.
 */
export function ScoreRing({
  score,
  size = 64,
  label,
  testId,
}: {
  score: number;
  size?: number;
  label?: string;
  testId?: string;
}) {
  const s = Math.max(0, Math.min(100, score));
  const stroke = size >= 56 ? 5 : 4;
  const r = (size - stroke) / 2 - 1;
  const c = 2 * Math.PI * r;
  const [cr, cg, cb] = scoreColor(SCORE_STOPS, Math.max(s, 52), [0, 0, 0, 0] as Rgba);
  const color = s < 36 ? 'var(--color-subtle)' : `rgb(${cr},${cg},${cb})`;
  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
      aria-label={label}
      role={label ? 'img' : undefined}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        aria-hidden
        className="-rotate-90"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeOpacity={0.12}
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${(c * s) / 100} ${c}`}
          style={{
            filter: s >= 36 ? `drop-shadow(0 0 6px rgb(${cr} ${cg} ${cb} / 0.45))` : undefined,
          }}
        />
      </svg>
      <span
        data-testid={testId}
        aria-hidden={label ? true : undefined}
        className="num absolute inset-0 flex items-center justify-center font-bold text-text"
        style={{ fontSize: size * 0.36 }}
      >
        {Math.round(s)}
      </span>
    </span>
  );
}
