import { useTranslation } from 'react-i18next';
import { dateText, hh } from '../../lib/format';
import { useForecastStore } from '../../store/forecastStore';
import { useSitesStore } from '../../store/sitesStore';
import { InfoCard } from '../InfoCard';
import { SiteBrowser } from '../sites/SiteBrowser';
import { useForecastStatus } from '../dock/useForecastStatus';
import { IconBack, IconRefresh } from '../ui/icons';
import { Metric } from '../ui/Metric';
import { useAreaLoading, useOutlook } from '../useOutlook';
import { hourTexts } from './insight';
import { RiskLines } from './RiskLines';

/** The day for the area on the map: how good, when, and what to watch out for. */
function DayInsight() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const date = useForecastStore((s) => s.date);
  const today = useForecastStore((s) => s.date === s.dates[0]);
  const loading = useAreaLoading();
  const summary = useOutlook()?.summary ?? null;
  const best = hourTexts(t, lang, summary?.peak);
  const day = dateText(date, lang, { weekday: 'long', day: 'numeric', month: 'long' });
  const pending = !summary && loading;
  const { headline, failure } = useForecastStatus();
  const reload = useForecastStore((s) => s.reload);
  return (
    <section aria-label={t('day.title')} data-testid="day-insight">
      <p className="text-[0.8125rem] leading-5 text-muted first-letter:uppercase">
        {today ? `${t('forecast.today')}, ${day}` : day}
      </p>
      {pending ? (
        <div role="status" aria-label={t('common.loading')} className="pt-1.5">
          <div className="skeleton h-7 w-56" />
          <div className="skeleton mt-2.5 h-4 w-40" />
        </div>
      ) : (
        <>
          <h1 className="text-[1.625rem] leading-8 font-semibold" data-testid="day-headline">
            {summary ? t(`day.grade.${summary.grade}`) : headline}
          </h1>
          {!summary && failure && (
            <div role="alert" title={failure.detail}>
              <p className="mt-1 text-[0.9375rem] leading-6 text-pretty text-muted">
                {failure.text}
              </p>
              <button
                type="button"
                onClick={() => void reload()}
                className="btn btn-secondary btn-sm mt-3"
              >
                <IconRefresh size={18} />
                {t('common.retry')}
              </button>
            </div>
          )}
          {summary && (
            <p className="mt-0.5 text-[0.9375rem] leading-6 text-muted tabular-nums">
              {summary.grade === 'poor'
                ? t('day.bestAround', { time: hh(summary.peak.hour) })
                : t('day.bestHours', { start: hh(summary.start), end: hh(summary.end + 1) })}
            </p>
          )}
        </>
      )}
      {(summary || pending) && (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3.5">
            <Metric label={t('day.climb')} value={best.climb} unit="m/s" loading={pending} />
            <Metric label={t('day.ceiling')} value={best.ceiling} unit="m" loading={pending} />
            <Metric label={t('day.wind')} value={best.wind} unit="km/h" loading={pending} />
            <Metric
              label={t('day.confidence')}
              value={best.confidence}
              unit="%"
              loading={pending}
            />
          </dl>
          {summary && <RiskLines risks={summary.risks} className="mt-4" />}
          <p className="mt-3.5 text-xs text-subtle">{t('day.area')}</p>
        </>
      )}
    </section>
  );
}

/**
 * Wide screens, Map tab: the day at a glance and the launch sites, best first. What is selected
 * on the map, a launch site or any point, opens in its place.
 */
export function DayPanel() {
  const { t } = useTranslation();
  const point = useForecastStore((s) => s.selected !== null);
  const site = useSitesStore((s) => s.sites.find((x) => x.id === s.selectedId));
  const selectSite = useSitesStore((s) => s.selectSite);
  if (point) return <InfoCard docked />;
  return (
    // The key resets the scroll position between the list and a site.
    <div
      key={site?.id ?? 'day'}
      data-testid="day-panel"
      className="scroll-area h-full overflow-y-auto overscroll-contain px-5 pt-5 pb-6"
    >
      {site ? (
        <>
          <button
            type="button"
            onClick={() => selectSite(null)}
            className="btn btn-ghost btn-sm -mt-2 mb-2 -ml-3 px-3"
          >
            <IconBack size={18} />
            {t('sites.back')}
          </button>
          <SiteBrowser />
        </>
      ) : (
        <>
          <DayInsight />
          <section aria-labelledby="day-sites" className="mt-6 border-t border-border pt-5">
            <h2 id="day-sites" className="mb-1 text-base leading-6 font-semibold">
              {t('sites.title')}
            </h2>
            <SiteBrowser />
          </section>
        </>
      )}
    </div>
  );
}
