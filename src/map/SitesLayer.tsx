import { useEffect, useMemo } from 'react';
import type { GeoJSONSource, Map as MlMap, MapLayerMouseEvent } from 'maplibre-gl';
import { SCORE_STOPS, scoreColor, type Rgba } from '../lib/scoring';
import { useSitesStore } from '../store/sitesStore';
import { useSiteDays } from '../components/sites/useSiteHours';
import { useUiStore } from '../store/uiStore';
import { usePlanStore } from '../store/planStore';
import { overlayLabelPaint, MAP_FONT } from './basemapStyle';

const SOURCE = 'sites';
/** Invisible, larger circle: the touch target (gloves). */
export const SITES_HIT_LAYER = 'sites-hit';
const DOT = 'sites-dot';
const LABEL = 'sites-label';

/** Launch site markers, coloured by the best launchable score of the selected day. */
export function SitesLayer({ map }: { map: MlMap }) {
  const sites = useSitesStore((s) => s.sites);
  const selectedId = useSitesStore((s) => s.selectedId);
  const focus = useSitesStore((s) => s.focus);
  const days = useSiteDays();

  useEffect(() => {
    void useSitesStore.getState().loadSites();
  }, []);

  const data = useMemo(
    () => ({
      type: 'FeatureCollection' as const,
      features: sites.map((s) => {
        const best = days[s.id]?.rating.best;
        const [r, g, b] = best
          ? scoreColor(SCORE_STOPS, Math.max(best.score, 52), [0, 0, 0, 0] as Rgba)
          : [91, 114, 134];
        return {
          type: 'Feature' as const,
          geometry: { type: 'Point' as const, coordinates: [s.lon, s.lat] },
          properties: {
            id: s.id,
            name: best ? `${s.name} ${Math.round(best.score)}` : s.name,
            color: `rgb(${r},${g},${b})`,
            selected: s.id === selectedId,
          },
        };
      }),
    }),
    [sites, days, selectedId],
  );

  useEffect(() => {
    if (!map.getSource(SOURCE)) {
      map.addSource(SOURCE, { type: 'geojson', data });
      map.addLayer({
        id: SITES_HIT_LAYER,
        type: 'circle',
        source: SOURCE,
        paint: { 'circle-radius': 24, 'circle-opacity': 0, 'circle-stroke-opacity': 0 },
      });
      map.addLayer({
        id: DOT,
        type: 'circle',
        source: SOURCE,
        paint: {
          'circle-radius': ['case', ['get', 'selected'], 11, 8],
          'circle-color': ['get', 'color'],
          'circle-stroke-color': ['case', ['get', 'selected'], '#ffffff', 'rgba(7,13,19,0.85)'],
          'circle-stroke-width': ['case', ['get', 'selected'], 3, 2],
        },
      });
      // Labels need the style's glyphs (absent in the blank E2E style).
      if (map.getStyle().glyphs) {
        map.addLayer({
          id: LABEL,
          type: 'symbol',
          source: SOURCE,
          layout: {
            'text-field': ['get', 'name'],
            'text-font': MAP_FONT,
            'text-size': 12,
            'text-offset': [0, 1.3],
            'text-anchor': 'top',
            'text-optional': true,
          },
          paint: overlayLabelPaint(useUiStore.getState().theme, 'neutral'),
        });
      }
    } else {
      (map.getSource(SOURCE) as GeoJSONSource).setData(data);
    }
  }, [map, data]);

  useEffect(() => {
    const onClick = (e: MapLayerMouseEvent) => {
      const id = e.features?.[0]?.properties?.id;
      if (typeof id !== 'string') return;
      if (useUiStore.getState().tab === 'plan') {
        // Plan tab: a launch site becomes the next task point (with its launch elevation).
        const site = useSitesStore.getState().sites.find((x) => x.id === id);
        if (site)
          usePlanStore.getState().tap({
            lat: site.lat,
            lon: site.lon,
            name: site.name,
            siteId: site.id,
            altitude: site.elevation,
          });
        return;
      }
      useSitesStore.getState().selectSite(id);
    };
    const enter = () => (map.getCanvas().style.cursor = 'pointer');
    const leave = () => (map.getCanvas().style.cursor = '');
    map.on('click', SITES_HIT_LAYER, onClick);
    map.on('mouseenter', SITES_HIT_LAYER, enter);
    map.on('mouseleave', SITES_HIT_LAYER, leave);
    return () => {
      map.off('click', SITES_HIT_LAYER, onClick);
      map.off('mouseenter', SITES_HIT_LAYER, enter);
      map.off('mouseleave', SITES_HIT_LAYER, leave);
    };
  }, [map]);

  useEffect(() => {
    if (!focus) return;
    map.easeTo({ center: [focus.lon, focus.lat], zoom: Math.max(map.getZoom(), 10.5) });
  }, [map, focus]);

  return null;
}
