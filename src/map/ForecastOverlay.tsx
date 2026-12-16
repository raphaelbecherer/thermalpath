import { useEffect, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { Map as MlMap, MapMouseEvent } from 'maplibre-gl';
import { useForecastStore } from '../store/forecastStore';
import { useTerrainStore } from '../store/terrainStore';
import { timeIndex, type BBox } from '../lib/forecast';
import { updateForecastLayers } from './forecastLayers';
import { loadTerrain } from './terrainLoader';
import { SITES_HIT_LAYER } from './SitesLayer';
import { useUiStore } from '../store/uiStore';
import { usePlanStore } from '../store/planStore';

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
  const comparison = useForecastStore((s) => s.comparison);
  const view = useForecastStore((s) => s.view);
  const selected = useForecastStore((s) => s.selected);
  const terrain = useTerrainStore((s) => s.terrain);
  const markerRef = useRef<maplibregl.Marker | null>(null);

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

  // Tap anywhere → info card for that point.
  useEffect(() => {
    const onClick = (e: MapMouseEvent) => {
      // Taps on a launch site open its best-window chart instead (SitesLayer).
      if (
        map.getLayer(SITES_HIT_LAYER) &&
        map.queryRenderedFeatures(e.point, { layers: [SITES_HIT_LAYER] }).length > 0
      )
        return;
      // Plan tab: taps set the launch, goal or turnpoints instead.
      if (useUiStore.getState().tab === 'plan') {
        usePlanStore.getState().tap({ lat: e.lngLat.lat, lon: e.lngLat.lng });
        return;
      }
      useForecastStore.getState().setSelected({ lat: e.lngLat.lat, lon: e.lngLat.lng });
    };
    map.on('click', onClick);
    return () => {
      map.off('click', onClick);
    };
  }, [map]);

  useEffect(() => {
    if (!selected) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }
    markerRef.current ??= new maplibregl.Marker({ color: '#f97316' });
    markerRef.current.setLngLat([selected.lon, selected.lat]).addTo(map);
  }, [map, selected]);

  useEffect(
    () => () => {
      markerRef.current?.remove();
    },
    [],
  );

  // Terrain grid for the visible part of the forecast area (reloaded on pan/zoom).
  const grid = forecast?.grid;
  useEffect(() => {
    if (!view || !forecast) return;
    let cancelled = false;
    void loadTerrain(view.bbox, forecast).then((r) => {
      if (cancelled) return;
      useTerrainStore.getState().setTerrain(r?.terrain ?? null, r?.source ?? null);
    });
    return () => {
      cancelled = true;
    };
    // Only the grid geometry matters, not supplementary data merged into the forecast.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, grid]);

  useEffect(() => {
    const t = forecast ? timeIndex(forecast.times, date, hour) : -1;
    window.__thermalpathForecastRenderMs = updateForecastLayers(map, {
      forecast,
      comparison,
      terrain,
      t,
      ...layers,
      windLevel,
    });
  }, [map, forecast, comparison, terrain, date, hour, layers, windLevel]);

  return null;
}
