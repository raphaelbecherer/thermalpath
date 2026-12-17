import { useEffect, useMemo } from 'react';
import type { GeoJSONSource, Map as MlMap } from 'maplibre-gl';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import { climbSegments } from '../lib/igc';
import { useLearnStore } from '../store/learnStore';
import { useUiStore } from '../store/uiStore';
import { overlayLabelPaint, MAP_FONT } from './basemapStyle';
import { CLIMB_COLORS, LEARN_LAYERS, LEARN_SOURCES as SRC } from './learnStyle';

const fc = (features: Feature<Geometry>[]): FeatureCollection<Geometry> => ({
  type: 'FeatureCollection',
  features,
});

function ensureLayers(map: MlMap) {
  if (map.getSource(SRC.track)) return;
  for (const id of Object.values(SRC)) map.addSource(id, { type: 'geojson', data: fc([]) });
  const colorExpr: unknown[] = ['interpolate', ['linear'], ['get', 'vario']];
  for (const [v, c] of CLIMB_COLORS) colorExpr.push(v, c);
  map.addLayer({
    id: LEARN_LAYERS.trackCasing,
    type: 'line',
    source: SRC.track,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': '#0c1a25', 'line-width': 6, 'line-opacity': 0.55 },
  });
  map.addLayer({
    id: LEARN_LAYERS.track,
    type: 'line',
    source: SRC.track,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    // @ts-expect-error expression assembled at runtime from CLIMB_COLORS
    paint: { 'line-color': colorExpr, 'line-width': 3.5 },
  });
  map.addLayer({
    id: LEARN_LAYERS.route,
    type: 'line',
    source: SRC.route,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': '#22d3ee', 'line-width': 3, 'line-dasharray': [2, 1.5] },
  });
  map.addLayer({
    id: LEARN_LAYERS.missed,
    type: 'circle',
    source: SRC.missed,
    paint: {
      'circle-radius': 11,
      'circle-color': 'rgba(34,211,238,0.25)',
      'circle-stroke-color': '#22d3ee',
      'circle-stroke-width': 2.5,
    },
  });
  map.addLayer({
    id: LEARN_LAYERS.thermals,
    type: 'circle',
    source: SRC.thermals,
    paint: {
      'circle-radius': ['case', ['get', 'selected'], 13, 9],
      'circle-color': ['case', ['get', 'weak'], '#6f8290', '#ff8a3d'],
      'circle-stroke-color': ['case', ['get', 'selected'], '#ffffff', 'rgba(7,13,19,0.85)'],
      'circle-stroke-width': ['case', ['get', 'selected'], 3, 1.5],
    },
  });
  if (map.getStyle().glyphs) {
    for (const [id, src, color] of [
      [LEARN_LAYERS.thermalLabels, SRC.thermals, 'thermal'],
      [LEARN_LAYERS.missedLabels, SRC.missed, 'missed'],
    ] as const)
      map.addLayer({
        id,
        type: 'symbol',
        source: src,
        layout: {
          'text-field': ['get', 'label'],
          'text-font': MAP_FONT,
          'text-size': 12,
          'text-offset': [0, 1.4],
          'text-allow-overlap': false,
        },
        paint: overlayLabelPaint(useUiStore.getState().theme, color),
      });
  }
}

/** Keep the flight clear of the Learn panel (left on wide screens, bottom sheet on phones). */
function panelPadding(map: MlMap) {
  const c = map.getContainer();
  const wide = c.clientWidth >= 768;
  return wide
    ? { top: 50, right: 60, bottom: 50, left: Math.min(450, c.clientWidth / 2) }
    : { top: 40, right: 50, bottom: Math.round(c.clientHeight * 0.6), left: 30 };
}

/** The uploaded flight: track by climb rate, thermals, missed thermals and the planner route. */
export function LearnLayer({ map }: { map: MlMap }) {
  const tab = useUiStore((s) => s.tab);
  const analysis = useLearnStore((s) => s.analysis);
  const weak = useLearnStore((s) => s.result?.weak);
  const missed = useLearnStore((s) => s.result?.missed);
  const plan = useLearnStore((s) => s.result?.plan);
  const selected = useLearnStore((s) => s.selectedThermal);
  const layers = useLearnStore((s) => s.layers);
  const focus = useLearnStore((s) => s.focus);
  const fit = useLearnStore((s) => s.fit);

  const track = useMemo(() => {
    if (!analysis) return fc([]);
    const s = analysis.stats;
    return fc(
      climbSegments(analysis.points, s.takeoffIndex, s.landingIndex).map((seg) => ({
        type: 'Feature' as const,
        geometry: { type: 'LineString' as const, coordinates: seg.coords },
        properties: { vario: Math.round(seg.vario * 10) / 10 },
      })),
    );
  }, [analysis]);

  const thermals = useMemo(() => {
    if (!analysis) return fc([]);
    const weakIds = new Set(weak?.weak.map((w) => w.thermalId) ?? []);
    return fc(
      analysis.thermals.map((t) => ({
        type: 'Feature' as const,
        geometry: { type: 'Point' as const, coordinates: [t.lon, t.lat] },
        properties: {
          id: t.id,
          label: `${t.id + 1} · ${t.avgClimb.toFixed(1)}`,
          weak: weakIds.has(t.id),
          selected: t.id === selected,
        },
      })),
    );
  }, [analysis, weak, selected]);

  const missedFc = useMemo(
    () =>
      fc(
        (missed ?? []).map((m, i) => ({
          type: 'Feature' as const,
          geometry: { type: 'Point' as const, coordinates: [m.lon, m.lat] },
          properties: { label: `M${i + 1} · ${Math.round(m.score)}` },
        })),
      ),
    [missed],
  );

  const route = useMemo(
    () =>
      plan?.best
        ? fc([
            {
              type: 'Feature' as const,
              geometry: { type: 'LineString' as const, coordinates: plan.best.polyline },
              properties: {},
            },
          ])
        : fc([]),
    [plan],
  );

  useEffect(() => {
    ensureLayers(map);
    (map.getSource(SRC.track) as GeoJSONSource).setData(track);
    (map.getSource(SRC.thermals) as GeoJSONSource).setData(thermals);
    (map.getSource(SRC.missed) as GeoJSONSource).setData(missedFc);
    (map.getSource(SRC.route) as GeoJSONSource).setData(route);
  }, [map, track, thermals, missedFc, route]);

  useEffect(() => {
    ensureLayers(map);
    const on = tab === 'learn';
    const vis = (id: string, v: boolean) => {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on && v ? 'visible' : 'none');
    };
    vis(LEARN_LAYERS.trackCasing, layers.track);
    vis(LEARN_LAYERS.track, layers.track);
    vis(LEARN_LAYERS.thermals, layers.track);
    vis(LEARN_LAYERS.thermalLabels, layers.track);
    vis(LEARN_LAYERS.route, layers.route);
    vis(LEARN_LAYERS.missed, layers.missed);
    vis(LEARN_LAYERS.missedLabels, layers.missed);
  }, [map, tab, layers]);

  // Tap a thermal marker → select it.
  useEffect(() => {
    const onClick = (e: { point: { x: number; y: number } }) => {
      if (useUiStore.getState().tab !== 'learn' || !map.getLayer(LEARN_LAYERS.thermals)) return;
      const hit = map.queryRenderedFeatures([e.point.x, e.point.y], {
        layers: [LEARN_LAYERS.thermals],
      })[0];
      const id = hit?.properties?.id as number | undefined;
      if (typeof id === 'number') useLearnStore.getState().selectThermal(id);
    };
    map.on('click', onClick);
    return () => {
      map.off('click', onClick);
    };
  }, [map]);

  useEffect(() => {
    if (!fit || tab !== 'learn') return;
    const [w, s, e, n] = fit.bbox;
    map.fitBounds(
      [
        [w, s],
        [e, n],
      ],
      { padding: panelPadding(map), duration: 0, maxZoom: 13 },
    );
    // Only on new fit requests (and when the tab shows the map).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, fit, tab === 'learn']);

  useEffect(() => {
    if (!focus) return;
    map.flyTo({ center: [focus.lon, focus.lat], zoom: Math.max(map.getZoom(), 12), duration: 600 });
  }, [map, focus]);

  return null;
}
