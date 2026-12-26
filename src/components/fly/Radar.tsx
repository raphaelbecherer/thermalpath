import { useTranslation } from 'react-i18next';
import { config } from '../../config';
import type { FlyTarget, GpsFix, LiveAircraft, LiveThermal } from '../../lib/fly';
import { climbColor } from '../../lib/igc';
import { LocalProjection } from '../../lib/routing';

/** Climbing and thermals in the colour of a good climb, as everywhere in the app. */
const CLIMB = climbColor(1.8, 'dark');
const PILOT = 'var(--color-hud-muted)';

/** The marks of the radar, for its legend. */
export const RADAR_MARKS = {
  target: <path d="M0 -5 5 0 0 5-5 0Z" fill="#fff" />,
  thermal: <circle r="4.4" fill="none" stroke={CLIMB} strokeWidth="2" />,
  climbing: <circle r="3" fill={CLIMB} />,
  pilot: <circle r="3" fill={PILOT} />,
} as const;

/**
 * Who and what is around, north up, instead of a map (cheap to draw): the pilot in the middle,
 * the target, live pilots and live thermals. Not shown in battery saver mode.
 */
export function Radar({
  fix,
  target,
  aircraft,
  thermals,
}: {
  fix: GpsFix;
  target: FlyTarget | null;
  aircraft: LiveAircraft[];
  thermals: LiveThermal[];
}) {
  const { t } = useTranslation();
  const km = config.fly.radarKm;
  const proj = new LocalProjection(fix.lat, fix.lon);
  const scale = 90 / (km * 1000);
  /** Farther away than the radar reaches: at its edge, in the right direction. */
  const at = (p: { lat: number; lon: number }) => {
    const x = proj.x(p.lon) * scale;
    const y = -proj.y(p.lat) * scale;
    const k = Math.min(1, 90 / Math.max(Math.hypot(x, y), 1));
    return `translate(${(x * k).toFixed(1)} ${(y * k).toFixed(1)})`;
  };
  return (
    <svg
      viewBox="-100 -100 200 200"
      role="img"
      aria-label={t('fly.radar', { km })}
      data-testid="fly-radar"
      className="block h-full w-full"
    >
      <circle r="98.5" fill="var(--color-hud-panel)" stroke="var(--color-hud-line)" />
      <circle r="45" fill="none" stroke="var(--color-hud-rule)" />
      <circle r="90" fill="none" stroke="var(--color-hud-rule)" />
      <text y="-71" fill="var(--color-hud-text)" fontSize="15" fontWeight="700" textAnchor="middle">
        {t('compass.N')}
      </text>
      <text y="59" fill="var(--color-hud-muted)" fontSize="11" textAnchor="middle">
        {km / 2} km
      </text>
      {thermals.map((th, i) => (
        <g key={`t${i}`} transform={at(th)}>
          <g transform="scale(1.5)">{RADAR_MARKS.thermal}</g>
        </g>
      ))}
      {aircraft.map((a) => (
        <g key={a.id} transform={at(a)}>
          <g transform="scale(1.35)">
            {RADAR_MARKS[(a.climbMs ?? 0) > 0.5 ? 'climbing' : 'pilot']}
          </g>
        </g>
      ))}
      {target && (
        <g transform={at(target)}>
          <g transform="scale(1.5)">{RADAR_MARKS.target}</g>
        </g>
      )}
      <path d="M0 -10 7.5 8 0 4-7.5 8Z" fill="#fff" stroke="var(--color-hud-panel)" />
    </svg>
  );
}
