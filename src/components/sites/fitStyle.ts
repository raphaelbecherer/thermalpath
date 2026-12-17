import type { WindFit } from '../../lib/sites';

/**
 * Status colour + icon for a wind fit (never colour alone; the label goes next to it). Colours are
 * theme tokens so they keep their contrast in the dark and sunlight themes.
 */
export const FIT_STYLE: Record<WindFit, { color: string; icon: string }> = {
  on: { color: 'var(--color-success)', icon: '✓' },
  calm: { color: 'var(--color-success)', icon: '○' },
  cross: { color: 'var(--color-caution)', icon: '!' },
  off: { color: 'var(--color-danger)', icon: '✕' },
  strong: { color: 'var(--color-danger)', icon: '✕' },
  unknown: { color: 'var(--color-subtle)', icon: '–' },
};
