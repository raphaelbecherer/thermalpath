import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { clockTime } from '../../app/plan/runPlanner';
import { clockTicks, nearestIndex } from '../../lib/chart';
import { decimal, rounded } from '../../lib/format';
import type { PlannedRoute, RouteProfile } from '../../lib/routing';
import { solidScoreColor } from '../../lib/scoring';
import { useMapStore } from '../../store/mapStore';
import { AltitudeChart } from '../ui/AltitudeChart';
import { Metric } from '../ui/Metric';
import type { DoneOutcome } from './routeOutcome';

function Key({ swatch, children }: { swatch: string; children: string }) {
  return (
    <span className="flex items-center gap-1.5 whitespace-nowrap">
      <span aria-hidden className={swatch} />
      {children}
    </span>
  );
}

/**
 * Side view of the chosen route: planned altitude over the terrain, climbs in the colour of
 * their thermal. Pointing at it shows that moment in figures and as a dot on the map. In the
 * dock on the map (`docked`) or inside the panel.
 */
export function RouteProfileChart({
  outcome,
  route,
  profile,
  docked,
}: {
  outcome: DoneOutcome;
  route: PlannedRoute;
  profile: RouteProfile;
  docked: boolean;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const probe = useMapStore((s) => s.probe);
  const setProbe = useMapStore((s) => s.setProbe);
  useEffect(() => () => setProbe(null), [setProbe, profile]);

  const points = useMemo(
    () => profile.points.map((p) => ({ x: p.timeS, alt: p.altM, ground: p.groundM })),
    [profile],
  );
  const bands = useMemo(
    () =>
      profile.climbs.map((c) => ({
        from: c.startS,
        to: c.endS,
        color: solidScoreColor(c.score),
        label: `+${decimal(c.climbMs, 1, lang)}`,
      })),
    [profile, lang],
  );
  const start = outcome.takeoff.getTime();
  const clock = (s: number) => clockTime(outcome.takeoff, s, outcome.utcOffsetSeconds);
  const ticks = clockTicks(
    start,
    start + route.durationS * 1000,
    docked ? 9 : 5,
    outcome.utcOffsetSeconds,
  ).map((ms) => ({ at: (ms - start) / 1000, label: clock((ms - start) / 1000) }));

  const cursor = probe ? nearestIndex(points, (p) => p.x, probe.at) : null;
  const at = cursor === null ? null : (profile.points[cursor] ?? null);
  const climb = at
    ? profile.climbs.find((c) => at.timeS >= c.startS && at.timeS <= c.endS)
    : undefined;
  const top = Math.max(...profile.points.map((p) => p.altM));
  const low = profile.lowest;
  const clearance = (p: { altM: number; groundM: number }) =>
    rounded(Math.max(0, p.altM - p.groundM), 10);
  const lowIndex = low ? profile.points.indexOf(low) : -1;

  const figures = at
    ? [
        [t('plan.profile.time'), clock(at.timeS), ''],
        [t('plan.profile.altitude'), rounded(at.altM, 10), 'm'],
        [t('plan.profile.above'), clearance(at), 'm'],
        [t('plan.profile.flown'), decimal(at.distM / 1000, 1, lang), 'km'],
      ]
    : [
        [t('plan.profile.arrival'), clock(route.durationS), ''],
        [t('plan.profile.highest'), rounded(top, 10), 'm'],
        [t('plan.profile.lowest'), low ? clearance(low) : '–', 'm'],
        [t('plan.profile.distance'), decimal(route.distanceM / 1000, 1, lang), 'km'],
      ];
  const valueText = at
    ? t('plan.profile.value', {
        time: clock(at.timeS),
        alt: rounded(at.altM, 10),
        agl: clearance(at),
        km: decimal(at.distM / 1000, 1, lang),
      })
    : '';

  const metrics = (
    <dl
      className={
        docked
          ? 'grid grid-cols-[repeat(4,6.5rem)] gap-x-4'
          : 'grid grid-cols-[1fr_1fr_1.35fr_1fr] gap-3'
      }
    >
      {figures.map(([label, value, unit], i) => (
        <Metric key={i} size="sm" label={label} value={value} unit={unit || undefined} />
      ))}
    </dl>
  );

  return (
    <>
      {docked ? (
        <div className="flex items-end justify-between gap-6">
          <div className="min-w-0">
            <h2 className="truncate text-[0.9375rem] leading-5 font-semibold">
              {t('plan.profile.title')}
            </h2>
            <p className="mt-1 flex h-4 items-center gap-4 text-xs text-muted tabular-nums">
              {climb ? (
                t('plan.profile.climbing', {
                  v: decimal(climb.climbMs, 1, lang),
                  score: rounded(climb.score),
                })
              ) : (
                <>
                  <Key swatch="h-0.5 w-4 rounded-full bg-route">
                    {t('plan.profile.legend.route')}
                  </Key>
                  <Key swatch="h-2.5 w-2.5 rounded-[3px] bg-[linear-gradient(135deg,rgb(250,204,21),rgb(220,60,38))]">
                    {t('plan.profile.legend.climb')}
                  </Key>
                  <Key swatch="h-2.5 w-2.5 rounded-[3px] bg-ground shadow-[inset_0_0_0_1px_var(--color-ground-line)]">
                    {t('plan.profile.legend.terrain')}
                  </Key>
                </>
              )}
            </p>
          </div>
          {metrics}
        </div>
      ) : (
        metrics
      )}
      <div className={docked ? 'mt-3' : 'mt-4'}>
        <AltitudeChart
          points={points}
          bands={bands}
          xTicks={ticks}
          mark={low && lowIndex >= 0 ? { index: lowIndex, label: `${clearance(low)} m` } : null}
          line="var(--color-route)"
          cursor={cursor}
          onCursor={(i) => {
            const p = i === null ? undefined : profile.points[i];
            setProbe(p ? { lat: p.lat, lon: p.lon, at: p.timeS } : null);
          }}
          label={t('plan.profile.position')}
          valueText={valueText}
          labelGap={docked ? 4 : 9}
          className={docked ? 'h-30' : 'h-28'}
        />
      </div>
    </>
  );
}
