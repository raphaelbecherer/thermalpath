import { create } from 'zustand';
import { config } from '../config';
import {
  loadFailure,
  loadPointForecasts,
  type ForecastGrid,
  type LoadFailure,
} from '../lib/forecast';
import { parseSites, type LaunchSite, type SiteSort, type SitesMeta } from '../lib/sites';
import { fetchJson, isOffline, loadConfig, makeCache, useForecastStore } from './forecastStore';

export type { SiteSort };
export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface SiteForecasts {
  /** Local dates covered: today and the next two days, loaded together. */
  dates: readonly string[];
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
  forecastError: LoadFailure | null;
  /** Map fly-to request (incremented seq so repeated requests fire). */
  focus: { lat: number; lon: number; seq: number } | null;
  focusSite: (id: string) => void;
  loadSites: () => Promise<void>;
  /** The launch-site sheet on phones and tablets (docked, always there, on wide screens). */
  setPanelOpen: (open: boolean) => void;
  /** Show a site: its card on the map, or its details where the site list is open. */
  selectSite: (id: string | null) => void;
  setQuery: (q: string) => void;
  setSort: (s: SiteSort) => void;
  /**
   * Load the point forecasts of all sites for all days of the slider, once (cached in IndexedDB,
   * 1 h TTL). After an error it can be called again.
   */
  loadForecasts: () => Promise<void>;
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
  selectSite: (selectedId) => set({ selectedId }),
  setQuery: (query) => set({ query }),
  setSort: (sort) => set({ sort }),

  loadForecasts: async () => {
    const { sites, forecastStatus } = get();
    if (sites.length === 0 || forecastStatus === 'loading' || forecastStatus === 'ready') return;
    const { dates } = useForecastStore.getState();
    const my = ++seq;
    set({ forecastStatus: 'loading', forecastError: null });
    try {
      cache ??= makeCache<ForecastGrid[]>();
      const r = await loadPointForecasts(
        sites.map((x) => [x.lat, x.lon]),
        dates[0]!,
        loadConfig,
        { fetch: fetchJson, cache, offline: isOffline },
        { blh: f.supplements.blh, comparison: f.supplements.comparison },
        dates[dates.length - 1],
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
          dates,
          byId,
          comparisonById: r.comparison ? comparisonById : null,
          fromCache: r.fromCache,
          staleSince: r.staleSince ?? null,
        },
      });
    } catch (e) {
      if (my !== seq) return;
      set({ forecastStatus: 'error', forecastError: loadFailure(e) });
    }
  },
}));
