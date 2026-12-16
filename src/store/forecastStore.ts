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
  type BBox,
  type CacheEntry,
  type ForecastGrid,
  type KeyValueStore,
  type LoadConfig,
  type WindLevel,
} from '../lib/forecast';

export type ForecastLayer = 'ceiling' | 'cloud' | 'wind';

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
  fromCache: boolean;
  error: string | null;
  setDate: (date: string) => void;
  setHour: (hour: number) => void;
  toggleLayer: (layer: ForecastLayer) => void;
  setWindLevel: (level: WindLevel) => void;
  setView: (bbox: BBox, zoom: number) => void;
  reload: () => Promise<void>;
}

const f = config.forecast;

export const HOURS = hourRange(f.firstHour, f.lastHour);

const loadConfig: LoadConfig = {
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

function makeCache(): ForecastCache<ForecastGrid> {
  let store: KeyValueStore<CacheEntry<ForecastGrid>>;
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
    cache = makeCache();
    void cache.prune().catch(() => {
      // IndexedDB unavailable (private mode etc.): fall back to memory.
      cache = new ForecastCache(new MemoryStore(), f.cacheTtlMs);
    });
  }
  return cache;
}

const fetchJson = (url: string) => fetch(url);

/** Incremented per load so a slow response never overwrites a newer one. */
let loadSeq = 0;

const now = new Date();
const dates = forecastDates(now, f.extraDays);

export const useForecastStore = create<ForecastState>((set, get) => ({
  dates,
  date: dates[0]!,
  hour: defaultHour(now, f.firstHour, f.lastHour, true),
  layers: { ceiling: true, cloud: false, wind: true },
  windLevel: '850hPa',
  view: null,
  status: 'idle',
  forecast: null,
  fromCache: false,
  error: null,

  setDate: (date) => {
    if (date === get().date) return;
    set({ date, hour: defaultHour(new Date(), f.firstHour, f.lastHour, date === get().dates[0]) });
    void get().reload();
  },
  setHour: (hour) => set({ hour }),
  toggleLayer: (layer) => set((s) => ({ layers: { ...s.layers, [layer]: !s.layers[layer] } })),
  setWindLevel: (windLevel) => set({ windLevel }),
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
      if (r.status === 'tooLarge') set({ status: 'tooLarge' });
      else set({ status: 'ready', forecast: r.forecast, fromCache: r.fromCache });
    } catch (e) {
      if (seq !== loadSeq) return;
      set({ status: 'error', error: e instanceof Error ? e.message : String(e) });
    }
  },
}));
