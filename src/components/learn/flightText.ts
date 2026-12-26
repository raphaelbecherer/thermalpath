import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { clock, dateText } from '../../lib/format';
import { distanceM } from '../../lib/routing';
import { useLearnStore } from '../../store/learnStore';
import { useSitesStore } from '../../store/sitesStore';

/** A launch site this close to the take-off gives the flight its name (m). */
const SITE_M = 1500;

/** UTC offset (s) where the flight was: from its forecast, until then this device's own. */
export function useFlightOffset(): number {
  const known = useLearnStore((s) => s.fc.utcOffsetSeconds);
  const start = useLearnStore((s) => s.analysis?.stats.takeoff.time ?? 0);
  return known ?? -new Date(start).getTimezoneOffset() * 60;
}

/** Writes moments of the flight (ms, UTC) as clock times at its location. */
export function useFlightClock(): (ms: number) => string {
  const offset = useFlightOffset();
  return useCallback((ms) => clock(ms, offset), [offset]);
}

/** Where the flight started, and when: "Feuerkogel" and "Sat, Jul 8, 2023 · 11:45–15:55". */
export function useFlightHeading(): { title: string; subtitle: string } | null {
  const { t, i18n } = useTranslation();
  const stats = useLearnStore((s) => s.analysis?.stats);
  const header = useLearnStore((s) => s.flight?.header.site);
  const sites = useSitesStore((s) => s.sites);
  const offset = useFlightOffset();
  if (!stats) return null;
  const { takeoff, landing } = stats;
  let name = header?.trim() ?? '';
  let nearest = SITE_M;
  for (const s of sites) {
    const d = distanceM(s, takeoff);
    if (d < nearest) {
      nearest = d;
      name = s.name;
    }
  }
  const day = new Date(takeoff.time + offset * 1000).toISOString().slice(0, 10);
  const date = dateText(day, i18n.language, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return {
    title: name || t('learn.flight'),
    subtitle: `${date} · ${clock(takeoff.time, offset)}–${clock(landing.time, offset)}`,
  };
}
