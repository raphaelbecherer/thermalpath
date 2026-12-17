import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useForecastStore } from '../../store/forecastStore';
import { useSitesStore } from '../../store/sitesStore';
import { SiteDetail } from './SiteDetail';
import { SiteList } from './SiteList';
import { useSiteDays } from './useSiteHours';
import { IconBack, IconClose, IconPin } from '../ui/icons';
import { ListSkeleton } from '../ui/Skeletons';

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
      className="panel pointer-events-auto absolute inset-0 z-30 flex flex-col motion-safe:animate-fade-in md:inset-auto md:top-3 md:bottom-3 md:left-3 md:w-[26rem] md:rounded-card md:shadow-float"
    >
      <header className="flex items-center gap-2 border-b border-border py-2 pr-2 pl-4">
        {site ? (
          <button
            type="button"
            onClick={() => selectSite(null)}
            className="btn btn-ghost -ml-3 px-3"
          >
            <IconBack size={20} />
            {t('sites.back')}
          </button>
        ) : (
          <>
            <IconPin size={22} className="text-accent-text" />
            <h2 className="text-lg font-bold tracking-tight">{t('sites.title')}</h2>
          </>
        )}
        <span className="flex-1" />
        <button
          type="button"
          onClick={() => setPanelOpen(false)}
          aria-label={t('sites.close')}
          className="btn btn-ghost btn-icon"
        >
          <IconClose size={22} />
        </button>
      </header>
      <div className="scroll-area min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
        <p className="mb-1 text-xs text-muted">
          {t('sites.ratingFor', {
            day: dayLabel(date, date === dates[0], i18n.language, t('forecast.today')),
          })}
        </p>
        <p role="status" data-testid="sites-status" className="mb-3 text-xs text-subtle">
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
        ) : sitesStatus === 'ready' ? (
          <SiteList days={days} loading={forecastStatus === 'loading'} />
        ) : (
          sitesStatus === 'loading' && <ListSkeleton rows={6} />
        )}
        <p className="mt-4 text-2xs leading-snug text-subtle">{t('sites.approximate')}</p>
      </div>
    </section>
  );
}
