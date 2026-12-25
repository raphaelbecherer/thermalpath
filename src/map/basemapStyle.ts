import type {
  ExpressionSpecification,
  LayerSpecification,
  Map as MlMap,
  SkySpecification,
  StyleSpecification,
} from 'maplibre-gl';
import { config } from '../config';

/**
 * ThermalPath's own base map: a terrain-first relief in the tradition of Swiss topographic
 * maps, on OpenFreeMap's OpenMapTiles vector tiles and the Terrarium DEM. Elevation tints lie
 * at the bottom, the hillshade above them, and only water, major roads, borders, peaks and
 * place names on top.
 *
 * The thermal heat goes *between* the tints and the hillshade (BASEMAP_HILLSHADE_LAYER), so
 * ridges and valleys stay sculpted under the colour instead of being painted over.
 *
 * Two palettes: "night" (default) and "sunlight" (high-key, for bright daylight). The theme is
 * switched with paint properties only (applyBasemapTheme), so overlay layers added by the app
 * survive a theme change.
 */

export type BasemapTheme = 'dark' | 'light';

export const BASEMAP_HILLSHADE_SOURCE = 'tp-hillshade-dem';
/** Overlays that should read as part of the terrain go below this layer. */
export const BASEMAP_HILLSHADE_LAYER = 'tp-hillshade';
/** The first label layer: overlays that cover the map go below it so labels stay on top. */
export const BASEMAP_FIRST_LABEL_LAYER = 'tp-water-name';
const OMT = 'openmaptiles';

/**
 * Map labels are drawn from the app's own font (`@font-face` rules in index.css), not from
 * glyph files on a server: MapLibre reads the weight from the family name. That keeps the map
 * in the brand typeface, works offline and saves the glyph downloads.
 */
export const MAP_FONT = ['TP Map Medium'];
export const MAP_FONT_STRONG = ['TP Map Semibold'];
const FONT_REGULAR = ['TP Map Regular'];
/** Labels are rasterised with the font's tight display cut; small sizes need some air (em). */
const TRACKING = 0.025;

interface Palette {
  land: string;
  /** Elevation tints: [metres, colour]. */
  relief: Array<[number, string]>;
  wood: string;
  woodOpacity: number;
  ice: string;
  residential: string;
  water: string;
  waterway: string;
  shadow: string[];
  highlight: string[];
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
    land: '#10171c',
    relief: [
      [0, '#0f161b'],
      [400, '#131b21'],
      [800, '#19232a'],
      [1300, '#222d35'],
      [1900, '#313d46'],
      [2400, '#45525c'],
      [3000, '#64727d'],
      [3800, '#93a1ab'],
    ],
    wood: '#0f1f1d',
    woodOpacity: 0.35,
    ice: '#aebdc8',
    residential: '#2a353e',
    water: '#0c2c42',
    waterway: '#164058',
    shadow: ['rgba(1,5,9,0.62)', 'rgba(1,5,9,0.5)', 'rgba(1,5,9,0.3)', 'rgba(1,5,9,0.2)'],
    highlight: [
      'rgba(196,220,240,0.2)',
      'rgba(196,220,240,0.26)',
      'rgba(196,220,240,0.1)',
      'rgba(196,220,240,0.05)',
    ],
    hillshadeExaggeration: 0.5,
    roadMajor: 'rgba(168,190,206,0.2)',
    roadMotorway: 'rgba(178,200,216,0.34)',
    roadMinor: 'rgba(160,182,198,0.13)',
    rail: 'rgba(160,182,198,0.18)',
    boundary: '#8fa6b8',
    labelStrong: '#f1f5f8',
    labelMid: '#c3cfd8',
    labelSoft: '#9fb0bc',
    labelWater: '#7fb3d3',
    halo: 'rgba(10,16,21,0.88)',
    peak: '#d5dee5',
  },
  light: {
    land: '#e8ece0',
    relief: [
      [0, '#dde6d6'],
      [400, '#e4ebdc'],
      [800, '#ebeddf'],
      [1300, '#eeeadd'],
      [1900, '#ece5da'],
      [2400, '#efebe5'],
      [3000, '#fafaf8'],
      [3800, '#ffffff'],
    ],
    wood: '#b9cdae',
    woodOpacity: 0.32,
    ice: '#ffffff',
    residential: '#dcdad3',
    water: '#9cc9e6',
    waterway: '#8bbddd',
    shadow: [
      'rgba(62,76,104,0.4)',
      'rgba(62,76,104,0.36)',
      'rgba(62,76,104,0.18)',
      'rgba(62,76,104,0.1)',
    ],
    highlight: [
      'rgba(255,253,244,0.5)',
      'rgba(255,253,244,0.6)',
      'rgba(255,253,244,0.3)',
      'rgba(255,253,244,0.2)',
    ],
    hillshadeExaggeration: 0.5,
    roadMajor: 'rgba(255,255,255,0.85)',
    roadMotorway: '#ffffff',
    roadMinor: 'rgba(255,255,255,0.6)',
    rail: 'rgba(96,108,118,0.35)',
    boundary: '#6d7b86',
    labelStrong: '#101a22',
    labelMid: '#2f3d48',
    labelSoft: '#4b5a65',
    labelWater: '#1f658f',
    halo: 'rgba(255,255,252,0.9)',
    peak: '#3a4752',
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
    'tp-relief': {
      'color-relief-color': ['interpolate', ['linear'], ['elevation'], ...p.relief.flat()],
    },
    'tp-wood': { 'fill-color': p.wood, 'fill-opacity': p.woodOpacity },
    'tp-ice': { 'fill-color': p.ice },
    'tp-residential': { 'fill-color': p.residential },
    [BASEMAP_HILLSHADE_LAYER]: {
      'hillshade-shadow-color': p.shadow,
      'hillshade-highlight-color': p.highlight,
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
    'tp-peak': {
      'text-color': p.peak,
      'text-halo-color': p.halo,
      'icon-color': p.peak,
      'icon-halo-color': p.halo,
    },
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
  const line = { 'line-cap': 'round', 'line-join': 'round' };
  const transport = (classes: string[]) => ['in', ['get', 'class'], ['literal', classes]];
  return [
    { id: 'tp-background', type: 'background', paint: pp('tp-background') },
    {
      id: 'tp-relief',
      type: 'color-relief',
      source: BASEMAP_HILLSHADE_SOURCE,
      paint: pp('tp-relief'),
    },
    {
      id: 'tp-wood',
      type: 'fill',
      source: OMT,
      'source-layer': 'landcover',
      filter: ['==', ['get', 'class'], 'wood'],
      paint: { ...pp('tp-wood'), 'fill-antialias': false },
    },
    {
      id: 'tp-ice',
      type: 'fill',
      source: OMT,
      'source-layer': 'landcover',
      filter: ['in', ['get', 'class'], ['literal', ['ice', 'glacier']]],
      paint: { ...pp('tp-ice'), 'fill-opacity': 0.5 },
    },
    {
      id: 'tp-residential',
      type: 'fill',
      source: OMT,
      'source-layer': 'landuse',
      filter: ['in', ['get', 'class'], ['literal', ['residential', 'suburb', 'neighbourhood']]],
      minzoom: 9,
      paint: { ...pp('tp-residential'), 'fill-opacity': 0.45 },
    },
    {
      id: BASEMAP_HILLSHADE_LAYER,
      type: 'hillshade',
      source: BASEMAP_HILLSHADE_SOURCE,
      paint: {
        ...pp(BASEMAP_HILLSHADE_LAYER),
        // Main light from the north-west, softer fill from the neighbours: relief without the
        // black holes a single light leaves in deep valleys.
        'hillshade-method': 'multidirectional',
        'hillshade-illumination-direction': [290, 335, 20, 245],
        'hillshade-illumination-altitude': [32, 36, 40, 40],
      },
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
      layout: line,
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
      minzoom: 10.5,
      filter: ['==', ['get', 'class'], 'rail'],
      paint: { ...pp('tp-rail'), 'line-width': 0.8, 'line-dasharray': [3, 3] },
    },
    {
      id: 'tp-road-minor',
      type: 'line',
      source: OMT,
      'source-layer': 'transportation',
      minzoom: 11,
      filter: transport(['minor', 'tertiary', 'service']),
      layout: line,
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
      minzoom: 8,
      filter: transport(['primary', 'secondary', 'trunk']),
      layout: line,
      paint: {
        ...pp('tp-road-major'),
        'line-width': zoomInterp([
          [8, 0.5],
          [15, 5],
        ]),
      },
    },
    {
      id: 'tp-road-motorway',
      type: 'line',
      source: OMT,
      'source-layer': 'transportation',
      minzoom: 6,
      filter: ['==', ['get', 'class'], 'motorway'],
      layout: line,
      paint: {
        ...pp('tp-road-motorway'),
        'line-width': zoomInterp([
          [6, 0.6],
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
      minzoom: 7,
      paint: {
        ...pp('tp-boundary-state'),
        'line-width': 0.7,
        'line-opacity': 0.3,
        'line-dasharray': [1, 3],
      },
    },
    {
      id: 'tp-boundary-country',
      type: 'line',
      source: OMT,
      'source-layer': 'boundary',
      filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
      layout: line,
      paint: {
        ...pp('tp-boundary-country'),
        'line-width': zoomInterp([
          [4, 0.6],
          [12, 1.4],
        ]),
        'line-opacity': 0.55,
        'line-dasharray': [4, 2, 1, 2],
      },
    },
    {
      id: BASEMAP_FIRST_LABEL_LAYER,
      type: 'symbol',
      source: OMT,
      'source-layer': 'water_name',
      minzoom: 9,
      layout: {
        'text-field': ['get', 'name'],
        'text-font': FONT_REGULAR,
        'text-size': 11.5,
        'text-letter-spacing': 0.06,
        'text-max-width': 7,
        'symbol-placement': 'point',
      },
      paint: { ...pp('tp-water-name'), 'text-halo-width': 1 },
    },
    {
      id: 'tp-peak',
      type: 'symbol',
      source: OMT,
      'source-layer': 'mountain_peak',
      minzoom: 9.5,
      // Only the most prominent summits when zoomed out (rank 1 = highest per grid square).
      filter: [
        'all',
        ['has', 'ele'],
        ['has', 'name'],
        [
          'step',
          ['zoom'],
          ['<=', ['get', 'rank'], 1],
          11,
          ['<=', ['get', 'rank'], 2],
          12,
          ['<=', ['get', 'rank'], 5],
          13,
          true,
        ],
      ],
      layout: {
        'symbol-sort-key': ['-', 0, ['to-number', ['get', 'ele'], 0]],
        'icon-image': PEAK_ICON,
        'icon-size': 0.5,
        'icon-optional': false,
        'text-field': [
          'format',
          ['get', 'name'],
          {},
          '\n',
          {},
          ['concat', ['to-string', ['round', ['to-number', ['get', 'ele'], 0]]], ' m'],
          { 'font-scale': 0.88 },
        ],
        'text-font': FONT_REGULAR,
        'text-size': 11,
        'text-letter-spacing': TRACKING,
        'text-variable-anchor': ['top', 'left', 'right'],
        'text-radial-offset': 0.55,
        'text-justify': 'auto',
        'text-line-height': 1.15,
        'text-max-width': 9,
        'text-padding': 6,
      },
      paint: { ...pp('tp-peak'), 'text-halo-width': 1.2, 'icon-halo-width': 1 },
    },
    {
      id: 'tp-place-village',
      type: 'symbol',
      source: OMT,
      'source-layer': 'place',
      minzoom: 10.5,
      filter: ['in', ['get', 'class'], ['literal', ['village', 'hamlet']]],
      layout: {
        'text-field': ['get', 'name'],
        'text-font': FONT_REGULAR,
        'text-letter-spacing': TRACKING,
        'text-size': zoomInterp([
          [10.5, 11.5],
          [14, 13.5],
        ]),
        'text-padding': 4,
      },
      paint: { ...pp('tp-place-village'), 'text-halo-width': 1.2 },
    },
    {
      id: 'tp-place-town',
      type: 'symbol',
      source: OMT,
      'source-layer': 'place',
      minzoom: 7.5,
      filter: ['==', ['get', 'class'], 'town'],
      layout: {
        'text-field': ['get', 'name'],
        'text-font': MAP_FONT,
        'text-letter-spacing': TRACKING,
        'text-size': zoomInterp([
          [7.5, 11.5],
          [13, 15.5],
        ]),
        'text-padding': 6,
        'text-max-width': 8,
      },
      paint: { ...pp('tp-place-town'), 'text-halo-width': 1.3 },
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
        'text-font': MAP_FONT_STRONG,
        'text-letter-spacing': TRACKING / 2,
        'text-size': zoomInterp([
          [5, 12.5],
          [12, 20],
        ]),
      },
      paint: { ...pp('tp-place-city'), 'text-halo-width': 1.5 },
    },
    {
      id: 'tp-place-country',
      type: 'symbol',
      source: OMT,
      'source-layer': 'place',
      maxzoom: 8,
      filter: ['==', ['get', 'class'], 'country'],
      layout: {
        'text-field': ['upcase', ['get', 'name']],
        'text-font': MAP_FONT,
        'text-size': 12,
        'text-letter-spacing': 0.28,
      },
      paint: { ...pp('tp-place-country'), 'text-halo-width': 1.4 },
    },
  ];
}

const PEAK_ICON = 'tp-peak-icon';

/** A small summit triangle (SDF, so it takes the theme's colour). */
function peakIcon(size = 26): ImageData {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.moveTo(size / 2, 6);
  ctx.lineTo(size - 5, size - 6);
  ctx.lineTo(5, size - 6);
  ctx.closePath();
  ctx.fill();
  return ctx.getImageData(0, 0, size, size);
}

/** Images the base style refers to; call right after creating the map. */
export function addBasemapImages(map: MlMap): void {
  map.once('style.load', () => {
    if (!map.hasImage(PEAK_ICON)) map.addImage(PEAK_ICON, peakIcon(), { sdf: true });
  });
}

/** Sky and distance haze for the tilted 3D view, matched to the palette. */
export function basemapSky(theme: BasemapTheme): SkySpecification {
  return theme === 'dark'
    ? {
        'sky-color': '#0b1a2a',
        'horizon-color': '#3b4a58',
        'fog-color': '#1b262f',
        'sky-horizon-blend': 0.7,
        'horizon-fog-blend': 0.6,
        'fog-ground-blend': 0.75,
      }
    : {
        'sky-color': '#7fb4e0',
        'horizon-color': '#e8f0f4',
        'fog-color': '#eef2ee',
        'sky-horizon-blend': 0.6,
        'horizon-fog-blend': 0.6,
        'fog-ground-blend': 0.7,
      };
}

export function buildBasemapStyle(theme: BasemapTheme = 'dark'): StyleSpecification {
  return {
    version: 8,
    name: 'ThermalPath',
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
  dark: { neutral: '#f4f7f9', thermal: '#ffc49b', missed: '#9ee8f7', halo: 'rgba(7,13,19,0.9)' },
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
