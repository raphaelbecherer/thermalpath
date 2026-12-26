import { create } from 'zustand';
import type { Map as MlMap } from 'maplibre-gl';

/** The pilot's own position on the map; the last two say why there is none. */
export type LocateState = 'off' | 'searching' | 'on' | 'denied' | 'unavailable';

/** Pixels at each edge of the map covered by the interface (time dock, sheets). */
export interface Inset {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** A moment of a flight pointed at in a chart or list, and where that is. */
export interface Probe {
  lat: number;
  lon: number;
  /** Position on the chart's time axis. */
  at: number;
}

interface MapState {
  /** The loaded map (null while MapLibre loads). Type-only import: no map code in the shell. */
  map: MlMap | null;
  /** The map's code did not arrive or the browser cannot draw it. */
  failed: boolean;
  /** Compass direction that is up, degrees. */
  bearing: number;
  /** True when turned or tilted away from the plain north-up view. */
  turned: boolean;
  locate: LocateState;
  /** Show the pilot's position, recentre on it, or stop (set by the map). */
  toggleLocate: () => void;
  /** Shared by the altitude charts, the lists beside them and the map, which shows a dot. */
  probe: Probe | null;
  setProbe: (probe: Probe | null) => void;
  /** Camera moves keep their target clear of this (useMapInset). */
  inset: Inset;
  setInset: (inset: Partial<Inset>) => void;
  /** What was covered when the first forecast was asked for; the map starts with the same view. */
  startInset: Inset | null;
}

export const useMapStore = create<MapState>((set) => ({
  map: null,
  failed: false,
  bearing: 0,
  turned: false,
  locate: 'off',
  toggleLocate: () => undefined,
  probe: null,
  setProbe: (probe) => set({ probe }),
  inset: { top: 0, right: 0, bottom: 0, left: 0 },
  setInset: (part) =>
    set((s) => {
      const keys = Object.keys(part) as Array<keyof Inset>;
      if (keys.every((k) => part[k] === s.inset[k])) return s;
      return { inset: { ...s.inset, ...part } };
    }),
  startInset: null,
}));

/** Screen offset (px) that puts a camera target in the middle of the uncovered map. */
export function insetOffset(i: Inset): [number, number] {
  return [(i.left - i.right) / 2, (i.top - i.bottom) / 2];
}

/** Padding for fitBounds: the covered edges plus some air. */
export function insetPadding(i: Inset, air = 56): Inset {
  return { top: i.top + air, right: i.right + air, bottom: i.bottom + air, left: i.left + air };
}
