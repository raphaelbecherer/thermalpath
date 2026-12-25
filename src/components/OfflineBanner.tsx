import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useForecastStore } from '../store/forecastStore';
import { usePwaStore } from '../store/pwaStore';
import { IconOffline } from './ui/icons';
import { fetchTimeLabel, forecastAgeHours } from '../lib/offline';

/**
 * Offline / saved-forecast notice. A saved forecast is never presented as current: this banner
 * names its fetch time whenever one is shown, and it cannot be dismissed.
 */
export function OfflineBanner() {
  const { t, i18n } = useTranslation();
  const online = usePwaStore((s) => s.online);
  const forecast = useForecastStore((s) => s.forecast);
  const staleSince = useForecastStore((s) => s.staleSince);
  // Re-render every minute so the age stays right while the banner is up.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  if (online && staleSince === null) return null;

  const fetchedAt = staleSince ?? forecast?.fetchedAt ?? null;
  const time = fetchedAt ? fetchTimeLabel(fetchedAt, i18n.language) : '';
  const hours = fetchedAt ? Math.floor(forecastAgeHours(fetchedAt, now)) : 0;
  const title = online ? t('offline.unreachable') : t('offline.title');
  const stale = staleSince !== null;
  let body: string;
  if (!forecast || !fetchedAt) body = t('offline.noForecast');
  else if (stale) body = t('offline.stale', { time, age: t('offline.age', { count: hours }) });
  else body = t('offline.recent', { time });

  return (
    <div
      role="status"
      data-testid="offline-banner"
      className="surface pointer-events-auto flex max-w-sm overflow-hidden rounded-control motion-safe:animate-fade-in"
    >
      <span
        className={`flex w-9 shrink-0 justify-center pt-2.5 ${
          stale ? 'bg-caution-bg text-caution' : 'bg-raised-2 text-text'
        }`}
      >
        <IconOffline size={19} strokeWidth={2} />
      </span>
      <div className="min-w-0 py-2 pr-3 pl-3 text-[0.8125rem] leading-[1.125rem]">
        <p className="font-semibold">
          {title}
          {fetchedAt && forecast ? `: ${t('offline.forecastFrom', { time })}` : ''}
        </p>
        <p className="mt-0.5 text-muted">{body}</p>
      </div>
    </div>
  );
}
