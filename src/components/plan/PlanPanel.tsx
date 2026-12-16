import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HOURS, useForecastStore } from '../../store/forecastStore';
import { usePlanStore } from '../../store/planStore';
import { useSitesStore } from '../../store/sitesStore';
import { useTerrainStore } from '../../store/terrainStore';
import { config } from '../../config';
import { pointsNeeded, type PlanPoint, type TaskMode } from '../../lib/plans';
import { POLAR_PRESETS, validatePolar, type PolarId } from '../../lib/routing';
import { PlanResults } from './PlanResults';
import { SavedPlans } from './SavedPlans';

const chip = (active: boolean) =>
  `min-h-12 rounded-xl px-3 text-sm font-semibold ${
    active ? 'bg-orange-500 text-slate-950' : 'bg-slate-800 text-slate-200'
  }`;

const MODES: TaskMode[] = ['goal', 'triangle'];
const POLARS: PolarId[] = ['en-a', 'en-b', 'en-c', 'custom'];

function pointKey(mode: TaskMode, i: number): 'launch' | 'goal' | 'tp1' | 'tp2' {
  if (i < 0) return 'launch';
  return mode === 'goal' ? 'goal' : i === 0 ? 'tp1' : 'tp2';
}

function dateLabel(date: string, lang: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Intl.DateTimeFormat(lang, { weekday: 'short', day: 'numeric', month: 'short' }).format(
    new Date(y!, m! - 1, d!),
  );
}

/** Plan tab: task (launch + goal or triangle), glider, margin, take-off hour, route. */
export function PlanPanel() {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(true);
  const p = usePlanStore();
  const sites = useSitesStore((s) => s.sites);
  const loadSites = useSitesStore((s) => s.loadSites);
  const f = useForecastStore();
  const terrain = useTerrainStore((s) => s.terrain);

  useEffect(() => {
    void loadSites();
  }, [loadSites]);

  // While waiting for the task area (after moving the map), retry once terrain arrives.
  useEffect(() => {
    if (f.status === 'ready') usePlanStore.getState().retryIfWaiting();
  }, [terrain, f.status]);

  const n = pointsNeeded(p.mode);
  const slots: Array<{ i: number; point: PlanPoint | null }> = [
    { i: -1, point: p.launch },
    ...Array.from({ length: n }, (_, i) => ({ i, point: p.points[i] ?? null })),
  ];
  const next = slots.find((s) => !s.point);
  const polarIssues = p.polarId === 'custom' ? validatePolar(p.customPolar) : [];
  const spec = p.polarId === 'custom' ? p.customPolar : POLAR_PRESETS[p.polarId];
  const keyMissing = !config.airspace.apiKey;

  const pointLabel = (pt: PlanPoint) =>
    pt.name ?? t('plan.coords', { lat: pt.lat.toFixed(4), lon: pt.lon.toFixed(4) });

  return (
    <section
      aria-label={t('plan.title')}
      data-testid="plan-panel"
      className={`pointer-events-auto absolute inset-x-0 bottom-0 z-20 flex flex-col bg-slate-900/95 text-white shadow-2xl sm:inset-y-3 sm:right-auto sm:left-3 sm:w-[26rem] sm:rounded-2xl ${
        open ? 'max-h-[60%] sm:max-h-none' : ''
      }`}
    >
      <header className="flex items-center gap-2 border-b border-slate-800 p-3">
        <h1 className="flex-1 text-lg font-bold">{t('plan.title')}</h1>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          aria-label={open ? t('plan.collapse') : t('plan.expand')}
          className="min-h-12 min-w-12 rounded-xl bg-slate-800 px-3 text-lg font-bold"
        >
          {open ? '▾' : '▴'}
        </button>
      </header>
      {/* Airspace and weather-risk warnings stay visible even when the panel is collapsed. */}
      {keyMissing && (
        <p
          role="alert"
          data-testid="plan-airspace-nokey"
          className="mx-3 mt-2 rounded-lg bg-red-900/80 p-2 text-sm font-semibold"
        >
          {t('plan.airspace.noKey')}
        </p>
      )}
      {open && (
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
          <fieldset>
            <legend className="mb-1 text-sm font-semibold text-slate-300">
              {t('plan.taskType')}
            </legend>
            <div className="flex gap-2">
              {MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={p.mode === m}
                  onClick={() => p.setMode(m)}
                  className={chip(p.mode === m)}
                >
                  {t(`plan.mode.${m}`)}
                </button>
              ))}
            </div>
          </fieldset>

          <div>
            <label className="mb-1 block text-sm font-semibold text-slate-300" htmlFor="plan-site">
              {t('plan.pickSite')}
            </label>
            <select
              id="plan-site"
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
              className="min-h-12 w-full rounded-xl bg-slate-800 px-3"
            >
              <option value="">{t('plan.pickSitePlaceholder')}</option>
              {[...sites]
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.elevation} m)
                  </option>
                ))}
            </select>
          </div>

          <ol className="space-y-2" data-testid="plan-points">
            {slots.map(({ i, point }) => {
              const label = t(`plan.point.${pointKey(p.mode, i)}`);
              return (
                <li key={i} className="flex items-center gap-2 rounded-xl bg-slate-800/70 p-2">
                  <span className="w-28 shrink-0 text-sm font-semibold">{label}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-slate-200">
                    {point ? pointLabel(point) : '—'}
                  </span>
                  {point && (
                    <button
                      type="button"
                      onClick={() => p.removePoint(i)}
                      aria-label={t('plan.remove', { point: label })}
                      className="min-h-11 min-w-11 rounded-lg bg-slate-700 font-bold"
                    >
                      ✕
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
          <p className="text-sm text-orange-300" data-testid="plan-hint">
            {next
              ? t('plan.tapHint', { point: t(`plan.point.${pointKey(p.mode, next.i)}`) })
              : t('plan.taskReady')}
          </p>
          {(p.launch || p.points.length > 0) && (
            <button
              type="button"
              onClick={p.clearTask}
              className="min-h-11 rounded-xl bg-slate-800 px-3 text-sm"
            >
              {t('plan.clear')}
            </button>
          )}

          <fieldset>
            <legend className="mb-1 text-sm font-semibold text-slate-300">
              {t('plan.glider')}
            </legend>
            <div className="flex flex-wrap gap-2">
              {POLARS.map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={p.polarId === id}
                  onClick={() => p.setPolarId(id)}
                  className={chip(p.polarId === id)}
                >
                  {t(`plan.polar.${id}`)}
                </button>
              ))}
            </div>
            <p className="mt-1 text-xs text-slate-400">
              {t('plan.polarSummary', {
                trim: spec.trimSpeedKmh,
                glide: spec.bestGlide,
                sink: spec.minSinkMs,
              })}
            </p>
            {p.polarId === 'custom' && (
              <div className="mt-2 grid grid-cols-2 gap-2">
                {(
                  [
                    ['trim', 'trimSpeedKmh', 1],
                    ['glide', 'bestGlide', 0.1],
                    ['sink', 'minSinkMs', 0.05],
                    ['max', 'maxSpeedKmh', 1],
                  ] as const
                ).map(([key, field, step]) => (
                  <label key={key} className="text-xs text-slate-300">
                    {t(`plan.custom.${key}`)}
                    <input
                      type="number"
                      step={step}
                      value={p.customPolar[field]}
                      onChange={(e) => p.setCustomPolar({ [field]: Number(e.target.value) })}
                      className="mt-1 min-h-11 w-full rounded-lg bg-slate-800 px-2 text-base text-white"
                    />
                  </label>
                ))}
              </div>
            )}
            {polarIssues.map((issue) => (
              <p key={issue} role="alert" className="mt-1 text-sm text-red-300">
                {t(`plan.polarIssue.${issue}`)}
              </p>
            ))}
          </fieldset>

          <label className="block text-sm font-semibold text-slate-300">
            {t('plan.margin')}
            <input
              type="number"
              min={0}
              max={1500}
              step={50}
              value={p.glideMarginM}
              onChange={(e) => p.setGlideMargin(Math.max(0, Number(e.target.value) || 0))}
              className="mt-1 min-h-12 w-full rounded-xl bg-slate-800 px-3 text-base text-white"
            />
          </label>

          <fieldset>
            <legend className="mb-1 text-sm font-semibold text-slate-300">
              {t('plan.takeoff')}
            </legend>
            <div className="flex gap-2">
              <select
                aria-label={t('forecast.date')}
                value={f.date}
                onChange={(e) => f.setDate(e.target.value)}
                className="min-h-12 flex-1 rounded-xl bg-slate-800 px-3"
              >
                {f.dates.map((d, i) => (
                  <option key={d} value={d}>
                    {i === 0 ? t('forecast.today') : dateLabel(d, i18n.language)}
                  </option>
                ))}
              </select>
              <select
                aria-label={t('forecast.hour')}
                value={f.hour}
                onChange={(e) => f.setHour(Number(e.target.value))}
                className="min-h-12 w-28 rounded-xl bg-slate-800 px-3"
              >
                {HOURS.map((h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, '0')}:00
                  </option>
                ))}
              </select>
            </div>
            <p className="mt-1 text-xs text-slate-400">{t('plan.takeoffHint')}</p>
          </fieldset>

          <button
            type="button"
            disabled={next !== undefined || polarIssues.length > 0 || p.status === 'needsArea'}
            onClick={() => p.compute()}
            className="min-h-14 w-full rounded-xl bg-orange-500 text-lg font-bold text-slate-950 disabled:opacity-40"
          >
            {p.status === 'needsArea' ? t('plan.computing') : t('plan.compute')}
          </button>

          <PlanResults />
          <SavedPlans />
        </div>
      )}
    </section>
  );
}

export default PlanPanel;
