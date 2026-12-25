import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { AddLayerObject, GeoJSONSource, Map as MlMap, MapLayerMouseEvent } from 'maplibre-gl';
import type { Feature, FeatureCollection, Geometry, LineString, Point } from 'geojson';
import { clockTime } from '../app/plan/runPlanner';
import { decimal, rounded } from '../lib/format';
import { insetPadding, useMapStore } from '../store/mapStore';
import { usePlanStore } from '../store/planStore';
import { useUiStore } from '../store/uiStore';
import { MAP_FONT, MAP_FONT_STRONG, overlayLabelPaint, type BasemapTheme } from './basemapStyle';
import { below, SITES_BOTTOM_LAYER, TASK_MARKS_LAYER } from './layerOrder';
import { ensurePlanMark, type PlanMark } from './planMarks';

const TASK = 'plan-task';
const ROUTES = 'plan-routes';
const WPTS = 'plan-wpts';
const LAYERS = {
  taskLine: 'plan-task-line',
  altCasing: 'plan-alt-casing',
  alt: 'plan-alt-line',
  altHit: 'plan-alt-hit',
  bestCasing: 'plan-route-casing',
  best: 'plan-route-line',
  wpts: 'plan-wpt-dots',
  taskPts: TASK_MARKS_LAYER,
  wptLabels: 'plan-wpt-labels',
};
/** Layer ids (read by the E2E test). */
export const PLAN_LAYERS = LAYERS;

const COLORS: Record<BasemapTheme, { route: string; other: string; casing: string; task: string }> =
  {
    dark: { route: '#5ee0ff', other: '#b4c1ca', casing: '#0a0e12', task: '#f3f6f8' },
    light: { route: '#0b7690', other: '#64747f', casing: '#ffffff', task: '#0f1a22' },
  };

/** Paint properties that differ between the themes. */
function themePaint(theme: BasemapTheme): Record<string, Record<string, string | number>> {
  const c = COLORS[theme];
  return {
    [LAYERS.taskLine]: { 'line-color': c.task },
    [LAYERS.altCasing]: { 'line-color': c.casing },
    [LAYERS.alt]: { 'line-color': c.other },
    [LAYERS.bestCasing]: { 'line-color': c.casing },
    [LAYERS.best]: { 'line-color': c.route },
    [LAYERS.wpts]: { 'circle-color': c.route, 'circle-stroke-color': c.casing },
    [LAYERS.wptLabels]: overlayLabelPaint(theme, 'neutral'),
  };
}

const fc = <G extends Geometry>(features: Feature<G>[]): FeatureCollection<G> => ({
  type: 'FeatureCollection',
  features,
});
const line = (
  coordinates: [number, number][],
  properties: Record<string, unknown> = {},
): Feature<LineString> => ({
  type: 'Feature',
  geometry: { type: 'LineString', coordinates },
  properties,
});
const point = (
  p: { lat: number; lon: number },
  properties: Record<string, unknown>,
): Feature<Point> => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
  properties,
});

/** The task, the chosen route with its thermals, and the alternatives behind it. */
export function PlanLayer({ map }: { map: MlMap }) {
  const lang = useTranslation().i18n.language;
  const tab = useUiStore((s) => s.tab);
  const theme = useUiStore((s) => s.theme);
  const mode = usePlanStore((s) => s.mode);
  const launch = usePlanStore((s) => s.launch);
  const points = usePlanStore((s) => s.points);
  const outcome = usePlanStore((s) => s.outcome);
  const selected = usePlanStore((s) => s.selected);
  const view = usePlanStore((s) => s.view);
  const fit = usePlanStore((s) => s.fit);

  const task = useMemo(() => {
    const pts = launch ? [launch, ...points] : [];
    const marks: PlanMark[] = mode === 'goal' ? ['launch', 'goal'] : ['launch', 'tp1', 'tp2'];
    const legs = mode === 'triangle' && pts.length === 3 ? [...pts, pts[0]!] : pts;
    return fc<Geometry>([
      ...(legs.length >= 2 ? [line(legs.map((p) => [p.lon, p.lat]))] : []),
      ...pts.map((p, i) => point(p, { mark: ensurePlanMark(map, marks[i]!, theme), rank: -i })),
    ]);
  }, [map, theme, launch, points, mode]);

  const { routes, thermals, chosen } = useMemo(() => {
    if (outcome?.kind !== 'done' || !outcome.result.best)
      return { routes: fc([]), thermals: fc([]), chosen: null };
    const all = [outcome.result.best, ...outcome.result.alternatives];
    const chosen = all[selected] ?? all[0]!;
    return {
      chosen,
      routes: fc(all.map((r, i) => line(r.polyline, { selected: r === chosen, index: i }))),
      thermals: fc(
        chosen.waypoints
          .filter((w) => w.kind === 'thermal')
          .map((w) =>
            point(w, {
              time: clockTime(outcome.takeoff, w.etaS, outcome.utcOffsetSeconds),
              detail: `+${decimal(w.climbMs ?? 0, 1, lang)} m/s  ${rounded(w.arrivalAltM, 10)}–${rounded(w.departAltM, 10)} m`,
            }),
          ),
      ),
    };
  }, [outcome, selected, lang]);

  // Sources and layers, added once and drawn above the forecast.
  useEffect(() => {
    if (map.getSource(TASK)) return;
    for (const id of [TASK, ROUTES, WPTS]) map.addSource(id, { type: 'geojson', data: fc([]) });
    const paint = themePaint(useUiStore.getState().theme);
    const round = { 'line-cap': 'round', 'line-join': 'round' } as const;
    const other = ['!', ['get', 'selected']] as ['!', ['get', string]];
    const best = ['get', 'selected'] as ['get', string];
    const add = (layer: AddLayerObject) => map.addLayer(layer, below(map, SITES_BOTTOM_LAYER));
    add({
      id: LAYERS.taskLine,
      type: 'line',
      source: TASK,
      filter: ['==', ['geometry-type'], 'LineString'],
      layout: round,
      paint: { ...paint[LAYERS.taskLine], 'line-width': 2, 'line-dasharray': [0.1, 2.4] },
    });
    add({
      id: LAYERS.altCasing,
      type: 'line',
      source: ROUTES,
      filter: other,
      layout: round,
      paint: { ...paint[LAYERS.altCasing], 'line-width': 6, 'line-opacity': 0.8 },
    });
    add({
      id: LAYERS.alt,
      type: 'line',
      source: ROUTES,
      filter: other,
      layout: round,
      paint: { ...paint[LAYERS.alt], 'line-width': 3 },
    });
    add({
      id: LAYERS.bestCasing,
      type: 'line',
      source: ROUTES,
      filter: best,
      layout: round,
      paint: { ...paint[LAYERS.bestCasing], 'line-width': 8, 'line-opacity': 0.9 },
    });
    add({
      id: LAYERS.best,
      type: 'line',
      source: ROUTES,
      filter: best,
      layout: round,
      paint: { ...paint[LAYERS.best], 'line-width': 4 },
    });
    // Wide and invisible: alternatives can be tapped on the map.
    add({
      id: LAYERS.altHit,
      type: 'line',
      source: ROUTES,
      filter: other,
      paint: { 'line-width': 26, 'line-opacity': 0 },
    });
    add({
      id: LAYERS.wpts,
      type: 'circle',
      source: WPTS,
      paint: { ...paint[LAYERS.wpts], 'circle-radius': 6, 'circle-stroke-width': 2.5 },
    });
    add({
      id: LAYERS.wptLabels,
      type: 'symbol',
      source: WPTS,
      layout: {
        // Zoomed out there is room for the time only; the panel has the rest.
        'text-field': [
          'step',
          ['zoom'],
          ['get', 'time'],
          9,
          [
            'format',
            ['get', 'time'],
            { 'text-font': ['literal', MAP_FONT_STRONG] },
            '\n',
            {},
            ['get', 'detail'],
            { 'font-scale': 0.86, 'text-font': ['literal', MAP_FONT] },
          ],
        ],
        'text-max-width': 24,
        'text-font': MAP_FONT_STRONG,
        'text-size': 13,
        'text-line-height': 1.25,
        'text-variable-anchor': ['left', 'right', 'top', 'bottom'],
        'text-radial-offset': 0.95,
        'text-justify': 'auto',
        'text-padding': 4,
      },
      paint: overlayLabelPaint(useUiStore.getState().theme, 'neutral'),
    });
    map.addLayer({
      id: LAYERS.taskPts,
      type: 'symbol',
      source: TASK,
      filter: ['==', ['geometry-type'], 'Point'],
      layout: {
        'icon-image': ['get', 'mark'],
        'icon-allow-overlap': true,
        'icon-ignore-placement': false,
        // The launch stays on top where points meet.
        'symbol-sort-key': ['get', 'rank'],
      },
    });
  }, [map]);

  useEffect(() => {
    for (const [id, paint] of Object.entries(themePaint(theme)))
      if (map.getLayer(id))
        for (const [k, v] of Object.entries(paint))
          map.setPaintProperty(id, k as never, v as never);
  }, [map, theme]);

  useEffect(() => {
    (map.getSource(TASK) as GeoJSONSource | undefined)?.setData(task);
  }, [map, task]);

  useEffect(() => {
    (map.getSource(ROUTES) as GeoJSONSource | undefined)?.setData(routes);
    (map.getSource(WPTS) as GeoJSONSource | undefined)?.setData(thermals);
    // With a route on the map the straight legs of the task step back.
    if (map.getLayer(LAYERS.taskLine))
      map.setPaintProperty(LAYERS.taskLine, 'line-opacity', chosen ? 0.45 : 0.95);
  }, [map, routes, thermals, chosen]);

  // The plan is drawn only on the Plan tab.
  useEffect(() => {
    const vis = tab === 'plan' ? 'visible' : 'none';
    for (const id of Object.values(LAYERS))
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis);
  }, [map, tab]);

  // Tapping an alternative chooses it.
  useEffect(() => {
    const choosing = () =>
      useUiStore.getState().tab === 'plan' && usePlanStore.getState().view === 'route';
    const onClick = (e: MapLayerMouseEvent) => {
      const index: unknown = e.features?.[0]?.properties.index;
      if (choosing() && typeof index === 'number') usePlanStore.getState().select(index);
    };
    const enter = () => choosing() && (map.getCanvas().style.cursor = 'pointer');
    const leave = () => (map.getCanvas().style.cursor = '');
    map.on('click', LAYERS.altHit, onClick);
    map.on('mouseenter', LAYERS.altHit, enter);
    map.on('mouseleave', LAYERS.altHit, leave);
    return () => {
      map.off('click', LAYERS.altHit, onClick);
      map.off('mouseenter', LAYERS.altHit, enter);
      map.off('mouseleave', LAYERS.altHit, leave);
    };
  }, [map]);

  useEffect(() => {
    if (!fit) return;
    const [w, s, e, n] = fit.bbox;
    map.fitBounds([w, s, e, n], {
      padding: insetPadding(useMapStore.getState().inset, 24),
      duration: 600,
    });
  }, [map, fit]);

  // A new route that runs out of the uncovered part of the map is brought into it.
  useEffect(() => {
    if (view !== 'route' || !chosen) return;
    // The panel and the chart take their final size first.
    const id = setTimeout(() => {
      const { clientWidth, clientHeight } = map.getContainer();
      const covered = useMapStore.getState().inset;
      // On narrow maps the buttons at the right edge are in the way too.
      const inset = clientWidth < 700 ? { ...covered, right: covered.right + 60 } : covered;
      const hidden = chosen.polyline.some((c) => {
        const { x, y } = map.project(c);
        return (
          x < inset.left + 8 ||
          y < inset.top + 8 ||
          x > clientWidth - inset.right - 8 ||
          y > clientHeight - inset.bottom - 8
        );
      });
      if (!hidden) return;
      const lons = chosen.polyline.map((c) => c[0]);
      const lats = chosen.polyline.map((c) => c[1]);
      map.fitBounds([Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)], {
        padding: insetPadding(inset, 36),
        maxZoom: map.getZoom(),
        duration: 700,
      });
    }, 80);
    return () => clearTimeout(id);
  }, [map, chosen, view]);

  return null;
}
