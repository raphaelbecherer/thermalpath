import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { decimal, durationText, hh, rounded } from '../../lib/format';
import type { FlightAnalysis } from '../../lib/igc';
import { DEFAULT_COMPARE_CONFIG, type MissedThermal } from '../../lib/learn';
import { DEFAULT_ROUTE_CONFIG } from '../../lib/routing';
import { SCORE_GRADIENT, solidScoreColor } from '../../lib/scoring';
import type { ComparisonResult } from '../../app/learn/runComparison';
import { missedLetter } from '../../map/learnMarks';
import { activeMark, useLearnStore } from '../../store/learnStore';
import { useMapStore } from '../../store/mapStore';
import { IconRefresh } from '../ui/icons';
import { ScoreChip } from '../ui/ScoreChip';
import { SectionHead } from '../ui/SectionHead';
import { ClimbMark } from './ClimbMark';
import { useFlightClock } from './flightText';

/** Climbing within this share of the forecast counts as the same. */
const SAME = 0.08;
/** Closer to the track than this is on it (m). */
const ON_TRACK_M = 250;

const note = 'text-[0.8125rem] leading-5 text-pretty text-muted';

/** One result: the figure first, then what it means. */
function Finding({
  figure,
  title,
  testId,
  children,
}: {
  /** With its unit after a space, e.g. "14 min". */
  figure: string;
  title: string;
  testId: string;
  children: ReactNode;
}) {
  const [value, unit] = figure.split(' ');
  return (
    <div data-testid={testId} className="flex gap-4 py-4 last:pb-0">
      <p className="num w-17 shrink-0 text-[1.375rem] leading-6 font-semibold whitespace-nowrap">
        {value}
        {unit && (
          <span className="ml-[0.18em] text-[0.66em] font-medium tracking-normal text-muted">
            {unit}
          </span>
        )}
      </p>
      <div className="min-w-0 flex-1">
        <h3 className="text-[0.9375rem] leading-6 font-semibold text-pretty">{title}</h3>
        {children}
      </div>
    </div>
  );
}

/** Did the forecast have thermals where the pilot found them, and as strong? */
function Match({ match }: { match: ComparisonResult['match'] }) {
  const { t } = useTranslation();
  const known = match.perThermal.filter((p) => Number.isFinite(p.score));
  if (known.length === 0) return null;
  const min = DEFAULT_ROUTE_CONFIG.thermal.minScore;
  const by = match.climbRatio - 1;
  return (
    <Finding
      testId="learn-match"
      figure={`${Math.round(match.hitRate * 100)} %`}
      title={t('learn.compare.match')}
    >
      <p className={note}>
        {t('learn.compare.matchText', {
          hits: known.filter((p) => p.score >= min).length,
          all: known.length,
          min,
        })}{' '}
        {Number.isFinite(by) &&
          t(`learn.compare.${Math.abs(by) < SAME ? 'same' : by > 0 ? 'faster' : 'slower'}`, {
            pct: Math.round(Math.abs(by) * 100),
          })}
      </p>
    </Finding>
  );
}

function Weak({ weak }: { weak: ComparisonResult['weak'] }) {
  const { t, i18n } = useTranslation();
  const select = useLearnStore((s) => s.select);
  const setHover = useLearnStore((s) => s.setHover);
  if (!Number.isFinite(weak.referenceClimb)) return null;
  const share = DEFAULT_COMPARE_CONFIG.weakFraction;
  const values = {
    limit: decimal(weak.referenceClimb * share, 1, i18n.language),
    pct: Math.round(share * 100),
  };
  const none = weak.weak.length === 0;
  return (
    <Finding
      testId="learn-weak"
      figure={none ? '0 min' : durationText(weak.totalLostS)}
      title={t('learn.compare.weak')}
    >
      <p className={note}>
        {none
          ? t('learn.compare.weakNone', values)
          : t('learn.compare.weakText', { ...values, count: weak.weak.length })}
      </p>
      {!none && (
        <ul className="mt-2 flex flex-wrap gap-2" onPointerLeave={() => setHover(null)}>
          {weak.weak.map((w) => (
            <li
              key={w.thermalId}
              onPointerEnter={(e) =>
                e.pointerType === 'mouse' && setHover({ kind: 'thermal', i: w.thermalId })
              }
            >
              <button
                type="button"
                aria-label={t('learn.compare.weakItem', {
                  n: w.thermalId + 1,
                  lost: durationText(w.lostS),
                })}
                onClick={() => select({ kind: 'thermal', i: w.thermalId })}
                className="chip min-h-10 gap-2 pr-3 pl-2 text-[0.8125rem] tabular-nums"
              >
                <ClimbMark n={w.thermalId + 1} climb={w.avgClimb} />
                {durationText(w.lostS)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Finding>
  );
}

/** Strong forecast thermals the pilot could have reached, lettered as on the map. */
function Missed({ missed, start }: { missed: ComparisonResult['missed']; start: number }) {
  const { t, i18n } = useTranslation();
  const active = useLearnStore(activeMark('missed'));
  const chosen = useLearnStore((s) => (s.selected?.kind === 'missed' ? s.selected.i : null));
  const select = useLearnStore((s) => s.select);
  const showFlight = useLearnStore((s) => s.showFlight);
  const setHover = useLearnStore((s) => s.setHover);
  const setProbe = useMapStore((s) => s.setProbe);
  const clock = useFlightClock();
  const { missedMinScore: min, glideMarginM: margin, maxDetourM } = DEFAULT_COMPARE_CONFIG;
  // The dot goes where the pilot was, on the map and in the altitude chart.
  const where = (m: MissedThermal) =>
    t(m.distanceM < ON_TRACK_M ? 'learn.compare.missedOnTrack' : 'learn.compare.missedItem', {
      km: decimal(m.distanceM / 1000, 1, i18n.language),
      time: clock(m.time),
    });
  const pass = ({ pilot, time }: MissedThermal) =>
    setProbe({ lat: pilot.lat, lon: pilot.lon, at: (time - start) / 1000 });
  return (
    <Finding testId="learn-missed" figure={String(missed.length)} title={t('learn.compare.missed')}>
      <p className={note}>
        {t(missed.length === 0 ? 'learn.compare.missedNone' : 'learn.compare.missedText', {
          min,
          margin,
          km: maxDetourM / 1000,
        })}
      </p>
      {missed.length > 0 && (
        <ol
          className="-mx-2 mt-1.5"
          onPointerLeave={(e) => {
            if (e.pointerType !== 'mouse') return;
            setHover(null);
            setProbe(null);
          }}
        >
          {missed.map((m, i) => (
            <li
              key={`${m.lat},${m.lon}`}
              onPointerEnter={(e) => {
                if (e.pointerType !== 'mouse') return;
                setHover({ kind: 'missed', i });
                pass(m);
              }}
            >
              <button
                type="button"
                aria-label={`${t('learn.compare.showMissed', { n: missedLetter(i) })}: ${[
                  where(m),
                  t('learn.compare.missedArrival', { m: rounded(m.arrivalAglM, 10) }),
                  t('learn.thermals.score', { score: Math.round(m.score) }),
                ].join(', ')}`}
                aria-pressed={i === chosen}
                onClick={() => {
                  if (i === chosen) return showFlight();
                  select({ kind: 'missed', i });
                  pass(m);
                }}
                className={`flex w-full items-center gap-2.5 rounded-control px-2 py-2 text-left transition-colors ${
                  i === chosen ? 'bg-raised-2' : i === active ? 'bg-raised' : ''
                }`}
              >
                <span
                  aria-hidden
                  className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-surface text-xs leading-none font-semibold"
                  style={{ boxShadow: `inset 0 0 0 2.5px ${solidScoreColor(m.score)}` }}
                >
                  {missedLetter(i)}
                </span>
                <span className="min-w-0 flex-1 text-[0.8125rem] leading-[1.125rem] tabular-nums">
                  <span className="block font-medium">{where(m)}</span>
                  <span className="block text-xs leading-4 text-muted">
                    {t('learn.compare.missedArrival', { m: rounded(m.arrivalAglM, 10) })}
                  </span>
                </span>
                <ScoreChip score={m.score} size="sm" />
              </button>
            </li>
          ))}
        </ol>
      )}
    </Finding>
  );
}

function Bar({
  label,
  value,
  share,
  color,
}: {
  label: string;
  value: string;
  share: number;
  color: string;
}) {
  return (
    <div className="grid grid-cols-[4.75rem_minmax(0,1fr)_3.25rem] items-center gap-2 text-xs leading-5">
      <dt className="truncate text-muted">{label}</dt>
      <dd className="contents">
        <span className="h-1.5 rounded-full bg-raised-2">
          <span
            className={`block h-full rounded-full ${color}`}
            style={{ width: `${Math.round(share * 100)}%` }}
          />
        </span>
        <span className="num text-right font-medium">{value}</span>
      </dd>
    </div>
  );
}

/** What the planner would have flown that day for the same task. */
function Route({ result, flownS }: { result: ComparisonResult; flownS: number }) {
  const { t, i18n } = useTranslation();
  const best = result.plan?.best;
  const time = Number.isFinite(result.planHour) ? hh(result.planHour) : '–';
  if (!best)
    return (
      <Finding testId="learn-route" figure="–" title={t('learn.compare.route')}>
        <p className={note}>{t('learn.compare.routeNone', { time })}</p>
      </Finding>
    );
  const longest = Math.max(best.durationS, flownS);
  return (
    <Finding
      testId="learn-route"
      figure={durationText(best.durationS)}
      title={t('learn.compare.route')}
    >
      <p className={note}>
        {t('learn.compare.routeTask', { count: result.task.length - 2 })}{' '}
        {t('learn.compare.routeText', {
          km: decimal(best.distanceM / 1000, 1, i18n.language),
          count: best.thermalIds.length,
          time,
        })}
      </p>
      <dl className="mt-2 space-y-0.5">
        <Bar
          label={t('learn.compare.routeSuggested')}
          value={durationText(best.durationS)}
          share={best.durationS / longest}
          color="bg-route"
        />
        <Bar
          label={t('learn.compare.routeFlown')}
          value={durationText(flownS)}
          share={flownS / longest}
          color="bg-text"
        />
      </dl>
    </Finding>
  );
}

/** Which hour of that day's forecast lies on the map, if any. */
function HourPicker({ hours }: { hours: number[] }) {
  const { t } = useTranslation();
  const hour = useLearnStore((s) => (s.layers.score ? s.hour : null));
  const showHour = useLearnStore((s) => s.showHour);
  return (
    <div className="mt-3">
      <div className="flex items-center justify-between gap-4">
        <h3 id="learn-hour" className="field-label !mb-0">
          {t('learn.compare.hour')}
        </h3>
        {hour !== null && (
          <span className="flex items-center gap-1.5 text-xs text-subtle tabular-nums">
            0
            <span
              aria-hidden
              className="h-2 w-16 rounded-full bg-map-land"
              style={{ backgroundImage: SCORE_GRADIENT }}
            />
            100
          </span>
        )}
      </div>
      <div className="scroll-area mt-1.5 overflow-x-auto rounded-control">
        <div
          role="group"
          aria-labelledby="learn-hour"
          className="segmented min-w-fit"
          style={{ gridAutoColumns: 'minmax(2.25rem, 1fr)' }}
        >
          {[null, ...hours].map((h) => (
            <button
              key={h ?? 'off'}
              type="button"
              aria-pressed={hour === h}
              aria-label={h === null ? undefined : hh(h)}
              onClick={() => showHour(h)}
              className="seg tabular-nums"
            >
              {h === null ? t('learn.compare.off') : String(h).padStart(2, '0')}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function Loading({ children }: { children: string }) {
  return (
    <div role="status" className="mt-1.5">
      <p className={note}>{children}</p>
      <div aria-hidden className="mt-4 space-y-5">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex gap-4">
            <span className="w-17 shrink-0">
              <span className="skeleton block h-6 w-12" />
            </span>
            <span className="flex-1 space-y-2 pt-1">
              <span className="skeleton block h-4 w-3/4" />
              <span className="skeleton block h-3 w-full" />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** The flight next to the forecast of its day: where that was right, and what was left out. */
export function ForecastReview({ analysis }: { analysis: FlightAnalysis }) {
  const { t } = useTranslation();
  const fc = useLearnStore((s) => s.fc);
  const result = useLearnStore((s) => s.result);
  const computing = useLearnStore((s) => s.computing);
  const retry = useLearnStore((s) => s.retryForecast);
  const { stats } = analysis;
  const models = [...new Set(fc.forecast?.modelByTime ?? [])]
    .map((m) => m.toUpperCase().replace('_', '-'))
    .join(' + ');
  return (
    <section aria-labelledby="learn-compare" data-testid="learn-compare">
      <SectionHead id="learn-compare" title={t('learn.compare.title')} />
      {fc.status === 'loading' && <Loading>{t('learn.compare.loading')}</Loading>}
      {fc.status === 'unavailable' && fc.reason && (
        <p role="status" data-testid="learn-fc-unavailable" className={`mt-1 ${note}`}>
          {t(`learn.compare.unavailable.${fc.reason}`)}
        </p>
      )}
      {fc.status === 'error' && (
        <div role="status" data-testid="learn-fc-error" title={fc.error?.detail}>
          <p className={`mt-1 ${note}`}>
            {t('learn.compare.error')} {fc.error && t(`forecast.failed.${fc.error.kind}`)}
          </p>
          <button
            type="button"
            onClick={() => void retry()}
            className="btn btn-secondary btn-sm mt-3"
          >
            <IconRefresh size={18} />
            {t('common.retry')}
          </button>
        </div>
      )}
      {fc.status === 'ready' && (
        <>
          <p data-testid="learn-fc-source" className={`mt-1 ${note}`}>
            {t(`learn.compare.source.${fc.source ?? 'forecast'}`, { models })}
          </p>
          <HourPicker hours={fc.hours} />
          {computing && <Loading>{t('learn.compare.computing')}</Loading>}
          {result && (
            <div className="mt-1 divide-y divide-border">
              <Match match={result.match} />
              <Weak weak={result.weak} />
              <Missed missed={result.missed} start={stats.takeoff.time} />
              <Route result={result} flownS={stats.durationS} />
            </div>
          )}
        </>
      )}
    </section>
  );
}
