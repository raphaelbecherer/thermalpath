import { useTranslation } from 'react-i18next';
import { decimal, hh, rounded } from '../../lib/format';
import type { LaunchSite } from '../../lib/sites';
import { useForecastStore } from '../../store/forecastStore';
import { IconArrowRight, IconChevronDown, IconMap, IconWarning } from '../ui/icons';
import { Metric } from '../ui/Metric';
import { ScoreChip } from '../ui/ScoreChip';
import { BestWindowChart } from './BestWindowChart';
import { FIT_STYLE } from './fitStyle';
import { planFromSite } from './planFrom';
import { SaveAreaButton } from './SaveAreaButton';
import { launchDirs, siteWarnings, siteWindow, windShort } from './siteText';
import type { SiteDay } from './useSiteHours';
import { WindArrow } from './WindFitBadge';

interface Props {
  site: LaunchSite;
  day: SiteDay | undefined;
  /** The forecasts are still on their way. */
  loading?: boolean;
  onShowOnMap: () => void;
}

/** One launch site hour by hour, with its wind fit and weather-risk warnings (always shown). */
export function SiteDetail({ site, day, loading = false, onShowOnMap }: Props) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const hour = useForecastStore((s) => s.hour);
  const setHour = useForecastStore((s) => s.setHour);
  const warnings = siteWarnings(t, day);
  const best = day?.rating.best ?? null;
  const w = day?.rating.window ?? null;
  const reason = !day
    ? t('sites.chart.reasonData')
    : !day.rating.windOk
      ? t('sites.chart.reasonWind')
      : day.rating.bestAny
        ? t('sites.chart.reasonScore')
        : t('sites.chart.reasonData');
  const sel = day?.hours.find((x) => x.hour === hour);

  return (
    <div data-testid="site-detail" className="@container">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-xl leading-7 font-semibold tracking-tight">{site.name}</h2>
          <p className="text-[0.8125rem] leading-5 text-muted">
            {site.region} · {t('sites.elevation', { m: site.elevation })}
            <br />
            {t('sites.launchWind', { dirs: launchDirs(t, site) })}
          </p>
        </div>
        {day && <ScoreChip score={best ? best.score : null} size="lg" className="mt-0.5" />}
      </div>

      <div data-testid="best-window" className="mt-5">
        <p className="text-xs text-muted">{t('sites.chart.title')}</p>
        {w ? (
          <>
            {/* The window's hours h0..h1 last from h0:00 to (h1 + 1):00. */}
            <p className="num text-[1.625rem] leading-8 font-semibold">{siteWindow(day)}</p>
            <p className="text-[0.8125rem] leading-5 text-muted">
              {t('sites.chart.peak', {
                score: rounded(w.peakScore),
                time: hh(w.peakHour),
                pct: rounded(w.meanConfidence * 100),
              })}
            </p>
          </>
        ) : loading && !day ? (
          <div role="status" aria-label={t('common.loading')}>
            <span className="skeleton mt-1 block h-7 w-40" />
            <span className="skeleton mt-2 block h-3.5 w-52" />
            <span className="skeleton mt-4 block h-28 w-full" />
          </div>
        ) : (
          <p className="mt-0.5 text-[0.9375rem]">
            <strong className="font-semibold">{t('sites.chart.none')}</strong>
            <span className="block text-[0.8125rem] text-muted">{reason}</span>
          </p>
        )}
      </div>

      {warnings.length > 0 && (
        <div role="alert" className="alert alert-danger mt-4">
          <IconWarning size={18} strokeWidth={2} />
          <ul className="space-y-0.5">
            {warnings.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
      )}

      {day && (
        <div className="mt-3">
          <BestWindowChart
            site={site}
            hours={day.hours}
            window={w}
            selectedHour={hour}
            onSelectHour={setHour}
          />
        </div>
      )}

      {sel && Number.isFinite(sel.score) && (
        <div data-testid="site-hour" className="card mt-4 p-3.5">
          <p className="flex items-center gap-2 text-[0.9375rem] font-semibold tabular-nums">
            {hh(sel.hour)}
            <ScoreChip score={sel.score} size="sm" />
          </p>
          <dl className="mt-2.5 grid grid-cols-3 gap-3">
            <Metric
              size="sm"
              label={t('day.climb')}
              value={decimal(sel.climb, 1, lang)}
              unit="m/s"
            />
            <Metric size="sm" label={t('day.ceiling')} value={rounded(sel.ceiling, 10)} unit="m" />
            <Metric
              size="sm"
              label={t('day.confidence')}
              value={rounded(sel.confidence * 100)}
              unit="%"
            />
          </dl>
          <p className="mt-3 flex items-center gap-1.5 border-t border-border pt-2.5 text-[0.8125rem]">
            <WindArrow dirFrom={sel.wind?.dirFrom} fit={sel.fit} />
            <span className="tabular-nums">{windShort(t, sel.wind)}</span>
            <span className="ml-auto font-medium" style={{ color: FIT_STYLE[sel.fit].color }}>
              <span aria-hidden>{FIT_STYLE[sel.fit].icon} </span>
              {t(`sites.fit.${sel.fit}`)}
            </span>
          </p>
        </div>
      )}

      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => void planFromSite(site)}
          className="btn btn-primary btn-sm"
        >
          {t('sites.planHere')}
          <IconArrowRight size={17} strokeWidth={2} />
        </button>
        <button type="button" onClick={onShowOnMap} className="btn btn-secondary btn-sm">
          <IconMap size={18} />
          {t('sites.showOnMap')}
        </button>
      </div>

      <p className="mt-5 text-[0.8125rem] leading-5 text-muted">
        {site.note[lang.startsWith('de') ? 'de' : 'en']}
      </p>

      {day && (
        <details className="group mt-3 border-y border-border">
          <summary className="flex min-h-12 list-none items-center justify-between text-[0.875rem] font-semibold [&::-webkit-details-marker]:hidden">
            {t('sites.chart.table')}
            <IconChevronDown
              size={18}
              className="text-muted transition-transform group-open:rotate-180"
            />
          </summary>
          <table className="mb-3 w-full text-right text-xs tabular-nums">
            <thead className="text-subtle">
              <tr>
                {(['time', 'score', 'conf', 'climb', 'ceiling', 'wind'] as const).map((c) => (
                  <th key={c} className="px-1 pb-1.5 font-normal first:pl-0 first:text-left">
                    {t(`sites.chart.col.${c}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {day.hours.map((x) => (
                <tr key={x.hour} className="border-t border-border [&>td]:px-1 [&>td]:py-1.5">
                  <td className="!pl-0 text-left font-medium">{hh(x.hour)}</td>
                  <td>{rounded(x.score)}</td>
                  <td>
                    {Number.isFinite(x.confidence) ? `${rounded(x.confidence * 100)} %` : '–'}
                  </td>
                  <td>{decimal(x.climb, 1, lang)}</td>
                  <td>{rounded(x.ceiling, 10)}</td>
                  <td className="whitespace-nowrap">
                    {x.wind ? windShort(t, x.wind).replace(' km/h', '') : '–'}{' '}
                    <span style={{ color: FIT_STYLE[x.fit].color }}>{FIT_STYLE[x.fit].icon}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}

      <SaveAreaButton key={site.id} site={site} />
    </div>
  );
}
