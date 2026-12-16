import { create } from 'zustand';
import { config } from '../config';
import {
  ForecastCache,
  IdbStore,
  MemoryStore,
  defaultHour,
  forecastDates,
  hourRange,
  loadForecast,
  loadSupplement,
  resampleInto,
  type BBox,
  type CacheEntry,
  type ForecastGrid,
  type KeyValueStore,
  type LoadConfig,
  type WindLevel,
} from '../lib/forecast';

export type ForecastLayer =
  'score' | 'ceiling' | 'cloud' | 'wind' | 'hotspots' | 'personal' | 'airspace';

export type ForecastStatus = 'idle' | 'loading' | 'ready' | 'error' | 'tooLarge' | 'zoomIn';

interface View {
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
  /** Point the user tapped (info card), or null. */
  selected: { lat: number; lon: number } | null;
  error: string | null;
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
  return new ForecastCache(store, f.cacheTtlMs);
}

let cache: ForecastCache<ForecastGrid> | null = null;
function getCache() {
  if (!cache) {
    cache = makeCache<ForecastGrid>();
    void cache.prune().catch(() => {
      // IndexedDB unavailable (private mode etc.): fall back to memory.
      cache = new ForecastCache(new MemoryStore(), f.cacheTtlMs);
    });
  }
  return cache;
}

export const fetchJson = (url: string) => fetch(url);

/** Incremented per load so a slow response never overwrites a newer one. */
let loadSeq = 0;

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
    set({ view: { bbox, zoom } });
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
    set({ status: 'loading', error: null });
    try {
      const r = await loadForecast(view.bbox, date, loadConfig, {
        fetch: fetchJson,
        cache: getCache(),
      });
      if (seq !== loadSeq) return;
      if (r.status === 'tooLarge') {
        set({ status: 'tooLarge' });
        return;
      }
      set({ status: 'ready', forecast: r.forecast, comparison: null, fromCache: r.fromCache });
      // Supplementary coarse data (never fails the load): GFS boundary layer height and the
      // ICON-EU comparison for the confidence value.
      const deps = { fetch: fetchJson, cache: getCache() };
      let forecast = r.forecast;
      if (!forecast.available.includes('boundary_layer_height')) {
        const blh = await loadSupplement(forecast, date, f.supplements.blh, loadConfig, deps);
        if (seq !== loadSeq) return;
        if (blh) {
          forecast = resampleInto(forecast, blh.forecast, f.supplements.blh.variables);
          set({ forecast });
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
      set({ status: 'error', error: e instanceof Error ? e.message : String(e) });
    }
  },
}));
