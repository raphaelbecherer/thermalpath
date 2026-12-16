import { create } from 'zustand';
import type { AirspaceCollection } from '../lib/airspace';

export type AirspaceStatus = 'noKey' | 'zoomIn' | 'loading' | 'ready' | 'error';

interface AirspaceState {
  status: AirspaceStatus;
  count: number;
  /** The last loaded airspaces and the (snapped) bbox they cover; used by the route planner. */
  collection: AirspaceCollection | null;
  bbox: [number, number, number, number] | null;
  /** Fetch time of a saved copy shown because OpenAIP could not be reached (offline). */
  staleSince: number | null;
  set: (status: AirspaceStatus, count?: number) => void;
  setData: (collection: AirspaceCollection, bbox: [number, number, number, number]) => void;
  setStale: (since: number) => void;
}

export const useAirspaceStore = create<AirspaceState>((set) => ({
  status: 'noKey',
  count: 0,
  collection: null,
  bbox: null,
  staleSince: null,
  set: (status, count = 0) => set({ status, count, staleSince: null }),
  setData: (collection, bbox) =>
    set({
      status: 'ready',
      count: collection.features.length,
      collection,
      bbox,
      staleSince: null,
    }),
  setStale: (staleSince) => set({ staleSince }),
}));
