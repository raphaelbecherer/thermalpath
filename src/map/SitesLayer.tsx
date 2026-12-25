import { useEffect, useMemo, useState } from 'react';
import type { GeoJSONSource, Map as MlMap, MapLayerMouseEvent } from 'maplibre-gl';
import { insetOffset, useMapStore } from '../store/mapStore';
import { useForecastStore } from '../store/forecastStore';
import { useSitesStore } from '../store/sitesStore';
import { useSiteDays } from '../components/sites/useSiteHours';
import { useUiStore } from '../store/uiStore';
import { usePlanStore } from '../store/planStore';
import { overlayLabelPaint, MAP_FONT_STRONG } from './basemapStyle';
import { ensurePin, pinFontReady } from './sitePins';

const SOURCE = 'sites';
/** Invisible, larger circle: the touch target (gloves). */
export const SITES_HIT_LAYER = 'sites-hit';
const PIN = 'sites-dot';
const LABEL = 'sites-label';
/** The pin's body sits above the launch point; the touch target follows it (px). */
const HIT_SHIFT = -9;

/** Launch sites as pins with the best launchable score of the selected day. */
export function SitesLayer({ map }: { map: MlMap }) {
  const sites = useSitesStore((s) => s.sites);
  const selectedId = useSitesStore((s) => s.selectedId);
  const focus = useSitesStore((s) => s.focus);
  const theme = useUiStore((s) => s.theme);
  const days = useSiteDays();
  const [fontReady, setFontReady] = useState(false);

  useEffect(() => {
    void useSitesStore.getState().loadSites();
    let alive = true;
    void pinFontReady().then(() => alive && setFontReady(true));
    return () => {
      alive = false;
    };
  }, []);

  const pins = useMemo(
    () =>
      sites.map((site) => {
        const best = days[site.id]?.rating.best;
        const look = {
          score: best ? best.score : null,
          selected: site.id === selectedId,
          theme,
        };
        return { site, look };
      }),
    [sites, days, selectedId, theme],
  );

  useEffect(() => {
    if (!fontReady) return;
    const data = {
      type: 'FeatureCollection' as const,
      features: pins.map(({ site, look }) => ({
        type: 'Feature' as const,
        geometry: { type: 'Point' as const, coordinates: [site.lon, site.lat] },
        properties: {
          id: site.id,
          name: site.name,
          pin: ensurePin(map, look),
          tag: look.score !== null,
          // Best scores on top; the selected site above everything.
          rank: look.selected ? 1000 : (look.score ?? -1),
        },
      })),
    };
    if (map.getSource(SOURCE)) {
      (map.getSource(SOURCE) as GeoJSONSource).setData(data);
      return;
    }
    map.addSource(SOURCE, { type: 'geojson', data });
    map.addLayer({
      id: SITES_HIT_LAYER,
      type: 'circle',
      source: SOURCE,
      paint: {
        'circle-radius': 24,
        'circle-translate': [0, HIT_SHIFT],
        'circle-opacity': 0,
        'circle-stroke-opacity': 0,
      },
    });
    map.addLayer({
      id: LABEL,
      type: 'symbol',
      source: SOURCE,
      minzoom: 8.4,
      layout: {
        'text-field': ['get', 'name'],
        'text-font': MAP_FONT_STRONG,
        'text-size': 11.5,
        'text-letter-spacing': 0.02,
        'text-offset': ['case', ['get', 'tag'], ['literal', [0, 0.35]], ['literal', [0, 0.75]]],
        'text-anchor': 'top',
        'text-padding': 3,
        // Better launches get their name first where there is no room for all.
        'symbol-sort-key': ['-', 0, ['get', 'rank']],
      },
      paint: overlayLabelPaint(useUiStore.getState().theme, 'neutral'),
    });
    map.addLayer({
      id: PIN,
      type: 'symbol',
      source: SOURCE,
      layout: {
        'icon-image': ['get', 'pin'],
        'icon-anchor': ['case', ['get', 'tag'], 'bottom', 'center'],
        'icon-allow-overlap': true,
        'symbol-sort-key': ['get', 'rank'],
      },
    });
  }, [map, pins, fontReady]);

  useEffect(() => {
    const onClick = (e: MapLayerMouseEvent) => {
      // Of several sites under one finger, the nearest pin wins.
      let id: string | null = null;
      let nearest = Infinity;
      for (const f of e.features ?? []) {
        if (f.geometry.type !== 'Point') continue;
        const p = map.project(f.geometry.coordinates as [number, number]);
        const d = Math.hypot(p.x - e.point.x, p.y + HIT_SHIFT - e.point.y);
        if (d < nearest) {
          nearest = d;
          id = String(f.properties.id);
        }
      }
      const site = useSitesStore.getState().sites.find((x) => x.id === id);
      if (!site) return;
      if (useUiStore.getState().tab === 'plan') {
        // Plan tab: a launch site becomes the next task point (with its launch elevation).
        usePlanStore.getState().tap({
          lat: site.lat,
          lon: site.lon,
          name: site.name,
          siteId: site.id,
          altitude: site.elevation,
        });
        return;
      }
      useForecastStore.getState().setSelected(null);
      useSitesStore.getState().selectSite(site.id);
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
    map.easeTo({
      center: [focus.lon, focus.lat],
      zoom: Math.max(map.getZoom(), 10.5),
      offset: insetOffset(useMapStore.getState().inset),
    });
  }, [map, focus]);

  return null;
}
