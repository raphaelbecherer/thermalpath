import { useEffect, useMemo, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { Map as MlMap, MapMouseEvent } from 'maplibre-gl';
import { useForecastStore } from '../store/forecastStore';
import { useTerrainStore } from '../store/terrainStore';
import { timeIndex, type BBox } from '../lib/forecast';
import { updateForecastLayers, updateWindLayer } from './forecastLayers';
import { placeNameAt } from './placeName';
import { loadTerrain } from './terrainLoader';
import { SITES_HIT_LAYER } from './SitesLayer';
import { useSitesStore } from '../store/sitesStore';
import { useUiStore } from '../store/uiStore';
import { usePlanStore } from '../store/planStore';
import { useHotspotStore } from '../store/hotspotStore';
import { useLearnStore } from '../store/learnStore';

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

/** The tapped point: a neutral ring, so it is not mistaken for a score. */
function pointMarker(): HTMLElement {
  const el = document.createElement('div');
  el.className = 'tp-point-marker';
  return el;
}

/** Keeps the forecast store's view in sync with the map and redraws overlays on change. */
export function ForecastOverlay({ map }: { map: MlMap }) {
  const forecast = useForecastStore((s) => s.forecast);
  const date = useForecastStore((s) => s.date);
  const hour = useForecastStore((s) => s.hour);
  const layers = useForecastStore((s) => s.layers);
  const windLevel = useForecastStore((s) => s.windLevel);
  const comparison = useForecastStore((s) => s.comparison);
  const staleSince = useForecastStore((s) => s.staleSince);
  const view = useForecastStore((s) => s.view);
  const selected = useForecastStore((s) => s.selected);
  const terrain = useTerrainStore((s) => s.terrain);
  const tab = useUiStore((s) => s.tab);
  const hotspots = useHotspotStore((s) => s.provider);
  const learnFc = useLearnStore((s) => s.fc);
  const learnHour = useLearnStore((s) => s.hour);
  const learnScore = useLearnStore((s) => s.layers.score);
  const learnFlightId = useLearnStore((s) => s.flightId);
  const markerRef = useRef<maplibregl.Marker | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const push = () => {
      // Learn tab: the map shows the flight's day; don't load today's forecast for the view.
      // Fly tab: the map is hidden and the area around the pilot is loaded instead.
      const tab = useUiStore.getState().tab;
      if (tab === 'learn' || tab === 'fly') return;
      const v = viewOf(map);
      useForecastStore.getState().setView(v.bbox, v.zoom);
    };
    // Catch up with the view when leaving the Learn or Fly tab.
    const unsub = useUiStore.subscribe((s, prev) => {
      const away = (t: string) => t === 'learn' || t === 'fly';
      if (away(prev.tab) && !away(s.tab)) push();
    });
    const onMoveEnd = () => {
      clearTimeout(timer);
      timer = setTimeout(push, 400);
    };
    push();
    map.on('moveend', onMoveEnd);
    return () => {
      clearTimeout(timer);
      unsub();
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
      // Learn tab: the map is for the flight; no info card.
      if (useUiStore.getState().tab === 'learn') return;
      // Plan tab: taps set the launch, goal or turnpoints while the task is being edited.
      if (useUiStore.getState().tab === 'plan') {
        const plan = usePlanStore.getState();
        const { lat, lng: lon } = e.lngLat;
        const name = placeNameAt(map, lat, lon)?.name;
        if (plan.view === 'task') plan.tap({ lat, lon, ...(name ? { name } : {}) });
        return;
      }
      // A point and a launch site are shown in the same place: one replaces the other.
      useSitesStore.getState().selectSite(null);
      useForecastStore.getState().setSelected({ lat: e.lngLat.lat, lon: e.lngLat.lng });
    };
    map.on('click', onClick);
    return () => {
      map.off('click', onClick);
    };
  }, [map]);

  useEffect(() => {
    // Only the Map tab has the card that goes with it.
    if (!selected || tab !== 'map') {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }
    markerRef.current ??= new maplibregl.Marker({ element: pointMarker(), anchor: 'center' });
    markerRef.current.setLngLat([selected.lon, selected.lat]).addTo(map);
  }, [map, selected, tab]);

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

  // The Learn tab shows the score for the flight's day and hour (scored without the flight's
  // own thermals), the other tabs the selected forecast.
  const learnHotspots = useMemo(
    () =>
      tab === 'learn' ? useHotspotStore.getState().providerExcluding(learnFlightId) : undefined,
    // Recompute when the hotspot data changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tab, learnFlightId, hotspots],
  );
  useEffect(() => {
    if (tab === 'learn') {
      const fc = learnFc.forecast;
      const t = fc && learnHour !== null ? timeIndex(fc.times, learnFc.date, learnHour) : -1;
      window.__thermalpathForecastRenderMs = updateForecastLayers(map, {
        forecast: fc,
        comparison: learnFc.comparison,
        terrain: learnFc.terrain,
        hotspotProvider: learnHotspots,
        t,
        score: learnScore,
        ceiling: false,
        cloud: false,
        softEdge: true,
      });
      return;
    }
    const t = forecast ? timeIndex(forecast.times, date, hour) : -1;
    window.__thermalpathForecastRenderMs = updateForecastLayers(map, {
      forecast,
      comparison,
      terrain,
      hotspotProvider: hotspots,
      staleSince,
      t,
      score: layers.score,
      ceiling: layers.ceiling,
      cloud: layers.cloud,
    });
  }, [
    map,
    forecast,
    comparison,
    staleSince,
    terrain,
    date,
    hour,
    layers.score,
    layers.ceiling,
    layers.cloud,
    hotspots,
    tab,
    learnFc,
    learnHour,
    learnScore,
    learnHotspots,
  ]);

  // Arrows follow the visible area, so they also update when the view moves.
  useEffect(() => {
    const learn = tab === 'learn';
    const fc = learn ? learnFc.forecast : forecast;
    const day = learn ? learnFc.date : date;
    const h = learn ? learnHour : hour;
    const draw = () =>
      updateWindLayer(map, {
        forecast: fc,
        t: fc && h !== null ? timeIndex(fc.times, day, h) : -1,
        wind: layers.wind,
        windLevel,
      });
    draw();
    map.on('moveend', draw);
    return () => {
      map.off('moveend', draw);
    };
  }, [map, forecast, date, hour, layers.wind, windLevel, tab, learnFc, learnHour]);

  return null;
}
