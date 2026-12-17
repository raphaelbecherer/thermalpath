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
  IconShield,
  IconThermal,
  IconUser,
  IconWind,
} from './ui/icons';

const GROUPS: Array<{ key: 'forecast' | 'overlays'; layers: ForecastLayer[] }> = [
  { key: 'forecast', layers: ['score', 'ceiling', 'cloud', 'wind'] },
  { key: 'overlays', layers: ['hotspots', 'personal', 'airspace'] },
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
      className={`relative inline-flex h-7 w-12 shrink-0 rounded-full transition-colors duration-200 ${
        on ? 'bg-accent' : 'bg-raised-2 shadow-[inset_0_0_0_1px_var(--color-border-strong)]'
      }`}
    >
      <span
        className={`absolute top-1 left-1 h-5 w-5 rounded-full shadow transition-transform duration-200 ${
          on ? 'translate-x-5 bg-on-accent' : 'bg-muted'
        }`}
      />
    </span>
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
        className="panel scroll-area pointer-events-auto absolute inset-x-0 bottom-0 max-h-[85%] overflow-y-auto rounded-t-sheet pb-[env(safe-area-inset-bottom)] shadow-sheet outline-none motion-safe:animate-sheet-in md:inset-x-auto md:top-3 md:right-18 md:bottom-auto md:max-h-[calc(100%-1.5rem)] md:w-88 md:rounded-card md:shadow-float"
      >
        <header className="sticky top-0 z-10 flex items-center gap-2 bg-surface py-2 pr-2 pl-4">
          <h2 id="layers-title" className="flex-1 text-lg font-bold tracking-tight">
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
        <div className="space-y-4 px-2 pb-4">
          {GROUPS.map((g) => (
            <div
              key={g.key}
              role="group"
              aria-label={g.key === 'forecast' ? t('forecast.layers') : t('layers.overlays')}
            >
              <h3 className="eyebrow px-2 pb-1">{t(`layers.${g.key}`)}</h3>
              <ul>
                {g.layers.map((l) => {
                  const Icon = ICONS[l];
                  const on = layers[l];
                  return (
                    <li key={l}>
                      <button
                        type="button"
                        aria-pressed={on}
                        aria-label={t(`forecast.layer.${l}`)}
                        aria-describedby={`layer-desc-${l}`}
                        onClick={() => toggleLayer(l)}
                        className="flex min-h-14 w-full items-center gap-3 rounded-control px-2 py-1.5 text-left transition-colors hover:bg-raised"
                      >
                        <span
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-control transition-colors ${
                            on ? 'bg-accent/15 text-accent-text' : 'bg-raised text-muted'
                          }`}
                        >
                          <Icon size={22} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold">{t(`forecast.layer.${l}`)}</span>
                          <span id={`layer-desc-${l}`} className="block text-xs text-muted">
                            {t(`layers.desc.${l}`)}
                          </span>
                        </span>
                        <Switch on={on} />
                      </button>
                      {l === 'wind' && on && (
                        <div
                          role="group"
                          aria-label={t('forecast.windLevel')}
                          className="segmented my-1 ml-14 mr-2"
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
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          <p className="flex items-start gap-2 px-2 text-xs text-muted">
            <IconShield size={16} className="mt-px shrink-0 text-caution" />
            {t('layers.safety')}
          </p>
        </div>
      </section>
    </div>
  );
}
