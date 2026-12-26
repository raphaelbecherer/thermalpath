import { create } from 'zustand';
import type { TerrainGrid } from '../lib/terrain';
import type { View } from './forecastStore';

export type TerrainSource = 'dem' | 'forecast';

interface TerrainState {
  terrain: TerrainGrid | null;
  /** 'dem' = AWS Terrarium tiles; 'forecast' = Open-Meteo point elevations (tiles failed). */
  source: TerrainSource | null;
  /** The forecast store's view it was loaded for; another one there means more is on its way. */
  view: View | null;
  setTerrain: (
    terrain: TerrainGrid | null,
    source: TerrainSource | null,
    view: View | null,
  ) => void;
}

export const useTerrainStore = create<TerrainState>((set) => ({
  terrain: null,
  source: null,
  view: null,
  setTerrain: (terrain, source, view) => set({ terrain, source, view }),
}));
