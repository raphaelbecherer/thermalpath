import { scoreBadge } from '../../lib/scoring';

const SIZES = {
  sm: 'h-5 min-w-7 px-1 text-xs',
  md: 'h-7 min-w-9 px-1.5 text-[0.9375rem]',
  lg: 'h-13 min-w-15 rounded-control px-2 text-[1.75rem]',
} as const;

/**
 * A thermal score (0–100) in its heatmap colour, wherever a score is written as a number. The
 * text colour is picked for contrast; scores too low to matter stay neutral.
 */
export function ScoreChip({
  score,
  size = 'md',
  label,
  testId,
  className = '',
}: {
  /** null: no score (nothing fits, or not loaded). */
  score: number | null;
  size?: keyof typeof SIZES;
  /** Accessible text; without it the chip is read as its number. */
  label?: string;
  testId?: string;
  className?: string;
}) {
  const known = score !== null && Number.isFinite(score);
  const badge = known ? scoreBadge(score) : null;
  return (
    <span
      role={label ? 'img' : undefined}
      aria-label={label}
      className={`num inline-flex shrink-0 items-center justify-center rounded-chip leading-none font-semibold ${SIZES[size]} ${
        badge ? '' : 'bg-raised-2 text-muted'
      } ${className}`}
      style={badge ? { background: badge.bg, color: badge.fg } : undefined}
    >
      <span data-testid={testId}>{known ? Math.round(score) : '–'}</span>
    </span>
  );
}
