import { create } from 'zustand';

export type Tab = 'map' | 'plan' | 'learn' | 'fly';
export type Theme = 'dark' | 'light';

const THEME_KEY = 'thermalpath.theme';
const WELCOME_KEY = 'thermalpath.welcomeSeen';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private mode / storage off: the setting lasts for this session only.
  }
}

interface UiState {
  tab: Tab;
  terrain3d: boolean;
  aboutOpen: boolean;
  /** Layer sheet on the Map tab. */
  layersOpen: boolean;
  /** First-run welcome screen; shown once, re-openable from About. */
  welcomeOpen: boolean;
  /** Dark is the default; "light" is the sunlight theme (Fly always stays dark). */
  theme: Theme;
  setTab: (tab: Tab) => void;
  toggleTerrain3d: () => void;
  setAboutOpen: (open: boolean) => void;
  setLayersOpen: (open: boolean) => void;
  setWelcomeOpen: (open: boolean) => void;
  toggleTheme: () => void;
}

export const useUiStore = create<UiState>((set) => ({
  tab: 'map',
  terrain3d: false,
  aboutOpen: false,
  layersOpen: false,
  welcomeOpen: read(WELCOME_KEY) !== '1',
  theme: read(THEME_KEY) === 'light' ? 'light' : 'dark',
  setTab: (tab) => set({ tab, layersOpen: false }),
  toggleTerrain3d: () => set((s) => ({ terrain3d: !s.terrain3d })),
  setAboutOpen: (aboutOpen) => set({ aboutOpen }),
  setLayersOpen: (layersOpen) => set({ layersOpen }),
  setWelcomeOpen: (welcomeOpen) => {
    if (!welcomeOpen) write(WELCOME_KEY, '1');
    set({ welcomeOpen });
  },
  toggleTheme: () =>
    set((s) => {
      const theme: Theme = s.theme === 'dark' ? 'light' : 'dark';
      write(THEME_KEY, theme);
      return { theme };
    }),
}));
