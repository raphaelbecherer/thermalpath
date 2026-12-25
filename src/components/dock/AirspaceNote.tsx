import { useTranslation } from 'react-i18next';
import { useAirspaceStore } from '../../store/airspaceStore';
import { useForecastStore } from '../../store/forecastStore';
import { IconAirspace, IconWarning } from '../ui/icons';

/**
 * State of the airspace data. Always on screen: without a key or after a failed load it is a
 * warning, whether the layer is switched on or not (CLAUDE.md, safety).
 */
export function AirspaceNote({ className = '' }: { className?: string }) {
  const { t } = useTranslation();
  const status = useAirspaceStore((s) => s.status);
  const count = useAirspaceStore((s) => s.count);
  const stale = useAirspaceStore((s) => s.staleSince !== null);
  const layer = useForecastStore((s) => s.layers.airspace);
  if (!layer && status !== 'noKey') return null;
  const warn = status === 'noKey' || status === 'error';
  const Icon = warn ? IconWarning : IconAirspace;
  return (
    <p
      data-testid="airspace-status"
      className={`flex items-start gap-1.5 text-2xs leading-snug ${warn ? 'text-text' : 'text-muted'} ${className}`}
    >
      <Icon size={14} strokeWidth={2} className={`shrink-0 ${warn ? 'text-caution' : ''}`} />
      <span>
        {t(`forecast.legend.airspace.${status}`, { count })}
        {stale && ` ${t('forecast.legend.airspace.saved')}`}
      </span>
    </p>
  );
}
