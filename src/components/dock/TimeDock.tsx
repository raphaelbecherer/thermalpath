import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { decimal, hh, rounded } from '../../lib/format';
import { SCORE_GRADIENT } from '../../lib/scoring';
import { useForecastStore } from '../../store/forecastStore';
import { RiskLines } from '../day/RiskLines';
import { hourTexts } from '../day/insight';
import { IconCeiling, IconChevronUp, IconClimb, IconWarning, IconWind } from '../ui/icons';
import { Metric } from '../ui/Metric';
import { useMapInset } from '../useMapInset';
import { useAreaLoading, useOutlook } from '../useOutlook';
import { AirspaceNote } from './AirspaceNote';
import { DayCurve, type CurveHour } from './DayCurve';
import { DaySelector } from './DaySelector';
import { EMPTY_DAY } from './emptyDay';
import { Legend } from './Legend';
import { useForecastStatus } from './useForecastStatus';
import { useNowHour } from './useNow';

const DOT = {
  ok: 'bg-success',
  warn: 'bg-caution',
  busy: 'bg-info motion-safe:animate-pulse',
} as const;

/**
 * When to look: day, hour and how the day develops, with where the data comes from. On phones
 * it is the bottom sheet of the Map tab and carries the day's headline; on wide screens it
 * floats on the map, next to the day panel (`docked`).
 */
export function TimeDock({ docked = false }: { docked?: boolean }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const date = useForecastStore((s) => s.date);
  const hour = useForecastStore((s) => s.hour);
  const setHour = useForecastStore((s) => s.setHour);
  const reload = useForecastStore((s) => s.reload);
  const loading = useAreaLoading();
  const status = useForecastStatus();
  const outlook = useOutlook();
  const now = useNowHour(date);
  const [legend, setLegend] = useState(false);
  const ref = useRef<HTMLElement>(null);

  useMapInset(ref);

  const byHour = useMemo(() => new Map(outlook?.hours.map((h) => [h.hour, h])), [outlook]);
  const curve = useMemo<CurveHour[]>(
    () =>
      outlook
        ? outlook.hours.map((h) => ({
            hour: h.hour,
            score: h.score,
            risk: h.warnings.length > 0,
          }))
        : EMPTY_DAY,
    [outlook],
  );
  const at = byHour.get(hour);
  const figures = hourTexts(t, lang, at);
  const summary = outlook?.summary ?? null;
  const lift = summary && summary.grade !== 'poor';

  const readout = (
    <output className="num block text-[1.75rem] leading-none font-semibold">{hh(hour)}</output>
  );

  return (
    <section
      ref={ref}
      aria-label={t('forecast.panel')}
      className={`panel @container pointer-events-auto ${
        docked
          ? 'rounded-card shadow-float'
          : 'rounded-t-sheet shadow-sheet md:mx-3 md:mb-3 md:rounded-card md:shadow-float'
      }`}
    >
      <div className={docked ? 'px-4 pt-3 pb-1.5' : 'px-4 pt-3 pb-1'}>
        <div id="forecast-legend" hidden={!legend} className="mb-3 border-b border-border pb-3.5">
          <Legend />
        </div>

        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2.5">
          {!docked && (
            <div className="min-w-0 flex-1 basis-52">
              <h2 className="truncate text-base leading-5 font-semibold" data-testid="day-headline">
                {summary ? (
                  <>
                    {t(`day.grade.${summary.grade}`)}
                    {lift && (
                      <span className="ml-1.5 text-[0.8125rem] font-medium text-muted tabular-nums">
                        {t('day.window', { start: hh(summary.start), end: hh(summary.end + 1) })}
                      </span>
                    )}
                  </>
                ) : loading ? (
                  <span className="skeleton block h-5 w-44" />
                ) : (
                  status.headline
                )}
              </h2>
              {(at || loading) && (
                <p className="num mt-1 flex h-4 items-center gap-3 text-[0.8125rem] leading-4 font-medium whitespace-nowrap text-muted">
                  {at && (
                    <>
                      <span className="flex items-center gap-1">
                        <IconClimb size={14} strokeWidth={2} />
                        <span className="sr-only">{t('day.climb')} </span>
                        {figures.climb} m/s
                      </span>
                      <span className="flex items-center gap-1">
                        <IconCeiling size={14} strokeWidth={2} />
                        <span className="sr-only">{t('day.ceiling')} </span>
                        {figures.ceiling} m
                      </span>
                      <span className="flex items-center gap-1">
                        <IconWind size={14} strokeWidth={2} />
                        <span className="sr-only">{t('day.wind')} </span>
                        {figures.wind} km/h
                      </span>
                    </>
                  )}
                </p>
              )}
            </div>
          )}
          {!docked && <div className="@2xl:order-last">{readout}</div>}
          <DaySelector className={docked ? 'w-88' : 'w-full @2xl:w-80'} />
          {docked && (
            <dl className="flex items-end gap-6">
              <Metric
                size="sm"
                label={t('day.climb')}
                value={figures.climb}
                unit="m/s"
                loading={loading && !at}
              />
              <Metric
                size="sm"
                label={t('day.ceiling')}
                value={figures.ceiling}
                unit="m"
                loading={loading && !at}
              />
              <Metric
                size="sm"
                label={t('day.wind')}
                value={figures.wind}
                unit="km/h"
                loading={loading && !at}
              />
              <div className="min-w-22 text-right">
                <dt className="sr-only">{t('forecast.hour')}</dt>
                <dd>{readout}</dd>
              </div>
            </dl>
          )}
        </div>

        {!docked && summary && <RiskLines risks={summary.risks} className="mt-2" />}

        <div className="mt-4">
          <DayCurve
            hours={curve}
            hour={hour}
            onHour={setHour}
            label={t('forecast.hour')}
            valueText={
              at && Number.isFinite(at.score)
                ? t('day.hourValue', { time: hh(hour), score: rounded(at.score) })
                : hh(hour)
            }
            window={lift ? summary : null}
            now={now}
            busy={loading}
            describe={(h) => {
              const x = byHour.get(h);
              return x && Number.isFinite(x.score)
                ? t('day.tooltip', {
                    time: hh(h),
                    score: rounded(x.score),
                    climb: decimal(x.climb, 1, lang),
                  })
                : hh(h);
            }}
            className={docked ? 'h-18' : 'h-13'}
          />
        </div>

        {/* On wide screens the day panel beside the map says this. */}
        {!docked && status.failure && (
          <div
            role="alert"
            data-testid="forecast-failed"
            title={status.failure.detail}
            className="alert alert-caution mt-2 items-center"
          >
            <IconWarning size={18} strokeWidth={2} />
            <p className="min-w-0 flex-1 text-pretty">{status.failure.text}</p>
            <button
              type="button"
              onClick={() => void reload()}
              className="btn btn-secondary btn-sm shrink-0"
            >
              {t('common.retry')}
            </button>
          </div>
        )}

        <div className="mt-1 flex flex-wrap items-center gap-x-5">
          <p
            role="status"
            data-testid="forecast-status"
            className="flex min-h-8 min-w-0 flex-1 items-center gap-2 text-2xs text-muted @2xl:flex-none"
          >
            <span aria-hidden className={`size-1.5 shrink-0 rounded-full ${DOT[status.tone]}`} />
            <span className="truncate">{status.text}</span>
          </p>
          <button
            type="button"
            aria-expanded={legend}
            aria-controls="forecast-legend"
            onClick={() => setLegend(!legend)}
            className="relative -mr-2 flex h-8 shrink-0 items-center gap-2 rounded-control px-2 text-2xs font-semibold text-muted transition-colors after:absolute after:inset-x-0 after:-inset-y-1.5 hover:bg-raised hover:text-text @2xl:order-last @2xl:ml-auto"
          >
            <span
              aria-hidden
              className="h-1.5 w-16 rounded-full bg-map-land @2xl:w-28"
              style={{ backgroundImage: SCORE_GRADIENT }}
            />
            {t('forecast.legendToggle')}
            <IconChevronUp
              size={14}
              strokeWidth={2.25}
              className={`transition-transform ${legend ? 'rotate-180' : ''}`}
            />
          </button>
          <AirspaceNote className="basis-full pb-1.5 @2xl:min-w-0 @2xl:flex-1 @2xl:pb-0" />
        </div>
      </div>
    </section>
  );
}
