import { useState } from 'react';
import { shortWay } from '../../lib/fly';

/** A direction for a turning needle: it always goes the short way round to the next one. */
export function useShortWay(deg: number | null): number | null {
  const [shown, setShown] = useState(deg);
  if (deg === null) return null;
  const next = shown === null ? deg : shortWay(shown, deg);
  if (next !== shown) setShown(next);
  return next;
}
