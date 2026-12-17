import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HOURS, useForecastStore } from '../store/forecastStore';
import { useTerrainStore } from '../store/terrainStore';
import { useAirspaceStore } from '../store/airspaceStore';
import { SCORE_STOPS } from '../lib/scoring';
import {
  CEILING_STOPS,
  CLOUD_STOPS,
  WIND_BANDS,
  timeIndex,
  type ForecastModel,
} from '../lib/forecast';
import { IconAirspace, IconChevronDown, IconChevronUp } from './ui/icons';

const MODEL_NAMES: Record<ForecastModel, string> = {
  icon_d2: 'ICON-D2',
  icon_eu: 'ICON-EU',
  gfs_seamless: 'GFS',
};

const H0 = HOURS[0]!;
const H1 = HOURS[HOURS.length - 1]!;
const TICKS = HOURS.filter((h) => h % 2 === 0);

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

const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;

/** One legend: label, colour bar (over a checkerboard so transparency reads), range. */
function Legend({
  label,
  range,
  background,
  children,
  testId,
}: {
  label: string;
  range?: string;
  background?: string;
  children?: React.ReactNode;
  testId?: string;
}) {
  return (
    <div data-testid={testId}>
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-semibold text-text">{label}</span>
        {range && <span className="text-muted tabular-nums">{range}</span>}
      </div>
      {background && (
        <div
          // Map-coloured base so the colours read as they do on the map.
          className="mt-1.5 h-1.5 rounded-full bg-[var(--color-map-land)] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]"
          style={{ backgroundImage: background }}
        />
      )}
      {children}
    </div>
  );
}

const note = 'mt-1 text-2xs leading-snug text-muted';

/** Bottom sheet (phones) / floating card (wide screens): day, hour, legends and status. */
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
  let tone: 'ok' | 'busy' | 'warn' = 'busy';
  if (s.status === 'ready') {
    tone = tIdx < 0 || s.staleSince !== null ? 'warn' : 'ok';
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
    tone = 'warn';
    status =
      s.error === 'offline'
        ? t('offline.noSavedForView')
        : t('forecast.status.error', { error: s.error ?? '' });
  } else {
    if (s.status === 'tooLarge' || s.status === 'zoomIn') tone = 'warn';
    status = t(`forecast.status.${s.status}`);
  }
  // Legends start folded on phones to keep the map visible; safety notices are never folded.
  const [legendOpen, setLegendOpen] = useState(
    () => typeof window === 'undefined' || !window.matchMedia?.('(max-width: 767px)').matches,
  );
  const airspaceWarn = airspace.status === 'noKey' || airspace.status === 'error';
  const fill = `${((s.hour - H0) / (H1 - H0)) * 100}%`;

  return (
    <section
      aria-label={t('forecast.panel')}
      className="panel glass-panel scroll-area pointer-events-auto max-h-[48vh] overflow-y-auto rounded-t-sheet px-4 pt-3 pb-3 shadow-sheet md:m-3 md:max-h-[calc(100vh-8rem)] md:w-[26rem] md:rounded-card md:shadow-float"
    >
      <div role="group" aria-label={t('forecast.date')} className="segmented mb-2">
        {s.dates.map((d, i) => (
          <button
            key={d}
            type="button"
            aria-pressed={s.date === d}
            onClick={() => s.setDate(d)}
            className="seg"
          >
            {i === 0 ? t('forecast.today') : dateLabel(d, i18n.language)}
          </button>
        ))}
      </div>

      <label className="block">
        <span className="flex items-baseline justify-between">
          <span className="eyebrow">{t('forecast.hour')}</span>
          <output className="num text-[1.75rem] leading-none font-semibold">{hh(s.hour)}</output>
        </span>
        <input
          type="range"
          min={H0}
          max={H1}
          step={1}
          value={s.hour}
          onChange={(e) => s.setHour(Number(e.target.value))}
          className="range block w-full"
          style={{ '--fill': fill } as React.CSSProperties}
          aria-valuetext={hh(s.hour)}
        />
      </label>
      <div
        aria-hidden
        className="relative -mt-1.5 mb-3 h-4 text-2xs text-subtle tabular-nums"
        // Thumb is 26 px wide: ticks are inset by half of it.
        style={{ marginInline: '13px' }}
      >
        {TICKS.map((h) => (
          <span
            key={h}
            className="absolute -translate-x-1/2"
            style={{ left: `${((h - H0) / (H1 - H0)) * 100}%` }}
          >
            {String(h).padStart(2, '0')}
          </span>
        ))}
      </div>

      <div className="space-y-3 border-t border-border/70 pt-2">
        <button
          type="button"
          aria-expanded={legendOpen}
          aria-controls="forecast-legends"
          onClick={() => setLegendOpen(!legendOpen)}
          className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center gap-3 rounded-control px-2 text-left hover:bg-raised"
        >
          <span className="eyebrow">{t('forecast.legendToggle')}</span>
          {!legendOpen && s.layers.score && (
            <span
              aria-hidden
              className="h-1.5 flex-1 rounded-full bg-[var(--color-map-land)]"
              style={{ backgroundImage: gradient(SCORE_STOPS) }}
            />
          )}
          <span className="ml-auto text-muted">
            {legendOpen ? <IconChevronUp size={20} /> : <IconChevronDown size={20} />}
          </span>
        </button>
        <div id="forecast-legends" hidden={!legendOpen} className="space-y-3">
          {s.layers.score && (
            <Legend
              testId="score-legend"
              label={t('forecast.legend.score')}
              range="0–100"
              background={gradient(SCORE_STOPS)}
            >
              <p className={`${note} flex items-center gap-2`}>
                <span
                  aria-hidden
                  className="inline-block h-3 w-5 shrink-0 rounded-sm"
                  style={{
                    background:
                      'repeating-linear-gradient(135deg, rgba(226,234,240,0.8) 0 1.5px, rgba(255,190,70,0.3) 1.5px 7px)',
                  }}
                />
                <span>
                  {t('forecast.legend.scoreLowConfidence')} · {t('forecast.legend.scoreTap')}
                </span>
              </p>
              {s.forecast && terrainSource !== 'dem' && (
                <p className={note}>
                  {terrainSource === 'forecast'
                    ? t('forecast.legend.scoreTerrainFallback')
                    : t('forecast.legend.scoreTerrainLoading')}
                </p>
              )}
            </Legend>
          )}
          {s.layers.ceiling && (
            <Legend
              label={t('forecast.legend.ceiling')}
              range={`${CEILING_STOPS[0]!.at}–${CEILING_STOPS[CEILING_STOPS.length - 1]!.at}`}
              background={gradient(CEILING_STOPS)}
            >
              <p className={note}>{t(`forecast.legend.${ceilingSource}`)}</p>
            </Legend>
          )}
          {s.layers.cloud && (
            <Legend
              label={t('forecast.legend.cloud')}
              range="0–100"
              background={gradient(CLOUD_STOPS)}
            />
          )}
          {s.layers.wind && (
            <Legend label={t('forecast.legend.wind')}>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-2xs text-muted tabular-nums">
                {WIND_BANDS.map((b, i) => (
                  <span key={b.color} className="flex items-center gap-1">
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-full"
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
            </Legend>
          )}
          {s.layers.hotspots && <p className={note}>{t('forecast.legend.hotspots')}</p>}
          {s.layers.personal && <p className={note}>{t('forecast.legend.personal')}</p>}
        </div>
        {/* Without a key the airspace notice shows even when the layer is off (safety). */}
        {(s.layers.airspace || airspace.status === 'noKey') && (
          <p
            data-testid="airspace-status"
            className={
              airspaceWarn
                ? 'alert alert-caution py-2 text-xs'
                : 'flex items-start gap-2 text-2xs leading-snug text-muted'
            }
          >
            <IconAirspace size={airspaceWarn ? 18 : 14} className="mt-px shrink-0" />
            <span>
              {t(`forecast.legend.airspace.${airspace.status}`, { count: airspace.count })}
              {airspace.staleSince !== null && ` ${t('forecast.legend.airspace.saved')}`}
            </span>
          </p>
        )}
        <p
          role="status"
          data-testid="forecast-status"
          className="flex items-center gap-2 text-xs text-muted"
        >
          <span
            aria-hidden
            className={`inline-block h-2 w-2 shrink-0 rounded-full ${
              tone === 'ok'
                ? 'bg-success'
                : tone === 'warn'
                  ? 'bg-caution'
                  : 'bg-info motion-safe:animate-pulse'
            }`}
          />
          {status}
        </p>
      </div>
    </section>
  );
}
