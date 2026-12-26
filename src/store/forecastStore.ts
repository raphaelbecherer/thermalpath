import { create } from 'zustand';
import { config } from '../config';
import {
  ForecastCache,
  IdbStore,
  MemoryStore,
  defaultHour,
  forecastDates,
  hourRange,
  loadFailure,
  loadForecast,
  loadSupplement,
  resampleInto,
  sameBBox,
  type BBox,
  type CacheEntry,
  type ForecastGrid,
  type KeyValueStore,
  type LoadConfig,
  type LoadFailure,
  type WindLevel,
} from '../lib/forecast';
import { oldestStale } from '../lib/offline';

export type ForecastLayer =
  'score' | 'ceiling' | 'cloud' | 'wind' | 'hotspots' | 'personal' | 'airspace';

export type ForecastStatus = 'idle' | 'loading' | 'ready' | 'error' | 'tooLarge' | 'zoomIn';

export interface View {
  bbox: BBox;
  zoom: number;
}

interface ForecastState {
  dates: string[];
  date: string;
  hour: number;
  layers: Record<ForecastLayer, boolean>;
  windLevel: WindLevel;
  view: View | null;
  status: ForecastStatus;
  forecast: ForecastGrid | null;
  /** Coarse ICON-EU grid for the model-agreement part of the confidence, if loaded. */
  comparison: ForecastGrid | null;
  fromCache: boolean;
  /**
   * Fetch time (ms) of a saved forecast shown because fresh data could not be fetched
   * (offline, API unreachable). Never shown as current: banner + reduced confidence.
   */
  staleSince: number | null;
  /** Point the user tapped (info card), or null. */
  selected: { lat: number; lon: number } | null;
  error: LoadFailure | null;
  setDate: (date: string) => void;
  setHour: (hour: number) => void;
  toggleLayer: (layer: ForecastLayer) => void;
  setWindLevel: (level: WindLevel) => void;
  setView: (bbox: BBox, zoom: number) => void;
  setSelected: (p: { lat: number; lon: number } | null) => void;
  reload: () => Promise<void>;
}

const f = config.forecast;

export const HOURS = hourRange(f.firstHour, f.lastHour);

export const loadConfig: LoadConfig = {
  baseUrl: f.openMeteoBaseUrl,
  primaryModel: f.primaryModel,
  fallbackModel: f.fallbackModel,
  primaryDomain: f.primaryDomain,
  gridSteps: f.gridSteps,
  maxGridPoints: f.maxGridPoints,
  maxLocationsPerRequest: f.maxLocationsPerRequest,
  requestDelayMs: f.requestDelayMs,
  timezone: f.timezone,
  hours: HOURS,
};

/** IndexedDB-backed forecast cache (memory if IndexedDB is unavailable). */
export function makeCache<T>(): ForecastCache<T> {
  let store: KeyValueStore<CacheEntry<T>>;
  try {
    store =
      typeof indexedDB !== 'undefined'
        ? new IdbStore(f.cacheDbName, f.cacheStoreName)
        : new MemoryStore();
  } catch {
    store = new MemoryStore();
  }
  return new ForecastCache(store, f.cacheTtlMs, Date.now, config.offline.forecastStaleMaxAgeMs);
}

/** True when the browser reports no network. */
export const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

/** Cache key of the most recently fetched forecast (fallback when the view moved offline). */
const LAST_KEY = 'last';
/** First local date of a forecast ("YYYY-MM-DD"). */
const forecastDate = (fc: ForecastGrid) => fc.times[0]?.slice(0, 10) ?? '';

let cache: ForecastCache<ForecastGrid> | null = null;
function getCache() {
  if (!cache) {
    cache = makeCache<ForecastGrid>();
    void cache.prune().catch(() => {
      // IndexedDB unavailable (private mode etc.): fall back to memory.
      cache = new ForecastCache(
        new MemoryStore(),
        f.cacheTtlMs,
        Date.now,
        config.offline.forecastStaleMaxAgeMs,
      );
    });
  }
  return cache;
}

export const fetchJson = (url: string) => fetch(url);

/** Incremented per load so a slow response never overwrites a newer one. */
let loadSeq = 0;
/** What the last load was for, and when it started. */
let requested: { view: View; date: string; at: number } | null = null;

/**
 * The forecast for this view and date is on its way, or here and not due for a refresh. After a
 * failure the same view waits a little too: trying again at once is up to the pilot (`reload`).
 */
function isCurrent(s: ForecastState, view: View): boolean {
  if (!requested || requested.date !== s.date) return false;
  if (!sameBBox(requested.view.bbox, view.bbox) || Math.abs(requested.view.zoom - view.zoom) > 0.01)
    return false;
  if (s.status === 'loading') return true;
  if (s.status === 'error') {
    const quota = s.error?.kind === 'hour' || s.error?.kind === 'day';
    return Date.now() - requested.at < (quota ? f.quotaRetryAfterMs : f.retryAfterMs);
  }
  const age = s.forecast ? Date.now() - s.forecast.fetchedAt : Infinity;
  return s.status === 'ready' && s.staleSince === null && age < f.cacheTtlMs;
}

const now = new Date();
const dates = forecastDates(now, f.extraDays);

export const useForecastStore = create<ForecastState>((set, get) => ({
  dates,
  date: dates[0]!,
  hour: defaultHour(now, f.firstHour, f.lastHour, true),
  // Airspace is on by default (safety); KK7 hotspots are opt-in.
  layers: {
    score: true,
    ceiling: false,
    cloud: false,
    wind: true,
    hotspots: false,
    personal: false,
    airspace: true,
  },
  windLevel: '850hPa',
  view: null,
  status: 'idle',
  forecast: null,
  comparison: null,
  fromCache: false,
  staleSince: null,
  selected: null,
  error: null,

  setDate: (date) => {
    if (date === get().date) return;
    set({ date, hour: defaultHour(new Date(), f.firstHour, f.lastHour, date === get().dates[0]) });
    void get().reload();
  },
  setHour: (hour) => set({ hour }),
  toggleLayer: (layer) => set((s) => ({ layers: { ...s.layers, [layer]: !s.layers[layer] } })),
  setWindLevel: (windLevel) => set({ windLevel }),
  setSelected: (selected) => set({ selected }),
  setView: (bbox, zoom) => {
    const view = { bbox, zoom };
    // The map confirms the view whose forecast was asked for before the map was there.
    if (isCurrent(get(), view)) return;
    set({ view });
    void get().reload();
  },

  reload: async () => {
    const { view, date } = get();
    if (!view) return;
    if (view.zoom < f.minZoom) {
      set({ status: 'zoomIn' });
      return;
    }
    const seq = ++loadSeq;
    requested = { view, date, at: Date.now() };
    set({ status: 'loading', error: null });
    try {
      const deps = { fetch: fetchJson, cache: getCache(), offline: isOffline };
      let r: Awaited<ReturnType<typeof loadForecast>>;
      try {
        r = await loadForecast(view.bbox, date, loadConfig, deps);
      } catch (e) {
        // Nothing saved for this view: fall back to the last fetched forecast of this day.
        const last = await getCache()
          .getStale(LAST_KEY)
          .catch(() => undefined);
        if (!last || forecastDate(last.data) !== date) throw e;
        r = {
          status: 'ok',
          forecast: last.data,
          fromCache: true,
          staleSince: Math.min(last.storedAt, last.data.fetchedAt || Infinity),
        };
      }
      if (seq !== loadSeq) return;
      if (r.status === 'tooLarge') {
        set({ status: 'tooLarge' });
        return;
      }
      let staleSince = r.staleSince ?? null;
      set({
        status: 'ready',
        forecast: r.forecast,
        comparison: null,
        fromCache: r.fromCache,
        staleSince,
      });
      if (!r.fromCache)
        void getCache()
          .set(LAST_KEY, r.forecast)
          .catch(() => undefined);
      // Supplementary coarse data (never fails the load): GFS boundary layer height and the
      // ICON-EU comparison for the confidence value.
      let forecast = r.forecast;
      if (!forecast.available.includes('boundary_layer_height')) {
        const blh = await loadSupplement(forecast, date, f.supplements.blh, loadConfig, deps);
        if (seq !== loadSeq) return;
        if (blh) {
          forecast = resampleInto(forecast, blh.forecast, f.supplements.blh.variables);
          staleSince = oldestStale(staleSince, blh.staleSince) ?? null;
          set({ forecast, staleSince });
        }
      }
      if (forecast.modelByTime.includes(f.primaryModel)) {
        const cmp = await loadSupplement(
          forecast,
          date,
          f.supplements.comparison,
          loadConfig,
          deps,
        );
        if (seq !== loadSeq) return;
        if (cmp) set({ comparison: cmp.forecast });
      }
    } catch (e) {
      if (seq !== loadSeq) return;
      set({
        status: 'error',
        error: loadFailure(e),
      });
    }
  },
}));
