import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useForecastStore } from '../../store/forecastStore';
import { useSitesStore } from '../../store/sitesStore';
import { SiteDetail } from './SiteDetail';
import { SiteList } from './SiteList';
import { useSiteDays } from './useSiteHours';

function dayLabel(date: string, isToday: boolean, lang: string, today: string): string {
  if (isToday) return today;
  const [y, m, d] = date.split('-').map(Number);
  return new Intl.DateTimeFormat(lang, { weekday: 'long', day: 'numeric', month: 'short' }).format(
    new Date(y!, m! - 1, d!),
  );
}

/** Launch site list with today's rating, and the best-window chart of the selected site. */
export function SitesPanel() {
  const { t, i18n } = useTranslation();
  const open = useSitesStore((s) => s.panelOpen);
  const sitesStatus = useSitesStore((s) => s.sitesStatus);
  const sites = useSitesStore((s) => s.sites);
  const selectedId = useSitesStore((s) => s.selectedId);
  const forecastStatus = useSitesStore((s) => s.forecastStatus);
  const forecastError = useSitesStore((s) => s.forecastError);
  const fromCache = useSitesStore((s) => s.forecasts?.fromCache ?? false);
  const setPanelOpen = useSitesStore((s) => s.setPanelOpen);
  const selectSite = useSitesStore((s) => s.selectSite);
  const focusSite = useSitesStore((s) => s.focusSite);
  const loadForecasts = useSitesStore((s) => s.loadForecasts);
  const date = useForecastStore((s) => s.date);
  const dates = useForecastStore((s) => s.dates);
  const days = useSiteDays();

  // Site forecasts are only fetched while the panel is open (keeps API calls down).
  useEffect(() => {
    if (open && sitesStatus === 'ready') void loadForecasts(date);
  }, [open, sitesStatus, date, loadForecasts]);

  if (!open) return null;
  const site = sites.find((s) => s.id === selectedId);

  return (
    <section
      aria-label={t('sites.title')}
      data-testid="sites-panel"
      className="pointer-events-auto absolute inset-0 z-20 flex flex-col bg-slate-900 text-white shadow-2xl sm:inset-auto sm:top-3 sm:bottom-3 sm:left-3 sm:w-[26rem] sm:rounded-2xl"
    >
      <header className="flex items-center gap-2 border-b border-slate-800 p-3">
        {site ? (
          <button
            type="button"
            onClick={() => selectSite(null)}
            className="min-h-12 rounded-xl bg-slate-800 px-3 font-semibold"
          >
            ← {t('sites.back')}
          </button>
        ) : (
          <h2 className="flex-1 text-lg font-bold">{t('sites.title')}</h2>
        )}
        <span className="flex-1" />
        <button
          type="button"
          onClick={() => setPanelOpen(false)}
          aria-label={t('sites.close')}
          className="min-h-12 min-w-12 rounded-xl bg-slate-800 px-3 text-lg font-bold"
        >
          ✕
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        <p className="mb-2 text-xs text-slate-300">
          {t('sites.ratingFor', {
            day: dayLabel(date, date === dates[0], i18n.language, t('forecast.today')),
          })}
        </p>
        <p role="status" data-testid="sites-status" className="mb-2 text-xs text-slate-400">
          {sitesStatus === 'loading' && t('sites.loading')}
          {sitesStatus === 'error' && t('sites.loadError')}
          {sitesStatus === 'ready' && forecastStatus === 'loading' && t('sites.forecastLoading')}
          {sitesStatus === 'ready' &&
            forecastStatus === 'error' &&
            t('sites.forecastError', { error: forecastError ?? '' })}
          {sitesStatus === 'ready' &&
            forecastStatus === 'ready' &&
            fromCache &&
            t('forecast.status.cached')}
        </p>
        {site ? (
          <SiteDetail
            site={site}
            day={days[site.id]}
            onShowOnMap={() => {
              focusSite(site.id);
              setPanelOpen(false);
            }}
          />
        ) : (
          sitesStatus === 'ready' && <SiteList days={days} />
        )}
        <p className="mt-3 text-[11px] leading-tight text-slate-400">{t('sites.approximate')}</p>
      </div>
    </section>
  );
}
