import { useTranslation } from 'react-i18next';
import { clockTime } from '../../app/plan/runPlanner';
import { decimal, rounded } from '../../lib/format';
import { distanceM, type PlannedRoute, type RouteWaypoint } from '../../lib/routing';
import { insetOffset, useMapStore } from '../../store/mapStore';
import { usePlanStore } from '../../store/planStore';
import { ScoreChip } from '../ui/ScoreChip';
import { pointTitle } from './pointText';
import type { DoneOutcome } from './routeOutcome';
import { TaskMark } from './TaskMark';

/** The route step by step: when, where, how high; the line beside it is the route itself. */
export function Waypoints({ outcome, route }: { outcome: DoneOutcome; route: PlannedRoute }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const launch = usePlanStore((s) => s.launch);
  const points = usePlanStore((s) => s.points);
  const setProbe = useMapStore((s) => s.setProbe);
  const clock = (s: number) => clockTime(outcome.takeoff, s, outcome.utcOffsetSeconds);

  const name = (w: RouteWaypoint) => {
    const p = [launch, ...points].find((x) => x && x.lat === w.lat && x.lon === w.lon);
    return (p && pointTitle(t, p, launch)) ?? t(`plan.kind.${w.kind}`);
  };
  const point = (w: RouteWaypoint) => setProbe({ lat: w.lat, lon: w.lon, at: w.etaS });
  const centre = (w: RouteWaypoint) => {
    const { map, inset } = useMapStore.getState();
    point(w);
    map?.easeTo({ center: [w.lon, w.lat], offset: insetOffset(inset), duration: 500 });
  };
  const altitudes = (w: RouteWaypoint) =>
    w.departAltM > w.arrivalAltM + 1
      ? `${rounded(w.arrivalAltM, 10)} → ${rounded(w.departAltM, 10)} m`
      : `${rounded(w.arrivalAltM, 10)} m`;

  let turnpoint = 0;
  return (
    <ol data-testid="plan-waypoints" className="mt-1" onMouseLeave={() => setProbe(null)}>
      {route.waypoints.map((w, i) => {
        const next = route.waypoints[i + 1];
        if (w.kind === 'turnpoint') turnpoint++;
        return (
          <li
            key={i}
            data-kind={w.kind}
            onMouseEnter={() => point(w)}
            className="relative -mx-2 flex gap-2.5 rounded-control px-2 pt-2 transition-colors hover:bg-raised"
          >
            <time className="w-10 shrink-0 pt-0.5 text-[0.8125rem] leading-5 text-muted tabular-nums">
              {clock(w.etaS)}
            </time>
            <span className="relative flex w-6 shrink-0 justify-center">
              {next && (
                <span
                  aria-hidden
                  className="absolute top-3 -bottom-5 w-[3px] rounded-full bg-route"
                />
              )}
              <TaskMark kind={w.kind} n={turnpoint} className="relative" />
            </span>
            <div className={`min-w-0 flex-1 ${next ? 'pb-3' : 'pb-2'}`}>
              <p className="flex items-baseline justify-between gap-3 text-[0.9375rem] leading-6">
                <button
                  type="button"
                  onClick={() => centre(w)}
                  onFocus={() => point(w)}
                  onBlur={() => setProbe(null)}
                  className="min-w-0 truncate text-left font-semibold after:absolute after:inset-0 after:rounded-control focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-focus"
                >
                  {name(w)}
                </button>
                <span className="num shrink-0 text-[0.8125rem] font-medium">{altitudes(w)}</span>
              </p>
              {w.kind === 'thermal' && (
                <p className="mt-0.5 flex items-start gap-2 text-[0.8125rem] leading-5 text-muted tabular-nums">
                  <ScoreChip
                    score={w.score ?? null}
                    size="sm"
                    label={t('plan.score', { score: Math.round(w.score ?? 0) })}
                  />
                  <span className="flex flex-wrap gap-x-3">
                    <span>
                      {t('plan.climbValue', {
                        v: decimal(w.climbMs ?? 0, 1, lang),
                        min: Math.max(1, Math.round((w.climbTimeS ?? 0) / 60)),
                      })}
                    </span>
                    <span>
                      {t('plan.confidenceShort', { pct: Math.round((w.confidence ?? 0) * 100) })}
                    </span>
                  </span>
                </p>
              )}
              {w.kind === 'goal' && (
                <p className="text-[0.8125rem] leading-5 text-muted tabular-nums">
                  {t('plan.aboveTerrain', {
                    m: rounded(Math.max(0, w.arrivalAltM - w.terrainM), 10),
                  })}
                </p>
              )}
              {next && (
                <p className="mt-0.5 text-xs leading-5 text-subtle tabular-nums">
                  {t('plan.glideLeg', { km: decimal(distanceM(w, next) / 1000, 1, lang) })}
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
