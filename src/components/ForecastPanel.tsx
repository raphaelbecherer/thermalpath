import { useTranslation } from 'react-i18next';
import { HOURS, useForecastStore, type ForecastLayer } from '../store/forecastStore';
import { useTerrainStore } from '../store/terrainStore';
import { useAirspaceStore } from '../store/airspaceStore';
import { SCORE_STOPS } from '../lib/scoring';
import {
  CEILING_STOPS,
  CLOUD_STOPS,
  WIND_BANDS,
  timeIndex,
  type ForecastModel,
  type WindLevel,
} from '../lib/forecast';

const LAYERS: ForecastLayer[] = [
  'score',
  'ceiling',
  'cloud',
  'wind',
  'hotspots',
  'personal',
  'airspace',
];
const WIND_LEVELS: WindLevel[] = ['10m', '850hPa', '700hPa'];
const MODEL_NAMES: Record<ForecastModel, string> = {
  icon_d2: 'ICON-D2',
  icon_eu: 'ICON-EU',
  gfs_seamless: 'GFS',
};

function gradient(stops: ReadonlyArray<{ color: readonly number[] }>): string {
  const cols = stops.map(({ color: [r, g, b, a] }) => `rgba(${r},${g},${b},${(a ?? 255) / 255})`);
  return `linear-gradient(to right, ${cols.join(', ')})`;
}

function dateLabel(date: string, lang: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Intl.DateTimeFormat(lang, { weekday: 'short', day: 'numeric' }).format(
    new Date(y!, m! - 1, d!),
  );
}

const chip = (active: boolean) =>
  `min-h-11 rounded-lg px-3 text-sm font-semibold ${
    active ? 'bg-orange-500 text-slate-950' : 'bg-slate-800 text-slate-200'
  }`;

export function ForecastPanel() {
  const { t, i18n } = useTranslation();
  const s = useForecastStore();
  const terrainSource = useTerrainStore((st) => st.source);
  const airspace = useAirspaceStore();
  const tIdx = s.forecast ? timeIndex(s.forecast.times, s.date, s.hour) : -1;
  const models = s.forecast
    ? [...new Set(s.forecast.modelByTime.map((m) => MODEL_NAMES[m]))].join(' + ')
    : '';
  const ceilingSource = s.forecast?.supplements?.boundary_layer_height
    ? 'ceilingFromGfs'
    : s.forecast?.available.includes('boundary_layer_height')
      ? 'ceilingFromBlh'
      : 'ceilingFromCloudbase';

  let status: string;
  if (s.status === 'ready') {
    status =
      tIdx < 0
        ? t('forecast.status.noHour')
        : t('forecast.status.ready', { models }) +
          (s.staleSince !== null
            ? ` · ${t('forecast.status.saved')}`
            : s.fromCache
              ? ` · ${t('forecast.status.cached')}`
              : '');
  } else if (s.status === 'error') {
    status =
      s.error === 'offline'
        ? t('offline.noSavedForView')
        : t('forecast.status.error', { error: s.error ?? '' });
  } else {
    status = t(`forecast.status.${s.status}`);
  }

  return (
    <section
      aria-label={t('forecast.panel')}
      className="pointer-events-auto max-h-[42vh] overflow-y-auto rounded-t-2xl bg-slate-900/95 px-3 pt-2 pb-2 text-white shadow-2xl sm:m-3 sm:max-w-md sm:rounded-2xl"
    >
      <div role="group" aria-label={t('forecast.date')} className="mb-1 grid grid-cols-3 gap-2">
        {s.dates.map((d, i) => (
          <button
            key={d}
            type="button"
            aria-pressed={s.date === d}
            onClick={() => s.setDate(d)}
            className={chip(s.date === d)}
          >
            {i === 0 ? t('forecast.today') : dateLabel(d, i18n.language)}
          </button>
        ))}
      </div>

      <label className="mb-1 flex items-center gap-3">
        <span className="w-14 shrink-0 text-sm text-slate-300">{t('forecast.hour')}</span>
        <input
          type="range"
          min={HOURS[0]}
          max={HOURS[HOURS.length - 1]}
          step={1}
          value={s.hour}
          onChange={(e) => s.setHour(Number(e.target.value))}
          className="h-11 flex-1 accent-orange-500"
          aria-valuetext={`${String(s.hour).padStart(2, '0')}:00`}
        />
        <output className="w-14 text-right font-mono text-lg font-bold">
          {String(s.hour).padStart(2, '0')}:00
        </output>
      </label>

      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-2">
        <div role="group" aria-label={t('forecast.layers')} className="flex flex-wrap gap-2">
          {LAYERS.map((l) => (
            <button
              key={l}
              type="button"
              aria-pressed={s.layers[l]}
              onClick={() => s.toggleLayer(l)}
              className={chip(s.layers[l])}
            >
              {t(`forecast.layer.${l}`)}
            </button>
          ))}
        </div>

        {s.layers.wind && (
          <div
            role="group"
            aria-label={t('forecast.windLevel')}
            className="mb-2 flex flex-wrap gap-2"
          >
            {WIND_LEVELS.map((lv) => (
              <button
                key={lv}
                type="button"
                aria-pressed={s.windLevel === lv}
                title={t(`forecast.levelHint.${lv}`)}
                onClick={() => s.setWindLevel(lv)}
                className={chip(s.windLevel === lv)}
              >
                {t(`forecast.level.${lv}`)}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-2 text-xs text-slate-300">
        {s.layers.score && (
          <div data-testid="score-legend">
            <div className="flex justify-between">
              <span>{t('forecast.legend.score')}</span>
              <span>0–100</span>
            </div>
            <div
              className="h-2 rounded bg-slate-700"
              style={{ backgroundImage: gradient(SCORE_STOPS) }}
            />
            <p className="mt-1 flex items-center gap-2 text-[11px] leading-tight text-slate-400">
              <span
                aria-hidden
                className="inline-block h-3 w-5 shrink-0 rounded-sm"
                style={{
                  background:
                    'repeating-linear-gradient(135deg, rgba(40,40,48,0.9) 0 2px, rgba(255,167,38,0.35) 2px 7px)',
                }}
              />
              {t('forecast.legend.scoreLowConfidence')} · {t('forecast.legend.scoreTap')}
            </p>
            {s.forecast && terrainSource !== 'dem' && (
              <p className="mt-1 text-[11px] leading-tight text-slate-400">
                {terrainSource === 'forecast'
                  ? t('forecast.legend.scoreTerrainFallback')
                  : t('forecast.legend.scoreTerrainLoading')}
              </p>
            )}
          </div>
        )}
        {s.layers.ceiling && (
          <div>
            <div className="flex justify-between">
              <span>{t('forecast.legend.ceiling')}</span>
              <span>
                {CEILING_STOPS[0]!.at}–{CEILING_STOPS[CEILING_STOPS.length - 1]!.at}
              </span>
            </div>
            <div className="h-2 rounded" style={{ background: gradient(CEILING_STOPS) }} />
            <p className="mt-1 text-[11px] leading-tight text-slate-400">
              {t(`forecast.legend.${ceilingSource}`)}
            </p>
          </div>
        )}
        {s.layers.cloud && (
          <div>
            <div className="flex justify-between">
              <span>{t('forecast.legend.cloud')}</span>
              <span>0–100</span>
            </div>
            <div
              className="h-2 rounded bg-slate-700"
              style={{ backgroundImage: gradient(CLOUD_STOPS) }}
            />
          </div>
        )}
        {s.layers.wind && (
          <div>
            <span>{t('forecast.legend.wind')}</span>
            <div className="mt-1 flex gap-2">
              {WIND_BANDS.map((b, i) => (
                <span key={b.color} className="flex items-center gap-1">
                  <span
                    className="inline-block h-3 w-3 rounded-sm"
                    style={{ background: b.color }}
                  />
                  {i === 0
                    ? `< ${b.max}`
                    : Number.isFinite(b.max)
                      ? `${WIND_BANDS[i - 1]!.max}–${b.max}`
                      : `> ${WIND_BANDS[i - 1]!.max}`}
                </span>
              ))}
            </div>
          </div>
        )}
        {s.layers.hotspots && <p>{t('forecast.legend.hotspots')}</p>}
        {s.layers.personal && <p>{t('forecast.legend.personal')}</p>}
        {/* Without a key the airspace notice shows even when the layer is off (safety). */}
        {(s.layers.airspace || airspace.status === 'noKey') && (
          <p
            data-testid="airspace-status"
            className={
              airspace.status === 'noKey' || airspace.status === 'error' ? 'text-amber-300' : ''
            }
          >
            {t(`forecast.legend.airspace.${airspace.status}`, { count: airspace.count })}
            {airspace.staleSince !== null && ` ${t('forecast.legend.airspace.saved')}`}
          </p>
        )}
        <p role="status" data-testid="forecast-status" className="text-slate-200">
          {status}
        </p>
      </div>
    </section>
  );
}
