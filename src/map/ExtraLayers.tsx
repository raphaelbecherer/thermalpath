import { useEffect, useRef } from 'react';
import type { GeoJSONSource, Map as MlMap } from 'maplibre-gl';
import { config } from '../config';
import {
  airspaceUrl,
  airspacesToGeoJson,
  snapAirspaceBBox,
  type AirspaceCollection,
} from '../lib/airspace';
import { useAirspaceStore } from '../store/airspaceStore';
import { useForecastStore } from '../store/forecastStore';

const KK7 = 'kk7-hotspots';
const AS = 'airspace';
const AS_FILL = 'airspace-fill';
const AS_LINE = 'airspace-line';
const AS_LABEL = 'airspace-label';
const EMPTY: AirspaceCollection = { type: 'FeatureCollection', features: [] };

/** KK7 hotspot tiles and OpenAIP airspace polygons (Phase 1 layer toggles). */
export function ExtraLayers({ map }: { map: MlMap }) {
  const hotspots = useForecastStore((s) => s.layers.hotspots);
  const airspace = useForecastStore((s) => s.layers.airspace);
  const view = useForecastStore((s) => s.view);
  const cache = useRef(new Map<string, AirspaceCollection>());

  useEffect(() => {
    if (map.getSource(KK7)) return;
    const h = config.hotspots;
    map.addSource(KK7, {
      type: 'raster',
      tiles: [h.kk7TilesUrl],
      tileSize: 256,
      maxzoom: h.maxZoom,
      attribution: h.attribution,
    });
    map.addLayer({
      id: KK7,
      type: 'raster',
      source: KK7,
      paint: { 'raster-opacity': h.opacity },
      layout: { visibility: 'none' },
    });
    map.addSource(AS, { type: 'geojson', data: EMPTY, attribution: config.airspace.attribution });
    map.addLayer({
      id: AS_FILL,
      type: 'fill',
      source: AS,
      paint: {
        'fill-color': ['case', ['get', 'restrictive'], '#dc2626', '#2563eb'],
        'fill-opacity': 0.12,
      },
    });
    map.addLayer({
      id: AS_LINE,
      type: 'line',
      source: AS,
      paint: {
        'line-color': ['case', ['get', 'restrictive'], '#dc2626', '#2563eb'],
        'line-width': ['case', ['get', 'restrictive'], 2.5, 1.5],
      },
    });
    if (map.getStyle().glyphs) {
      map.addLayer({
        id: AS_LABEL,
        type: 'symbol',
        source: AS,
        layout: {
          'symbol-placement': 'line',
          'text-field': ['get', 'label'],
          'text-size': 11,
        },
        paint: {
          'text-color': ['case', ['get', 'restrictive'], '#991b1b', '#1e3a8a'],
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.5,
        },
      });
    }
  }, [map]);

  useEffect(() => {
    if (map.getLayer(KK7)) map.setLayoutProperty(KK7, 'visibility', hotspots ? 'visible' : 'none');
  }, [map, hotspots]);

  useEffect(() => {
    const vis = airspace ? 'visible' : 'none';
    for (const id of [AS_FILL, AS_LINE, AS_LABEL])
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis);
  }, [map, airspace]);

  // Airspace is loaded even when the layer is hidden: the route planner checks against it.
  useEffect(() => {
    const a = config.airspace;
    const store = useAirspaceStore.getState();
    if (!a.apiKey) {
      store.set('noKey');
      return;
    }
    if (!view) return;
    if (view.zoom < a.minZoom) {
      store.set('zoomIn');
      return;
    }
    const bbox = snapAirspaceBBox(view.bbox, a.snapStep);
    const key = bbox.join(',');
    const show = (fc: AirspaceCollection) => {
      (map.getSource(AS) as GeoJSONSource | undefined)?.setData(fc);
      useAirspaceStore.getState().setData(fc, bbox);
    };
    const hit = cache.current.get(key);
    if (hit) {
      show(hit);
      return;
    }
    let cancelled = false;
    store.set('loading');
    fetch(airspaceUrl(a.openAipBaseUrl, bbox, a.apiKey))
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<unknown>;
      })
      .then((json) => {
        const fc = airspacesToGeoJson(json);
        cache.current.set(key, fc);
        if (!cancelled) show(fc);
      })
      .catch(() => {
        if (!cancelled) useAirspaceStore.getState().set('error');
      });
    return () => {
      cancelled = true;
    };
  }, [map, view]);

  return null;
}
