import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useForecastStore, type ForecastLayer } from '../store/forecastStore';
import { useUiStore } from '../store/uiStore';
import type { WindLevel } from '../lib/forecast';
import { useDialog } from './ui/useDialog';
import {
  IconAirspace,
  IconCeiling,
  IconClose,
  IconCloud,
  IconHotspot,
  IconMountain,
  IconThermal,
  IconUser,
  IconWind,
} from './ui/icons';

const GROUPS: Array<{ key: 'forecast' | 'overlays'; layers: ForecastLayer[] }> = [
  { key: 'forecast', layers: ['score', 'ceiling', 'cloud', 'wind'] },
  { key: 'overlays', layers: ['airspace', 'hotspots', 'personal'] },
];
const ICONS: Record<ForecastLayer, typeof IconWind> = {
  score: IconThermal,
  ceiling: IconCeiling,
  cloud: IconCloud,
  wind: IconWind,
  hotspots: IconHotspot,
  personal: IconUser,
  airspace: IconAirspace,
};
const WIND_LEVELS: WindLevel[] = ['10m', '850hPa', '700hPa'];

/** Visual on/off switch inside a toggle button (the button carries aria-pressed). */
function Switch({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden
      className={`relative inline-flex h-6 w-10 shrink-0 rounded-full transition-colors duration-200 ${
        on ? 'bg-primary' : 'bg-raised-2 shadow-[inset_0_0_0_1px_var(--color-border-strong)]'
      }`}
    >
      <span
        className={`absolute top-[3px] left-[3px] size-[18px] rounded-full transition-transform duration-200 ${
          on ? 'translate-x-4 bg-on-primary' : 'bg-border-strong'
        }`}
      />
    </span>
  );
}

function ToggleRow({
  id,
  on,
  label,
  desc,
  icon: Icon,
  onClick,
}: {
  id: string;
  on: boolean;
  label: string;
  desc: string;
  icon: typeof IconWind;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      aria-describedby={`layer-desc-${id}`}
      onClick={onClick}
      className="flex min-h-14 w-full items-center gap-3.5 rounded-control px-2 py-2 text-left transition-colors hover:bg-raised"
    >
      <Icon size={22} className={`shrink-0 ${on ? 'text-text' : 'text-subtle'}`} />
      <span className="min-w-0 flex-1">
        <span className="block text-[0.9375rem] leading-5 font-semibold">{label}</span>
        <span id={`layer-desc-${id}`} className="block text-xs leading-4 text-muted">
          {desc}
        </span>
      </span>
      <Switch on={on} />
    </button>
  );
}

function Group({
  title,
  label = title,
  children,
}: {
  title: string;
  label?: string;
  children: ReactNode;
}) {
  return (
    <div role="group" aria-label={label}>
      <h3 className="eyebrow px-2 pb-0.5">{title}</h3>
      {children}
    </div>
  );
}

/**
 * Map layer toggles: a bottom sheet on phones, a floating panel next to the map controls on
 * wide screens. Weather-risk and airspace warnings do not depend on these toggles.
 */
export function LayerSheet() {
  const { t } = useTranslation();
  const open = useUiStore((s) => s.layersOpen);
  const setOpen = useUiStore((s) => s.setLayersOpen);
  const terrain3d = useUiStore((s) => s.terrain3d);
  const toggleTerrain3d = useUiStore((s) => s.toggleTerrain3d);
  const layers = useForecastStore((s) => s.layers);
  const toggleLayer = useForecastStore((s) => s.toggleLayer);
  const windLevel = useForecastStore((s) => s.windLevel);
  const setWindLevel = useForecastStore((s) => s.setWindLevel);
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
          {GROUPS.map((g) => (
            <Group
              key={g.key}
              title={t(`layers.${g.key}`)}
              label={g.key === 'forecast' ? t('forecast.layers') : t('layers.overlays')}
            >
              {g.layers.map((l) => (
                <div key={l}>
                  <ToggleRow
                    id={l}
                    on={layers[l]}
                    label={t(`forecast.layer.${l}`)}
                    desc={t(`layers.desc.${l}`)}
                    icon={ICONS[l]}
                    onClick={() => toggleLayer(l)}
                  />
                  {l === 'wind' && layers.wind && (
                    <div
                      role="group"
                      aria-label={t('forecast.windLevel')}
                      className="segmented mt-0.5 mr-2 mb-1.5 ml-11.5"
                    >
                      {WIND_LEVELS.map((lv) => (
                        <button
                          key={lv}
                          type="button"
                          aria-pressed={windLevel === lv}
                          title={t(`forecast.levelHint.${lv}`)}
                          onClick={() => setWindLevel(lv)}
                          className="seg"
                        >
                          {t(`forecast.level.${lv}`)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </Group>
          ))}
          <Group title={t('layers.view')}>
            <ToggleRow
              id="terrain3d"
              on={terrain3d}
              label={t('map.terrain3d')}
              desc={t('layers.terrainDesc')}
              icon={IconMountain}
              onClick={toggleTerrain3d}
            />
          </Group>
          <p className="border-t border-border px-2 pt-3 text-xs leading-4 text-subtle">
            {t('layers.safety')}
          </p>
        </div>
      </section>
    </div>
  );
}
