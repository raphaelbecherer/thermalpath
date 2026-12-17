import type { WindFit } from '../../lib/sites';
import { FIT_STYLE } from './fitStyle';

/** Arrow pointing downwind (like the map's wind arrows) with the fit icon. */
export function WindArrow({
  dirFrom,
  fit,
  size = 18,
}: {
  dirFrom?: number;
  fit: WindFit;
  size?: number;
}) {
  const st = FIT_STYLE[fit];
  return (
    <span className="inline-flex flex-col items-center leading-none" aria-hidden>
      {dirFrom !== undefined && Number.isFinite(dirFrom) ? (
        <svg width={size} height={size} viewBox="-10 -10 20 20">
          <g transform={`rotate(${dirFrom + 180})`}>
            <path d="M0,-8 L5,2 L1.5,1 L1.5,8 L-1.5,8 L-1.5,1 L-5,2 Z" style={{ fill: st.color }} />
          </g>
        </svg>
      ) : (
        <span style={{ height: size }} />
      )}
      <span className="text-[11px] font-bold" style={{ color: st.color }}>
        {st.icon}
      </span>
    </span>
  );
}
