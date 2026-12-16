import { create } from 'zustand';
import { config } from '../config';
import {
  ForecastCache,
  IdbStore,
  MemoryStore,
  loadForecast,
  loadSupplement,
  resampleInto,
  type BBox,
  type CacheEntry,
  type ForecastGrid,
  type KeyValueStore,
} from '../lib/forecast';
import {
  IgcParseError,
  analyzeFlight,
  parseIgc,
  type FlightAnalysis,
  type IgcFlight,
} from '../lib/igc';
import { flightId, toStoredFlight } from '../lib/hotspots';
import { archiveSource, flightBBox, localHours } from '../lib/learn';
import { polarFor } from '../lib/routing';
import type { TerrainGrid } from '../lib/terrain';
import { runComparison, type ComparisonResult } from '../app/learn/runComparison';
import { loadTerrain } from '../map/terrainLoader';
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
  error: string | null;
}

interface LearnState {
  status: 'idle' | 'reading' | 'ready' | 'error';
  error: LearnError | null;
  fileName: string | null;
  flight: IgcFlight | null;
  analysis: FlightAnalysis | null;
  flightId: string | null;
  parseMs: number;
  selectedThermal: number | null;
  /** Map requests (seq so repeated requests fire). */
  focus: Seq<{ lat: number; lon: number }>;
  fit: Seq<{ bbox: BBox }>;
  fc: LearnForecast;
  /** Local hour shown on the map (score overlay). */
  hour: number | null;
  result: ComparisonResult | null;
  computing: boolean;
  layers: Record<LearnLayer, boolean>;
  loadFile: (file: File) => Promise<void>;
  loadText: (name: string, text: string) => Promise<void>;
  selectThermal: (id: number | null) => void;
  focusPoint: (lat: number, lon: number) => void;
  setHour: (hour: number) => void;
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

/** Incremented per flight so a slow load never overwrites a newer flight. */
let loadSeq = 0;
let seqN = 0;

export const useLearnStore = create<LearnState>((set, get) => ({
  status: 'idle',
  error: null,
  fileName: null,
  flight: null,
  analysis: null,
  flightId: null,
  parseMs: 0,
  selectedThermal: null,
  focus: null,
  fit: null,
  fc: EMPTY_FC,
  hour: null,
  result: null,
  computing: false,
  layers: { track: true, score: true, route: true, missed: true },

  loadFile: async (file) => {
    if (file.size > config.learn.maxFileBytes) {
      set({ status: 'error', error: 'tooLarge', fileName: file.name });
      return;
    }
    set({ status: 'reading', error: null, fileName: file.name });
    let text: string;
    try {
      text = await file.text();
    } catch {
      set({ status: 'error', error: 'read' });
      return;
    }
    await get().loadText(file.name, text);
  },

  loadText: async (name, text) => {
    const seq = ++loadSeq;
    const t0 = performance.now();
    let flight: IgcFlight;
    let analysis: FlightAnalysis;
    try {
      flight = parseIgc(text);
      analysis = analyzeFlight(flight);
    } catch (e) {
      set({
        status: 'error',
        error: e instanceof IgcParseError ? e.code : 'read',
        fileName: name,
        flight: null,
        analysis: null,
        result: null,
        fc: EMPTY_FC,
      });
      return;
    }
    const parseMs = performance.now() - t0;
    window.__thermalpathIgcMs = parseMs;
    const s = analysis.stats;
    const id = flightId(flight);
    set({
      status: 'ready',
      error: null,
      fileName: name,
      flight,
      analysis,
      flightId: id,
      parseMs,
      selectedThermal: null,
      result: null,
      computing: false,
      hour: null,
      fc: { ...EMPTY_FC, status: 'loading' },
      fit: {
        bbox: flightBBox(analysis.points, s.takeoffIndex, s.landingIndex, 0.01),
        seq: ++seqN,
      },
    });
    // Personal hotspots: keep the thermals and a coarse track of every uploaded flight.
    await useHotspotStore.getState().addFlight(toStoredFlight(name, flight, analysis, Date.now()));
    if (seq !== loadSeq) return;
    await loadFlightForecast(seq, analysis, set, get);
  },

  selectThermal: (id) => {
    const th = id === null ? null : get().analysis?.thermals[id];
    const fc = get().fc;
    const patch: Partial<LearnState> = { selectedThermal: id };
    if (th) {
      patch.focus = { lat: th.lat, lon: th.lon, seq: ++seqN };
      // Show the forecast for the hour of that thermal.
      const h = localHourOf(th.entryTime, fc.utcOffsetSeconds);
      if (fc.hours.includes(h)) patch.hour = h;
    }
    set(patch);
  },
  focusPoint: (lat, lon) => set({ focus: { lat, lon, seq: ++seqN } }),
  setHour: (hour) => set({ hour }),
  toggleLayer: (l) => set((s) => ({ layers: { ...s.layers, [l]: !s.layers[l] } })),
  reset: () => {
    loadSeq++;
    set({
      status: 'idle',
      error: null,
      fileName: null,
      flight: null,
      analysis: null,
      flightId: null,
      selectedThermal: null,
      result: null,
      computing: false,
      hour: null,
      fc: EMPTY_FC,
    });
  },
}));

function localHourOf(ms: number, offset: number | null): number {
  return new Date(ms + (offset ?? 0) * 1000).getUTCHours();
}

type Set = (p: Partial<LearnState>) => void;
type Get = () => LearnState;

async function loadFlightForecast(seq: number, a: FlightAnalysis, set: Set, get: Get) {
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
    set({ fc, hour: local.hours[0] ?? null, computing: true });
    // Let the panel show "computing" before the (main-thread) comparison runs.
    await new Promise((r) => setTimeout(r, 0));
    if (seq !== loadSeq) return;
    const plan = usePlanStore.getState();
    const result = runComparison({
      analysis: a,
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
    fail({ status: 'error', error: e instanceof Error ? e.message : String(e) });
  }
}
