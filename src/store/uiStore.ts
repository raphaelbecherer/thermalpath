import { create } from 'zustand';

export type Tab = 'map' | 'plan' | 'learn' | 'fly';
export type Theme = 'dark' | 'light';
/** What the user chose; `auto` follows the device. */
export type ThemeSetting = 'auto' | Theme;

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

const prefersLight =
  typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-color-scheme: light)')
    : null;

/** The theme on screen for a setting. Without a device preference the app is dark. */
function resolveTheme(setting: ThemeSetting): Theme {
  if (setting !== 'auto') return setting;
  return prefersLight?.matches ? 'light' : 'dark';
}

function savedTheme(): ThemeSetting {
  const v = read(THEME_KEY);
  return v === 'light' || v === 'dark' ? v : 'auto';
}

interface UiState {
  tab: Tab;
  /** The in-flight display is on screen: on phones the tab bar gives it the room. */
  inFlight: boolean;
  terrain3d: boolean;
  aboutOpen: boolean;
  /** Layer sheet on the map tabs. */
  layersOpen: boolean;
  /** First-run welcome screen; shown once, re-openable from the settings. */
  welcomeOpen: boolean;
  themeSetting: ThemeSetting;
  /** The theme in effect (the Fly tab is always dark, whatever this says). */
  theme: Theme;
  setTab: (tab: Tab) => void;
  toggleTerrain3d: () => void;
  setAboutOpen: (open: boolean) => void;
  setLayersOpen: (open: boolean) => void;
  setWelcomeOpen: (open: boolean) => void;
  setTheme: (setting: ThemeSetting) => void;
}

const initialTheme = savedTheme();

export const useUiStore = create<UiState>((set) => ({
  tab: 'map',
  inFlight: false,
  terrain3d: false,
  aboutOpen: false,
  layersOpen: false,
  welcomeOpen: read(WELCOME_KEY) !== '1',
  themeSetting: initialTheme,
  theme: resolveTheme(initialTheme),
  setTab: (tab) => set({ tab, layersOpen: false }),
  toggleTerrain3d: () => set((s) => ({ terrain3d: !s.terrain3d })),
  setAboutOpen: (aboutOpen) => set({ aboutOpen }),
  setLayersOpen: (layersOpen) => set({ layersOpen }),
  setWelcomeOpen: (welcomeOpen) => {
    if (!welcomeOpen) write(WELCOME_KEY, '1');
    set({ welcomeOpen });
  },
  setTheme: (themeSetting) => {
    write(THEME_KEY, themeSetting);
    set({ themeSetting, theme: resolveTheme(themeSetting) });
  },
}));

prefersLight?.addEventListener('change', () =>
  useUiStore.setState((s) => ({ theme: resolveTheme(s.themeSetting) })),
);
