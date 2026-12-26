import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useForecastStore } from '../store/forecastStore';
import { usePwaStore } from '../store/pwaStore';
import { fetchTimeLabel, forecastAgeHours } from '../lib/offline';

/**
 * Offline, or showing a saved forecast because the service cannot be reached. A saved forecast
 * is never presented as current: the notice names its fetch time whenever one is shown.
 */
export function useOfflineNotice(): { title: string; body: string; stale: boolean } | null {
  const { t, i18n } = useTranslation();
  const online = usePwaStore((s) => s.online);
  const forecast = useForecastStore((s) => s.forecast);
  const staleSince = useForecastStore((s) => s.staleSince);
  // Re-render every minute so the age stays right while the notice is up.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  if (online && staleSince === null) return null;

  const stale = staleSince !== null;
  const title = online ? t('offline.unreachable') : t('offline.title');
  const fetchedAt = staleSince ?? forecast?.fetchedAt ?? null;
  if (!forecast || !fetchedAt) return { title, body: t('offline.noForecast'), stale };
  const time = fetchTimeLabel(fetchedAt, i18n.language);
  const age = t('offline.age', { count: Math.floor(forecastAgeHours(fetchedAt, now)) });
  return {
    title: `${title}: ${t('offline.forecastFrom', { time })}`,
    body: stale ? t('offline.stale', { time, age }) : t('offline.recent', { time }),
    stale,
  };
}
