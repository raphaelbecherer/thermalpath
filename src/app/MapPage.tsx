import { lazy, Suspense, type DragEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useUiStore } from '../store/uiStore';
import { ForecastPanel } from '../components/ForecastPanel';
import { WeatherWarnings } from '../components/WeatherWarnings';
import { OfflineBanner } from '../components/OfflineBanner';
import { InfoCard } from '../components/InfoCard';
import { SitesPanel } from '../components/sites/SitesPanel';
import { useSitesStore } from '../store/sitesStore';

// MapLibre is large; load it in its own chunk so the app shell renders first.
const MapView = lazy(() => import('../map/MapView'));
// Plan mode (routing, turf) is only needed on the Plan tab.
const PlanPanel = lazy(() => import('../components/plan/PlanPanel'));
// Learn mode (IGC analysis) is only needed on the Learn tab.
const LearnPanel = lazy(() => import('../components/learn/LearnPanel'));

export function MapPage() {
  const { t } = useTranslation();
  const terrain3d = useUiStore((s) => s.terrain3d);
  const toggleTerrain3d = useUiStore((s) => s.toggleTerrain3d);
  const setAboutOpen = useUiStore((s) => s.setAboutOpen);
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
    <div className="absolute inset-0" {...learnDrop}>
      <Suspense
        fallback={<div data-testid="map-loading" className="absolute inset-0 bg-slate-800" />}
      >
        <MapView />
      </Suspense>
      {tab === 'learn' ? (
        <>
          {/* Weather-risk warnings are never hidden. */}
          <div className="pointer-events-none absolute top-3 right-14 left-3 flex flex-col items-start gap-2 sm:left-[28rem]">
            <WeatherWarnings />
            <OfflineBanner />
          </div>
          <Suspense fallback={null}>
            <LearnPanel />
          </Suspense>
        </>
      ) : tab === 'plan' ? (
        <>
          {/* Weather-risk warnings are never hidden, also while planning. */}
          <div className="pointer-events-none absolute top-3 right-14 left-3 flex flex-col items-start gap-2 sm:left-[28rem]">
            <WeatherWarnings />
            <OfflineBanner />
          </div>
          <Suspense fallback={null}>
            <PlanPanel />
          </Suspense>
        </>
      ) : (
        <>
          <div className="pointer-events-none absolute top-3 right-14 left-3 flex flex-col items-start gap-2">
            <button
              type="button"
              aria-pressed={terrain3d}
              onClick={toggleTerrain3d}
              className={`pointer-events-auto min-h-12 rounded-xl px-4 font-semibold shadow-lg ${
                terrain3d ? 'bg-orange-500 text-slate-950' : 'bg-slate-900/90 text-white'
              }`}
            >
              {t('map.terrain3d')}
            </button>
            <button
              type="button"
              aria-expanded={sitesOpen}
              onClick={() => setSitesOpen(!sitesOpen)}
              className="pointer-events-auto min-h-12 rounded-xl bg-slate-900/90 px-4 font-semibold text-white shadow-lg"
            >
              {t('sites.button')}
            </button>
            <button
              type="button"
              onClick={() => setAboutOpen(true)}
              className="pointer-events-auto min-h-12 rounded-xl bg-slate-900/90 px-4 font-semibold text-white shadow-lg"
            >
              {t('map.about')}
            </button>
            <WeatherWarnings />
            <OfflineBanner />
          </div>
          <div className="pointer-events-none absolute right-0 bottom-0 left-0">
            <ForecastPanel />
          </div>
          {/* On phones the card covers the forecast panel until closed; on wider screens it sits
            bottom-right next to it. */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 p-2 sm:inset-x-auto sm:right-3 sm:bottom-3 sm:w-96 sm:p-0">
            <InfoCard />
          </div>
          <SitesPanel />
        </>
      )}
    </div>
  );
}
