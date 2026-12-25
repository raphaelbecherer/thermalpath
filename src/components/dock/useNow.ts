import { useEffect, useState } from 'react';
import { localDate } from '../../lib/forecast';

/** The current time, refreshed every minute. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** Current time as a fractional hour if `date` is today, else null. */
export function useNowHour(date: string): number | null {
  const now = useNow();
  return localDate(now) === date ? now.getHours() + now.getMinutes() / 60 : null;
}
