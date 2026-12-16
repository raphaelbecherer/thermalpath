import { useTranslation } from 'react-i18next';
import { MapView } from '../map/MapView';
import { useUiStore } from '../store/uiStore';

export function MapPage() {
  const { t } = useTranslation();
  const terrain3d = useUiStore((s) => s.terrain3d);
  const toggleTerrain3d = useUiStore((s) => s.toggleTerrain3d);
  const setAboutOpen = useUiStore((s) => s.setAboutOpen);

  return (
    <div className="absolute inset-0">
      <MapView />
      <div className="absolute top-3 left-3 flex flex-col gap-2">
        <button
          type="button"
          aria-pressed={terrain3d}
          onClick={toggleTerrain3d}
          className={`min-h-12 rounded-xl px-4 font-semibold shadow-lg ${
            terrain3d ? 'bg-orange-500 text-slate-950' : 'bg-slate-900/90 text-white'
          }`}
        >
          {t('map.terrain3d')}
        </button>
        <button
          type="button"
          onClick={() => setAboutOpen(true)}
          className="min-h-12 rounded-xl bg-slate-900/90 px-4 font-semibold text-white shadow-lg"
        >
          {t('map.about')}
        </button>
      </div>
    </div>
  );
}
