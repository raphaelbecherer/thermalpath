import type {
  ExpressionSpecification,
  LayerSpecification,
  Map as MlMap,
  StyleSpecification,
} from 'maplibre-gl';
import { config } from '../config';

/**
 * ThermalPath's own base map: a quiet, terrain-first style on OpenFreeMap's OpenMapTiles
 * vector tiles plus a hillshade from the Terrarium DEM. Everything that is not terrain, water,
 * a major road or a place name is left out, so the forecast overlays carry the colour.
 *
 * Two palettes: "night" (default) and "sunlight" (high-key, for bright daylight). The theme is
 * switched with paint properties only (applyBasemapTheme), so overlay layers added by the app
 * survive a theme change.
 */

export type BasemapTheme = 'dark' | 'light';

export const BASEMAP_HILLSHADE_SOURCE = 'tp-hillshade-dem';
const OMT = 'openmaptiles';
/** The one font stack used by every map label (basemap and overlays), so one set of glyphs loads. */
export const MAP_FONT = ['Noto Sans Regular'];
const FONT = MAP_FONT;

interface Palette {
  land: string;
  landcoverWood: string;
  landcoverIce: string;
  residential: string;
  water: string;
  waterway: string;
  shadow: string;
  highlight: string;
  accent: string;
  hillshadeExaggeration: number;
  roadMajor: string;
  roadMotorway: string;
  roadMinor: string;
  rail: string;
  boundary: string;
  labelStrong: string;
  labelMid: string;
  labelSoft: string;
  labelWater: string;
  halo: string;
  peak: string;
}

export const PALETTES: Record<BasemapTheme, Palette> = {
  dark: {
    land: '#0d1821',
    landcoverWood: '#0f1c25',
    landcoverIce: '#1b2a35',
    residential: '#121f2a',
    water: '#060e16',
    waterway: '#0a1621',
    shadow: '#02070c',
    highlight: '#3b5466',
    accent: '#0a141c',
    hillshadeExaggeration: 0.55,
    roadMajor: '#22313d',
    roadMotorway: '#2c3d4b',
    roadMinor: '#18252f',
    rail: '#1d2a34',
    boundary: '#4a6274',
    labelStrong: '#d7e0e6',
    labelMid: '#97a8b4',
    labelSoft: '#6f8290',
    labelWater: '#5f7f97',
    halo: '#0b141c',
    peak: '#8ea1ae',
  },
  light: {
    land: '#eef0ec',
    landcoverWood: '#e3e8df',
    landcoverIce: '#f6f8f9',
    residential: '#e6e7e3',
    water: '#bcd3e2',
    waterway: '#a9c5d8',
    shadow: '#55606a',
    highlight: '#ffffff',
    accent: '#8a949c',
    hillshadeExaggeration: 0.45,
    roadMajor: '#ffffff',
    roadMotorway: '#ffffff',
    roadMinor: '#f7f7f5',
    rail: '#c9cdd0',
    boundary: '#8c99a3',
    labelStrong: '#17232d',
    labelMid: '#3b4954',
    labelSoft: '#5d6a74',
    labelWater: '#3f6a88',
    halo: '#f4f5f2',
    peak: '#3b4954',
  },
};

const zoomInterp = (stops: Array<[number, number]>): ExpressionSpecification => [
  'interpolate',
  ['exponential', 1.5],
  ['zoom'],
  ...stops.flat(),
];

/** Layer id → paint properties that depend on the palette (used for theme switching). */
function themedPaint(p: Palette): Record<string, Record<string, unknown>> {
  return {
    'tp-background': { 'background-color': p.land },
    'tp-wood': { 'fill-color': p.landcoverWood },
    'tp-ice': { 'fill-color': p.landcoverIce },
    'tp-residential': { 'fill-color': p.residential },
    'tp-hillshade': {
      'hillshade-shadow-color': p.shadow,
      'hillshade-highlight-color': p.highlight,
      'hillshade-accent-color': p.accent,
      'hillshade-exaggeration': p.hillshadeExaggeration,
    },
    'tp-water': { 'fill-color': p.water },
    'tp-waterway': { 'line-color': p.waterway },
    'tp-rail': { 'line-color': p.rail },
    'tp-road-minor': { 'line-color': p.roadMinor },
    'tp-road-major': { 'line-color': p.roadMajor },
    'tp-road-motorway': { 'line-color': p.roadMotorway },
    'tp-boundary-country': { 'line-color': p.boundary },
    'tp-boundary-state': { 'line-color': p.boundary },
    'tp-water-name': { 'text-color': p.labelWater, 'text-halo-color': p.halo },
    'tp-peak': { 'text-color': p.peak, 'text-halo-color': p.halo },
    'tp-place-village': { 'text-color': p.labelSoft, 'text-halo-color': p.halo },
    'tp-place-town': { 'text-color': p.labelMid, 'text-halo-color': p.halo },
    'tp-place-city': { 'text-color': p.labelStrong, 'text-halo-color': p.halo },
    'tp-place-country': { 'text-color': p.labelMid, 'text-halo-color': p.halo },
  };
}

function layers(p: Palette): LayerSpecification[] {
  return layerList(p) as unknown as LayerSpecification[];
}

function layerList(p: Palette): Array<Record<string, unknown>> {
  const paint = themedPaint(p);
  const pp = (id: string) => paint[id] as Record<string, unknown>;
  return [
    { id: 'tp-background', type: 'background', paint: pp('tp-background') },
    {
      id: 'tp-wood',
      type: 'fill',
      source: OMT,
      'source-layer': 'landcover',
      filter: ['==', ['get', 'class'], 'wood'],
      paint: { ...pp('tp-wood'), 'fill-opacity': 0.9 },
    },
    {
      id: 'tp-ice',
      type: 'fill',
      source: OMT,
      'source-layer': 'landcover',
      filter: ['in', ['get', 'class'], ['literal', ['ice', 'glacier']]],
      paint: { ...pp('tp-ice'), 'fill-opacity': 0.8 },
    },
    {
      id: 'tp-residential',
      type: 'fill',
      source: OMT,
      'source-layer': 'landuse',
      filter: ['in', ['get', 'class'], ['literal', ['residential', 'suburb', 'neighbourhood']]],
      minzoom: 9,
      paint: { ...pp('tp-residential'), 'fill-opacity': 0.7 },
    },
    {
      id: 'tp-hillshade',
      type: 'hillshade',
      source: BASEMAP_HILLSHADE_SOURCE,
      paint: { ...pp('tp-hillshade'), 'hillshade-illumination-direction': 315 },
    },
    {
      id: 'tp-water',
      type: 'fill',
      source: OMT,
      'source-layer': 'water',
      paint: pp('tp-water'),
    },
    {
      id: 'tp-waterway',
      type: 'line',
      source: OMT,
      'source-layer': 'waterway',
      minzoom: 8,
      filter: ['in', ['get', 'class'], ['literal', ['river', 'canal']]],
      paint: {
        ...pp('tp-waterway'),
        'line-width': zoomInterp([
          [8, 0.6],
          [14, 2.5],
        ]),
      },
    },
    {
      id: 'tp-rail',
      type: 'line',
      source: OMT,
      'source-layer': 'transportation',
      minzoom: 10,
      filter: ['==', ['get', 'class'], 'rail'],
      paint: { ...pp('tp-rail'), 'line-width': 0.8, 'line-dasharray': [3, 3] },
    },
    {
      id: 'tp-road-minor',
      type: 'line',
      source: OMT,
      'source-layer': 'transportation',
      minzoom: 11,
      filter: ['in', ['get', 'class'], ['literal', ['minor', 'tertiary', 'service']]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        ...pp('tp-road-minor'),
        'line-width': zoomInterp([
          [11, 0.4],
          [15, 3],
        ]),
      },
    },
    {
      id: 'tp-road-major',
      type: 'line',
      source: OMT,
      'source-layer': 'transportation',
      minzoom: 7,
      filter: ['in', ['get', 'class'], ['literal', ['primary', 'secondary', 'trunk']]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        ...pp('tp-road-major'),
        'line-width': zoomInterp([
          [7, 0.4],
          [15, 5],
        ]),
      },
    },
    {
      id: 'tp-road-motorway',
      type: 'line',
      source: OMT,
      'source-layer': 'transportation',
      minzoom: 5,
      filter: ['==', ['get', 'class'], 'motorway'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        ...pp('tp-road-motorway'),
        'line-width': zoomInterp([
          [5, 0.5],
          [15, 6],
        ]),
      },
    },
    {
      id: 'tp-boundary-state',
      type: 'line',
      source: OMT,
      'source-layer': 'boundary',
      filter: ['all', ['==', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]],
      minzoom: 6,
      paint: {
        ...pp('tp-boundary-state'),
        'line-width': 0.6,
        'line-opacity': 0.35,
        'line-dasharray': [2, 3],
      },
    },
    {
      id: 'tp-boundary-country',
      type: 'line',
      source: OMT,
      'source-layer': 'boundary',
      filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
      paint: {
        ...pp('tp-boundary-country'),
        'line-width': zoomInterp([
          [4, 0.6],
          [12, 1.6],
        ]),
        'line-opacity': 0.7,
      },
    },
    {
      id: 'tp-water-name',
      type: 'symbol',
      source: OMT,
      'source-layer': 'water_name',
      minzoom: 9,
      layout: {
        'text-field': ['get', 'name'],
        'text-font': FONT,
        'text-size': 11,
        'text-letter-spacing': 0.08,
        'symbol-placement': 'point',
      },
      paint: { ...pp('tp-water-name'), 'text-halo-width': 1 },
    },
    {
      id: 'tp-peak',
      type: 'symbol',
      source: OMT,
      'source-layer': 'mountain_peak',
      minzoom: 10,
      filter: ['has', 'ele'],
      layout: {
        'text-field': [
          'format',
          ['get', 'name'],
          {},
          '\n',
          {},
          ['concat', ['to-string', ['get', 'ele']], ' m'],
          { 'font-scale': 0.85 },
        ],
        'text-font': FONT,
        'text-size': 10.5,
        'text-anchor': 'top',
        'text-offset': [0, 0.4],
        'text-max-width': 8,
      },
      paint: { ...pp('tp-peak'), 'text-halo-width': 1.2 },
    },
    {
      id: 'tp-place-village',
      type: 'symbol',
      source: OMT,
      'source-layer': 'place',
      minzoom: 10.5,
      filter: ['in', ['get', 'class'], ['literal', ['village', 'hamlet']]],
      layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 11 },
      paint: { ...pp('tp-place-village'), 'text-halo-width': 1.2 },
    },
    {
      id: 'tp-place-town',
      type: 'symbol',
      source: OMT,
      'source-layer': 'place',
      minzoom: 8,
      filter: ['==', ['get', 'class'], 'town'],
      layout: {
        'text-field': ['get', 'name'],
        'text-font': FONT,
        'text-size': zoomInterp([
          [8, 11],
          [13, 14],
        ]),
      },
      paint: { ...pp('tp-place-town'), 'text-halo-width': 1.4 },
    },
    {
      id: 'tp-place-city',
      type: 'symbol',
      source: OMT,
      'source-layer': 'place',
      minzoom: 5,
      filter: ['==', ['get', 'class'], 'city'],
      layout: {
        'text-field': ['get', 'name'],
        'text-font': FONT,
        'text-size': zoomInterp([
          [5, 12],
          [12, 17],
        ]),
        'text-letter-spacing': 0.02,
      },
      paint: { ...pp('tp-place-city'), 'text-halo-width': 1.6 },
    },
    {
      id: 'tp-place-country',
      type: 'symbol',
      source: OMT,
      'source-layer': 'place',
      maxzoom: 9,
      filter: ['==', ['get', 'class'], 'country'],
      layout: {
        'text-field': ['upcase', ['get', 'name']],
        'text-font': FONT,
        'text-size': 12,
        'text-letter-spacing': 0.3,
      },
      paint: { ...pp('tp-place-country'), 'text-halo-width': 1.4 },
    },
  ];
}

export function buildBasemapStyle(theme: BasemapTheme = 'dark'): StyleSpecification {
  const o = config.map.openFreeMapOrigin;
  return {
    version: 8,
    name: 'ThermalPath',
    glyphs: `${o}/fonts/{fontstack}/{range}.pbf`,
    sources: {
      [OMT]: {
        type: 'vector',
        url: config.map.vectorTilesUrl,
        attribution:
          '<a href="https://openfreemap.org">OpenFreeMap</a> © <a href="https://openmaptiles.org">OpenMapTiles</a> Data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      },
      [BASEMAP_HILLSHADE_SOURCE]: {
        type: 'raster-dem',
        tiles: [config.terrain.terrariumTilesUrl],
        encoding: 'terrarium',
        tileSize: 256,
        maxzoom: config.terrain.maxZoom,
        attribution: 'Terrain: Mapzen / AWS Terrain Tiles',
      },
    },
    layers: layers(PALETTES[theme]),
  };
}

/** Switch the base map palette in place (overlay layers are kept). */
export function applyBasemapTheme(map: MlMap, theme: BasemapTheme): void {
  const paint = themedPaint(PALETTES[theme]);
  for (const [id, props] of Object.entries(paint)) {
    if (!map.getLayer(id)) continue;
    for (const [k, v] of Object.entries(props)) map.setPaintProperty(id, k as never, v as never);
  }
  for (const [id, kind] of Object.entries(OVERLAY_LABEL_LAYERS)) {
    if (!map.getLayer(id)) continue;
    for (const [k, v] of Object.entries(overlayLabelPaint(theme, kind)))
      map.setPaintProperty(id, k as never, v as never);
  }
}

/** Overlay labels (sites, plan, learn): text and halo that read on the current basemap. */
export type OverlayLabelKind = 'neutral' | 'thermal' | 'missed';
const OVERLAY_LABELS: Record<BasemapTheme, Record<OverlayLabelKind, string> & { halo: string }> = {
  dark: { neutral: '#e8eef2', thermal: '#ffc49b', missed: '#9ee8f7', halo: 'rgba(7,13,19,0.9)' },
  light: {
    neutral: '#0c1a25',
    thermal: '#7c2d12',
    missed: '#155e75',
    halo: 'rgba(255,255,255,0.92)',
  },
};
const OVERLAY_LABEL_LAYERS: Record<string, OverlayLabelKind> = {
  'sites-label': 'neutral',
  'plan-wpt-labels': 'neutral',
  'learn-thermal-labels': 'thermal',
  'learn-missed-labels': 'missed',
};

export function overlayLabelPaint(theme: BasemapTheme, kind: OverlayLabelKind) {
  const p = OVERLAY_LABELS[theme];
  return { 'text-color': p[kind], 'text-halo-color': p.halo, 'text-halo-width': 1.4 };
}

/** The id of the first basemap label layer: overlays insert below it so labels stay on top. */
export const BASEMAP_FIRST_LABEL_LAYER = 'tp-water-name';
