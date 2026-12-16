import { create } from 'zustand';
import { config } from '../config';
import { loadPointForecasts, type ForecastGrid } from '../lib/forecast';
import { parseSites, type LaunchSite, type SiteSort, type SitesMeta } from '../lib/sites';
import { fetchJson, isOffline, loadConfig, makeCache } from './forecastStore';

export type { SiteSort };
export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';

interface SiteForecasts {
  date: string;
  byId: Record<string, ForecastGrid>;
  comparisonById: Record<string, ForecastGrid> | null;
  fromCache: boolean;
  /** Fetch time of saved forecasts used because fresh ones could not be fetched. */
  staleSince: number | null;
}

interface SitesState {
  sites: LaunchSite[];
  meta: SitesMeta | null;
  sitesStatus: LoadStatus;
  panelOpen: boolean;
  selectedId: string | null;
  query: string;
  sort: SiteSort;
  forecastStatus: LoadStatus;
  forecasts: SiteForecasts | null;
  forecastError: string | null;
  /** Map fly-to request (incremented seq so repeated requests fire). */
  focus: { lat: number; lon: number; seq: number } | null;
  focusSite: (id: string) => void;
  loadSites: () => Promise<void>;
  setPanelOpen: (open: boolean) => void;
  /** Select a site (opens its best-window chart) or go back to the list (null). */
  selectSite: (id: string | null) => void;
  setQuery: (q: string) => void;
  setSort: (s: SiteSort) => void;
  /** Load the point forecasts for all sites for a date (cached in IndexedDB, 1 h TTL). */
  loadForecasts: (date: string) => Promise<void>;
}

const s = config.sites;
const f = config.forecast;

let cache: ReturnType<typeof makeCache<ForecastGrid[]>> | null = null;
let seq = 0;

export const useSitesStore = create<SitesState>((set, get) => ({
  sites: [],
  meta: null,
  sitesStatus: 'idle',
  panelOpen: false,
  selectedId: null,
  query: '',
  sort: 'rating',
  forecastStatus: 'idle',
  forecasts: null,
  forecastError: null,
  focus: null,

  focusSite: (id) => {
    const site = get().sites.find((x) => x.id === id);
    if (site) set({ focus: { lat: site.lat, lon: site.lon, seq: (get().focus?.seq ?? 0) + 1 } });
  },
  loadSites: async () => {
    if (get().sitesStatus === 'loading' || get().sitesStatus === 'ready') return;
    set({ sitesStatus: 'loading' });
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}${s.dataPath}`);
      const { file, errors } = parseSites(await res.json());
      if (!file) throw new Error(errors.join('; '));
      set({ sites: file.sites, meta: file.meta, sitesStatus: 'ready' });
    } catch {
      set({ sitesStatus: 'error' });
    }
  },
  setPanelOpen: (panelOpen) => {
    set({ panelOpen });
    if (panelOpen) void get().loadSites();
  },
  selectSite: (selectedId) => set({ selectedId, ...(selectedId ? { panelOpen: true } : {}) }),
  setQuery: (query) => set({ query }),
  setSort: (sort) => set({ sort }),

  loadForecasts: async (date) => {
    const { sites, forecasts, forecastStatus } = get();
    if (sites.length === 0) return;
    if (forecasts?.date === date && forecastStatus === 'ready') return;
    const my = ++seq;
    set({ forecastStatus: 'loading', forecastError: null });
    try {
      cache ??= makeCache<ForecastGrid[]>();
      const r = await loadPointForecasts(
        sites.map((x) => [x.lat, x.lon]),
        date,
        loadConfig,
        { fetch: fetchJson, cache, offline: isOffline },
        { blh: f.supplements.blh, comparison: f.supplements.comparison },
      );
      if (my !== seq) return;
      const byId: Record<string, ForecastGrid> = {};
      const comparisonById: Record<string, ForecastGrid> = {};
      sites.forEach((x, i) => {
        byId[x.id] = r.forecasts[i]!;
        if (r.comparison) comparisonById[x.id] = r.comparison[i]!;
      });
      set({
        forecastStatus: 'ready',
        forecasts: {
          date,
          byId,
          comparisonById: r.comparison ? comparisonById : null,
          fromCache: r.fromCache,
          staleSince: r.staleSince ?? null,
        },
      });
    } catch (e) {
      if (my !== seq) return;
      set({ forecastStatus: 'error', forecastError: e instanceof Error ? e.message : String(e) });
    }
  },
}));
