import { useRef, useState, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { runs } from '../../lib/chart';
import { hh } from '../../lib/format';
import { IconWarning } from '../ui/icons';
import { ScoreArea, type AreaHour } from '../ui/ScoreArea';

export interface CurveHour extends AreaHour {
  /** A weather risk is forecast for this hour. */
  risk?: boolean;
}

interface Props {
  hours: readonly CurveHour[];
  /** Selected hour. */
  hour: number;
  onHour: (hour: number) => void;
  /** Accessible name of the time control, and its value in words. */
  label: string;
  valueText: string;
  /** Best hours of the day, first and last inclusive. */
  window?: { start: number; end: number } | null;
  /** Current time as a fractional hour when the curve shows today, else null. */
  now?: number | null;
  /** What the tooltip says about an hour (mouse only; the same facts are in the read-out). */
  describe?: (hour: number) => string;
  /** The curve belongs to an earlier state while new data loads. */
  busy?: boolean;
  className?: string;
}

/**
 * The day's thermals and the time control in one: an area over the hours, filled with the score
 * scale of the map (height and colour say the same thing), and a playhead to drag. A native
 * range input underneath gives it keyboard and screen-reader support.
 */
export function DayCurve({
  hours,
  hour,
  onHour,
  label,
  valueText,
  window: best = null,
  now = null,
  describe,
  busy = false,
  className = 'h-14',
}: Props) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const first = hours[0]?.hour ?? 8;
  const last = hours[hours.length - 1]?.hour ?? 19;
  const n = Math.max(1, last - first);
  // Plot units: 100 per hour across, the score itself upwards.
  const x = (h: number) => (h - first) * 100;
  const pct = (h: number) => ((h - first) / n) * 100;
  const clamp = (h: number) => Math.min(last, Math.max(first, h));
  const score = hours.find((h) => h.hour === hour)?.score ?? NaN;
  const risks = runs(hours, (h) => !!h.risk);

  const hourAt = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    return clamp(Math.round(((clientX - r.left) / Math.max(1, r.width)) * n) + first);
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    input.current?.focus({ preventScroll: true });
    setHover(null);
    onHour(hourAt(e.clientX));
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) onHour(hourAt(e.clientX));
    else if (e.pointerType === 'mouse') setHover(hourAt(e.clientX));
  };

  return (
    <div
      onPointerDown={down}
      onPointerMove={move}
      onPointerLeave={() => setHover(null)}
      className="relative cursor-pointer touch-pan-y rounded-chip select-none has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-4 has-[input:focus-visible]:outline-focus"
    >
      <div ref={box} className={`relative ${className}`}>
        <svg
          viewBox={`0 0 ${n * 100} 100`}
          preserveAspectRatio="none"
          aria-hidden
          className={`absolute inset-0 h-full w-full overflow-visible transition-opacity ${busy ? 'opacity-40' : ''}`}
        >
          <path
            d={`M0,50H${n * 100}`}
            stroke="var(--color-border)"
            vectorEffect="non-scaling-stroke"
          />
          {risks.map((r) => {
            const a = x(clamp(r[0]!.hour - 0.5));
            const b = x(clamp(r[r.length - 1]!.hour + 0.5));
            return (
              <g key={r[0]!.hour}>
                <rect
                  x={a}
                  width={b - a}
                  y="0"
                  height="100"
                  fill="var(--color-danger)"
                  opacity="0.07"
                />
                <path
                  d={`M${a},0H${b}`}
                  stroke="var(--color-danger)"
                  strokeWidth="2"
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            );
          })}
          <ScoreArea hours={hours} />
          {now !== null && now > first && (
            // Hours already gone fade back.
            <rect
              x="0"
              width={x(clamp(now))}
              y="-4"
              height="104"
              fill="var(--color-surface)"
              opacity="0.62"
            />
          )}
          <path
            d={`M0,100H${n * 100}`}
            stroke="var(--color-border-strong)"
            strokeOpacity="0.55"
            vectorEffect="non-scaling-stroke"
          />
          {best && (
            <path
              d={`M${x(best.start)},100H${x(clamp(best.end + 1))}`}
              stroke="var(--color-text)"
              strokeWidth="3"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
        {risks.map((r) => (
          <IconWarning
            key={r[0]!.hour}
            size={14}
            strokeWidth={2.25}
            className="pointer-events-none absolute top-1.5 text-danger"
            style={{ left: `calc(${pct(clamp(r[0]!.hour - 0.5))}% + 5px)` }}
          />
        ))}
        {hover !== null && hover !== hour && (
          <>
            <span
              aria-hidden
              className="pointer-events-none absolute inset-y-0 w-px -translate-x-1/2 bg-border-strong"
              style={{ left: `${pct(hover)}%` }}
            />
            {describe && (
              <span
                aria-hidden
                className="num pointer-events-none absolute bottom-full z-10 mb-1 -translate-x-1/2 rounded-chip bg-primary px-2 py-1 text-xs font-medium whitespace-nowrap text-on-primary"
                style={{ left: `clamp(4rem, ${pct(hover)}%, calc(100% - 4rem))` }}
              >
                {describe(hover)}
              </span>
            )}
          </>
        )}
        {/* Playhead */}
        <span
          aria-hidden
          className="pointer-events-none absolute -top-1 bottom-0 w-0.5 -translate-x-1/2 rounded-full bg-text"
          style={{ left: `${pct(clamp(hour))}%` }}
        />
        {Number.isFinite(score) && (
          <span
            aria-hidden
            className="pointer-events-none absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-text bg-surface shadow-[0_0_0_2px_var(--color-surface)]"
            style={{ left: `${pct(clamp(hour))}%`, top: `${100 - score}%` }}
          />
        )}
        <input
          ref={input}
          type="range"
          min={first}
          max={last}
          step={1}
          value={hour}
          onChange={(e) => onHour(Number(e.target.value))}
          aria-label={label}
          aria-valuetext={valueText}
          className="pointer-events-none absolute inset-0 m-0 h-full w-full opacity-0"
        />
      </div>
      <div aria-hidden className="relative h-5 text-2xs text-subtle tabular-nums">
        {hours.map((h, i) => (
          <span
            key={h.hour}
            className={`absolute top-1.5 leading-none ${
              i === 0 ? '' : i === hours.length - 1 ? '-translate-x-full' : '-translate-x-1/2'
            } ${
              // Narrow docks label every second hour, and the last one is left out next to it.
              i % 2 === 1 ? 'hidden @xl:inline' : ''
            } ${h.hour === hour ? 'font-semibold text-text' : ''}`}
            style={{ left: `${pct(h.hour)}%` }}
          >
            {String(h.hour).padStart(2, '0')}
          </span>
        ))}
      </div>
      <span className="sr-only">
        {best ? t('day.bestHours', { start: hh(best.start), end: hh(best.end + 1) }) : ''}
      </span>
    </div>
  );
}
