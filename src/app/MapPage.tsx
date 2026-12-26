import { lazy, Suspense, useEffect, useRef, type CSSProperties } from 'react';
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
import { ErrorBoundary } from '../components/ui/ErrorBoundary';
import { Failed } from '../components/ui/Failed';
import { PanelSkeleton } from '../components/ui/Skeletons';
import { useDesktop } from '../components/useMediaQuery';
import { useFirstForecast } from '../map/firstView';
import { useTerrain } from '../map/useTerrain';
import { useForecastStore } from '../store/forecastStore';
import { useHotspotStore } from '../store/hotspotStore';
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

/** The part of the map area that no panel covers. */
const CLEAR_AREA: CSSProperties = {
  paddingBottom: 'var(--map-inset-bottom)',
  paddingLeft: 'var(--map-inset-left)',
};

function MapLoading() {
  const { t } = useTranslation();
  return (
    <div
      data-testid="map-loading"
      role="status"
      aria-label={t('map.loading')}
      style={CLEAR_AREA}
      className="absolute inset-0 flex items-center justify-center text-[0.8125rem] text-muted"
    >
      <span className="motion-safe:animate-pulse">{t('map.loading')}</span>
    </div>
  );
}

/** No map: its code did not arrive, or the browser cannot draw it. The rest keeps working. */
function MapFailed({ error }: { error: Error }) {
  const { t } = useTranslation();
  const noWebgl = error.name === 'GPUInitializationError';
  useEffect(() => {
    useMapStore.setState({ failed: true });
    return () => useMapStore.setState({ failed: false });
  }, []);
  return (
    <Failed
      title={t('map.failed')}
      hint={noWebgl ? t('map.noWebgl') : t('common.failedHint')}
      reload={!noWebgl}
      style={CLEAR_AREA}
      className="absolute inset-0"
    />
  );
}

/** In the place of a Plan or Learn panel whose code did not arrive. */
function PanelFailed({ docked }: { docked: boolean }) {
  const { t } = useTranslation();
  return (
    <Failed
      title={t('common.failed')}
      hint={t('common.failedHint')}
      className={
        docked
          ? 'h-full'
          : 'panel pointer-events-auto absolute inset-x-0 bottom-0 z-20 rounded-t-sheet py-10 shadow-sheet md:inset-y-3 md:right-auto md:left-3 md:w-[25rem] md:rounded-card md:shadow-float'
      }
    />
  );
}

/**
 * Launch-site forecasts rate the markers, the day buttons and the site list. They follow the map
 * forecast (which matters more), once per visit: three requests for all sites and days.
 */
function useSites() {
  const mapForecast = useForecastStore((s) => s.status);
  const sites = useSitesStore((s) => s.sitesStatus);
  const loadSites = useSitesStore((s) => s.loadSites);
  const load = useSitesStore((s) => s.loadForecasts);
  const settled = mapForecast !== 'idle' && mapForecast !== 'loading';
  useEffect(() => {
    void loadSites();
  }, [loadSites]);
  useEffect(() => {
    if (settled && sites === 'ready') void load();
  }, [settled, sites, load]);
}

export function MapPage() {
  const tab = useUiStore((s) => s.tab);
  const desktop = useDesktop();
  const point = useForecastStore((s) => s.selected !== null);
  const inset = useMapStore((s) => s.inset);
  const area = useRef<HTMLDivElement>(null);
  useFirstForecast(area);
  useTerrain();
  useSites();
  // The pilot's own thermals count in every score.
  const loadHotspots = useHotspotStore((s) => s.load);
  useEffect(() => {
    void loadHotspots();
  }, [loadHotspots]);

  // Fly hides this page but keeps the map alive, with the Map tab's panels behind it.
  const tool = tab === 'plan' || tab === 'learn' ? tab : null;
  const panel = tool && (
    <ErrorBoundary key={tool} fallback={() => <PanelFailed docked={desktop} />}>
      <Suspense fallback={<PanelSkeleton docked={desktop} />}>
        {tool === 'learn' ? <LearnPanel /> : <PlanPanel />}
      </Suspense>
    </ErrorBoundary>
  );

  return (
    <div className="absolute inset-0 flex" data-tab={tab}>
      {desktop && (
        <aside className="panel relative z-20 w-96 shrink-0 border-r border-border">
          {panel ?? <DayPanel />}
        </aside>
      )}
      <div
        ref={area}
        data-map-area
        className="relative min-w-0 flex-1 overflow-hidden bg-map-empty"
        style={
          {
            '--map-inset-bottom': `${inset.bottom}px`,
            '--map-inset-left': `${inset.left}px`,
          } as CSSProperties
        }
      >
        <ErrorBoundary fallback={(error) => <MapFailed error={error} />}>
          <Suspense fallback={<MapLoading />}>
            <MapView />
          </Suspense>
        </ErrorBoundary>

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
              <ErrorBoundary key={tool} fallback={() => null}>
                <Suspense fallback={null}>
                  {tool === 'learn' ? <LearnDock /> : <PlanDock />}
                </Suspense>
              </ErrorBoundary>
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
