import { lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { useUiStore } from '../store/uiStore';

// MapLibre is large; load it in its own chunk so the app shell renders first.
const MapView = lazy(() => import('../map/MapView'));

export function MapPage() {
  const { t } = useTranslation();
  const terrain3d = useUiStore((s) => s.terrain3d);
  const toggleTerrain3d = useUiStore((s) => s.toggleTerrain3d);
  const setAboutOpen = useUiStore((s) => s.setAboutOpen);

  return (
    <div className="absolute inset-0">
      <Suspense
        fallback={<div data-testid="map-loading" className="absolute inset-0 bg-slate-800" />}
      >
        <MapView />
      </Suspense>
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
          onClick={() => setAboutOpen(true)}
          className="pointer-events-auto min-h-12 rounded-xl bg-slate-900/90 px-4 font-semibold text-white shadow-lg"
        >
          {t('map.about')}
        </button>
      </div>
    </div>
  );
}
