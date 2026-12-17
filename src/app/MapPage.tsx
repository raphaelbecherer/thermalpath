import { lazy, Suspense, type DragEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useUiStore } from '../store/uiStore';
import { ForecastPanel } from '../components/ForecastPanel';
import { LayerSheet } from '../components/LayerSheet';
import { WeatherWarnings } from '../components/WeatherWarnings';
import { OfflineBanner } from '../components/OfflineBanner';
import { InfoCard } from '../components/InfoCard';
import { SitesPanel } from '../components/sites/SitesPanel';
import { PanelSkeleton } from '../components/ui/Skeletons';
import { IconInfo, IconLayers, IconMountain, IconPin, IconSun } from '../components/ui/icons';
import { useSitesStore } from '../store/sitesStore';

// MapLibre is large; load it in its own chunk so the app shell renders first.
const MapView = lazy(() => import('../map/MapView'));
// Plan mode (routing, turf) is only needed on the Plan tab.
const PlanPanel = lazy(() => import('../components/plan/PlanPanel'));
// Learn mode (IGC analysis) is only needed on the Learn tab.
const LearnPanel = lazy(() => import('../components/learn/LearnPanel'));

/** Map placeholder while MapLibre loads: the brand night sky with a soft pulse. */
function MapLoading() {
  const { t } = useTranslation();
  return (
    <div
      data-testid="map-loading"
      role="status"
      aria-label={t('common.loading')}
      className="absolute inset-0 bg-[radial-gradient(ellipse_at_30%_20%,var(--color-raised-2),var(--color-bg)_70%)] motion-safe:animate-pulse"
    />
  );
}

/** Weather-risk warnings and the offline notice: never hidden, on every map tab. */
function Notices({ className }: { className: string }) {
  return (
    <div
      className={`pointer-events-none absolute z-10 flex flex-col items-stretch gap-2 sm:items-start ${className}`}
    >
      <WeatherWarnings />
      <OfflineBanner />
    </div>
  );
}

export function MapPage() {
  const { t } = useTranslation();
  const terrain3d = useUiStore((s) => s.terrain3d);
  const toggleTerrain3d = useUiStore((s) => s.toggleTerrain3d);
  const setAboutOpen = useUiStore((s) => s.setAboutOpen);
  const layersOpen = useUiStore((s) => s.layersOpen);
  const setLayersOpen = useUiStore((s) => s.setLayersOpen);
  const theme = useUiStore((s) => s.theme);
  const toggleTheme = useUiStore((s) => s.toggleTheme);
  const sitesOpen = useSitesStore((s) => s.panelOpen);
  const setSitesOpen = useSitesStore((s) => s.setPanelOpen);
  const tab = useUiStore((s) => s.tab);

  const learnDrop =
    tab === 'learn'
      ? {
          onDragOver: (e: DragEvent<HTMLDivElement>) => e.preventDefault(),
          onDrop: (e: DragEvent<HTMLDivElement>) => {
            e.preventDefault();
            const f = e.dataTransfer.files[0];
            // Loaded lazily, like the Learn panel, to keep the main bundle small.
            if (f)
              void import('../store/learnStore').then((m) =>
                m.useLearnStore.getState().loadFile(f),
              );
          },
        }
      : {};

  return (
    <div className="absolute inset-0 overflow-hidden" data-tab={tab} {...learnDrop}>
      <Suspense fallback={<MapLoading />}>
        <MapView />
      </Suspense>
      {tab === 'learn' || tab === 'plan' ? (
        <>
          {/* Weather-risk warnings are never hidden, also while planning or learning. */}
          <Notices className="top-3 right-18 left-3 md:left-[28.5rem]" />
          <Suspense fallback={<PanelSkeleton />}>
            {tab === 'learn' ? <LearnPanel /> : <PlanPanel />}
          </Suspense>
        </>
      ) : (
        <>
          <div className="pointer-events-none absolute top-3 left-3 z-10">
            <button
              type="button"
              aria-expanded={sitesOpen}
              onClick={() => setSitesOpen(!sitesOpen)}
              className="map-btn pointer-events-auto px-4"
            >
              <IconPin size={20} />
              {t('sites.button')}
            </button>
          </div>
          <Notices className="top-18 right-18 left-3" />
          <div
            role="toolbar"
            aria-label={t('map.controls')}
            aria-orientation="vertical"
            className="absolute top-3 right-3 z-10 flex flex-col gap-2"
          >
            <button
              type="button"
              aria-expanded={layersOpen}
              aria-label={t('map.layers')}
              title={t('map.layers')}
              onClick={() => setLayersOpen(!layersOpen)}
              className="map-btn"
            >
              <IconLayers size={22} />
            </button>
            <div className="flex flex-col overflow-hidden rounded-control shadow-float [&>button]:rounded-none [&>button]:shadow-[inset_0_0_0_1px_var(--color-border)]">
              <button
                type="button"
                aria-pressed={terrain3d}
                aria-label={t('map.terrain3d')}
                title={t('map.terrain3d')}
                onClick={toggleTerrain3d}
                className="map-btn"
              >
                <IconMountain size={22} />
              </button>
              <button
                type="button"
                aria-pressed={theme === 'light'}
                aria-label={t('map.themeLight')}
                title={t('map.themeLight')}
                onClick={toggleTheme}
                className="map-btn"
              >
                <IconSun size={22} />
              </button>
              <button
                type="button"
                aria-label={t('map.about')}
                title={t('map.about')}
                onClick={() => setAboutOpen(true)}
                className="map-btn"
              >
                <IconInfo size={22} />
              </button>
            </div>
          </div>
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 md:right-auto">
            <ForecastPanel />
          </div>
          {/* On phones the card covers the forecast panel until closed; on wider screens it sits
            bottom-right next to it. */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 p-2 md:inset-x-auto md:right-18 md:bottom-3 md:w-96 md:p-0">
            <InfoCard />
          </div>
          <LayerSheet />
          <SitesPanel />
        </>
      )}
    </div>
  );
}
