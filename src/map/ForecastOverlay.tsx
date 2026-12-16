import { useEffect } from 'react';
import type { Map as MlMap } from 'maplibre-gl';
import { useForecastStore } from '../store/forecastStore';
import { timeIndex, type BBox } from '../lib/forecast';
import { updateForecastLayers } from './forecastLayers';

declare global {
  interface Window {
    /** Last overlay redraw time in ms (read by the E2E test). */
    __thermalpathForecastRenderMs?: number;
  }
}

function viewOf(map: MlMap): { bbox: BBox; zoom: number } {
  const b = map.getBounds();
  return { bbox: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], zoom: map.getZoom() };
}

/** Keeps the forecast store's view in sync with the map and redraws overlays on change. */
export function ForecastOverlay({ map }: { map: MlMap }) {
  const forecast = useForecastStore((s) => s.forecast);
  const date = useForecastStore((s) => s.date);
  const hour = useForecastStore((s) => s.hour);
  const layers = useForecastStore((s) => s.layers);
  const windLevel = useForecastStore((s) => s.windLevel);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const push = () => {
      const v = viewOf(map);
      useForecastStore.getState().setView(v.bbox, v.zoom);
    };
    const onMoveEnd = () => {
      clearTimeout(timer);
      timer = setTimeout(push, 400);
    };
    push();
    map.on('moveend', onMoveEnd);
    return () => {
      clearTimeout(timer);
      map.off('moveend', onMoveEnd);
    };
  }, [map]);

  useEffect(() => {
    const t = forecast ? timeIndex(forecast.times, date, hour) : -1;
    window.__thermalpathForecastRenderMs = updateForecastLayers(map, {
      forecast,
      t,
      ...layers,
      windLevel,
    });
  }, [map, forecast, date, hour, layers, windLevel]);

  return null;
}
