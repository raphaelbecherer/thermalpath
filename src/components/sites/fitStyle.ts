import type { WindFit } from '../../lib/sites';

/** Status colour + icon for a wind fit (never colour alone; the label goes next to it). */
export const FIT_STYLE: Record<WindFit, { color: string; icon: string }> = {
  on: { color: '#22c55e', icon: '✓' },
  calm: { color: '#86efac', icon: '○' },
  cross: { color: '#f59e0b', icon: '!' },
  off: { color: '#ef4444', icon: '✕' },
  strong: { color: '#ef4444', icon: '✕' },
  unknown: { color: '#64748b', icon: '–' },
};
