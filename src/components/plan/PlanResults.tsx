import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePlanStore } from '../../store/planStore';
import { useForecastStore } from '../../store/forecastStore';
import { clockTime, confidenceRating } from '../../app/plan/runPlanner';
import { exportFileName, writeGpx, writeXctsk, type ExportInput } from '../../lib/export';
import type { PlannedRoute } from '../../lib/routing';

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function duration(s: number): string {
  const m = Math.round(s / 60);
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} h`;
}

/** Status, airspace check, routes (best + alternatives), waypoint table and export. */
export function PlanResults() {
  const { t } = useTranslation();
  const status = usePlanStore((s) => s.status);
  const outcome = usePlanStore((s) => s.outcome);
  const error = usePlanStore((s) => s.error);
  const selected = usePlanStore((s) => s.selected);
  const select = usePlanStore((s) => s.select);
  const date = useForecastStore((s) => s.date);
  const [includeThermals, setIncludeThermals] = useState(false);

  let message: string | null = null;
  if (status === 'needsArea') message = t('plan.status.needsArea');
  else if (error === 'areaUnavailable') message = t('plan.status.areaUnavailable');
  else if (outcome?.kind === 'incomplete') message = t('plan.status.incomplete');
  else if (outcome?.kind === 'noForecast') message = t('plan.status.noForecast');
  else if (outcome?.kind === 'done' && outcome.result.status !== 'ok')
    message = t(
      outcome.result.noRouteReason === 'launch'
        ? 'plan.status.noRouteLaunch'
        : `plan.status.${outcome.result.status}`,
      {
        names: outcome.result.blockingAirspace.join(', '),
        thermals: outcome.result.usableThermals,
      },
    );

  const done = outcome?.kind === 'done' ? outcome : null;
  const routes: PlannedRoute[] = done?.result.best
    ? [done.result.best, ...done.result.alternatives]
    : [];
  const route = routes[selected] ?? routes[0];

  const exportInput = (): ExportInput | null => {
    if (!done) return null;
    return {
      task: done.task.map((p, i) => ({
        name:
          p.name ??
          (i === 0
            ? t('plan.point.launch')
            : i === done.task.length - 1
              ? t('plan.point.goal')
              : `TP${i}`),
        lat: p.lat,
        lon: p.lon,
        altitude:
          i === 0
            ? (p.altitude ?? done.result.best?.waypoints[0]?.terrainM ?? 0)
            : (route?.waypoints.find((w) => w.lat === p.lat && w.lon === p.lon)?.terrainM ?? 0),
      })),
      route: route ?? null,
      alternatives: routes.filter((r) => r !== route),
      takeoff: done.takeoff,
      title: `ThermalPath ${date}`,
    };
  };
  const exportName = () => done?.task[0]?.name ?? '';

  return (
    <div className="space-y-3" data-testid="plan-results">
      {message && (
        <p role="status" data-testid="plan-status" className="rounded-lg bg-slate-800 p-2 text-sm">
          {message}
        </p>
      )}
      {done && (
        <>
          {/* Never hidden: whether the route was checked against airspace. Without a key the
              panel shows the warning permanently above, so it is not repeated here. */}
          {done.airspaceGap !== 'noKey' && (
            <p
              role={done.airspaceGap ? 'alert' : 'status'}
              data-testid="plan-airspace"
              className={`rounded-lg p-2 text-sm font-semibold ${
                done.airspaceGap ? 'bg-red-900/80 text-white' : 'bg-emerald-900/70 text-emerald-100'
              }`}
            >
              {done.airspaceGap
                ? t(`plan.airspace.${done.airspaceGap}`)
                : t('plan.airspace.checked', { count: done.restrictedCount })}
            </p>
          )}
          {done.result.status === 'ok' && (
            <p className="text-xs text-slate-400" data-testid="plan-status">
              {t('plan.status.done', { ms: Math.round(done.ms), thermals: done.thermals })}
            </p>
          )}
        </>
      )}
      {done && route && (
        <>
          <h2 className="text-sm font-semibold text-slate-300">{t('plan.routes')}</h2>
          <ul className="space-y-2" data-testid="plan-routes">
            {routes.map((r, i) => {
              const rating = confidenceRating(r.confidence);
              return (
                <li key={i}>
                  <button
                    type="button"
                    aria-pressed={i === selected}
                    onClick={() => select(i)}
                    className={`w-full rounded-xl p-3 text-left ${
                      i === selected
                        ? 'bg-cyan-900/80 ring-2 ring-cyan-400'
                        : 'bg-slate-800/70 text-slate-300'
                    }`}
                  >
                    <span className="block font-semibold">
                      {i === 0 ? t('plan.best') : t('plan.alternative', { n: i })}
                    </span>
                    <span className="block text-sm">
                      {t('plan.routeSummary', {
                        km: (r.distanceM / 1000).toFixed(1),
                        time: duration(r.durationS),
                        count: r.thermalIds.length,
                      })}
                      {' · '}
                      {t('plan.arrival', {
                        time: clockTime(done.takeoff, r.durationS, done.utcOffsetSeconds),
                      })}
                    </span>
                    <span
                      className={`block text-sm ${
                        rating === 'high'
                          ? 'text-emerald-300'
                          : rating === 'medium'
                            ? 'text-amber-300'
                            : 'text-red-300'
                      }`}
                    >
                      {t('plan.confidence', {
                        pct: Math.round(r.confidence * 100),
                        rating: t(`plan.rating.${rating}`),
                      })}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <table className="w-full text-left text-sm" aria-label={t('plan.table.label')}>
            <thead className="text-xs text-slate-400">
              <tr>
                <th className="py-1">{t('plan.table.n')}</th>
                <th>{t('plan.table.point')}</th>
                <th>{t('plan.table.eta')}</th>
                <th>{t('plan.table.climb')}</th>
                <th>{t('plan.table.band')}</th>
              </tr>
            </thead>
            <tbody data-testid="plan-waypoints">
              {route.waypoints.map((w, i) => (
                <tr key={i} data-kind={w.kind} className="border-t border-slate-800 align-top">
                  <td className="py-1 pr-1">{i}</td>
                  <td className="pr-1">
                    {w.name ?? t(`plan.kind.${w.kind}`)}
                    {w.kind === 'thermal' && (
                      <span className="block text-xs text-slate-400">
                        {t('plan.thermalDetail', {
                          score: Math.round(w.score ?? 0),
                          pct: Math.round((w.confidence ?? 0) * 100),
                        })}
                      </span>
                    )}
                  </td>
                  <td className="pr-1">{clockTime(done.takeoff, w.etaS, done.utcOffsetSeconds)}</td>
                  <td className="pr-1">
                    {w.kind === 'thermal'
                      ? t('plan.climbValue', {
                          v: (w.climbMs ?? 0).toFixed(1),
                          min: Math.round((w.climbTimeS ?? 0) / 60),
                        })
                      : '—'}
                  </td>
                  <td>
                    {Math.round(w.arrivalAltM)}
                    {w.departAltM > w.arrivalAltM + 1 ? `–${Math.round(w.departAltM)}` : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-slate-400">{t('plan.note')}</p>
          <fieldset className="space-y-2">
            <legend className="mb-1 text-sm font-semibold text-slate-300">
              {t('plan.export')}
            </legend>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  const inp = exportInput();
                  if (inp)
                    download(
                      exportFileName(date, exportName(), 'xctsk'),
                      writeXctsk(inp, { includeThermals }),
                      'application/json',
                    );
                }}
                className="min-h-12 flex-1 rounded-xl bg-slate-700 font-semibold"
              >
                {t('plan.exportXctsk')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const inp = exportInput();
                  if (inp)
                    download(
                      exportFileName(date, exportName(), 'gpx'),
                      writeGpx(inp),
                      'application/gpx+xml',
                    );
                }}
                className="min-h-12 flex-1 rounded-xl bg-slate-700 font-semibold"
              >
                {t('plan.exportGpx')}
              </button>
            </div>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={includeThermals}
                onChange={(e) => setIncludeThermals(e.target.checked)}
                className="h-5 w-5"
              />
              {t('plan.includeThermals')}
            </label>
          </fieldset>
        </>
      )}
    </div>
  );
}
