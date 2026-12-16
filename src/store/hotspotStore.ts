import { create } from 'zustand';
import { config } from '../config';
import { IdbStore, MemoryStore, type KeyValueStore } from '../lib/forecast';
import {
  buildHotspotGrid,
  combineHotspots,
  personalHotspotProvider,
  type HotspotGrid,
  type StoredFlight,
} from '../lib/hotspots';
import type { HotspotProvider } from '../lib/scoring';

interface HotspotState {
  /** Uploaded flights (thermals + coarse track), newest first. */
  flights: StoredFlight[];
  loaded: boolean;
  /** False when IndexedDB is unavailable (private mode): data lasts for this session only. */
  storageOk: boolean;
  grid: HotspotGrid;
  /** KK7 tile intensities for the view, while the KK7 layer is on and the tiles are readable. */
  kk7: HotspotProvider | null;
  /** Personal + KK7 combined for the score; undefined without any data. */
  provider: HotspotProvider | undefined;
  load: () => Promise<void>;
  addFlight: (f: StoredFlight) => Promise<void>;
  clear: () => Promise<void>;
  setKk7: (p: HotspotProvider | null) => void;
  /** The provider without one flight (so a flight is not compared with its own thermals). */
  providerExcluding: (flightId: string | null) => HotspotProvider | undefined;
}

let store: KeyValueStore<StoredFlight> | null = null;
function getStore(): KeyValueStore<StoredFlight> {
  if (!store) {
    try {
      store =
        typeof indexedDB !== 'undefined'
          ? new IdbStore(config.learn.flightsDbName, config.learn.flightsStoreName)
          : new MemoryStore();
    } catch {
      store = new MemoryStore();
    }
  }
  return store;
}

function combine(personal: HotspotGrid, kk7: HotspotProvider | null) {
  const list: HotspotProvider[] = [];
  if (personal.cells.size > 0) list.push(personalHotspotProvider(personal));
  if (kk7) list.push(kk7);
  return list.length === 0 ? undefined : combineHotspots(list);
}

const sortFlights = (f: StoredFlight[]) => [...f].sort((a, b) => b.addedAt - a.addedAt);

export const useHotspotStore = create<HotspotState>((set, get) => ({
  flights: [],
  loaded: false,
  storageOk: true,
  grid: buildHotspotGrid([]),
  kk7: null,
  provider: undefined,

  load: async () => {
    if (get().loaded) return;
    try {
      const s = getStore();
      const flights: StoredFlight[] = [];
      for (const k of await s.keys()) {
        const f = await s.get(k);
        if (f) flights.push(f);
      }
      const grid = buildHotspotGrid(flights);
      set({
        flights: sortFlights(flights),
        grid,
        loaded: true,
        provider: combine(grid, get().kk7),
      });
    } catch {
      store = new MemoryStore();
      set({ loaded: true, storageOk: false });
    }
  },

  addFlight: async (f) => {
    const flights = sortFlights([f, ...get().flights.filter((x) => x.id !== f.id)]);
    const grid = buildHotspotGrid(flights);
    set({ flights, grid, provider: combine(grid, get().kk7) });
    try {
      await getStore().set(f.id, f);
    } catch {
      set({ storageOk: false });
    }
  },

  clear: async () => {
    const grid = buildHotspotGrid([]);
    set({ flights: [], grid, provider: combine(grid, get().kk7) });
    try {
      const s = getStore();
      for (const k of await s.keys()) await s.delete(k);
    } catch {
      set({ storageOk: false });
    }
  },

  setKk7: (kk7) => set({ kk7, provider: combine(get().grid, kk7) }),

  providerExcluding: (flightId) => {
    const { flights, grid, kk7 } = get();
    if (!flightId || !flights.some((f) => f.id === flightId)) return combine(grid, kk7);
    return combine(buildHotspotGrid(flights.filter((f) => f.id !== flightId)), kk7);
  },
}));
