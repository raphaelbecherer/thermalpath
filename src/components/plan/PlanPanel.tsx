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
import { useUiStore } from '../../store/uiStore';
import { PanelShell } from '../ui/PanelShell';
import { IconAirspace, IconCheck, IconClose, IconPin, IconRoute, IconSun } from '../ui/icons';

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

  const theme = useUiStore((st) => st.theme);
  const toggleTheme = useUiStore((st) => st.toggleTheme);

  return (
    <PanelShell
      label={t('plan.title')}
      testId="plan-panel"
      title={t('plan.title')}
      icon={<IconRoute size={22} />}
      open={open}
      onToggle={() => setOpen(!open)}
      expandLabel={t('plan.expand')}
      collapseLabel={t('plan.collapse')}
      actions={
        <button
          type="button"
          aria-pressed={theme === 'light'}
          aria-label={t('map.themeLight')}
          title={t('map.themeLight')}
          onClick={toggleTheme}
          className="btn btn-ghost btn-icon aria-pressed:text-accent-text"
        >
          <IconSun size={22} />
        </button>
      }
      pinned={
        /* Airspace and weather-risk warnings stay visible even when the panel is collapsed. */
        keyMissing && (
          <p
            role="alert"
            data-testid="plan-airspace-nokey"
            className="alert alert-danger mx-3 mt-3"
          >
            <IconAirspace size={20} />
            <span className="font-semibold">{t('plan.airspace.noKey')}</span>
          </p>
        )
      }
    >
      <div className="space-y-6 p-4">
        <section className="space-y-3">
          <div role="group" aria-label={t('plan.taskType')}>
            <h2 className="eyebrow mb-1.5">{t('plan.taskType')}</h2>
            <div className="segmented">
              {MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={p.mode === m}
                  onClick={() => p.setMode(m)}
                  className="seg"
                >
                  {t(`plan.mode.${m}`)}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="field-label" htmlFor="plan-site">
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
              className="field"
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

          <ol className="card divide-y divide-border" data-testid="plan-points">
            {slots.map(({ i, point }, n) => {
              const key = pointKey(p.mode, i);
              const label = t(`plan.point.${key}`);
              return (
                <li key={i} className="flex min-h-14 items-center gap-3 py-1.5 pr-1.5 pl-3">
                  <span
                    aria-hidden
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      point
                        ? 'bg-route text-navy-950'
                        : 'border-2 border-dashed border-border-strong text-subtle'
                    }`}
                  >
                    {key === 'launch' ? 'L' : key === 'goal' ? 'G' : n}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-semibold text-muted">{label}</span>
                    <span className="block truncate text-sm">
                      {point ? pointLabel(point) : '—'}
                    </span>
                  </span>
                  {point && (
                    <button
                      type="button"
                      onClick={() => p.removePoint(i)}
                      aria-label={t('plan.remove', { point: label })}
                      className="btn btn-ghost btn-icon text-muted"
                    >
                      <IconClose size={20} />
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
          <div className="flex items-center gap-3">
            <p
              className={`flex flex-1 items-center gap-2 text-sm font-medium ${
                next ? 'text-accent-text' : 'text-success'
              }`}
              data-testid="plan-hint"
            >
              {next ? <IconPin size={18} /> : <IconCheck size={18} />}
              {next
                ? t('plan.tapHint', { point: t(`plan.point.${pointKey(p.mode, next.i)}`) })
                : t('plan.taskReady')}
            </p>
            {(p.launch || p.points.length > 0) && (
              <button type="button" onClick={p.clearTask} className="btn btn-ghost btn-sm">
                {t('plan.clear')}
              </button>
            )}
          </div>
        </section>

        <fieldset>
          <legend className="eyebrow mb-1.5">{t('plan.glider')}</legend>
          <div className="segmented">
            {POLARS.map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={p.polarId === id}
                onClick={() => p.setPolarId(id)}
                className="seg"
              >
                {t(`plan.polar.${id}`)}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-muted tabular-nums">
            {t('plan.polarSummary', {
              trim: spec.trimSpeedKmh,
              glide: spec.bestGlide,
              sink: spec.minSinkMs,
            })}
          </p>
          {p.polarId === 'custom' && (
            <div className="mt-3 grid grid-cols-2 gap-3">
              {(
                [
                  ['trim', 'trimSpeedKmh', 1],
                  ['glide', 'bestGlide', 0.1],
                  ['sink', 'minSinkMs', 0.05],
                  ['max', 'maxSpeedKmh', 1],
                ] as const
              ).map(([key, field, step]) => (
                <label key={key} className="text-xs font-semibold text-muted">
                  {t(`plan.custom.${key}`)}
                  <input
                    type="number"
                    step={step}
                    value={p.customPolar[field]}
                    onChange={(e) => p.setCustomPolar({ [field]: Number(e.target.value) })}
                    className="field mt-1 text-base font-normal text-text"
                  />
                </label>
              ))}
            </div>
          )}
          {polarIssues.map((issue) => (
            <p key={issue} role="alert" className="mt-1 text-sm text-danger">
              {t(`plan.polarIssue.${issue}`)}
            </p>
          ))}
        </fieldset>

        <div className="grid grid-cols-1 gap-4">
          <label className="block">
            <span className="field-label">{t('plan.margin')}</span>
            <input
              type="number"
              min={0}
              max={1500}
              step={50}
              value={p.glideMarginM}
              onChange={(e) => p.setGlideMargin(Math.max(0, Number(e.target.value) || 0))}
              className="field text-base tabular-nums"
            />
          </label>

          <fieldset>
            <legend className="field-label">{t('plan.takeoff')}</legend>
            <div className="flex gap-2">
              <select
                aria-label={t('forecast.date')}
                value={f.date}
                onChange={(e) => f.setDate(e.target.value)}
                className="field flex-1"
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
                className="field w-32 tabular-nums"
              >
                {HOURS.map((h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, '0')}:00
                  </option>
                ))}
              </select>
            </div>
            <p className="mt-1.5 text-xs text-muted">{t('plan.takeoffHint')}</p>
          </fieldset>
        </div>

        <button
          type="button"
          disabled={next !== undefined || polarIssues.length > 0 || p.status === 'needsArea'}
          onClick={() => p.compute()}
          className="btn btn-primary btn-lg btn-block"
        >
          <IconRoute size={22} />
          {p.status === 'needsArea' ? t('plan.computing') : t('plan.compute')}
        </button>

        <PlanResults />
        <SavedPlans />
      </div>
    </PanelShell>
  );
}

export default PlanPanel;
