import { create } from 'zustand';
import type { TerrainGrid } from '../lib/terrain';

export type TerrainSource = 'dem' | 'forecast';

interface TerrainState {
  terrain: TerrainGrid | null;
  /** 'dem' = AWS Terrarium tiles; 'forecast' = Open-Meteo point elevations (tiles failed). */
  source: TerrainSource | null;
  setTerrain: (terrain: TerrainGrid | null, source: TerrainSource | null) => void;
}

export const useTerrainStore = create<TerrainState>((set) => ({
  terrain: null,
  source: null,
  setTerrain: (terrain, source) => set({ terrain, source }),
}));
