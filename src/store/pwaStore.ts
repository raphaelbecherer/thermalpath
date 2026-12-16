import { create } from 'zustand';

/** Chrome/Edge/Android `beforeinstallprompt` event (not in the DOM typings). */
export interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface PwaState {
  /** Browser reports a network connection. */
  online: boolean;
  /** A new service worker is waiting; reloading activates it. */
  needRefresh: boolean;
  /** The app shell has been cached for offline use (first install). */
  offlineReady: boolean;
  /** Deferred install prompt (supported browsers only). */
  installEvent: InstallPromptEvent | null;
  /** Running as an installed app. */
  standalone: boolean;
  /** Activates the waiting service worker and reloads (set by registration). */
  updateSW: (() => Promise<void>) | null;
  set: (p: Partial<Omit<PwaState, 'set'>>) => void;
}

export const usePwaStore = create<PwaState>((set) => ({
  online: typeof navigator === 'undefined' ? true : navigator.onLine !== false,
  needRefresh: false,
  offlineReady: false,
  installEvent: null,
  standalone: false,
  updateSW: null,
  set: (p) => set(p),
}));
