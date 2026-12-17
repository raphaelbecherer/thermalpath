import { useEffect, useMemo } from 'react';
import type { GeoJSONSource, Map as MlMap } from 'maplibre-gl';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import { usePlanStore } from '../store/planStore';
import { useUiStore } from '../store/uiStore';
import { overlayLabelPaint, MAP_FONT } from './basemapStyle';
import { clockTime } from '../app/plan/runPlanner';

const TASK = 'plan-task';
const ROUTES = 'plan-routes';
const WPTS = 'plan-wpts';
const LAYERS = {
  taskLine: 'plan-task-line',
  taskPts: 'plan-task-pts',
  taskLabels: 'plan-task-labels',
  altCasing: 'plan-alt-line',
  bestCasing: 'plan-route-casing',
  best: 'plan-route-line',
  wpts: 'plan-wpt-dots',
  wptLabels: 'plan-wpt-labels',
};
/** Layer ids (read by the E2E test). */
export const PLAN_LAYERS = LAYERS;

const fc = (features: Feature<Geometry>[]): FeatureCollection<Geometry> => ({
  type: 'FeatureCollection',
  features,
});

/** Task points and legs, the suggested route, alternatives (muted) and waypoint markers. */
export function PlanLayer({ map }: { map: MlMap }) {
  const tab = useUiStore((s) => s.tab);
  const mode = usePlanStore((s) => s.mode);
  const launch = usePlanStore((s) => s.launch);
  const points = usePlanStore((s) => s.points);
  const outcome = usePlanStore((s) => s.outcome);
  const selected = usePlanStore((s) => s.selected);
  const fit = usePlanStore((s) => s.fit);

  const task = useMemo(() => {
    const pts = launch ? [launch, ...points] : [];
    const labels = pts.map((_, i) => (i === 0 ? 'L' : mode === 'goal' ? 'G' : String(i)));
    const line = mode === 'triangle' && pts.length === 3 ? [...pts, pts[0]!] : pts;
    return fc([
      ...(line.length >= 2
        ? [
            {
              type: 'Feature' as const,
              geometry: {
                type: 'LineString' as const,
                coordinates: line.map((p) => [p.lon, p.lat]),
              },
              properties: {},
            },
          ]
        : []),
      ...pts.map((p, i) => ({
        type: 'Feature' as const,
        geometry: { type: 'Point' as const, coordinates: [p.lon, p.lat] },
        properties: { label: labels[i]! },
      })),
    ]);
  }, [launch, points, mode]);

  const { routes, wpts } = useMemo(() => {
    if (outcome?.kind !== 'done' || !outcome.result.best) return { routes: fc([]), wpts: fc([]) };
    const all = [outcome.result.best, ...outcome.result.alternatives];
    const sel = all[selected] ?? all[0]!;
    const routes = fc(
      all.map((r, i) => ({
        type: 'Feature' as const,
        geometry: { type: 'LineString' as const, coordinates: r.polyline },
        properties: { selected: i === selected, index: i },
      })),
    );
    let n = 0;
    const wpts = fc(
      sel.waypoints
        .filter((w) => w.kind === 'thermal')
        .map((w) => {
          n++;
          return {
            type: 'Feature' as const,
            geometry: { type: 'Point' as const, coordinates: [w.lon, w.lat] },
            properties: {
              label: `${n} · ${clockTime(outcome.takeoff, w.etaS, outcome.utcOffsetSeconds)}\n+${(w.climbMs ?? 0).toFixed(1)} m/s · ${Math.round(w.arrivalAltM)}–${Math.round(w.departAltM)} m`,
              confidence: w.confidence ?? 0,
            },
          };
        }),
    );
    return { routes, wpts };
  }, [outcome, selected]);

  // Sources and layers (added once; drawn above the forecast overlays).
  useEffect(() => {
    if (map.getSource(TASK)) return;
    map.addSource(TASK, { type: 'geojson', data: fc([]) });
    map.addSource(ROUTES, { type: 'geojson', data: fc([]) });
    map.addSource(WPTS, { type: 'geojson', data: fc([]) });
    map.addLayer({
      id: LAYERS.taskLine,
      type: 'line',
      source: TASK,
      filter: ['==', ['geometry-type'], 'LineString'],
      paint: { 'line-color': '#f8fafc', 'line-width': 2, 'line-dasharray': [2, 2] },
    });
    map.addLayer({
      id: LAYERS.altCasing,
      type: 'line',
      source: ROUTES,
      filter: ['!', ['get', 'selected']],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#94a3b8',
        'line-width': 3,
        'line-opacity': 0.75,
        'line-dasharray': [1.5, 1.5],
      },
    });
    map.addLayer({
      id: LAYERS.bestCasing,
      type: 'line',
      source: ROUTES,
      filter: ['get', 'selected'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': 'rgba(94,224,255,0.18)', 'line-width': 10, 'line-blur': 4 },
    });
    map.addLayer({
      id: LAYERS.best,
      type: 'line',
      source: ROUTES,
      filter: ['get', 'selected'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#5ee0ff', 'line-width': 3.5 },
    });
    map.addLayer({
      id: LAYERS.wpts,
      type: 'circle',
      source: WPTS,
      paint: {
        'circle-radius': 7,
        'circle-color': '#5ee0ff',
        'circle-opacity': ['interpolate', ['linear'], ['get', 'confidence'], 0.3, 0.45, 0.8, 1],
        'circle-stroke-color': '#0c1a25',
        'circle-stroke-width': 2,
      },
    });
    map.addLayer({
      id: LAYERS.taskPts,
      type: 'circle',
      source: TASK,
      filter: ['==', ['geometry-type'], 'Point'],
      paint: {
        'circle-radius': 11,
        'circle-color': '#f8fafc',
        'circle-stroke-color': '#0c1a25',
        'circle-stroke-width': 3,
      },
    });
    if (map.getStyle().glyphs) {
      map.addLayer({
        id: LAYERS.taskLabels,
        type: 'symbol',
        source: TASK,
        filter: ['==', ['geometry-type'], 'Point'],
        layout: {
          'text-field': ['get', 'label'],
          'text-font': MAP_FONT,
          'text-size': 13,
          'text-allow-overlap': true,
        },
        paint: { 'text-color': '#0c1a25' },
      });
      map.addLayer({
        id: LAYERS.wptLabels,
        type: 'symbol',
        source: WPTS,
        layout: {
          'text-field': ['get', 'label'],
          'text-font': MAP_FONT,
          'text-size': 12,
          'text-offset': [0, 1.2],
          'text-anchor': 'top',
          'text-optional': true,
        },
        paint: overlayLabelPaint(useUiStore.getState().theme, 'neutral'),
      });
    }
  }, [map]);

  useEffect(() => {
    (map.getSource(TASK) as GeoJSONSource | undefined)?.setData(task);
  }, [map, task]);

  useEffect(() => {
    (map.getSource(ROUTES) as GeoJSONSource | undefined)?.setData(routes);
    (map.getSource(WPTS) as GeoJSONSource | undefined)?.setData(wpts);
  }, [map, routes, wpts]);

  // The plan is drawn only on the Plan tab.
  useEffect(() => {
    const vis = tab === 'plan' ? 'visible' : 'none';
    for (const id of Object.values(LAYERS))
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis);
  }, [map, tab]);

  useEffect(() => {
    if (!fit) return;
    const [w, s, e, n] = fit.bbox;
    const wide = map.getContainer().clientWidth >= 768;
    // Leave room for the plan panel (left on wide screens, bottom sheet on phones).
    const padding = wide
      ? { top: 40, bottom: 40, left: 440, right: 60 }
      : {
          top: 30,
          bottom: Math.round(map.getContainer().clientHeight * 0.62),
          left: 20,
          right: 20,
        };
    map.fitBounds(
      [
        [w, s],
        [e, n],
      ],
      { padding, duration: 600 },
    );
  }, [map, fit]);

  return null;
}
