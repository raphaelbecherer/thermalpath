import { climbBadge } from '../../lib/igc';
import { useUiStore } from '../../store/uiStore';

/** Number of a thermal on the colour of its climb, the same as on the map. */
export function ClimbMark({
  n,
  climb,
  className = '',
}: {
  n: number;
  climb: number;
  className?: string;
}) {
  const { bg, fg } = climbBadge(
    climb,
    useUiStore((s) => s.theme),
  );
  return (
    <span
      aria-hidden
      className={`num inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs leading-none font-semibold ${className}`}
      style={{ background: bg, color: fg }}
    >
      {n}
    </span>
  );
}
