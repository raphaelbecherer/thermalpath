import type { Map as MlMap } from 'maplibre-gl';

/**
 * Overlays are added as their data arrives, in any order. The stack, bottom to top: heatmap and
 * wind, route lines and their labels, launch-site pins, task marks. Symbols further down make
 * room for those above.
 */
export const SITES_BOTTOM_LAYER = 'sites-hit';
export const TASK_MARKS_LAYER = 'plan-task-pts';

/** `beforeId` for map.addLayer when that layer may not be there yet. */
export const below = (map: MlMap, id: string): string | undefined =>
  map.getLayer(id) ? id : undefined;
