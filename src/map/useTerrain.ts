import { useEffect } from 'react';
import { useForecastStore } from '../store/forecastStore';
import { useTerrainStore } from '../store/terrainStore';
import { loadTerrain } from './terrainLoader';

/** Terrain for the visible part of the forecast area, loaded again whenever the view changes. */
export function useTerrain() {
  const view = useForecastStore((s) => s.view);
  const forecast = useForecastStore((s) => s.forecast);
  const grid = forecast?.grid;
  useEffect(() => {
    if (!view || !forecast) return;
    let cancelled = false;
    void loadTerrain(view.bbox, forecast).then((r) => {
      // Still the terrain for the forecast shown, even when the next one is already on its way.
      if (!cancelled)
        useTerrainStore.getState().setTerrain(r?.terrain ?? null, r?.source ?? null, view);
    });
    return () => {
      cancelled = true;
    };
    // Only the grid geometry matters, not supplementary data merged into the forecast.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, grid]);
}
