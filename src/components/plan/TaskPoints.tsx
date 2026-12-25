import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { decimal } from '../../lib/format';
import { pointsNeeded, taskPoints, type PlanPoint } from '../../lib/plans';
import { distanceM } from '../../lib/routing';
import { usePlanStore } from '../../store/planStore';
import { useSitesStore } from '../../store/sitesStore';
import { IconCheck, IconChevronDown, IconClose, IconPin } from '../ui/icons';
import { coordsText, pointKey, pointTitle } from './pointText';
import { TaskMark } from './TaskMark';

const ROW = 'relative flex items-center gap-3';

/** Dotted leg down to the next point, behind the marks. */
function Leg() {
  return (
    <span
      aria-hidden
      className="absolute top-1/2 left-3 h-full -translate-x-1/2 border-l-2 border-dotted border-border-strong"
    />
  );
}

/** A task point in words: what it is, its name and where. */
function PointText({
  label,
  point,
  launch,
  empty,
}: {
  label: string;
  point: PlanPoint | null;
  launch: PlanPoint | null;
  empty: string;
}) {
  const { t } = useTranslation();
  const title = point && pointTitle(t, point, launch);
  const sub = point && (point.siteId ? point.altitude && `${point.altitude} m` : coordsText(point));
  return (
    <>
      <span className="block truncate text-xs leading-4 text-muted">
        {label}
        {title && sub ? <span className="text-subtle tabular-nums"> · {sub}</span> : null}
      </span>
      <span
        className={`block truncate text-[0.9375rem] leading-5 ${point ? 'font-semibold' : 'text-subtle'}`}
      >
        {point ? (title ?? coordsText(point)) : empty}
      </span>
    </>
  );
}

/** The task as a list of stops: launch (from the site list or the map), turnpoints, goal. */
export function TaskPoints() {
  const { t, i18n } = useTranslation();
  const p = usePlanStore();
  const sites = useSitesStore((s) => s.sites);
  const sorted = useMemo(() => [...sites].sort((a, b) => a.name.localeCompare(b.name)), [sites]);

  const slots: Array<{ i: number; point: PlanPoint | null }> = [
    { i: -1, point: p.launch },
    ...Array.from({ length: pointsNeeded(p.mode) }, (_, i) => ({ i, point: p.points[i] ?? null })),
  ];
  const next = slots.find((s) => !s.point);
  const task = taskPoints(p);
  const km = task.slice(1).reduce((sum, b, i) => sum + distanceM(task[i]!, b), 0) / 1000;
  const triangle = p.mode === 'triangle';

  return (
    <>
      <ol data-testid="plan-points">
        {slots.map(({ i, point }, n) => {
          const key = pointKey(p.mode, i);
          const label = t(`plan.point.${key}`);
          const kind = key === 'launch' || key === 'goal' ? key : 'turnpoint';
          return (
            <li key={i} className={`${ROW} min-h-15`}>
              {(triangle || n < slots.length - 1) && <Leg />}
              <TaskMark kind={kind} n={n} empty={!point} className="relative" />
              {key === 'launch' ? (
                <div className="relative -my-1 flex min-w-0 flex-1 items-center gap-2 rounded-control py-2 pr-2 pl-2 -ml-2 transition-colors hover:bg-raised has-[select:focus-visible]:outline-2 has-[select:focus-visible]:outline-focus">
                  <span aria-hidden className="min-w-0 flex-1">
                    <PointText
                      label={label}
                      point={point}
                      launch={p.launch}
                      empty={t('plan.pickSitePlaceholder')}
                    />
                  </span>
                  <IconChevronDown size={18} strokeWidth={2} className="shrink-0 text-subtle" />
                  {/* The whole row opens the native picker. */}
                  <select
                    aria-label={t('plan.pickSite')}
                    value={p.launch?.siteId ?? ''}
                    onChange={(e) => {
                      const site = sites.find((s) => s.id === e.target.value);
                      if (site)
                        p.setLaunch({
                          lat: site.lat,
                          lon: site.lon,
                          name: site.name,
                          siteId: site.id,
                          altitude: site.elevation,
                        });
                    }}
                    className="absolute inset-0 h-full w-full cursor-pointer appearance-none bg-raised text-base text-text opacity-0"
                  >
                    <option value="" disabled>
                      {t('plan.pickSitePlaceholder')}
                    </option>
                    {sorted.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.elevation} m)
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="min-w-0 flex-1">
                  <PointText
                    label={label}
                    point={point}
                    launch={p.launch}
                    empty={t('plan.notSet')}
                  />
                </div>
              )}
              {point && (
                <button
                  type="button"
                  onClick={() => p.removePoint(i)}
                  aria-label={t('plan.remove', { point: label })}
                  className="btn btn-ghost btn-icon btn-sm -mr-2 shrink-0"
                >
                  <IconClose size={18} />
                </button>
              )}
            </li>
          );
        })}
        {triangle && (
          <li className={`${ROW} min-h-10 text-[0.8125rem] text-muted`}>
            <TaskMark kind="launch" empty className="relative" />
            {t('plan.closes')}
          </li>
        )}
      </ol>
      <div className="mt-1 flex min-h-11 items-center gap-3">
        <p
          data-testid="plan-hint"
          className="flex min-w-0 flex-1 items-start gap-2 text-[0.8125rem] leading-5 text-muted"
        >
          {next ? (
            <IconPin size={17} strokeWidth={2} className="mt-px shrink-0" />
          ) : (
            <IconCheck size={17} strokeWidth={2.25} className="mt-px shrink-0 text-success" />
          )}
          {next
            ? t('plan.tapHint', { point: t(`plan.point.${pointKey(p.mode, next.i)}`) })
            : t('plan.taskReady', { km: decimal(km, 1, i18n.language) })}
        </p>
        {(p.launch || p.points.length > 0) && (
          <button type="button" onClick={p.clearTask} className="btn btn-ghost btn-sm -mr-2 px-2">
            {t('plan.clear')}
          </button>
        )}
      </div>
    </>
  );
}
