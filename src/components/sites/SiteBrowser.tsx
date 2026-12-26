import { useTranslation } from 'react-i18next';
import { useForecastStore } from '../../store/forecastStore';
import { useSitesStore } from '../../store/sitesStore';
import { ListSkeleton } from '../ui/Skeletons';
import { useDesktop } from '../useMediaQuery';
import { SiteDetail } from './SiteDetail';
import { SiteList } from './SiteList';
import { useSiteDays, useSitesLoading } from './useSiteHours';

/** What is loading or went wrong with the site list and its forecasts, in one line. */
function SitesStatus() {
  const { t } = useTranslation();
  const sitesStatus = useSitesStore((s) => s.sitesStatus);
  const forecastStatus = useSitesStore((s) => s.forecastStatus);
  const error = useSitesStore((s) => s.forecastError);
  const loadForecasts = useSitesStore((s) => s.loadForecasts);
  const loadSites = useSitesStore((s) => s.loadSites);
  const loading = useSitesLoading();
  // The site forecasts follow the map's: when that failed, it is the one to load again, and on
  // wide screens it says so right above this list.
  const reload = useForecastStore((s) => s.reload);
  const mapFailed = useForecastStore((s) => s.status === 'error');
  const docked = useDesktop();
  const failed = sitesStatus === 'error' || forecastStatus === 'error';
  const saidAbove = docked && mapFailed && sitesStatus !== 'error';
  const retry = () =>
    void (sitesStatus === 'error' ? loadSites() : mapFailed ? reload() : loadForecasts());
  const text =
    sitesStatus === 'loading'
      ? t('sites.loading')
      : sitesStatus === 'error'
        ? t('sites.loadError')
        : loading
          ? t('sites.forecastLoading')
          : forecastStatus === 'error'
            ? t('sites.forecastError') +
              (error && !saidAbove ? ` ${t(`forecast.failed.${error.kind}`)}` : '')
            : t('sites.ratingFor');
  return (
    <div className="mb-3 flex items-center gap-3">
      <p
        role="status"
        data-testid="sites-status"
        title={failed ? error?.detail : undefined}
        className="min-w-0 flex-1 text-xs leading-4 text-muted"
      >
        {text}
      </p>
      {failed && !saidAbove && (
        <button type="button" className="btn btn-secondary btn-sm shrink-0" onClick={retry}>
          {t('common.retry')}
        </button>
      )}
    </div>
  );
}

/** The list of launch sites, or the selected one in detail. */
export function SiteBrowser({ onShowOnMap }: { onShowOnMap?: () => void }) {
  const { t } = useTranslation();
  const sites = useSitesStore((s) => s.sites);
  const sitesStatus = useSitesStore((s) => s.sitesStatus);
  const loading = useSitesLoading();
  const selectedId = useSitesStore((s) => s.selectedId);
  const focusSite = useSitesStore((s) => s.focusSite);
  const days = useSiteDays();
  const site = sites.find((s) => s.id === selectedId);
  return (
    <>
      {site ? (
        <SiteDetail
          key={site.id}
          site={site}
          day={days[site.id]}
          loading={loading}
          onShowOnMap={() => {
            focusSite(site.id);
            onShowOnMap?.();
          }}
        />
      ) : (
        <>
          <SitesStatus />
          {sitesStatus === 'ready' ? (
            <SiteList days={days} loading={loading} />
          ) : (
            sitesStatus !== 'error' && <ListSkeleton rows={6} />
          )}
        </>
      )}
      <p className="mt-5 text-2xs leading-4 text-subtle">{t('sites.approximate')}</p>
    </>
  );
}
