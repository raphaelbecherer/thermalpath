import type { GeoJSONSource, ImageSource, Map as MlMap } from 'maplibre-gl';
import {
  CEILING_STOPS,
  CLOUD_STOPS,
  WIND_BANDS,
  bilinear,
  ceilingSlice,
  gridBBox,
  rampColor,
  renderRaster,
  slice,
  windPoints,
  type ForecastGrid,
  type WindLevel,
} from '../lib/forecast';
import { config } from '../config';
import {
  DEFAULT_HEATMAP,
  DEFAULT_SCORE_CONFIG,
  computeScoreGrid,
  renderScoreHeatmap,
  viewScoreContext,
  type HotspotProvider,
} from '../lib/scoring';
import { cellBBox, type TerrainGrid } from '../lib/terrain';

const SCORE = 'fc-score';
const CEILING = 'fc-ceiling';
const CLOUD = 'fc-cloud';
const WIND = 'fc-wind';
const ARROW = 'fc-wind-arrow';
const EMPTY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const WORLD: [[number, number], [number, number], [number, number], [number, number]] = [
  [0, 0.001],
  [0.001, 0.001],
  [0.001, 0],
  [0, 0],
];

/** First symbol layer of the base style, so overlays sit below labels. */
function firstSymbolLayer(map: MlMap): string | undefined {
  return map.getStyle().layers?.find((l) => l.type === 'symbol')?.id;
}

/** A fine streak with an open chevron head, pointing up (north); rotated downwind. */
function arrowImage(size = 48): ImageData {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.strokeStyle = '#fff';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3.2;
  const m = size / 2;
  ctx.beginPath();
  ctx.moveTo(m, size - 6);
  ctx.lineTo(m, 7);
  ctx.moveTo(m - 7, 15);
  ctx.lineTo(m, 7);
  ctx.lineTo(m + 7, 15);
  ctx.stroke();
  return ctx.getImageData(0, 0, size, size);
}

export function ensureForecastLayers(map: MlMap) {
  if (map.getSource(CEILING)) return;
  const before = firstSymbolLayer(map);
  for (const id of [CEILING, CLOUD, SCORE]) {
    map.addSource(id, { type: 'image', url: EMPTY_PNG, coordinates: WORLD });
    map.addLayer(
      {
        id,
        type: 'raster',
        source: id,
        paint: {
          'raster-opacity': id === CEILING ? 0.8 : id === CLOUD ? 0.9 : 1,
          'raster-fade-duration': 0,
          // Keep the ~500 m score cells crisp-ish when zoomed in.
          ...(id === SCORE ? { 'raster-resampling': 'linear' as const } : {}),
        },
        layout: { visibility: 'none' },
      },
      before,
    );
  }
  if (!map.hasImage(ARROW)) map.addImage(ARROW, arrowImage(), { sdf: true });
  map.addSource(WIND, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  const colorExpr: unknown[] = ['step', ['get', 'speed'], WIND_BANDS[0].color];
  for (let i = 1; i < WIND_BANDS.length; i++)
    colorExpr.push(WIND_BANDS[i - 1]!.max, WIND_BANDS[i]!.color);
  map.addLayer({
    id: WIND,
    type: 'symbol',
    source: WIND,
    layout: {
      visibility: 'none',
      'icon-image': ARROW,
      'icon-rotate': ['+', ['get', 'dir'], 180],
      'icon-rotation-alignment': 'map',
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
      'icon-size': ['interpolate', ['linear'], ['get', 'speed'], 0, 0.42, 40, 0.75],
    },
    paint: {
      // @ts-expect-error expression assembled at runtime from WIND_BANDS
      'icon-color': colorExpr,
      'icon-opacity': ['interpolate', ['linear'], ['get', 'speed'], 0, 0.45, 25, 0.8, 35, 0.95],
      'icon-halo-color': 'rgba(4,10,16,0.55)',
      'icon-halo-width': 1,
    },
  });
}

function setVisible(map: MlMap, id: string, visible: boolean) {
  map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
}

function rasterUrl(px: Uint8ClampedArray<ArrayBuffer>, width: number, height = width): string {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  c.getContext('2d')!.putImageData(new ImageData(px, width, height), 0, 0);
  return c.toDataURL('image/png');
}

function quad(bbox: readonly [number, number, number, number]) {
  const [w, s, e, n] = bbox;
  return [
    [w, n],
    [e, n],
    [e, s],
    [w, s],
  ] as [[number, number], [number, number], [number, number], [number, number]];
}

function corners(fc: ForecastGrid) {
  const [w, s, e, n] = gridBBox(fc.grid);
  return {
    bbox: [w, s, e, n] as [number, number, number, number],
    coords: [
      [w, n],
      [e, n],
      [e, s],
      [w, s],
    ] as [[number, number], [number, number], [number, number], [number, number]],
  };
}

export interface OverlayState {
  forecast: ForecastGrid | null;
  /** ICON-EU comparison grid (confidence), if loaded. */
  comparison: ForecastGrid | null;
  /** ~500 m terrain grid for the thermal score, if loaded. */
  terrain: TerrainGrid | null;
  /** Personal / KK7 hotspots for the score, if any. */
  hotspotProvider?: HotspotProvider;
  /** Fetch time of a saved forecast used offline (reduces confidence). */
  staleSince?: number | null;
  score: boolean;
  /** Time index into forecast.times, or -1 when the selected hour isn't loaded. */
  t: number;
  ceiling: boolean;
  cloud: boolean;
  wind: boolean;
  windLevel: WindLevel;
}

/** Redraw all forecast overlays. Returns the elapsed time in ms. */
export function updateForecastLayers(map: MlMap, s: OverlayState): number {
  const start = performance.now();
  ensureForecastLayers(map);
  const fc = s.forecast;
  const ok = fc !== null && s.t >= 0;
  const size = config.forecast.rasterSize;

  const scoreOk = ok && s.score && s.terrain !== null;
  if (scoreOk) {
    const terrain = s.terrain!;
    const ctx = viewScoreContext({
      forecast: fc,
      comparison: s.comparison,
      t: s.t,
      now: new Date(),
      config: DEFAULT_SCORE_CONFIG,
      hotspots: s.hotspotProvider,
      staleSince: s.staleSince,
    });
    const grid = computeScoreGrid(ctx, terrain);
    const sc = config.scoring;
    const dim = (cells: number) =>
      Math.min(sc.rasterMax, Math.max(sc.rasterMin, Math.round(cells * sc.rasterPxPerCell)));
    const width = dim(terrain.nx);
    const height = dim(terrain.ny);
    const px = renderScoreHeatmap(grid, grid.score, grid.confidence, width, height, {
      ...DEFAULT_HEATMAP,
      lowConfidence: DEFAULT_SCORE_CONFIG.confidence.lowThreshold,
    });
    (map.getSource(SCORE) as ImageSource).updateImage({
      url: rasterUrl(px, width, height),
      coordinates: quad(cellBBox(terrain)),
    });
  }
  setVisible(map, SCORE, scoreOk);

  if (ok && s.ceiling) {
    const { values } = ceilingSlice(fc, s.t);
    const { bbox, coords } = corners(fc);
    const px = renderRaster(
      bbox,
      size,
      size,
      (lat, lon) => bilinear(fc.grid, values, lat, lon),
      (x) => rampColor(CEILING_STOPS, x),
    );
    (map.getSource(CEILING) as ImageSource).updateImage({
      url: rasterUrl(px, size),
      coordinates: coords,
    });
  }
  setVisible(map, CEILING, ok && s.ceiling);

  if (ok && s.cloud) {
    const values = slice(fc, 'cloud_cover', s.t);
    if (values) {
      const { bbox, coords } = corners(fc);
      const px = renderRaster(
        bbox,
        size,
        size,
        (lat, lon) => bilinear(fc.grid, values, lat, lon),
        (x) => rampColor(CLOUD_STOPS, x),
      );
      (map.getSource(CLOUD) as ImageSource).updateImage({
        url: rasterUrl(px, size),
        coordinates: coords,
      });
    }
  }
  setVisible(map, CLOUD, ok && s.cloud);

  if (ok && s.wind) {
    const pts = windPoints(fc, s.windLevel, s.t, config.forecast.maxWindArrows);
    (map.getSource(WIND) as GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: pts.map((p) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
        properties: { speed: Math.round(p.speed), dir: Math.round(p.dirFrom) },
      })),
    });
  }
  setVisible(map, WIND, ok && s.wind);
  return performance.now() - start;
}
