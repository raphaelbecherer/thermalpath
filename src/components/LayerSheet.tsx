import { lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import type { ForecastLayer } from '../store/forecastStore';
import { useUiStore } from '../store/uiStore';
import { ForecastLayerRow, LayerGroup, ToggleRow } from './LayerRow';
import { IconClose, IconMountain } from './ui/icons';
import { useDialog } from './ui/useDialog';

const FORECAST: ForecastLayer[] = ['score', 'ceiling', 'cloud', 'wind'];
const OVERLAYS: ForecastLayer[] = ['airspace', 'hotspots', 'personal'];
// The flight's own layers come with the Learn tab.
const LearnLayers = lazy(() => import('./learn/LearnLayers'));

/**
 * Map layer toggles: a bottom sheet on phones, a floating panel next to the map controls on
 * wide screens. Weather-risk and airspace warnings do not depend on these toggles.
 */
export function LayerSheet() {
  const { t } = useTranslation();
  const open = useUiStore((s) => s.layersOpen);
  const setOpen = useUiStore((s) => s.setLayersOpen);
  const learn = useUiStore((s) => s.tab === 'learn');
  const terrain3d = useUiStore((s) => s.terrain3d);
  const toggleTerrain3d = useUiStore((s) => s.toggleTerrain3d);
  const ref = useDialog<HTMLElement>(open, () => setOpen(false));
  if (!open) return null;

  return (
    <div className="pointer-events-none absolute inset-0 z-30">
      <div
        aria-hidden
        className="pointer-events-auto absolute inset-0 bg-scrim motion-safe:animate-fade-in md:hidden"
        onClick={() => setOpen(false)}
      />
      <section
        ref={ref}
        role="dialog"
        aria-labelledby="layers-title"
        data-testid="layer-sheet"
        tabIndex={-1}
        className="panel scroll-area pointer-events-auto absolute inset-x-0 bottom-0 max-h-[88%] overflow-y-auto overscroll-contain rounded-t-sheet shadow-sheet outline-none motion-safe:animate-sheet-in md:inset-x-auto md:top-3 md:right-18 md:bottom-auto md:max-h-[calc(100%-1.5rem)] md:w-88 md:rounded-card md:shadow-float"
      >
        <header className="sticky top-0 z-10 flex items-center gap-2 bg-surface py-1.5 pr-1.5 pl-5">
          <h2 id="layers-title" className="flex-1 text-lg font-semibold">
            {t('layers.title')}
          </h2>
          <button
            type="button"
            data-autofocus
            onClick={() => setOpen(false)}
            aria-label={t('layers.close')}
            className="btn btn-ghost btn-icon"
          >
            <IconClose size={22} />
          </button>
        </header>
        <div className="space-y-4 px-3 pt-1 pb-5">
          {learn ? (
            <Suspense fallback={null}>
              <LearnLayers />
            </Suspense>
          ) : (
            <LayerGroup title={t('layers.forecast')} label={t('forecast.layers')}>
              {FORECAST.map((l) => (
                <ForecastLayerRow key={l} layer={l} />
              ))}
            </LayerGroup>
          )}
          <LayerGroup title={t('layers.overlays')}>
            {OVERLAYS.map((l) => (
              <ForecastLayerRow key={l} layer={l} />
            ))}
          </LayerGroup>
          <LayerGroup title={t('layers.view')}>
            <ToggleRow
              id="terrain3d"
              on={terrain3d}
              label={t('map.terrain3d')}
              desc={t('layers.terrainDesc')}
              icon={IconMountain}
              onClick={toggleTerrain3d}
            />
          </LayerGroup>
          <p className="border-t border-border px-2 pt-3 text-xs leading-4 text-subtle">
            {t('layers.safety')}
          </p>
        </div>
      </section>
    </div>
  );
}
