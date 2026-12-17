import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useForecastStore } from '../store/forecastStore';
import { useHotspotStore } from '../store/hotspotStore';
import { useTerrainStore } from '../store/terrainStore';
import { compassPoint, sampleWind, SliceSampler, timeIndex, type WindLevel } from '../lib/forecast';
import { IconClose, IconWarning } from './ui/icons';
import {
  DEFAULT_SCORE_CONFIG as CFG,
  SCORE_STOPS,
  badgeTextColor,
  evaluatePoint,
  riskLevel,
  scoreColor,
  terrainSampleAt,
  viewScoreContext,
  type Rgba,
} from '../lib/scoring';

const LEVELS: WindLevel[] = ['10m', '850hPa', '700hPa'];
const MODEL_NAMES: Record<string, string> = {
  gfs_seamless: 'GFS',
  icon_d2: 'ICON-D2',
  icon_eu: 'ICON-EU',
};

const round = (x: number, step = 1) => Math.round(x / step) * step;

function Row({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-border py-2 last:border-b-0">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right">
        <span className="font-semibold">{value}</span>
        {sub && <span className="block text-xs text-muted">{sub}</span>}
      </dd>
    </div>
  );
}

/** Tap-to-inspect card (SPEC §5 Phase 1). Weather-risk warnings in it are always shown. */
export function InfoCard() {
  const { t } = useTranslation();
  const selected = useForecastStore((s) => s.selected);
  const forecast = useForecastStore((s) => s.forecast);
  const comparison = useForecastStore((s) => s.comparison);
  const staleSince = useForecastStore((s) => s.staleSince);
  const date = useForecastStore((s) => s.date);
  const hour = useForecastStore((s) => s.hour);
  const setSelected = useForecastStore((s) => s.setSelected);
  const terrain = useTerrainStore((s) => s.terrain);
  const hotspots = useHotspotStore((s) => s.provider);

  const info = useMemo(() => {
    if (!selected || !forecast) return null;
    const ti = timeIndex(forecast.times, date, hour);
    if (ti < 0) return null;
    const { lat, lon } = selected;
    const ctx = viewScoreContext({
      forecast,
      comparison,
      t: ti,
      now: new Date(),
      config: CFG,
      hotspots,
      staleSince,
    });
    const pointElevation = new SliceSampler(forecast, ti).locate(lat, lon).elevation();
    const ground = terrainSampleAt(terrain, lat, lon, pointElevation);
    const e = evaluatePoint(ctx, lat, lon, ground);
    if (!Number.isFinite(e.input.temperature ?? NaN)) return null;
    const winds = LEVELS.map((lv) => ({ lv, w: sampleWind(forecast, lv, ti, lat, lon) }));
    return { e, ground, winds, blhModel: forecast.supplements?.boundary_layer_height };
  }, [selected, forecast, comparison, terrain, date, hour, hotspots, staleSince]);

  if (!selected) return null;

  const close = (
    <button
      type="button"
      onClick={() => setSelected(null)}
      aria-label={t('info.close')}
      className="btn btn-ghost btn-icon -mt-1 -mr-1"
    >
      <IconClose size={22} />
    </button>
  );

  const coords = `${selected.lat.toFixed(3)}°N ${selected.lon.toFixed(3)}°E`;

  if (!info) {
    return (
      <section
        aria-label={t('info.title')}
        data-testid="info-card"
        className="panel pointer-events-auto rounded-card p-4 shadow-float motion-safe:animate-sheet-in"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="text-muted">{t('info.noData')}</p>
          {close}
        </div>
      </section>
    );
  }

  const { e, ground, winds, blhModel } = info;
  const level = riskLevel(e.odRisk);
  const wind850 = e.input.wind850 ?? NaN;
  const precip = e.input.precip ?? NaN;
  const warnings: string[] = [];
  if (level !== 'low')
    warnings.push(
      t('info.warnings.overdevelopment', { level: t(`info.risk.${level}`).toLowerCase() }),
    );
  if (wind850 > CFG.wind.start) warnings.push(t('info.warnings.wind', { kmh: round(wind850) }));
  if (precip > CFG.precip.start)
    warnings.push(t('info.warnings.precipitation', { mm: precip.toFixed(1) }));

  const [r, g, b] = scoreColor(SCORE_STOPS, Math.max(e.score, 25), [0, 0, 0, 0] as Rgba);
  const blhText =
    e.blhSource === 'model'
      ? t('info.blh.model', { m: round(e.blh, 10), model: MODEL_NAMES[blhModel ?? ''] ?? 'model' })
      : e.blhSource === 'estimate'
        ? t('info.blh.estimate', { m: round(e.blh, 10) })
        : t('info.blh.none');
  const aboveTerrain =
    e.ceiling && Number.isFinite(ground.elevation)
      ? Math.max(0, e.ceiling.msl - ground.elevation)
      : NaN;

  return (
    <section
      aria-label={t('info.title')}
      data-testid="info-card"
      className="panel scroll-area pointer-events-auto max-h-[60vh] overflow-y-auto rounded-card p-4 shadow-float motion-safe:animate-sheet-in md:max-h-[calc(100vh-9rem)]"
    >
      <div className="mb-3 flex items-start gap-3">
        <div
          data-testid="info-score"
          className="flex h-16 w-16 shrink-0 items-center justify-center rounded-card text-3xl font-extrabold tracking-tight tabular-nums shadow-[inset_0_0_0_1px_rgb(0_0_0/0.15)]"
          style={{ background: `rgb(${r},${g},${b})`, color: badgeTextColor(r, g, b) }}
          aria-label={`${t('info.score')} ${round(e.score)}`}
        >
          {round(e.score)}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-base leading-tight font-bold">{t('info.title')}</h2>
          <p className="text-xs text-muted tabular-nums">
            {coords} · {String(hour).padStart(2, '0')}:00
          </p>
          <div className="mt-1.5 flex items-center gap-2 text-xs">
            <span className="text-muted">{t('info.confidence')}</span>
            <span aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-raised-2">
              <span
                className="block h-full rounded-full bg-info"
                style={{ width: `${round(e.confidence * 100)}%` }}
              />
            </span>
            <strong className="tabular-nums">{round(e.confidence * 100)} %</strong>
          </div>
        </div>
        {close}
      </div>

      {warnings.length > 0 && (
        <div role="alert" className="alert alert-danger mb-3">
          <IconWarning size={20} />
          <ul className="list-none space-y-1">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      <dl className="text-sm">
        <Row
          label={t('info.climb')}
          value={`${e.climb.toFixed(1)} m/s`}
          sub={t(`info.climbSource.${e.climbSource}`)}
        />
        <Row
          label={t('info.ceiling')}
          value={e.ceiling ? `${round(e.ceiling.msl, 10)} m` : '—'}
          sub={[
            Number.isFinite(aboveTerrain)
              ? t('info.ceilingAgl', { m: round(aboveTerrain, 10) })
              : '',
            blhText,
          ]
            .filter(Boolean)
            .join(' · ')}
        />
        <Row
          label={t('info.cloudBase')}
          value={
            Number.isFinite(e.cloudBase)
              ? t('info.cloudBaseAgl', { m: round(e.cloudBase, 10) })
              : '—'
          }
        />
        <div className="border-b border-border py-2">
          <dt className="text-muted">{t('info.wind')}</dt>
          <dd className="mt-1.5 grid grid-cols-3 gap-2 text-center">
            {winds.map(({ lv, w }) => (
              <div key={lv} className="card px-1 py-1.5">
                <div className="text-xs text-muted">{t(`forecast.level.${lv}`)}</div>
                <div className="font-semibold">{w ? `${round(w.speed)} km/h` : '—'}</div>
                {w && (
                  <div className="text-xs text-muted">
                    {t(`compass.${compassPoint(w.dirFrom)}`)} ({round(w.dirFrom)}°)
                  </div>
                )}
              </div>
            ))}
          </dd>
        </div>
        <Row
          label={t('info.sunFactor')}
          value={`${round(e.sunFactor * 100)} %`}
          sub={
            Number.isFinite(ground.elevation)
              ? t('info.terrain', {
                  m: round(ground.elevation, 10),
                  slope: round(ground.slope),
                  aspect: t(`compass.${compassPoint(ground.aspect)}`),
                })
              : undefined
          }
        />
        <Row label={t('info.overdevelopment')} value={t(`info.risk.${level}`)} />
      </dl>
    </section>
  );
}
