import type { WindFit } from '../../lib/sites';
import { FIT_STYLE } from './fitStyle';

/** Arrow pointing downwind, like the wind arrows on the map, in the colour of the wind fit. */
export function WindArrow({
  dirFrom,
  fit,
  size = 16,
}: {
  dirFrom?: number;
  fit: WindFit;
  size?: number;
}) {
  if (dirFrom === undefined || !Number.isFinite(dirFrom))
    return <span className="inline-block shrink-0" style={{ width: size, height: size }} />;
  return (
    <svg width={size} height={size} viewBox="-10 -10 20 20" aria-hidden className="shrink-0">
      <path
        d="M0,-8.5 L6,4 Q0,0.5 -6,4 Z"
        transform={`rotate(${dirFrom + 180}) translate(0 2)`}
        style={{ fill: FIT_STYLE[fit].color }}
      />
    </svg>
  );
}
