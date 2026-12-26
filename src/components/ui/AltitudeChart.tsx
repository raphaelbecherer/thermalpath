import { useId, useMemo, useRef, type PointerEvent } from 'react';
import { linePath, nearestIndex, niceTicks, runs, type Point } from '../../lib/chart';

export interface AltitudePoint {
  /** Position across, in time order. */
  x: number;
  alt: number;
  /** Terrain below (m MSL), NaN when unknown. */
  ground: number;
}

/** A stretch of the flight in a colour of its own: a climb. */
export interface AltitudeBand {
  from: number;
  to: number;
  color: string;
  /** Short name at its top, the thermal's number. */
  label?: string;
}

interface Props {
  points: readonly AltitudePoint[];
  bands?: readonly AltitudeBand[];
  /** Highlighted band. */
  selected?: number | null;
  /** A band was tapped (dragging across it only moves the cursor). */
  onBand?: (i: number) => void;
  xTicks: readonly { at: number; label: string }[];
  /** Point worth marking (index), with the height between terrain and path written beside it. */
  mark?: { index: number; label: string } | null;
  /** Colour of the flight path. */
  line: string;
  /** Point under the cursor (index), or null. */
  cursor: number | null;
  onCursor: (index: number | null) => void;
  /** Accessible name of the position control, and the reading there in words. */
  label: string;
  valueText: string;
  /** Labels closer together than this are left out (percent of the width). */
  labelGap?: number;
  className?: string;
}

const W = 1000;
/** Share of the plot kept free above the highest point, for the labels of the climbs. */
const HEADROOM = 0.17;
/** A pointer that moves less than this between down and up tapped (px). */
const TAP_PX = 6;

/**
 * Altitude over time with the terrain below: a planned route or a recorded flight. Climbs rise
 * as coloured columns. Pointing at it, dragging on it or the arrow keys move a cursor; what it
 * reads is up to the caller, who shows it beside the chart.
 */
export function AltitudeChart({
  points,
  bands = [],
  selected = null,
  onBand,
  xTicks,
  mark = null,
  line,
  cursor,
  onCursor,
  label,
  valueText,
  labelGap = 5,
  className = 'h-28',
}: Props) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const downX = useRef<number | null>(null);
  const n = points.length;
  const x0 = points[0]?.x ?? 0;
  const span = Math.max(1e-9, (points[n - 1]?.x ?? 1) - x0);
  const pctX = (x: number) => ((x - x0) / span) * 100;

  const { lo, hi, ticks } = useMemo(() => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of points) {
      hi = Math.max(hi, p.alt);
      lo = Math.min(lo, p.alt, Number.isFinite(p.ground) ? p.ground : Infinity);
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { lo: 0, hi: 1, ticks: [] };
    const range = Math.max(100, hi - lo);
    lo -= range * 0.06;
    hi += range * HEADROOM;
    return { lo, hi, ticks: niceTicks(lo, hi, 4).filter((v) => v > lo && v < hi) };
  }, [points]);
  const pctY = (v: number) => ((hi - v) / (hi - lo)) * 100;

  const shapes = useMemo(() => {
    const px = (x: number) => ((x - x0) / span) * W;
    const py = (v: number) => ((hi - v) / (hi - lo)) * 100;
    const path = points.map((p): Point => [px(p.x), py(p.alt)]);
    const ground = runs(points, (p) => Number.isFinite(p.ground)).map((r) =>
      r.map((p): Point => [px(p.x), py(p.ground)]),
    );
    return {
      path: linePath(path),
      ground: ground
        .filter((g) => g.length > 1)
        .map((g) => ({
          line: linePath(g),
          area: `${linePath(g)}L${g[g.length - 1]![0]},100L${g[0]![0]},100Z`,
        })),
      bands: bands.map((b) => {
        const inside = points.filter((p) => p.x >= b.from && p.x <= b.to);
        const top = inside.map((p): Point => [px(p.x), py(p.alt)]);
        const floor = inside.map((p): Point => [
          px(p.x),
          py(Number.isFinite(p.ground) ? Math.min(p.ground, p.alt) : lo),
        ]);
        return {
          line: linePath(top),
          area: top.length > 1 ? `${linePath([...top, ...floor.reverse()])}Z` : '',
          peak: Math.max(...inside.map((p) => p.alt)),
        };
      }),
    };
  }, [points, bands, x0, span, lo, hi]);

  const labelled = useMemo(() => {
    const out: number[] = [];
    let last = -Infinity;
    bands.forEach((b, i) => {
      const at = ((b.to - x0) / span) * 100;
      if (!b.label || (at - last < labelGap && i !== selected)) return;
      if (at - last < labelGap) out.pop();
      out.push(i);
      last = at;
    });
    return out;
  }, [bands, selected, labelGap, x0, span]);

  const indexAt = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (clientX - r.left) / Math.max(1, r.width)));
    return nearestIndex(points, (p) => p.x, x0 + f * span);
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || n === 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    input.current?.focus({ preventScroll: true });
    downX.current = e.clientX;
    onCursor(indexAt(e.clientX));
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const tapped = downX.current !== null && Math.abs(e.clientX - downX.current) < TAP_PX;
    downX.current = null;
    if (!tapped || !onBand) return;
    const x = points[indexAt(e.clientX)]!.x;
    const band = bands.findIndex((b) => x >= b.from && x <= b.to);
    if (band >= 0) onBand(band);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (n === 0) return;
    if (e.pointerType === 'mouse' || e.currentTarget.hasPointerCapture?.(e.pointerId))
      onCursor(indexAt(e.clientX));
  };

  const at = cursor === null ? null : points[cursor];
  const marked = mark && !at ? points[mark.index] : undefined;
  if (n < 2) return null;

  return (
    <div className="pl-9">
      <div
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => (downX.current = null)}
        onPointerLeave={(e) => e.pointerType === 'mouse' && onCursor(null)}
        className="relative cursor-crosshair touch-pan-y rounded-chip select-none has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-4 has-[input:focus-visible]:outline-focus"
      >
        <div ref={box} className={`relative ${className}`}>
          <svg
            viewBox={`0 0 ${W} 100`}
            preserveAspectRatio="none"
            aria-hidden
            className="absolute inset-0 h-full w-full overflow-visible"
          >
            <defs>
              {bands.map((b, i) => (
                <linearGradient key={i} id={`${id}-${i}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor={b.color} stopOpacity={i === selected ? 0.85 : 0.6} />
                  <stop offset="1" stopColor={b.color} stopOpacity={i === selected ? 0.3 : 0.1} />
                </linearGradient>
              ))}
            </defs>
            {ticks.map((v) => (
              <path
                key={v}
                d={`M0,${pctY(v)}H${W}`}
                stroke="var(--color-border)"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {shapes.bands.map((b, i) => (
              <path key={i} d={b.area} fill={`url(#${id}-${i})`} />
            ))}
            {shapes.ground.map((g) => (
              <g key={g.line}>
                <path d={g.area} fill="var(--color-ground)" />
                <path
                  d={g.line}
                  fill="none"
                  stroke="var(--color-ground-line)"
                  strokeWidth="1.25"
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            ))}
            <path
              d={shapes.path}
              fill="none"
              stroke={line}
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
            {shapes.bands.map((b, i) => (
              <path
                key={i}
                d={b.line}
                fill="none"
                stroke={bands[i]!.color}
                strokeWidth={i === selected ? 4 : 3}
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {marked && (
              <path
                d={`M${pctX(marked.x) * (W / 100)},${pctY(marked.alt)}V${pctY(marked.ground)}`}
                stroke="var(--color-text)"
                strokeWidth="1.5"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>
          {ticks.map((v) => (
            <span
              key={v}
              aria-hidden
              className="pointer-events-none absolute right-full mr-2 -translate-y-1/2 text-2xs leading-none text-subtle tabular-nums"
              style={{ top: `${pctY(v)}%` }}
            >
              {v}
            </span>
          ))}
          {ticks.length > 0 && pctY(ticks[ticks.length - 1]!) > 14 && (
            <span
              aria-hidden
              className="pointer-events-none absolute top-0 right-full mr-2 text-2xs leading-none text-subtle"
            >
              m
            </span>
          )}
          {labelled.map((i) => (
            <span
              key={i}
              aria-hidden
              className={`halo pointer-events-none absolute -translate-x-1/2 -translate-y-full pb-1 text-2xs leading-none font-semibold tabular-nums ${
                i === selected ? 'text-text' : 'text-muted'
              }`}
              style={{
                left: `${Math.min(98, pctX(bands[i]!.to))}%`,
                top: `${pctY(shapes.bands[i]!.peak)}%`,
              }}
            >
              {bands[i]!.label}
            </span>
          ))}
          {marked && (
            <span
              aria-hidden
              className={`pointer-events-none absolute -translate-y-1/2 rounded-[4px] bg-surface px-1 text-2xs leading-4 font-semibold whitespace-nowrap tabular-nums ${
                pctX(marked.x) > 70 ? '-translate-x-full -ml-1.5' : 'ml-1.5'
              }`}
              style={{
                left: `${pctX(marked.x)}%`,
                top: `${(pctY(marked.alt) + pctY(marked.ground)) / 2}%`,
              }}
            >
              {mark!.label}
            </span>
          )}
          {at && (
            <>
              <span
                aria-hidden
                className="pointer-events-none absolute inset-y-0 w-px -translate-x-1/2 bg-text/70"
                style={{ left: `${pctX(at.x)}%` }}
              />
              <span
                aria-hidden
                className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-[2.5px] border-text bg-surface shadow-[0_0_0_2px_var(--color-surface)]"
                style={{ left: `${pctX(at.x)}%`, top: `${pctY(at.alt)}%` }}
              />
            </>
          )}
          <input
            ref={input}
            type="range"
            min={0}
            max={n - 1}
            step={Math.max(1, Math.round(n / 80))}
            value={cursor ?? 0}
            onFocus={() => cursor === null && onCursor(0)}
            onChange={(e) => onCursor(Number(e.target.value))}
            onBlur={() => onCursor(null)}
            aria-label={label}
            aria-valuetext={valueText}
            className="pointer-events-none absolute inset-0 m-0 h-full w-full opacity-0"
          />
        </div>
        <div aria-hidden className="relative h-5 text-2xs text-subtle tabular-nums">
          {xTicks.map((k) => {
            const p = pctX(k.at);
            return (
              <span
                key={k.at}
                className={`absolute top-1.5 leading-none ${
                  p < 3 ? '' : p > 97 ? '-translate-x-full' : '-translate-x-1/2'
                }`}
                style={{ left: `${p}%` }}
              >
                {k.label}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}
