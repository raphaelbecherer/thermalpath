import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  compassPoint,
  sampleWind,
  SliceSampler,
  timeIndex,
  type ForecastGrid,
  type WindLevel,
} from '../lib/forecast';
import { decimal, hh, rounded } from '../lib/format';
import type { NearestPlace } from '../lib/places';
import {
  DEFAULT_SCORE_CONFIG as CFG,
  evaluatePoint,
  pointOutlook,
  riskLevel,
  terrainSampleAt,
  viewScoreContext,
} from '../lib/scoring';
import { placeNameAt } from '../map/placeName';
import { HOURS, useForecastStore } from '../store/forecastStore';
import { useHotspotStore } from '../store/hotspotStore';
import { useMapStore } from '../store/mapStore';
import { useTerrainStore } from '../store/terrainStore';
import { planFrom } from './sites/planFrom';
import { IconArrowRight, IconChevronDown, IconClose, IconWarning } from './ui/icons';
import { Metric } from './ui/Metric';
import { ScoreArea } from './ui/ScoreArea';
import { ScoreChip } from './ui/ScoreChip';

const LEVELS: WindLevel[] = ['10m', '850hPa', '700hPa'];
const MODEL_NAMES: Record<string, string> = {
  gfs_seamless: 'GFS',
  icon_d2: 'ICON-D2',
  icon_eu: 'ICON-EU',
};
const FLAT_BELOW = 3;

/** Name of the summit or settlement at a point, once the map has its labels loaded. */
function usePlaceName(at: { lat: number; lon: number } | null): NearestPlace | null {
  const map = useMapStore((s) => s.map);
  const [found, setFound] = useState<{ at: typeof at; place: NearestPlace | null } | null>(null);
  useEffect(() => {
    if (!map || !at) return;
    const look = () => setFound({ at, place: placeNameAt(map, at.lat, at.lon) });
    look();
    map.once('idle', look);
    return () => {
      map.off('idle', look);
    };
  }, [map, at]);
  return found && found.at === at ? found.place : null;
}

function Row({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-t border-border py-2">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="text-right">
        <span className="font-semibold tabular-nums">{value}</span>
        {sub && <span className="block text-xs leading-4 text-subtle">{sub}</span>}
      </dd>
    </div>
  );
}

/** The day at this point: the same curve as in the time dock, small, with the hour marked. */
function DayStrip({
  hours,
  hour,
  label,
}: {
  hours: Array<{ hour: number; score: number }>;
  hour: number;
  label: string;
}) {
  const first = HOURS[0]!;
  const n = HOURS.length - 1;
  const score = hours.find((h) => h.hour === hour)?.score ?? NaN;
  const left = `${((hour - first) / n) * 100}%`;
  return (
    <div role="img" aria-label={label}>
      <div className="relative h-9">
        <svg
          viewBox={`0 0 ${n * 100} 100`}
          preserveAspectRatio="none"
          aria-hidden
          className="absolute inset-0 h-full w-full overflow-visible"
        >
          <ScoreArea hours={hours} strokeWidth={1.5} />
          <path
            d={`M0,100H${n * 100}`}
            stroke="var(--color-border-strong)"
            strokeOpacity="0.55"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <span className="absolute inset-y-0 w-px -translate-x-1/2 bg-text/50" style={{ left }} />
        {Number.isFinite(score) && (
          <span
            className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-text shadow-[0_0_0_2px_var(--color-surface)]"
            style={{ left, top: `${100 - score}%` }}
          />
        )}
      </div>
      <div className="mt-1 flex justify-between text-2xs leading-3 text-subtle tabular-nums">
        <span>{String(first).padStart(2, '0')}</span>
        <span>{String(HOURS[n]!).padStart(2, '0')}</span>
      </div>
    </div>
  );
}

function usePoint(selected: { lat: number; lon: number } | null) {
  const forecast = useForecastStore((s) => s.forecast);
  const comparison = useForecastStore((s) => s.comparison);
  const staleSince = useForecastStore((s) => s.staleSince);
  const date = useForecastStore((s) => s.date);
  const hour = useForecastStore((s) => s.hour);
  const terrain = useTerrainStore((s) => s.terrain);
  const hotspots = useHotspotStore((s) => s.provider);

  const ground = useMemo(() => {
    if (!selected || !forecast) return null;
    const { lat, lon } = selected;
    const model = new SliceSampler(forecast as ForecastGrid, 0).locate(lat, lon).elevation();
    return terrainSampleAt(terrain, lat, lon, model);
  }, [selected, forecast, terrain]);

  const now = useMemo(() => {
    if (!selected || !forecast || !ground) return null;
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
    const e = evaluatePoint(ctx, lat, lon, ground);
    if (!Number.isFinite(e.input.temperature ?? NaN)) return null;
    const winds = LEVELS.map((lv) => ({ lv, w: sampleWind(forecast, lv, ti, lat, lon) }));
    return { e, winds, blhModel: forecast.supplements?.boundary_layer_height };
  }, [selected, forecast, comparison, ground, date, hour, hotspots, staleSince]);

  const day = useMemo(
    () =>
      selected && forecast && ground
        ? pointOutlook({
            forecast,
            comparison,
            date,
            hours: HOURS,
            now: new Date(),
            config: CFG,
            hotspots,
            staleSince,
            ground,
            ...selected,
          })
        : [],
    [selected, forecast, comparison, ground, date, hotspots, staleSince],
  );
  return { ground, now, day, hour };
}

/**
 * Tap-to-inspect card (SPEC §5 Phase 1): score, climb, ceiling and confidence first, then what is
 * behind them: on request on phones, right away in the side panel of wide screens (`docked`).
 * Weather-risk warnings in it are always shown.
 */
export function InfoCard({
  docked = false,
  className = '',
}: {
  docked?: boolean;
  className?: string;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [more, setMore] = useState(false);
  const selected = useForecastStore((s) => s.selected);
  const setSelected = useForecastStore((s) => s.setSelected);
  const place = usePlaceName(selected);
  const { ground, now, day, hour } = usePoint(selected);

  if (!selected) return null;
  const pad = docked ? 'px-5' : 'px-4';

  const title = place ? t('info.near', { name: place.name }) : t('info.title');
  const where =
    ground && Number.isFinite(ground.elevation)
      ? ground.slope >= FLAT_BELOW
        ? t('info.terrain', {
            m: rounded(ground.elevation, 10),
            slope: rounded(ground.slope),
            aspect: t(`compass.${compassPoint(ground.aspect)}`),
          })
        : t('info.terrainFlat', { m: rounded(ground.elevation, 10) })
      : `${selected.lat.toFixed(3)}, ${selected.lon.toFixed(3)}`;
  const e = now?.e;
  const level = e ? riskLevel(e.odRisk) : 'low';
  const wind850 = e?.input.wind850 ?? NaN;
  const precip = e?.input.precip ?? NaN;
  const warnings: string[] = [];
  if (level !== 'low')
    warnings.push(
      t('info.warnings.overdevelopment', { level: t(`info.risk.${level}`).toLowerCase() }),
    );
  if (wind850 > CFG.wind.start) warnings.push(t('info.warnings.wind', { kmh: rounded(wind850) }));
  if (precip > CFG.precip.start)
    warnings.push(t('info.warnings.precipitation', { mm: decimal(precip, 1, lang) }));

  const blhText = !e
    ? ''
    : e.blhSource === 'model'
      ? t('info.blh.model', {
          m: rounded(e.blh, 10),
          model: MODEL_NAMES[now.blhModel ?? ''] ?? 'model',
        })
      : e.blhSource === 'estimate'
        ? t('info.blh.estimate', { m: rounded(e.blh, 10) })
        : t('info.blh.none');
  const above =
    e?.ceiling && ground && Number.isFinite(ground.elevation)
      ? t('info.ceilingAgl', { m: rounded(Math.max(0, e.ceiling.msl - ground.elevation), 10) })
      : '';

  return (
    <section
      aria-label={title}
      data-testid="info-card"
      className={`flex flex-col ${
        docked
          ? 'h-full motion-safe:animate-fade-in'
          : 'surface pointer-events-auto overflow-hidden motion-safe:animate-sheet-in'
      } ${className}`}
    >
      <div className={`flex shrink-0 items-start gap-3 pb-3 ${docked ? 'px-5 pt-5' : 'px-4 pt-3'}`}>
        <ScoreChip
          score={e ? e.score : null}
          size="lg"
          testId={e ? 'info-score' : undefined}
          className="mt-0.5"
        />
        <div className="min-w-0 flex-1 pt-0.5">
          <h2 className="truncate text-base leading-6 font-semibold" title={title}>
            {title}
          </h2>
          <p className="text-[0.8125rem] leading-5 text-pretty text-muted tabular-nums">
            {hh(hour)} · {where}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSelected(null)}
          aria-label={t('info.close')}
          className="btn btn-ghost btn-icon -mt-1 -mr-2"
        >
          <IconClose size={20} />
        </button>
      </div>

      {!e ? (
        <p className={`${pad} pb-4 text-sm text-muted`}>{t('info.noData')}</p>
      ) : (
        <>
          <div
            className={`scroll-area min-h-0 flex-1 overflow-y-auto overscroll-contain pb-1 ${pad}`}
          >
            <dl className="grid grid-cols-3 gap-3">
              <Metric
                size="sm"
                label={t('info.climb')}
                value={decimal(e.climb, 1, lang)}
                unit="m/s"
              />
              <Metric
                size="sm"
                label={t('info.ceiling')}
                value={e.ceiling ? rounded(e.ceiling.msl, 10) : '–'}
                unit="m"
              />
              <Metric
                size="sm"
                label={t('info.confidence')}
                value={rounded(e.confidence * 100)}
                unit="%"
              />
            </dl>

            {warnings.length > 0 && (
              <div role="alert" className="alert alert-danger mt-3">
                <IconWarning size={18} strokeWidth={2} />
                <ul className="space-y-0.5">
                  {warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            <div id="info-details" hidden={!docked && !more} className="pt-4">
              <DayStrip hours={day} hour={hour} label={t('info.day')} />
              <dl className="mt-3 text-[0.8125rem] leading-5">
                <Row label={t('info.ceiling')} value={above || '–'} sub={blhText} />
                <Row
                  label={t('info.cloudBase')}
                  value={
                    Number.isFinite(e.cloudBase)
                      ? t('info.cloudBaseAgl', { m: rounded(e.cloudBase, 10) })
                      : '–'
                  }
                />
                <Row label={t('info.sunFactor')} value={`${rounded(e.sunFactor * 100)} %`} />
                <Row label={t('info.overdevelopment')} value={t(`info.risk.${level}`)} />
                <div className="border-t border-border py-2">
                  <dt className="text-muted">{t('info.wind')}</dt>
                  <dd className="mt-1.5 grid grid-cols-3 gap-3">
                    {now.winds.map(({ lv, w }) => (
                      <div key={lv}>
                        <div className="text-xs text-subtle">{t(`forecast.level.${lv}`)}</div>
                        <div className="font-semibold tabular-nums">
                          {w
                            ? `${t(`compass.${compassPoint(w.dirFrom)}`)} ${rounded(w.speed)} km/h`
                            : '–'}
                        </div>
                      </div>
                    ))}
                  </dd>
                </div>
              </dl>
              <p className="border-t border-border pt-2 text-2xs text-subtle">
                {t('info.climb')}: {t(`info.climbSource.${e.climbSource}`)}
              </p>
            </div>
          </div>

          <div className={`flex shrink-0 gap-2 pt-2 ${pad} ${docked ? 'pb-5' : 'pb-3.5'}`}>
            {!docked && (
              <button
                type="button"
                aria-expanded={more}
                aria-controls="info-details"
                onClick={() => setMore(!more)}
                className="btn btn-secondary btn-sm flex-1"
              >
                {more ? t('info.less') : t('info.more')}
                <IconChevronDown
                  size={17}
                  strokeWidth={2}
                  className={`transition-transform ${more ? 'rotate-180' : ''}`}
                />
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                void planFrom({
                  ...selected,
                  ...(place ? { name: place.name } : {}),
                })
              }
              className="btn btn-secondary btn-sm flex-1"
            >
              {t('info.planHere')}
              <IconArrowRight size={17} strokeWidth={2} />
            </button>
          </div>
        </>
      )}
    </section>
  );
}
