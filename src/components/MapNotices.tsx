import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useForecastStore } from '../store/forecastStore';
import { useMapStore } from '../store/mapStore';
import { useUiStore } from '../store/uiStore';
import { OfflineBanner } from './OfflineBanner';
import { PwaPrompts } from './PwaPrompts';
import { WeatherWarnings } from './WeatherWarnings';
import { IconLocate, IconSearch } from './ui/icons';

function Hint({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <p
      role="status"
      className="surface pointer-events-auto flex max-w-sm items-start gap-2 rounded-control px-3 py-2 text-[0.8125rem] leading-[1.125rem] motion-safe:animate-fade-in"
    >
      <span className="mt-px text-muted">{icon}</span>
      {children}
    </p>
  );
}

/**
 * Everything the map has to say, in one column at its top left: weather risks and the offline
 * notice (safety: on every map tab, never hidden), then hints about the view.
 */
export function MapNotices({ children }: { children?: ReactNode }) {
  const { t } = useTranslation();
  const status = useForecastStore((s) => s.status);
  const tab = useUiStore((s) => s.tab);
  const locate = useMapStore((s) => s.locate);
  return (
    <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
      {children}
      <WeatherWarnings />
      <OfflineBanner />
      {/* The Map tab says so in place of the day's summary. */}
      {tab === 'plan' && (status === 'zoomIn' || status === 'tooLarge') && (
        <Hint icon={<IconSearch size={16} />}>{t(`forecast.headline.${status}`)}</Hint>
      )}
      {(locate === 'denied' || locate === 'unavailable') && (
        <Hint icon={<IconLocate size={16} />}>{t(`map.locateError.${locate}`)}</Hint>
      )}
      <PwaPrompts />
    </div>
  );
}
