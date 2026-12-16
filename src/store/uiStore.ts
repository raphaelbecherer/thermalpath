import { create } from 'zustand';

export type Tab = 'map' | 'plan' | 'learn' | 'fly';

interface UiState {
  tab: Tab;
  terrain3d: boolean;
  aboutOpen: boolean;
  setTab: (tab: Tab) => void;
  toggleTerrain3d: () => void;
  setAboutOpen: (open: boolean) => void;
}

export const useUiStore = create<UiState>((set) => ({
  tab: 'map',
  terrain3d: false,
  aboutOpen: false,
  setTab: (tab) => set({ tab }),
  toggleTerrain3d: () => set((s) => ({ terrain3d: !s.terrain3d })),
  setAboutOpen: (aboutOpen) => set({ aboutOpen }),
}));
