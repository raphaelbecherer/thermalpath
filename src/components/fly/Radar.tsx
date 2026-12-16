import { useTranslation } from 'react-i18next';
import { config } from '../../config';
import type { FlyTarget, GpsFix, LiveAircraft, LiveThermal } from '../../lib/fly';
import { LocalProjection } from '../../lib/routing';

/**
 * Small north-up "radar" instead of a map (cheap SVG): the pilot in the centre, the target,
 * nearby live pilots (climbing ones green) and live thermals. Hidden in battery saver mode.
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
  const scale = 45 / (km * 1000);
  const at = (p: { lat: number; lon: number }) => {
    const x = proj.x(p.lon) * scale;
    const y = -proj.y(p.lat) * scale;
    const r = Math.hypot(x, y);
    // Clamp to the edge so far targets still show their direction.
    return r > 46 ? { x: (x / r) * 46, y: (y / r) * 46, edge: true } : { x, y, edge: false };
  };
  const tg = target ? at(target) : null;
  return (
    <svg
      viewBox="-50 -50 100 100"
      role="img"
      aria-label={t('fly.radar', { km })}
      data-testid="fly-radar"
      className="h-full w-full"
    >
      <circle r="47" fill="#020617" stroke="#334155" />
      <circle r="23.5" fill="none" stroke="#1e293b" />
      <text x="0" y="-40" fill="#94a3b8" fontSize="8" textAnchor="middle">
        N
      </text>
      {thermals.map((th, i) => {
        const p = at(th);
        return (
          <circle
            key={`t${i}`}
            cx={p.x}
            cy={p.y}
            r="4"
            fill="none"
            stroke="#4ade80"
            strokeWidth="1.5"
          />
        );
      })}
      {aircraft.map((a) => {
        const p = at(a);
        return (
          <circle
            key={a.id}
            cx={p.x}
            cy={p.y}
            r="2.2"
            fill={(a.climbMs ?? 0) > 0.5 ? '#4ade80' : '#cbd5e1'}
          />
        );
      })}
      {tg && (
        <g>
          <line x1="0" y1="0" x2={tg.x} y2={tg.y} stroke="#fb923c" strokeDasharray="3 2" />
          <circle cx={tg.x} cy={tg.y} r="4" fill="#fb923c" />
        </g>
      )}
      <path d="M0,-5 L4,4 L0,2 L-4,4 Z" fill="#fff" />
    </svg>
  );
}
