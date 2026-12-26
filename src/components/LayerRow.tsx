import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { WindLevel } from '../lib/forecast';
import { useForecastStore, type ForecastLayer } from '../store/forecastStore';
import { Switch } from './ui/Switch';
import {
  IconAirspace,
  IconCeiling,
  IconCloud,
  IconHotspot,
  IconThermal,
  IconUser,
  IconWind,
} from './ui/icons';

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

/** One switch in the layer sheet, with a line on what it shows. */
export function ToggleRow({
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
        <span id={`layer-desc-${id}`} className="block text-xs leading-4 text-pretty text-muted">
          {desc}
        </span>
      </span>
      <Switch on={on} />
    </button>
  );
}

export function LayerGroup({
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

/** Switch of a forecast or overlay layer; wind also has its height to choose. */
export function ForecastLayerRow({ layer }: { layer: ForecastLayer }) {
  const { t } = useTranslation();
  const on = useForecastStore((s) => s.layers[layer]);
  const toggleLayer = useForecastStore((s) => s.toggleLayer);
  const windLevel = useForecastStore((s) => s.windLevel);
  const setWindLevel = useForecastStore((s) => s.setWindLevel);
  return (
    <>
      <ToggleRow
        id={layer}
        on={on}
        label={t(`forecast.layer.${layer}`)}
        desc={t(`layers.desc.${layer}`)}
        icon={ICONS[layer]}
        onClick={() => toggleLayer(layer)}
      />
      {layer === 'wind' && on && (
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
    </>
  );
}
