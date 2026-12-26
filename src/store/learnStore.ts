import { create } from 'zustand';
import { config } from '../config';
import {
  ForecastCache,
  IdbStore,
  MemoryStore,
  loadFailure,
  loadForecast,
  loadSupplement,
  resampleInto,
  type BBox,
  type CacheEntry,
  type ForecastGrid,
  type KeyValueStore,
  type LoadFailure,
} from '../lib/forecast';
import {
  IgcParseError,
  altitudeShift,
  analyzeFlight,
  barogram,
  parseIgc,
  shiftAltitudes,
  smoothGround,
  type FlightAnalysis,
  type IgcFlight,
  type TrackPoint,
} from '../lib/igc';
import { flightId, toStoredFlight } from '../lib/hotspots';
import { archiveSource, flightBBox, localHours } from '../lib/learn';
import { polarFor } from '../lib/routing';
import type { TerrainGrid } from '../lib/terrain';
import { runComparison, type ComparisonResult } from '../app/learn/runComparison';
import { elevationsAt, loadTerrain } from '../map/terrainLoader';
import { HOURS, fetchJson, loadConfig, makeCache } from './forecastStore';
import { useHotspotStore } from './hotspotStore';
import { usePlanStore } from './planStore';

declare global {
  interface Window {
    /** Last IGC parse + analysis time in ms (read by the E2E test). */
    __thermalpathIgcMs?: number;
  }
}

export type LearnError = 'notIgc' | 'noFixes' | 'noDate' | 'tooLarge' | 'read';
export type LearnForecastStatus = 'idle' | 'loading' | 'ready' | 'unavailable' | 'error';
export type UnavailableReason = 'future' | 'tooOld' | 'tooLarge' | 'noTerrain';
export type LearnLayer = 'track' | 'score' | 'route' | 'missed';

/** A mark on the map: a thermal of the flight or a missed one, by its place in the list. */
export interface LearnMark {
  kind: 'thermal' | 'missed';
  i: number;
}

type Seq<T> = (T & { seq: number }) | null;

export interface LearnForecast {
  status: LearnForecastStatus;
  reason: UnavailableReason | null;
  source: 'forecast' | 'archive' | null;
  forecast: ForecastGrid | null;
  comparison: ForecastGrid | null;
  terrain: TerrainGrid | null;
  /** Local date and hours of the flight (from the forecast's UTC offset). */
  date: string;
  hours: number[];
  utcOffsetSeconds: number | null;
  error: LoadFailure | null;
}

/** The flight for the altitude chart: track points thinned out, with the terrain below them. */
export interface FlightProfile {
  points: TrackPoint[];
  /** Terrain under each point on the scale of the recorded altitudes; NaN where unknown. */
  ground: number[];
}

interface LearnState {
  status: 'idle' | 'reading' | 'ready';
  /** Why the last file could not be used; a flight loaded before stays. */
  error: { reason: LearnError; fileName: string } | null;
  fileName: string | null;
  /** The built-in sample: simulated, and never added to the pilot's own hotspots. */
  sample: boolean;
  flight: IgcFlight | null;
  analysis: FlightAnalysis | null;
  flightId: string | null;
  profile: FlightProfile | null;
  /** Add to recorded altitudes to get real heights (m), see lib/igc/ground.ts. */
  altitudeShift: number;
  selected: LearnMark | null;
  /** Under the pointer, in a list or on the map. */
  hover: LearnMark | null;
  /** Map requests (seq so repeated requests fire). */
  focus: Seq<{ lat: number; lon: number }>;
  fit: Seq<{ bbox: BBox }>;
  fc: LearnForecast;
  /** Local hour whose forecast is on the map (while layers.score is on). */
  hour: number | null;
  result: ComparisonResult | null;
  computing: boolean;
  layers: Record<LearnLayer, boolean>;
  loadFile: (file: File) => Promise<void>;
  loadText: (name: string, text: string, opts?: { sample?: boolean }) => Promise<void>;
  loadSample: () => Promise<void>;
  /** Load the forecast for the flight's day again after it failed. */
  retryForecast: () => Promise<void>;
  /** Show a thermal, or one that was missed, on the map and in the altitude chart. */
  select: (mark: LearnMark) => void;
  setHover: (mark: LearnMark | null) => void;
  /** The whole flight on the map again. */
  showFlight: () => void;
  /** Show the forecast of this hour on the map, or none. */
  showHour: (hour: number | null) => void;
  toggleLayer: (l: LearnLayer) => void;
  reset: () => void;
}

const EMPTY_FC: LearnForecast = {
  status: 'idle',
  reason: null,
  source: null,
  forecast: null,
  comparison: null,
  terrain: null,
  date: '',
  hours: [],
  utcOffsetSeconds: null,
  error: null,
};

let archiveCache: ForecastCache<ForecastGrid> | null = null;
function getArchiveCache(): ForecastCache<ForecastGrid> {
  if (!archiveCache) {
    let store: KeyValueStore<CacheEntry<ForecastGrid>>;
    try {
      store =
        typeof indexedDB !== 'undefined'
          ? new IdbStore(config.learn.archiveCacheDbName, 'grids')
          : new MemoryStore();
    } catch {
      store = new MemoryStore();
    }
    archiveCache = new ForecastCache(store, config.learn.archiveCacheTtlMs);
  }
  return archiveCache;
}
let liveCache: ForecastCache<ForecastGrid> | null = null;

/** Padding around the track when the whole flight is shown (degrees). */
const VIEW_PAD_DEG = 0.01;
const NO_FLIGHT = {
  fileName: null,
  sample: false,
  flight: null,
  analysis: null,
  flightId: null,
  profile: null,
  altitudeShift: 0,
  selected: null,
  hover: null,
  result: null,
  computing: false,
  hour: null,
  fc: EMPTY_FC,
} satisfies Partial<LearnState>;

/** Incremented per flight so a slow load never overwrites a newer flight. */
let loadSeq = 0;
let seqN = 0;

export const useLearnStore = create<LearnState>((set, get) => ({
  status: 'idle',
  error: null,
  ...NO_FLIGHT,
  focus: null,
  fit: null,
  layers: { track: true, score: true, route: true, missed: true },

  loadFile: async (file) => {
    const fail = (reason: LearnError) =>
      set({
        status: get().analysis ? 'ready' : 'idle',
        error: { reason, fileName: file.name },
      });
    if (file.size > config.learn.maxFileBytes) return fail('tooLarge');
    set({ status: 'reading', error: null });
    let text: string;
    try {
      text = await file.text();
    } catch {
      return fail('read');
    }
    await get().loadText(file.name, text);
  },

  loadText: async (name, text, { sample = false } = {}) => {
    const seq = ++loadSeq;
    const t0 = performance.now();
    let flight: IgcFlight;
    let analysis: FlightAnalysis;
    try {
      flight = parseIgc(text);
      analysis = analyzeFlight(flight);
    } catch (e) {
      set({
        status: get().analysis ? 'ready' : 'idle',
        error: { reason: e instanceof IgcParseError ? e.code : 'read', fileName: name },
      });
      return;
    }
    window.__thermalpathIgcMs = performance.now() - t0;
    const { takeoffIndex, landingIndex } = analysis.stats;
    const points = barogram(analysis.points, takeoffIndex, landingIndex);
    set({
      ...NO_FLIGHT,
      status: 'ready',
      error: null,
      fileName: name,
      sample,
      flight,
      analysis,
      flightId: flightId(flight),
      profile: { points, ground: points.map(() => NaN) },
      fc: { ...EMPTY_FC, status: 'loading' },
    });
    get().showFlight();
    // Personal hotspots: keep the thermals and a coarse track of every uploaded flight.
    if (!sample)
      await useHotspotStore
        .getState()
        .addFlight(toStoredFlight(name, flight, analysis, Date.now()));
    if (seq !== loadSeq) return;
    const ground = loadGround(seq, analysis, points, set);
    await loadFlightForecast(seq, analysis, set, get, ground);
  },

  loadSample: async () => {
    set({ status: 'reading', error: null });
    try {
      const m = await import('../assets/sample-flight.igc?raw');
      await get().loadText('sample-flight.igc', m.default, { sample: true });
    } catch {
      set({
        status: get().analysis ? 'ready' : 'idle',
        error: { reason: 'read', fileName: 'sample-flight.igc' },
      });
    }
  },

  retryForecast: async () => {
    const { analysis } = get();
    if (!analysis) return;
    set({ fc: { ...EMPTY_FC, status: 'loading' } });
    await loadFlightForecast(++loadSeq, analysis, set, get);
  },

  select: (mark) => {
    const { analysis, result, fc, hour } = get();
    const thermal = mark.kind === 'thermal' ? analysis?.thermals[mark.i] : undefined;
    const place = thermal ?? result?.missed[mark.i];
    if (!place) return;
    // Show the forecast for the hour the flight was there.
    const h = localHourOf('time' in place ? place.time : place.entryTime, fc.utcOffsetSeconds);
    set({
      selected: mark,
      focus: { lat: place.lat, lon: place.lon, seq: ++seqN },
      hour: fc.hours.includes(h) ? h : hour,
    });
  },
  setHover: (mark) => {
    const { hover } = get();
    if (mark?.kind !== hover?.kind || mark?.i !== hover?.i) set({ hover: mark });
  },
  showFlight: () => {
    const a = get().analysis;
    if (!a) return;
    const { takeoffIndex, landingIndex } = a.stats;
    set({
      selected: null,
      fit: { bbox: flightBBox(a.points, takeoffIndex, landingIndex, VIEW_PAD_DEG), seq: ++seqN },
    });
  },
  showHour: (hour) =>
    set((s) => ({
      hour: hour ?? s.hour,
      layers: { ...s.layers, score: hour !== null },
    })),
  toggleLayer: (l) => set((s) => ({ layers: { ...s.layers, [l]: !s.layers[l] } })),
  reset: () => {
    loadSeq++;
    set({ status: 'idle', error: null, ...NO_FLIGHT });
  },
}));

/** What to point out of one kind: the mark under the pointer, else the chosen one. */
export const activeMark =
  (kind: LearnMark['kind']) =>
  ({ hover, selected }: LearnState): number | null => {
    const mark = hover?.kind === kind ? hover : selected?.kind === kind ? selected : null;
    return mark?.i ?? null;
  };

function localHourOf(ms: number, offset: number | null): number {
  return new Date(ms + (offset ?? 0) * 1000).getUTCHours();
}

type Set = (p: Partial<LearnState>) => void;
type Get = () => LearnState;

/** Terrain under the track, and how far the logger's altitudes are off it on the ground. */
async function loadGround(seq: number, a: FlightAnalysis, points: TrackPoint[], set: Set) {
  const first = a.points[0]!;
  const last = a.points[a.points.length - 1]!;
  const [atFirst, atLast, ...ground] = await elevationsAt([first, last, ...points]);
  if (seq !== loadSeq) return;
  const shift = altitudeShift(a, (lat, lon) =>
    lat === first.lat && lon === first.lon ? atFirst! : atLast!,
  );
  const below = smoothGround(points, ground).map((g) => g - shift);
  set({ altitudeShift: shift, profile: { points, ground: below } });
}

async function loadFlightForecast(
  seq: number,
  a: FlightAnalysis,
  set: Set,
  get: Get,
  /** The comparison needs the altitudes lined up with the terrain first. */
  ground: Promise<void> = Promise.resolve(),
) {
  const s = a.stats;
  const fail = (patch: Partial<LearnForecast>) => {
    if (seq === loadSeq) set({ fc: { ...EMPTY_FC, ...patch } });
  };
  // Local date: approximate the UTC offset from the longitude until the forecast tells us.
  const guess = Math.round(s.takeoff.lon / 15) * 3600 + 3600;
  const approx = localHours(s.takeoff.time, s.landing.time, guess);
  const src = archiveSource(approx.date, new Date(), config.learn.archive);
  if (src.kind === 'unavailable') {
    fail({ status: 'unavailable', reason: src.reason });
    return;
  }
  const bbox = flightBBox(a.points, s.takeoffIndex, s.landingIndex, config.learn.areaPadDeg);
  const hours = [...new Set([...HOURS, ...approx.hours])].sort((x, y) => x - y);
  const cfg = { ...loadConfig, baseUrl: src.baseUrl, hours };
  const today = new Date().toISOString().slice(0, 10);
  const cache = approx.date < today ? getArchiveCache() : (liveCache ??= makeCache());
  const deps = { fetch: fetchJson, cache };
  try {
    const r = await loadForecast(bbox, approx.date, cfg, deps);
    if (seq !== loadSeq) return;
    if (r.status === 'tooLarge') {
      fail({ status: 'unavailable', reason: 'tooLarge' });
      return;
    }
    let forecast = r.forecast;
    let comparison: ForecastGrid | null = null;
    const sup = config.forecast.supplements;
    if (!forecast.available.includes('boundary_layer_height')) {
      const blh = await loadSupplement(forecast, approx.date, sup.blh, cfg, deps);
      if (blh) forecast = resampleInto(forecast, blh.forecast, sup.blh.variables);
    }
    if (forecast.modelByTime.includes(config.forecast.primaryModel)) {
      comparison =
        (await loadSupplement(forecast, approx.date, sup.comparison, cfg, deps))?.forecast ?? null;
    }
    if (seq !== loadSeq) return;
    const terrain = (await loadTerrain(bbox, forecast))?.terrain ?? null;
    if (seq !== loadSeq) return;
    if (!terrain) {
      fail({ status: 'unavailable', reason: 'noTerrain' });
      return;
    }
    const offset = forecast.utcOffsetSeconds ?? guess;
    const local = localHours(s.takeoff.time, s.landing.time, offset);
    const fc: LearnForecast = {
      status: 'ready',
      reason: null,
      source: src.kind,
      forecast,
      comparison,
      terrain,
      date: local.date,
      hours: local.hours,
      utcOffsetSeconds: offset,
      error: null,
    };
    // The hour midway through the flight, which the suggested route is planned with too.
    const middle = localHourOf((s.takeoff.time + s.landing.time) / 2, offset);
    set({
      fc,
      hour: local.hours.includes(middle) ? middle : (local.hours[0] ?? null),
      computing: true,
    });
    // Let the panel show "computing" before the (main-thread) comparison runs.
    await new Promise((r) => setTimeout(r, 0));
    await ground;
    if (seq !== loadSeq) return;
    const plan = usePlanStore.getState();
    const result = runComparison({
      analysis: shiftAltitudes(a, get().altitudeShift),
      forecast,
      comparison,
      terrain,
      date: local.date,
      hours: local.hours,
      polar: polarFor(plan.polarId, plan.customPolar),
      hotspots: useHotspotStore.getState().providerExcluding(get().flightId),
      now: new Date(),
    });
    if (seq !== loadSeq) return;
    set({ result, computing: false });
  } catch (e) {
    fail({ status: 'error', error: loadFailure(e) });
  }
}
