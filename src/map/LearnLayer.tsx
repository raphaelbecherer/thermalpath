import { useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  AddLayerObject,
  ExpressionSpecification,
  GeoJSONSource,
  Map as MlMap,
  MapMouseEvent,
} from 'maplibre-gl';
import type { Feature, FeatureCollection, Geometry, LineString, Point } from 'geojson';
import { signed } from '../lib/format';
import { CLIMB_STOPS, climbSegments, type TrackPoint } from '../lib/igc';
import { activeMark, useLearnStore, type LearnMark } from '../store/learnStore';
import { insetOffset, insetPadding, useMapStore } from '../store/mapStore';
import { useUiStore } from '../store/uiStore';
import { MAP_FONT_STRONG, overlayLabelPaint, type BasemapTheme } from './basemapStyle';
import { below, SITES_BOTTOM_LAYER } from './layerOrder';
import { ensureMissedMark, ensureThermalMark } from './learnMarks';
import { ensurePlanMark } from './planMarks';

const TRACK = 'learn-track';
const ROUTE = 'learn-route';
const MARKS = 'learn-marks';
/** Layer ids (the track's is read by the E2E test). */
const LAYERS = {
  routeCasing: 'learn-route-casing',
  route: 'learn-route-line',
  trackCasing: 'learn-track-casing',
  track: 'learn-track-line',
  missed: 'learn-missed',
  ends: 'learn-ends',
  thermals: 'learn-thermals',
};
/** Pointing this close to the track reads the flight there (px). */
const TRACK_PX = 14;

const LINES: Record<BasemapTheme, { casing: string; route: string }> = {
  dark: { casing: '#0a0e12', route: '#5ee0ff' },
  light: { casing: '#ffffff', route: '#0b7690' },
};

const trackColor = (theme: BasemapTheme): ExpressionSpecification =>
  [
    'interpolate',
    ['linear'],
    ['get', 'vario'],
    ...CLIMB_STOPS[theme].flatMap((s) => [s.at, `rgb(${s.color.join(',')})`]),
  ] as unknown as ExpressionSpecification;

/** Paint properties that differ between the themes. */
function themePaint(
  theme: BasemapTheme,
): Record<string, Record<string, string | number | ExpressionSpecification>> {
  const c = LINES[theme];
  return {
    [LAYERS.routeCasing]: { 'line-color': c.casing },
    [LAYERS.route]: { 'line-color': c.route },
    [LAYERS.trackCasing]: { 'line-color': c.casing },
    [LAYERS.track]: { 'line-color': trackColor(theme) },
    [LAYERS.thermals]: overlayLabelPaint(theme),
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

function addLayers(map: MlMap, theme: BasemapTheme) {
  // The track comes in short pieces, one per climb rate. Simplified for zoomed-out views, as
  // sources are by default, they would be dropped as too small to see.
  map.addSource(TRACK, { type: 'geojson', data: fc([]), tolerance: 0 });
  for (const id of [ROUTE, MARKS]) map.addSource(id, { type: 'geojson', data: fc([]) });
  const paint = themePaint(theme);
  const round = { 'line-cap': 'round', 'line-join': 'round' } as const;
  const add = (layer: AddLayerObject) => map.addLayer(layer, below(map, SITES_BOTTOM_LAYER));
  add({
    id: LAYERS.routeCasing,
    type: 'line',
    source: ROUTE,
    layout: round,
    paint: { ...paint[LAYERS.routeCasing], 'line-width': 6.5, 'line-opacity': 0.75 },
  });
  add({
    id: LAYERS.route,
    type: 'line',
    source: ROUTE,
    layout: round,
    paint: { ...paint[LAYERS.route], 'line-width': 2.5, 'line-dasharray': [1.4, 2.2] },
  });
  add({
    id: LAYERS.trackCasing,
    type: 'line',
    source: TRACK,
    layout: round,
    paint: {
      ...paint[LAYERS.trackCasing],
      'line-width': ['interpolate', ['linear'], ['zoom'], 8, 4.5, 12, 6.5],
      'line-opacity': 0.85,
    },
  });
  add({
    id: LAYERS.track,
    type: 'line',
    source: TRACK,
    layout: round,
    paint: {
      ...paint[LAYERS.track],
      'line-width': ['interpolate', ['linear'], ['zoom'], 8, 2.25, 12, 3.5],
    },
  });
  const symbol = (id: string, kind: string, layout: object = {}, more: object = {}) =>
    map.addLayer({
      id,
      type: 'symbol',
      source: MARKS,
      filter: ['==', ['get', 'kind'], kind],
      layout: {
        'icon-image': ['get', 'mark'],
        'icon-allow-overlap': true,
        'symbol-sort-key': ['get', 'rank'],
        ...layout,
      },
      ...more,
    } as AddLayerObject);
  // Where there is no room for all missed thermals, the best ones are shown.
  symbol(LAYERS.missed, 'missed', { 'icon-allow-overlap': false, 'icon-padding': 1 });
  symbol(LAYERS.ends, 'end');
  symbol(
    LAYERS.thermals,
    'thermal',
    {
      // Zoomed in there is room for the climb beside the number.
      'text-field': ['step', ['zoom'], '', 10.2, ['get', 'climb']],
      'text-font': MAP_FONT_STRONG,
      'text-size': 12,
      'text-variable-anchor': ['left', 'right', 'top', 'bottom'],
      'text-radial-offset': ['case', ['get', 'active'], 1.85, 1.45],
      'text-justify': 'auto',
      'text-optional': true,
    },
    { paint: paint[LAYERS.thermals] },
  );
}

/** The flight on the map: its track by climb rate, its thermals, and what it left out. */
export function LearnLayer({ map }: { map: MlMap }) {
  const lang = useTranslation().i18n.language;
  const active = useUiStore((s) => s.tab === 'learn');
  const theme = useUiStore((s) => s.theme);
  const analysis = useLearnStore((s) => s.analysis);
  const missed = useLearnStore((s) => s.result?.missed);
  const suggested = useLearnStore((s) => s.result?.plan?.best);
  const thermal = useLearnStore(activeMark('thermal'));
  const flownPast = useLearnStore(activeMark('missed'));
  const layers = useLearnStore((s) => s.layers);
  const focus = useLearnStore((s) => s.focus);
  const fit = useLearnStore((s) => s.fit);

  useEffect(() => {
    if (!map.getSource(TRACK)) addLayers(map, useUiStore.getState().theme);
  }, [map]);

  useEffect(() => {
    for (const [id, paint] of Object.entries(themePaint(theme)))
      if (map.getLayer(id))
        for (const [k, v] of Object.entries(paint))
          map.setPaintProperty(id, k as never, v as never);
  }, [map, theme]);

  const track = useMemo(() => {
    if (!analysis) return fc([]);
    const { takeoffIndex, landingIndex } = analysis.stats;
    return fc(
      climbSegments(analysis.points, takeoffIndex, landingIndex).map((s) =>
        line(s.coords, { vario: Math.round(s.vario * 10) / 10 }),
      ),
    );
  }, [analysis]);

  useEffect(() => {
    (map.getSource(TRACK) as GeoJSONSource | undefined)?.setData(track);
  }, [map, track]);

  useEffect(() => {
    (map.getSource(ROUTE) as GeoJSONSource | undefined)?.setData(
      fc(suggested ? [line(suggested.polyline)] : []),
    );
  }, [map, suggested]);

  useEffect(() => {
    if (!analysis) {
      (map.getSource(MARKS) as GeoJSONSource | undefined)?.setData(fc([]));
      return;
    }
    const { takeoff, landing } = analysis.stats;
    (map.getSource(MARKS) as GeoJSONSource | undefined)?.setData(
      fc([
        ...(missed ?? []).map((m, i) => {
          const active = i === flownPast;
          return point(m, {
            // The one pointed out joins the thermals on top, or it might not be shown.
            kind: active ? 'thermal' : 'missed',
            of: 'missed',
            i,
            active,
            climb: '',
            mark: ensureMissedMark(map, i, m.score, active, theme),
            rank: active ? 1000 : i,
          });
        }),
        point(landing, { kind: 'end', mark: ensurePlanMark(map, 'goal', theme), rank: 0 }),
        point(takeoff, { kind: 'end', mark: ensurePlanMark(map, 'launch', theme), rank: 1 }),
        ...analysis.thermals.map((th) => {
          const active = th.id === thermal;
          return point(th, {
            kind: 'thermal',
            of: 'thermal',
            i: th.id,
            active,
            climb: `${signed(th.avgClimb, 1, lang)} m/s`,
            mark: ensureThermalMark(map, th.id + 1, th.avgClimb, active, theme),
            // Where marks meet: the one pointed out on top, then the best climbs.
            rank: active ? 1000 : th.avgClimb,
          });
        }),
      ]),
    );
  }, [map, analysis, missed, thermal, flownPast, theme, lang]);

  useEffect(() => {
    const show = (id: string, on: boolean) => {
      if (map.getLayer(id))
        map.setLayoutProperty(id, 'visibility', active && on ? 'visible' : 'none');
    };
    for (const id of [LAYERS.trackCasing, LAYERS.track, LAYERS.thermals, LAYERS.ends])
      show(id, layers.track);
    for (const id of [LAYERS.routeCasing, LAYERS.route]) show(id, layers.route);
    show(LAYERS.missed, layers.missed);
  }, [map, active, layers]);

  // Pointing at the track shows that moment in the altitude chart, pointing at a mark names it.
  useEffect(() => {
    if (!active) return;
    const { setProbe } = useMapStore.getState();
    const { setHover } = useLearnStore.getState();
    const mouse = window.matchMedia('(hover: hover)').matches;
    let probing = false;
    const markAt = (e: MapMouseEvent): LearnMark | null => {
      const layers = [LAYERS.thermals, LAYERS.missed].filter((id) => map.getLayer(id));
      const p = map.queryRenderedFeatures(e.point, { layers })[0]?.properties;
      return p ? { kind: p.of as LearnMark['kind'], i: Number(p.i) } : null;
    };
    const probe = (e: MapMouseEvent | null) => {
      const { profile, analysis: a, layers: l } = useLearnStore.getState();
      let nearest = TRACK_PX;
      let found: TrackPoint | null = null;
      for (const p of (e && l.track && profile?.points) || []) {
        const { x, y } = map.project([p.lon, p.lat]);
        const d = Math.hypot(x - e!.point.x, y - e!.point.y);
        if (d < nearest) {
          nearest = d;
          found = p;
        }
      }
      if (found && a) {
        const at = (found.time - a.stats.takeoff.time) / 1000;
        setProbe({ lat: found.lat, lon: found.lon, at });
      } else if (probing) setProbe(null);
      probing = found !== null;
    };
    const onMove = (e: MapMouseEvent) => {
      const mark = markAt(e);
      map.getCanvas().style.cursor = mark ? 'pointer' : '';
      setHover(mark);
      probe(mark ? null : e);
    };
    const onLeave = () => {
      setHover(null);
      probe(null);
    };
    const onClick = (e: MapMouseEvent) => {
      const mark = markAt(e);
      if (!mark) return probe(e);
      const { selected, select, showFlight } = useLearnStore.getState();
      if (selected?.kind === mark.kind && selected.i === mark.i) showFlight();
      else select(mark);
    };
    map.on('click', onClick);
    if (mouse) {
      map.on('mousemove', onMove);
      map.on('mouseout', onLeave);
    }
    return () => {
      map.off('click', onClick);
      map.off('mousemove', onMove);
      map.off('mouseout', onLeave);
      map.getCanvas().style.cursor = '';
      onLeave();
    };
  }, [map, active]);

  // The whole flight, beside whatever covers the map.
  const fitted = useRef(0);
  useEffect(() => {
    if (!fit || !active) return;
    const [w, s, e, n] = fit.bbox;
    const b = map.getBounds();
    const inView = b.getWest() < e && b.getEast() > w && b.getSouth() < n && b.getNorth() > s;
    // Coming back to the tab, the view stays as it was left if the flight is in it.
    if (fitted.current === fit.seq && inView) return;
    fitted.current = fit.seq;
    const run = () => {
      const covered = useMapStore.getState().inset;
      const narrow = map.getContainer().clientWidth < 700;
      // On narrow maps the buttons at the right edge are in the way too.
      const inset = narrow ? { ...covered, right: covered.right + 60 } : covered;
      map.fitBounds([w, s, e, n], {
        padding: insetPadding(inset, narrow ? 20 : 36),
        maxZoom: 13,
        duration: 600,
      });
    };
    // The panel and the chart take their final size first; the chart may still be loading.
    let id = setTimeout(run, 80);
    const unsubscribe = useMapStore.subscribe((now, before) => {
      if (now.inset === before.inset) return;
      clearTimeout(id);
      id = setTimeout(run, 80);
    });
    const settle = () => {
      unsubscribe();
      map.off('dragstart', settle);
      map.off('zoomstart', onZoom);
    };
    // Moving the map oneself ends it.
    const onZoom = (ev: { originalEvent?: unknown }) => ev.originalEvent && settle();
    map.on('dragstart', settle);
    map.on('zoomstart', onZoom);
    const done = setTimeout(settle, 2500);
    return () => {
      clearTimeout(id);
      clearTimeout(done);
      settle();
    };
  }, [map, fit, active]);

  useEffect(() => {
    if (!focus) return;
    map.flyTo({
      center: [focus.lon, focus.lat],
      zoom: Math.max(map.getZoom(), 12),
      offset: insetOffset(useMapStore.getState().inset),
      duration: 600,
    });
  }, [map, focus]);

  return null;
}
