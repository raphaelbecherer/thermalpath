import { useTranslation } from 'react-i18next';
import { useMapStore } from '../store/mapStore';
import { useUiStore } from '../store/uiStore';
import {
  CompassNeedle,
  IconLayers,
  IconLocate,
  IconLocateOn,
  IconMinus,
  IconPlus,
  IconSettings,
} from './ui/icons';
import { useDesktop } from './useMediaQuery';

/**
 * Buttons on the map, top right. Phones get the three that matter with gloves on; zoom buttons
 * and 3D join on wide screens, where the settings live in the navigation rail instead.
 */
export function MapControls({ layers = true }: { layers?: boolean }) {
  const { t } = useTranslation();
  const desktop = useDesktop();
  const layersOpen = useUiStore((s) => s.layersOpen);
  const setLayersOpen = useUiStore((s) => s.setLayersOpen);
  const setAboutOpen = useUiStore((s) => s.setAboutOpen);
  const terrain3d = useUiStore((s) => s.terrain3d);
  const toggleTerrain3d = useUiStore((s) => s.toggleTerrain3d);
  const map = useMapStore((s) => s.map);
  // Without a map only the settings are left, and on wide screens those are elsewhere.
  const failed = useMapStore((s) => s.failed);
  const bearing = useMapStore((s) => s.bearing);
  const turned = useMapStore((s) => s.turned);
  const locate = useMapStore((s) => s.locate);
  const toggleLocate = useMapStore((s) => s.toggleLocate);

  const button = (label: string, onClick: () => void, children: React.ReactNode, props = {}) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="map-btn"
      {...props}
    >
      {children}
    </button>
  );

  if (failed && desktop) return null;
  return (
    <div
      role="toolbar"
      aria-label={t('map.controls')}
      aria-orientation="vertical"
      className="pointer-events-auto flex shrink-0 flex-col gap-2"
    >
      <div className="map-stack">
        {layers &&
          !failed &&
          button(t('map.layers'), () => setLayersOpen(!layersOpen), <IconLayers size={21} />, {
            'aria-expanded': layersOpen,
          })}
        {desktop &&
          !failed &&
          button(
            t('map.terrain3d'),
            toggleTerrain3d,
            <span className="text-[0.8125rem] font-bold tracking-tight">3D</span>,
            { 'aria-pressed': terrain3d },
          )}
        {!failed &&
          button(
            t('map.locate'),
            toggleLocate,
            locate === 'on' ? (
              <IconLocateOn size={19} />
            ) : (
              <IconLocate
                size={20}
                className={locate === 'searching' ? 'motion-safe:animate-pulse' : ''}
              />
            ),
            {
              'aria-pressed': locate === 'on',
              // Blue like the dot on the map, not a filled button: this is a state, not a mode.
              className: `map-btn ${locate === 'on' ? '!bg-surface !text-focus' : ''}`,
            },
          )}
        {!desktop &&
          button(t('map.settings'), () => setAboutOpen(true), <IconSettings size={21} />)}
      </div>
      {desktop && !failed && (
        <div className="map-stack">
          {button(t('map.zoomIn'), () => map?.zoomIn(), <IconPlus size={20} />)}
          {button(t('map.zoomOut'), () => map?.zoomOut(), <IconMinus size={20} />)}
        </div>
      )}
      {turned && (
        <div className="map-stack motion-safe:animate-fade-in">
          {button(
            t('map.north'),
            () => map?.easeTo({ bearing: 0, pitch: terrain3d ? map.getPitch() : 0, duration: 500 }),
            <span style={{ transform: `rotate(${-bearing}deg)` }}>
              <CompassNeedle />
            </span>,
          )}
        </div>
      )}
    </div>
  );
}
