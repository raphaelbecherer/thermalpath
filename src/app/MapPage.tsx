import { lazy, Suspense, useEffect, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { DayPanel } from '../components/day/DayPanel';
import { TimeDock } from '../components/dock/TimeDock';
import { FileDrop } from '../components/FileDrop';
import { InfoCard } from '../components/InfoCard';
import { LayerSheet } from '../components/LayerSheet';
import { MapControls } from '../components/MapControls';
import { MapNotices } from '../components/MapNotices';
import { BestSiteButton } from '../components/sites/BestSiteButton';
import { SiteCard } from '../components/sites/SiteCard';
import { SitesPanel } from '../components/sites/SitesPanel';
import { PanelSkeleton } from '../components/ui/Skeletons';
import { useDesktop } from '../components/useMediaQuery';
import { useForecastStore } from '../store/forecastStore';
import { useMapStore } from '../store/mapStore';
import { useSitesStore } from '../store/sitesStore';
import { useUiStore } from '../store/uiStore';

// MapLibre is large; load it in its own chunk so the app shell renders first.
const MapView = lazy(() => import('../map/MapView'));
// Plan mode (routing, turf) is only needed on the Plan tab.
const PlanPanel = lazy(() => import('../components/plan/PlanPanel'));
const PlanDock = lazy(() => import('../components/plan/PlanDock'));
// Learn mode (IGC analysis) is only needed on the Learn tab.
const LearnPanel = lazy(() => import('../components/learn/LearnPanel'));
const LearnDock = lazy(() => import('../components/learn/LearnDock'));

/** The map's own ground colour while MapLibre loads. */
function MapLoading() {
  const { t } = useTranslation();
  return (
    <div
      data-testid="map-loading"
      role="status"
      aria-label={t('map.loading')}
      className="absolute inset-0 flex items-center justify-center bg-map-land text-[0.8125rem] text-muted"
    >
      <span className="motion-safe:animate-pulse">{t('map.loading')}</span>
    </div>
  );
}

/**
 * Launch-site forecasts rate the markers, the day buttons and the site list. They follow the map
 * forecast (which matters more), once per visit: three requests for all sites and days.
 */
function useSiteForecasts() {
  const mapForecast = useForecastStore((s) => s.status);
  const sites = useSitesStore((s) => s.sitesStatus);
  const load = useSitesStore((s) => s.loadForecasts);
  const settled = mapForecast !== 'idle' && mapForecast !== 'loading';
  useEffect(() => {
    if (settled && sites === 'ready') void load();
  }, [settled, sites, load]);
}

export function MapPage() {
  const tab = useUiStore((s) => s.tab);
  const desktop = useDesktop();
  const point = useForecastStore((s) => s.selected !== null);
  const inset = useMapStore((s) => s.inset);
  useSiteForecasts();

  // Fly hides this page but keeps the map alive, with the Map tab's panels behind it.
  const tool = tab === 'plan' || tab === 'learn' ? tab : null;
  const panel = tool && (
    <Suspense fallback={<PanelSkeleton docked={desktop} />}>
      {tool === 'learn' ? <LearnPanel /> : <PlanPanel />}
    </Suspense>
  );

  return (
    <div className="absolute inset-0 flex" data-tab={tab}>
      {desktop && (
        <aside className="panel relative z-20 w-96 shrink-0 border-r border-border">
          {panel ?? <DayPanel />}
        </aside>
      )}
      <div
        data-map-area
        className="relative min-w-0 flex-1 overflow-hidden"
        style={
          {
            '--map-inset-bottom': `${inset.bottom}px`,
            '--map-inset-left': `${inset.left}px`,
          } as CSSProperties
        }
      >
        <Suspense fallback={<MapLoading />}>
          <MapView />
        </Suspense>

        {/* Notices left, buttons right. Weather risks show on every map tab (CLAUDE.md). */}
        <div
          className={`pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-3 p-3 ${
            tool ? 'md:max-lg:pl-[27.5rem]' : ''
          }`}
        >
          <MapNotices>{!tool && !desktop && <BestSiteButton />}</MapNotices>
          <MapControls />
        </div>

        {!tool && (
          <>
            <div
              className={`pointer-events-none absolute inset-x-0 bottom-0 z-20 flex max-h-full flex-col ${
                desktop ? 'items-center p-3' : 'pt-3'
              }`}
            >
              {!desktop &&
                (point ? (
                  <InfoCard className="mx-3 mb-3 min-h-0 md:w-96" />
                ) : (
                  <SiteCard className="mx-3 mb-3 min-h-0 md:w-96" />
                ))}
              <div className={desktop ? 'w-full max-w-6xl' : 'shrink-0'}>
                <TimeDock docked={desktop} />
              </div>
            </div>
            {!desktop && <SitesPanel />}
          </>
        )}
        {desktop && tool && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-center p-3">
            <div className="w-full max-w-6xl">
              <Suspense fallback={null}>{tool === 'learn' ? <LearnDock /> : <PlanDock />}</Suspense>
            </div>
          </div>
        )}
        {!desktop && panel}
        <LayerSheet />
      </div>
      <FileDrop />
    </div>
  );
}
